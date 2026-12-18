import { formatBaht, formatThaiTime, type SalesSummaryDto } from '@sunnymart/shared';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Loading, StatusPill, TopBar, copyText } from '../../components/ui';
import { fetchBlob } from '../../lib/api';
import { toast, useApi } from '../../lib/hooks';

const LAB = { today: 'วันนี้', '7d': '7 วัน', all: 'ทั้งหมด' } as const;

/** POS-style summary (prototype `vPos`): totals, money to chase, best sellers, paged orders, CSV. */
export function SalesPage() {
  const [range, setRange] = useState<'today' | '7d' | 'all'>('today');
  const [page, setPage] = useState(1);
  const { data } = useApi<SalesSummaryDto>(`/my/sales?range=${range}&kind=food&page=${page}&pageSize=10`, { pollMs: 30_000 });
  const pages = data ? Math.max(1, Math.ceil(data.orders.total / data.orders.pageSize)) : 1;
  const t = data?.totals;
  const max = data?.topItems[0]?.salesSatang || 1;

  const downloadCsv = async () => {
    try {
      const blob = await fetchBlob(`/my/sales.csv?range=${range}&kind=food`);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `sunnymart-sales-${range}.csv`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch {
      toast('ดาวน์โหลดไม่สำเร็จ', 'error');
    }
  };
  const copySummary = async () => {
    if (!t) return;
    const text = `สรุปยอดขาย${LAB[range]}\nออเดอร์ ${t.orders}\nได้รับเงินแล้ว ${formatBaht(t.paidSatang)}\nค้างรับ ${formatBaht(t.outstandingSatang)}\nสุทธิ ${formatBaht(t.netSatang)}\n\nขายดี\n${data!.topItems.map((i) => `${i.name} × ${i.qty} = ${formatBaht(i.salesSatang)}`).join('\n')}`;
    (await copyText(text)) ? toast('คัดลอกแล้ว ไปวางในไลน์ได้เลย') : toast('คัดลอกไม่สำเร็จ', 'error');
  };

  return (
    <>
      <TopBar title="สรุปยอดขาย" />
      <div className="chips">
        {(Object.keys(LAB) as (keyof typeof LAB)[]).map((k) => (
          <button
            key={k}
            className={`chip ${range === k ? 'on' : ''}`}
            onClick={() => {
              setRange(k);
              setPage(1);
            }}
          >
            {LAB[k]}
          </button>
        ))}
      </div>
      {!data || !t ? (
        <Loading />
      ) : (
        <div className="pad" style={{ paddingTop: 8 }}>
          <div className="box" style={{ background: 'var(--brand-deep)', color: '#fff', border: 0 }}>
            <div>ยอดขาย{LAB[range]}</div>
            <div style={{ font: '700 40px/1.1 Prompt' }}>{formatBaht(t.paidSatang + t.outstandingSatang)}</div>
            <div>{t.orders} ออเดอร์</div>
          </div>
          <div className="two">
            <div className="box" style={{ margin: 0 }}>
              <div className="meta">ได้รับเงินแล้ว</div>
              <div className="price ok" style={{ fontSize: 22 }}>
                {formatBaht(t.paidSatang)}
              </div>
            </div>
            <div className="box" style={{ margin: 0 }}>
              <div className="meta">ค้างรับเงิน</div>
              <div className="price" style={{ fontSize: 22, color: t.outstandingSatang > 0 ? 'var(--acc)' : 'var(--mut)' }}>
                {formatBaht(t.outstandingSatang)}
              </div>
            </div>
          </div>

          {data.chase.length > 0 && (
            <div className="todo">
              <h3>ต้องตามเงิน</h3>
              <div className="meta" style={{ marginBottom: 4 }}>
                ส่งของแล้ว {data.chase.length} ออเดอร์ รวม {formatBaht(data.chase.reduce((a, c) => a + c.totalSatang, 0))}
              </div>
              {data.chase.map((c) => (
                <div className="tr" key={c.orderId}>
                  <span>
                    {c.buyer} · {formatBaht(c.totalSatang)}
                    <br />
                    <span className="meta">{c.paymentStatus === 'slip_uploaded' ? 'ส่งสลิปมาแล้ว' : c.droppedAt ? `วางของ ${formatThaiTime(c.droppedAt)}` : 'ยังไม่จ่าย'}</span>
                  </span>
                  <Link className={`qa ${c.paymentStatus === 'slip_uploaded' ? '' : 'g'}`} to={`/order/${c.orderId}`}>
                    {c.paymentStatus === 'slip_uploaded' ? 'ตรวจสลิป' : 'ดู / ทักแชท'}
                  </Link>
                </div>
              ))}
            </div>
          )}

          <div className="box">
            <div className="kv">
              <span>เงินที่ได้รับแล้ว</span>
              <span>{formatBaht(t.paidSatang)}</span>
            </div>
            <div className="kv">
              <span>ค่า GP</span>
              <span>−{formatBaht(t.gpSatang)}</span>
            </div>
            <div className="kv t">
              <span>สุทธิ</span>
              <span>{formatBaht(t.netSatang)}</span>
            </div>
          </div>

          <h2 style={{ fontSize: 18 }}>ขายดี</h2>
          <div className="box">
            {data.topItems.length ? (
              data.topItems.map((i) => (
                <div key={i.name} style={{ padding: '6px 0' }}>
                  <div className="kv" style={{ padding: 0 }}>
                    <span>
                      {i.name} × {i.qty}
                    </span>
                    <b>{formatBaht(i.salesSatang)}</b>
                  </div>
                  <div className="hbar">
                    <i style={{ width: `${Math.max(4, (i.salesSatang / max) * 100)}%` }} />
                  </div>
                </div>
              ))
            ) : (
              <p className="meta">ยังไม่มีรายการ</p>
            )}
          </div>

          <h2 style={{ fontSize: 18 }}>
            รายการออเดอร์{' '}
            <span className="meta" style={{ fontWeight: 400 }}>
              {data.orders.total} รายการ
            </span>
          </h2>
          <div className="box">
            {data.orders.items.length ? (
              data.orders.items.map((o) => (
                <Link key={o.id} className="kv posrow" to={`/order/${o.id}`}>
                  <span>
                    {formatThaiTime(o.placedAt)} · {o.buyer.nickname}
                    {o.round && (
                      <span className="rtag2" style={{ margin: '0 0 0 4px' }}>
                        🛵 {o.round.name}
                      </span>
                    )}
                    <br />
                    <StatusPill order={o} />
                  </span>
                  <b>{formatBaht(o.totalSatang)}</b>
                </Link>
              ))
            ) : (
              <p className="meta">ยังไม่มีออเดอร์</p>
            )}
            {pages > 1 && (
              <>
                <div className="pgn">
                  <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label="หน้าก่อน">
                    ‹
                  </button>
                  {Array.from({ length: Math.min(pages, 7) }, (_, i) => i + Math.max(1, Math.min(page - 3, pages - 6))).map((n) => (
                    <button key={n} className={page === n ? 'on' : ''} aria-current={page === n ? 'page' : undefined} onClick={() => setPage(n)}>
                      {n}
                    </button>
                  ))}
                  <button disabled={page >= pages} onClick={() => setPage((p) => p + 1)} aria-label="หน้าถัดไป">
                    ›
                  </button>
                </div>
                <div className="meta" style={{ textAlign: 'center', fontSize: 12 }}>
                  แสดง {(page - 1) * data.orders.pageSize + 1}–{(page - 1) * data.orders.pageSize + data.orders.items.length} จาก {data.orders.total}
                </div>
              </>
            )}
          </div>
          <button className="btn y" onClick={downloadCsv}>
            ส่งออกเป็นไฟล์ Excel (CSV) · {data.orders.total} ออเดอร์
          </button>
          <p className="note" style={{ textAlign: 'center', margin: '4px 0 10px' }}>
            ส่งออกทุกออเดอร์ในช่วง{LAB[range]} ไม่ใช่แค่หน้านี้
          </p>
          <button className="btn g" onClick={copySummary}>
            คัดลอกสรุปยอดไปส่งในไลน์
          </button>
        </div>
      )}
    </>
  );
}
