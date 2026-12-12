import { ZONE_LABELS, type OrderDto } from '@sunnymart/shared';
import { useState } from 'react';
import { api, upload } from '../lib/api';
import { useAction, useNow } from '../lib/hooks';
import { AuthImage, Money, PhotoPicker, Sheet } from './ui';

const PREP = [10, 15, 20, 30, 45];
const REJECT_REASONS = ['ของหมด', 'ร้านยุ่งมาก รับไม่ไหว', 'ไม่ส่งจุดนี้', 'ใกล้ปิดร้านแล้ว'];

/** Big, single next-step actions for the seller (Sunny's top priority: simple seller UX). */
export function SellerOrderActions({ order, onChange, compact }: { order: OrderDto; onChange: (o: OrderDto) => void; compact?: boolean }) {
  const { busy, run } = useAction();
  const [prep, setPrep] = useState(15);
  const [rejecting, setRejecting] = useState(false);
  const [slot, setSlot] = useState(order.slot ?? '');
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [showSlip, setShowSlip] = useState(false);
  const now = useNow(1000);
  const act = (path: string, body?: object, ok?: string) =>
    run(async () => onChange(await api<OrderDto>(`/orders/${order.id}/${path}`, { body: body ?? {} })), ok).catch(() => undefined);

  if (order.status === 'pending') {
    const left = Math.max(0, 5 * 60_000 - (now - new Date(order.placedAt).getTime()));
    const mm = Math.floor(left / 60_000);
    const ss = String(Math.floor((left % 60_000) / 1000)).padStart(2, '0');
    return (
      <div className="seller-actions new">
        <div className={`countdown ${left === 0 ? 'late' : ''}`}>{left > 0 ? `ตอบภายใน ${mm}:${ss}` : 'ลูกค้ารออยู่ กดรับหรือปฏิเสธเลย'}</div>
        <div className="note">ใช้เวลาเตรียมกี่นาที</div>
        <div className="chips">
          {PREP.map((m) => (
            <button key={m} type="button" className={`chip ${prep === m ? 'on' : ''}`} onClick={() => setPrep(m)}>
              {m} นาที
            </button>
          ))}
        </div>
        <div className="two">
          <button className="btn btn-outline" onClick={() => setRejecting(true)} disabled={busy}>
            ปฏิเสธ
          </button>
          <button className="btn btn-primary" onClick={() => act('accept', { prepMinutes: prep }, 'รับออเดอร์แล้ว')} disabled={busy}>
            รับออเดอร์
          </button>
        </div>
        <Sheet open={rejecting} onClose={() => setRejecting(false)} title="ปฏิเสธเพราะอะไร">
          {REJECT_REASONS.map((r) => (
            <button key={r} className="btn btn-outline" disabled={busy} onClick={() => act('reject', { reason: r }, 'ปฏิเสธออเดอร์แล้ว').then(() => setRejecting(false))}>
              {r}
            </button>
          ))}
        </Sheet>
      </div>
    );
  }

  if (order.status === 'accepted') {
    const late = order.readyBy && new Date(order.readyBy).getTime() < now;
    const isRound = !!order.round;
    return (
      <div className="seller-actions">
        {order.readyBy && !isRound && (
          <div className={`note ${late ? 'late' : ''}`}>
            {late ? 'เลยเวลาที่บอกลูกค้าแล้ว' : `ควรเสร็จภายใน ${Math.ceil((new Date(order.readyBy).getTime() - now) / 60_000)} นาที`}
          </div>
        )}
        <div className="drop-box">
          <b>วางของที่ {ZONE_LABELS[order.zone]}</b>
          {!compact || photo ? null : null}
          <PhotoPicker value={photo?.url ?? null} onChange={(blob, url) => setPhoto({ blob, url })} label="ถ่ายรูปถุงของออเดอร์นี้" capture />
          <label htmlFor={`slot-${order.id}`}>เลขช่อง</label>
          <input id={`slot-${order.id}`} inputMode="numeric" maxLength={20} placeholder="เช่น 12" value={slot} onChange={(e) => setSlot(e.target.value)} />
          <button
            className="btn btn-primary"
            disabled={busy || !photo || !slot.trim()}
            onClick={() =>
              run(async () => onChange(await upload<OrderDto>(`/orders/${order.id}/drop`, photo!.blob, { slot: slot.trim() })), isRound ? 'วางแล้ว' : 'วางของแล้ว แจ้งลูกค้าจ่ายเงินแล้ว').catch(() => undefined)
            }
          >
            {!photo || !slot.trim() ? 'ถ่ายรูปและใส่เลขช่องก่อน' : isRound ? 'วางแล้ว' : 'วางของแล้ว แจ้งลูกค้าจ่ายเงิน'}
          </button>
        </div>
      </div>
    );
  }

  if (order.status === 'dropped' && order.payment) {
    const p = order.payment;
    const waitedMs = order.payRequestedAt ? now - new Date(order.payRequestedAt).getTime() : 0;
    if (!order.payRequestedAt) return <div className="note">วางแล้ว ช่อง {order.slot} · รอกด "แจ้งจ่าย" ในหน้ารอบส่ง</div>;
    return (
      <div className="seller-actions">
        {p.status === 'slip_uploaded' && (
          <>
            <div className="banner">
              ลูกค้าส่งสลิปแล้ว <Money satang={p.amountSatang} /> · เช็กแอปธนาคารก่อนกดยืนยัน
            </div>
            <button className="btn btn-ghost" onClick={() => setShowSlip((s) => !s)}>
              {showSlip ? 'ซ่อนสลิป' : 'ดูสลิป'}
            </button>
            {showSlip && <AuthImage path={`/orders/${order.id}/slip`} alt="สลิปโอนเงิน" className="slip-img" />}
            <div className="two">
              <button className="btn btn-outline" disabled={busy} onClick={() => act('payment-not-received', {}, 'แจ้งลูกค้าแล้วว่ายอดยังไม่เข้า')}>
                ยอดยังไม่เข้า
              </button>
              <button className="btn btn-primary" disabled={busy} onClick={() => act('confirm-payment', {}, 'ยืนยันรับเงินแล้ว ออเดอร์สำเร็จ')}>
                ยืนยันรับเงิน
              </button>
            </div>
          </>
        )}
        {p.status !== 'slip_uploaded' && p.status !== 'confirmed' && (
          <>
            <div className="note">{p.status === 'not_received' ? 'แจ้งลูกค้าแล้วว่ายอดยังไม่เข้า รอสลิปใหม่' : `รอลูกค้าโอน ${Math.floor(waitedMs / 60_000)} นาทีแล้ว`}</div>
            <button className="btn btn-outline" disabled={busy} onClick={() => act('confirm-payment', {}, 'ยืนยันรับเงินแล้ว')}>
              เงินเข้าแล้ว (ไม่มีสลิป) ยืนยันเลย
            </button>
            {waitedMs > 2 * 3600_000 && (
              <button className="btn btn-ghost danger" disabled={busy} onClick={() => act('cancel-unpaid', {}, 'ปิดออเดอร์ที่ไม่จ่ายแล้ว')}>
                ลูกค้าไม่จ่าย ปิดออเดอร์นี้
              </button>
            )}
          </>
        )}
      </div>
    );
  }
  return null;
}
