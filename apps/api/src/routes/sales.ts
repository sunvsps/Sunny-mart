import { bangkokStartOfDay, formatThaiDateTime, type SalesSummaryDto } from '@sunnymart/shared';
import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Prisma } from '../db.js';
import { orderInclude, toOrderDto } from '../lib/order-dto.js';

const q = z.object({
  range: z.enum(['today', '7d', 'all']).default('today'),
  /** food = shop orders, market = listing orders; omitted = both. */
  kind: z.enum(['food', 'market']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

const STATUS_TH: Record<string, string> = {
  pending: 'รอร้านรับ',
  accepted: 'กำลังทำ',
  dropped: 'วางของแล้ว',
  completed: 'สำเร็จ',
  rejected: 'ร้านปฏิเสธ',
  cancelled: 'ยกเลิก',
};
const PAY_TH: Record<string, string> = { awaiting_slip: 'รอโอน', slip_uploaded: 'รอตรวจสลิป', confirmed: 'ได้เงินแล้ว', not_received: 'ยอดยังไม่เข้า' };

/** UC-16: POS-style summary. Paid = seller confirmed; outstanding = asked to pay but not confirmed. */
export const salesRoutes: FastifyPluginAsync = async (app) => {
  const { db, cipher } = app.deps;
  app.addHook('preHandler', app.authenticate);

  function whereFor(req: FastifyRequest, range: 'today' | '7d' | 'all', kind?: 'food' | 'market'): Prisma.OrderWhereInput {
    const me = req.user!.id;
    const since = range === 'today' ? bangkokStartOfDay() : range === '7d' ? new Date(bangkokStartOfDay().getTime() - 6 * 86400_000) : undefined;
    return {
      OR: kind === 'food' ? [{ shop: { ownerId: me } }] : kind === 'market' ? [{ listing: { sellerId: me } }] : [{ shop: { ownerId: me } }, { listing: { sellerId: me } }],
      status: { notIn: ['cancelled', 'rejected'] },
      ...(since ? { placedAt: { gte: since } } : {}),
    };
  }

  app.get('/my/sales', async (req): Promise<SalesSummaryDto> => {
    const { range, kind, page, pageSize } = q.parse(req.query);
    const where = whereFor(req, range, kind);
    const all = await db.order.findMany({ where, select: { id: true, totalSatang: true, gpSatang: true, payRequestedAt: true, payment: { select: { status: true } } } });
    const paid = all.filter((o) => o.payment?.status === 'confirmed');
    const outstanding = all.filter((o) => o.payRequestedAt && o.payment?.status !== 'confirmed');
    const paidSatang = paid.reduce((s, o) => s + o.totalSatang, 0);
    const gpSatang = paid.reduce((s, o) => s + o.gpSatang, 0);

    const top = await db.orderItem.groupBy({
      by: ['name'],
      where: { order: where },
      _sum: { qty: true },
      orderBy: { _sum: { qty: 'desc' } },
      take: 5,
    });
    const topSales = await db.orderItem.findMany({ where: { order: where, name: { in: top.map((t) => t.name) } }, select: { name: true, qty: true, unitPriceSatang: true } });

    const chaseRows = await db.order.findMany({
      where: { ...where, status: 'dropped', payRequestedAt: { not: null }, payment: { status: { not: 'confirmed' } } },
      include: { buyer: { select: { nickname: true } }, payment: true },
      orderBy: { payRequestedAt: 'asc' },
      take: 50,
    });

    const [rows, total] = await Promise.all([
      db.order.findMany({ where, include: orderInclude, orderBy: { placedAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
      db.order.count({ where }),
    ]);

    return {
      range,
      totals: {
        orders: all.length,
        paidSatang,
        outstandingSatang: outstanding.reduce((s, o) => s + o.totalSatang, 0),
        gpSatang,
        netSatang: paidSatang - gpSatang,
      },
      topItems: top.map((t) => ({
        name: t.name,
        qty: t._sum.qty ?? 0,
        salesSatang: topSales.filter((x) => x.name === t.name).reduce((s, x) => s + x.qty * x.unitPriceSatang, 0),
      })),
      chase: chaseRows.map((o) => ({
        orderId: o.id,
        number: o.number,
        buyer: o.buyer.nickname,
        totalSatang: o.totalSatang,
        paymentStatus: o.payment?.status ?? 'awaiting_slip',
        droppedAt: o.droppedAt?.toISOString() ?? null,
      })),
      orders: { items: rows.map((o) => toOrderDto(o, 'seller', new Date(), (value) => cipher.decrypt(value))), page, pageSize, total },
    };
  });

  app.get('/my/sales.csv', async (req, reply) => {
    const { range, kind } = q.parse(req.query);
    const rows = await db.order.findMany({ where: whereFor(req, range, kind), include: orderInclude, orderBy: { placedAt: 'asc' } });
    const esc = (v: string | number) => {
      const s = String(v);
      // Neutralise spreadsheet formulas and quote everything.
      return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
    };
    const header = ['เลขออเดอร์', 'เวลา', 'ลูกค้า', 'จุดส่ง', 'รายการ', 'ยอด (บาท)', 'GP (บาท)', 'สุทธิ (บาท)', 'สถานะ', 'การจ่าย'];
    const lines = rows.map((o) =>
      [
        o.number,
        formatThaiDateTime(o.placedAt),
        o.buyer.nickname,
        o.zone,
        o.items.map((i) => `${i.name} x${i.qty}`).join('; '),
        (o.totalSatang / 100).toFixed(2),
        (o.gpSatang / 100).toFixed(2),
        ((o.totalSatang - o.gpSatang) / 100).toFixed(2),
        STATUS_TH[o.status] ?? o.status,
        o.payment ? (PAY_TH[o.payment.status] ?? o.payment.status) : '-',
      ]
        .map(esc)
        .join(','),
    );
    // BOM so Excel opens Thai text correctly.
    const csv = `﻿${[header.map(esc).join(','), ...lines].join('\r\n')}\r\n`;
    return reply
      .header('content-type', 'text/csv; charset=utf-8')
      .header('content-disposition', `attachment; filename="sunnymart-sales-${range}.csv"`)
      .send(csv);
  });
};
