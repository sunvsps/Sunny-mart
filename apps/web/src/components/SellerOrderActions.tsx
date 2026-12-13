import { ZONE_LABELS, formatBaht, type OrderDto } from '@sunnymart/shared';
import { useState } from 'react';
import { api, upload } from '../lib/api';
import { useAction, useNow } from '../lib/hooks';
import { dropText } from './OrderBits';
import { AuthImage, PhotoPicker, Sheet } from './ui';

const PREP = [10, 20, 30, 45];
const REJECT_REASONS = ['ของหมด', 'ร้านยุ่งมาก รับไม่ไหว', 'ไม่ส่งจุดนี้', 'ใกล้ปิดร้านแล้ว'];

/** The seller's one next step on an order (prototype `vOrder` seller side). */
export function SellerOrderActions({ order, onChange }: { order: OrderDto; onChange: (o: OrderDto) => void; compact?: boolean }) {
  const { busy, run } = useAction();
  const [prep, setPrep] = useState(20);
  const [rejecting, setRejecting] = useState(false);
  const [slot, setSlot] = useState(order.slot ?? '');
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const now = useNow(1000);
  const act = (path: string, body?: object, ok?: string) => run(async () => onChange(await api<OrderDto>(`/orders/${order.id}/${path}`, { body: body ?? {} })), ok).catch(() => undefined);

  if (order.status === 'pending') {
    const left = Math.max(0, 5 * 60_000 - (now - new Date(order.placedAt).getTime()));
    return (
      <>
        <div className="box">
          <div className="kv" style={{ padding: 0 }}>
            <b>เวลาเตรียมของ</b>
            <span className={`due ${left ? '' : 'late'}`}>{left ? `กดรับภายใน ${Math.floor(left / 60_000)}:${String(Math.floor((left % 60_000) / 1000)).padStart(2, '0')}` : 'ลูกค้ารออยู่'}</span>
          </div>
          <div className="chips2">
            {PREP.map((m) => (
              <button key={m} className={`chip ${prep === m ? 'on' : ''}`} onClick={() => setPrep(m)}>
                {m} นาที
              </button>
            ))}
          </div>
        </div>
        <button className="btn y" disabled={busy} onClick={() => act('accept', { prepMinutes: prep }, 'รับออเดอร์แล้ว')}>
          รับออเดอร์ · เตรียม {prep} นาที
        </button>
        <div style={{ height: 8 }} />
        <button className="btn g" disabled={busy} onClick={() => setRejecting(true)}>
          ปฏิเสธ (ของหมด / ไม่สะดวก)
        </button>
        <Sheet open={rejecting} onClose={() => setRejecting(false)} title="ปฏิเสธเพราะอะไร">
          {REJECT_REASONS.map((r) => (
            <button key={r} className="btn g" style={{ marginTop: 8 }} disabled={busy} onClick={() => act('reject', { reason: r }, 'ปฏิเสธออเดอร์แล้ว').then(() => setRejecting(false))}>
              {r}
            </button>
          ))}
        </Sheet>
      </>
    );
  }

  if (order.status === 'accepted') {
    const late = order.readyBy && new Date(order.readyBy).getTime() < now;
    const isRound = !!order.round;
    const ready = !!photo && (order.zone === 'door' || !!slot.trim());
    return (
      <div className="box">
        <b>แจ้งจุดวางของ</b>
        <div className="meta">ลูกค้าขอรับที่ {ZONE_LABELS[order.zone]}</div>
        {order.readyBy && !isRound && <div className={`due ${late ? 'late' : ''}`}>{late ? 'เลยเวลาที่บอกลูกค้าแล้ว' : `ควรวางของภายใน ${Math.ceil((new Date(order.readyBy).getTime() - now) / 60_000)} นาที`}</div>}
        {order.zone !== 'door' && (
          <>
            <label htmlFor={`slot-${order.id}`}>ช่องที่</label>
            <input id={`slot-${order.id}`} inputMode="numeric" maxLength={20} placeholder="เช่น 12" value={slot} onChange={(e) => setSlot(e.target.value)} />
          </>
        )}
        <label>รูปถ่ายของที่วาง</label>
        <PhotoPicker value={photo?.url ?? null} onChange={(blob, url) => setPhoto({ blob, url })} capture />
        <div style={{ height: 10 }} />
        <button
          className="btn y"
          disabled={busy || !ready}
          onClick={() =>
            run(async () => onChange(await upload<OrderDto>(`/orders/${order.id}/drop`, photo!.blob, { slot: slot.trim() || 'หน้าห้อง' })), isRound ? 'วางแล้ว' : 'วางของแล้ว แจ้งลูกค้าจ่ายเงินแล้ว').catch(() => undefined)
          }
        >
          {!ready ? 'ถ่ายรูปและใส่เลขช่องก่อน' : isRound ? 'วางของแล้ว' : 'วางของแล้ว แจ้งลูกค้าจ่ายเงิน'}
        </button>
      </div>
    );
  }

  if (order.status === 'dropped' && order.payment) {
    const p = order.payment;
    const waitedMs = order.payRequestedAt ? now - new Date(order.payRequestedAt).getTime() : 0;
    return (
      <>
        {p.status === 'slip_uploaded' ? (
          <>
            <div className="box">
              <b>สลิปจาก {order.buyer.nickname}</b>
              <div className="ph" style={{ aspectRatio: '3/2', marginTop: 8 }}>
                <AuthImage path={`/orders/${order.id}/slip`} alt="สลิปโอนเงิน" />
              </div>
              <p className="note">ยอด {formatBaht(p.amountSatang)} · เช็กยอดในแอปธนาคารของคุณก่อนกดยืนยัน</p>
            </div>
            <button className="btn y" disabled={busy} onClick={() => act('confirm-payment', {}, 'ยืนยันรับเงินแล้ว ออเดอร์สำเร็จ')}>
              ยืนยันรับเงินแล้ว
            </button>
            <div style={{ height: 8 }} />
            <button className="btn g" disabled={busy} onClick={() => act('payment-not-received', {}, 'แจ้งลูกค้าแล้วว่ายอดยังไม่เข้า')}>
              ยอดยังไม่เข้า ขอให้โอนใหม่
            </button>
          </>
        ) : p.status !== 'confirmed' ? (
          <>
            <div className="box">
              <b>วางของไว้ที่ {dropText(order)}</b>
              {order.deliveryPhotoUrl && (
                <div className="zph" style={{ marginTop: 8 }}>
                  <AuthImage path={order.deliveryPhotoUrl} alt="รูปของที่วาง" />
                </div>
              )}
              <p className="meta">
                {!order.payRequestedAt
                  ? 'รอกด “แจ้งจ่าย” ในหน้ารอบส่ง'
                  : p.status === 'not_received'
                    ? 'แจ้งลูกค้าแล้วว่ายอดยังไม่เข้า รอสลิปใหม่'
                    : `รอ ${order.buyer.nickname} รับของและโอนเงิน · ${Math.floor(waitedMs / 60_000)} นาทีแล้ว`}
              </p>
            </div>
            {order.payRequestedAt && (
              <button className="btn g" disabled={busy} onClick={() => act('confirm-payment', {}, 'ยืนยันรับเงินแล้ว')}>
                เงินเข้าแล้ว (ไม่มีสลิป) ยืนยันเลย
              </button>
            )}
            {waitedMs > 2 * 3600_000 && (
              <>
                <div style={{ height: 8 }} />
                <button className="btn g" style={{ color: 'var(--acc)' }} disabled={busy} onClick={() => act('cancel-unpaid', {}, 'ปิดออเดอร์ที่ไม่จ่ายแล้ว')}>
                  ลูกค้าไม่จ่าย ปิดออเดอร์นี้
                </button>
              </>
            )}
          </>
        ) : null}
      </>
    );
  }
  if (order.status === 'completed') return <p className="ok">ออเดอร์สำเร็จ ร้านได้รับเงินแล้ว</p>;
  return null;
}
