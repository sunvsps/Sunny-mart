import type { OrderDto } from '@sunnymart/shared';
import { describe, expect, it } from 'vitest';
import { buyerStepNotices, chatNotices, finishedNotice, notificationNotices, sellerNewNotices, sellerSlipNotices } from './liveNotices';

const order = (over: Partial<OrderDto> = {}): OrderDto =>
  ({
    id: 'o1', number: 7, status: 'pending', zone: 'A', slot: null, prepMinutes: null, totalSatang: 18000,
    cancelReason: null, payRequestedAt: null, payment: null,
    shop: { id: 's1', name: 'ครัวบ้านอิ่ม', mode: 'now' }, listing: null,
    ...over,
  }) as OrderDto;

describe('buyerStepNotices', () => {
  it('stays quiet on the first poll', () => {
    expect(buyerStepNotices(null, [order({ status: 'accepted' })]).notices).toEqual([]);
  });

  it('announces each step with a link to the order', () => {
    const accepted = buyerStepNotices([order()], [order({ status: 'accepted', prepMinutes: 20 })]).notices;
    expect(accepted).toEqual([{ title: 'ร้านรับออเดอร์แล้ว', body: 'ครัวบ้านอิ่ม · ประมาณ 20 นาที', href: '/order/o1', level: 'normal' }]);

    const dropped = buyerStepNotices([order({ status: 'accepted' })], [order({ status: 'dropped', slot: '3', payRequestedAt: 'x' })]).notices;
    expect(dropped[0]).toMatchObject({ title: 'ร้านวางของแล้ว จ่ายเงินได้เลย', body: 'ครัวบ้านอิ่ม · ตึก A ช่อง 3', level: 'urgent' });

    const payLater = buyerStepNotices([order({ status: 'dropped' })], [order({ status: 'dropped', payRequestedAt: 'x' })]).notices;
    expect(payLater[0]).toMatchObject({ title: 'ร้านขอให้ชำระเงิน', level: 'urgent' });
  });

  it('tells the buyer when the seller has not received the money', () => {
    const pay = (status: NonNullable<OrderDto['payment']>['status']) => ({ status }) as OrderDto['payment'];
    const n = buyerStepNotices([order({ status: 'dropped', payment: pay('slip_uploaded') })], [order({ status: 'dropped', payment: pay('not_received') })]).notices;
    expect(n.map((x) => x.title)).toEqual(['ร้านแจ้งว่ายอดยังไม่เข้า']);
  });

  it('ignores newly placed orders and reports orders that left the list', () => {
    const r = buyerStepNotices([order({ id: 'old' })], [order({ id: 'new' })]);
    expect(r.notices).toEqual([]);
    expect(r.gone).toEqual(['old']);
  });
});

describe('finishedNotice', () => {
  it('describes how an order ended, except when the buyer cancelled it', () => {
    expect(finishedNotice(order({ status: 'completed' }))?.title).toBe('ออเดอร์สำเร็จ');
    expect(finishedNotice(order({ status: 'rejected', cancelReason: 'ของหมด' }))?.body).toBe('ครัวบ้านอิ่ม · ของหมด');
    expect(finishedNotice(order({ status: 'cancelled', cancelReason: 'ลูกค้าไม่จ่ายเงิน' }))?.title).toBe('ออเดอร์ถูกยกเลิก');
    expect(finishedNotice(order({ status: 'cancelled', cancelReason: 'ลูกค้ายกเลิก' }))).toBeNull();
  });
});

describe('sellerSlipNotices', () => {
  it('fires once when a slip arrives', () => {
    const waiting = order({ status: 'dropped', payment: { status: 'awaiting_slip' } as OrderDto['payment'] });
    const slip = order({ status: 'dropped', payment: { status: 'slip_uploaded' } as OrderDto['payment'] });
    expect(sellerSlipNotices([waiting], [slip])[0]?.body).toBe('#7 · ฿180 · ตรวจสลิปได้เลย');
    expect(sellerSlipNotices([slip], [slip])).toEqual([]);
    expect(sellerSlipNotices(null, [slip])).toEqual([]);
  });
});

describe('notificationNotices', () => {
  const row = (id: string, kind = 'post_comment', readAt: string | null = null) => ({ id, kind, title: 't' + id, body: 'b', href: null, readAt });
  it('shows only new unread rows not already covered by order polling', () => {
    expect(notificationNotices(null, [row('1')])).toEqual([]);
    const n = notificationNotices(new Set(['1']), [row('1'), row('2'), row('3', 'order_accepted'), row('4', 'post_comment', 'read'), row('5', 'order_dropped'), row('6', 'chat_message')]);
    expect(n).toEqual([{ id: '2', title: 't2', body: 'b', href: '/notifications', level: 'silent' }]);
  });
  it('rings for a new booking and stays quiet for a comment', () => {
    const n = notificationNotices(new Set(), [row('1', 'booking_new'), row('2', 'report_new'), row('3')]);
    expect(n.map((x) => x.level)).toEqual(['urgent', 'normal', 'silent']);
  });
});

describe('market orders', () => {
  const item = { listing: { id: 'l1', title: 'โต๊ะไม้' }, shop: null } as unknown as Partial<OrderDto>;
  it('says ผู้ขาย instead of ร้าน', () => {
    expect(buyerStepNotices([order(item)], [order({ ...item, status: 'accepted' })]).notices[0]?.title).toBe('ผู้ขายรับออเดอร์แล้ว');
    expect(finishedNotice(order({ ...item, status: 'completed' }))?.body).toBe('โต๊ะไม้ · ผู้ขายยืนยันรับเงินแล้ว');
  });
});

describe('sellerNewNotices', () => {
  const buyer = { buyer: { nickname: 'Sunny' } } as unknown as Partial<OrderDto>;
  it('announces only orders not seen before, linking to each one', () => {
    expect(sellerNewNotices(null, [order(buyer)])).toEqual([]);
    const food = order({ ...buyer, id: 'o2', number: 9 });
    const market = order({ ...buyer, id: 'o3', shop: null, listing: { id: 'l1', title: 'โต๊ะไม้' } } as unknown as Partial<OrderDto>);
    expect(sellerNewNotices(new Set(['o1']), [order(buyer), food, market])).toEqual([
      { title: 'ออเดอร์มาแล้ว', body: '#9 · Sunny · ฿180', href: '/order/o2', level: 'urgent' },
      { title: 'มีคนสั่งซื้อของคุณ', body: 'โต๊ะไม้ · Sunny · ฿180', href: '/order/o3', level: 'urgent' },
    ]);
  });
});

describe('chatNotices', () => {
  const c = (food: number, market = 0, service = 0) => ({ food, market, service });
  it('announces a section whose unread count went up, unless its chats are open', () => {
    expect(chatNotices(null, c(1), '/')).toEqual([]);
    expect(chatNotices(c(0), c(2, 1), '/')).toEqual([
      { title: 'มีข้อความใหม่', body: 'แชทอาหาร · ยังไม่อ่าน 2 ข้อความ', href: '/food/chat', level: 'normal' },
      { title: 'มีข้อความใหม่', body: 'แชทซื้อขาย · ยังไม่อ่าน 1 ข้อความ', href: '/market/chat', level: 'normal' },
    ]);
    expect(chatNotices(c(0), c(1), '/order/o1/chat')).toEqual([]);
    expect(chatNotices(c(0, 0), c(0, 1), '/market/chat/t1')).toEqual([]);
    expect(chatNotices(c(2), c(1), '/')).toEqual([]);
  });
});
