import { ZONE_LABELS, formatBaht, type OrderDto } from '@sunnymart/shared';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, upload } from '../lib/api';
import { useAction, useNow } from '../lib/hooks';
import { dropText } from './OrderBits';
import { AuthImage, PhotoPicker, Sheet, ZoomAuthImage } from './ui';

const FOOD_REJECT = ['ของหมด', 'ร้านยุ่งมาก รับไม่ไหว', 'ไม่ส่งจุดนี้', 'ใกล้ปิดร้านแล้ว'];
const MARKET_REJECT = ['ขายไปแล้ว', 'ของมีปัญหา ขายไม่ได้', 'นัดส่งไม่สะดวก', 'เปลี่ยนใจไม่ขายแล้ว'];
/** Reasons for cancelling after accepting (the buyer has not paid yet). */
const FOOD_CANCEL = ['วัตถุดิบหมดกะทันหัน', 'ทำไม่ทันเวลา', 'ติดธุระด่วน'];
const MARKET_CANCEL = ['ขายไปแล้ว', 'ของมีปัญหา', 'นัดกันไม่ได้'];
const PREP_CHOICES = [10, 20, 30, 45];

/** The seller's one next step on an order (prototype `vOrder` seller side). */
export function SellerOrderActions({ order, onChange, market = false }: { order: OrderDto; onChange: (o: OrderDto) => void; compact?: boolean; market?: boolean }) {
  const { busy, run } = useAction();
  const [params] = useSearchParams();
  // The order card's "ปฏิเสธ" opens this page with ?reject=1: go straight to the reasons.
  const [rejecting, setRejecting] = useState(params.get('reject') === '1' && order.status === 'pending');
  const [cancelling, setCancelling] = useState(false);
  const [prep, setPrep] = useState(20);
  const [handover, setHandover] = useState<'meet' | 'drop'>(order.listing ? 'meet' : 'drop');
  const [meetPlace, setMeetPlace] = useState(order.zone === 'door' ? 'ล็อบบี้' : `ล็อบบี้ ตึก ${order.zone}`);
  const [meetAt, setMeetAt] = useState('');
  const [slot, setSlot] = useState(order.slot ?? '');
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [method, setMethod] = useState<'promptpay' | 'bank_transfer' | 'external'>('promptpay');
  const [payment, setPayment] = useState({ promptpayId: '', bankName: '', bankAccountName: '', bankAccountNumber: '', instructions: '' });
  useEffect(() => {
    if (order.listing) void api<typeof payment & { promptpayId: string | null }>('/me/payment-settings').then((saved) => {
      setPayment({ promptpayId: saved.promptpayId ?? '', bankName: saved.bankName ?? '', bankAccountName: saved.bankAccountName ?? '', bankAccountNumber: saved.bankAccountNumber ?? '', instructions: '' });
      if (!saved.promptpayId && saved.bankAccountNumber) setMethod('bank_transfer');
    }).catch(() => undefined);
  }, [order.listing]);
  const now = useNow(1000);
  const act = (path: string, body?: object, ok?: string) => run(async () => onChange(await api<OrderDto>(`/orders/${order.id}/${path}`, { body: body ?? {} })), ok).catch(() => undefined);

  const rejectReasons = order.listing ? MARKET_REJECT : FOOD_REJECT;
  if (order.status === 'pending') {
    // Market items have no prep time; food asks how long it will take so the buyer knows.
    return (
      <>
        {!order.listing && !order.round && (
          <>
            <label>จะทำเสร็จในกี่นาที</label>
            <div className="seg-row" role="radiogroup" aria-label="เวลาทำ">
              {PREP_CHOICES.map((m) => (
                <button key={m} type="button" role="radio" aria-checked={prep === m} className={prep === m ? 'on' : ''} onClick={() => setPrep(m)}>
                  {m} นาที
                </button>
              ))}
            </div>
          </>
        )}
        <button className="btn y" disabled={busy} onClick={() => act('accept', { prepMinutes: order.listing ? 20 : prep }, order.listing ? 'รับออเดอร์แล้ว นัดส่งมอบได้เลย' : `รับแล้ว ทำให้เสร็จใน ${prep} นาที`)}>
          {order.listing ? 'รับออเดอร์' : `รับออเดอร์ · เสร็จใน ${prep} นาที`}
        </button>
        <p className="meta" style={{ textAlign: 'center' }}>
          {order.listing ? 'กดรับแล้วสต็อกจะถูกกันไว้ให้ลูกค้าคนนี้ ทักแชทนัดส่งมอบได้เลย' : 'กดรับแล้วออเดอร์ย้ายไปช่อง “กำลังทำ” ทันที'}
        </p>
        <div style={{ height: 8 }} />
        <button className="btn g" disabled={busy} onClick={() => setRejecting(true)}>
          {order.listing ? 'ปฏิเสธ (ขายไปแล้ว / ไม่สะดวก)' : 'ปฏิเสธ (ของหมด / ไม่สะดวก)'}
        </button>
        <Sheet open={rejecting} onClose={() => setRejecting(false)} title="ปฏิเสธเพราะอะไร">
          {rejectReasons.map((r) => (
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
    const meet = !!order.listing && handover === 'meet';
    const ready = meet ? !!meetPlace.trim() : !!photo && (order.zone === 'door' || !!slot.trim());
    const cancelReasons = order.listing ? MARKET_CANCEL : FOOD_CANCEL;
    const send = () => {
      const fields: Record<string, string> = meet
        ? { handover: 'meet', meetPlace: meetPlace.trim(), meetAt: meetAt.trim() }
        : { slot: slot.trim() || 'ล็อบบี้' };
      if (order.listing) Object.assign(fields, { method, ...payment });
      const ok = meet ? 'ส่งนัดให้ผู้ซื้อแล้ว' : isRound ? 'วางแล้ว' : 'วางของแล้ว แจ้งลูกค้าจ่ายเงินแล้ว';
      return run(async () => onChange(await upload<OrderDto>(`/orders/${order.id}/drop`, meet ? null : photo!.blob, fields)), ok).catch(() => undefined);
    };
    return (
      <>
      <div className="box">
        <b>{order.listing ? 'ส่งมอบของ' : 'แจ้งจุดวางของ'}</b>
        <div className="meta">ลูกค้าขอรับที่ {ZONE_LABELS[order.zone]}</div>
        {order.listing && (
          <>
            <label>จะส่งของยังไง</label>
            <div className="seg-row two" role="radiogroup" aria-label="วิธีส่งมอบ">
              <button type="button" role="radio" aria-checked={handover === 'meet'} className={handover === 'meet' ? 'on' : ''} onClick={() => setHandover('meet')}>
                🤝 นัดเจอส่งเอง
              </button>
              <button type="button" role="radio" aria-checked={handover === 'drop'} className={handover === 'drop' ? 'on' : ''} onClick={() => setHandover('drop')}>
                📦 วางไว้ที่ช่องรับของ
              </button>
            </div>
          </>
        )}
        {meet ? (
          <>
            <label htmlFor={`meet-${order.id}`}>นัดที่ไหน</label>
            <input id={`meet-${order.id}`} maxLength={60} placeholder="เช่น ล็อบบี้ ตึก A" value={meetPlace} onChange={(e) => setMeetPlace(e.target.value)} />
            <label htmlFor={`meetat-${order.id}`}>วันและเวลา</label>
            <input id={`meetat-${order.id}`} maxLength={40} placeholder="เช่น วันนี้ 18:00" value={meetAt} onChange={(e) => setMeetAt(e.target.value)} />
          </>
        ) : (
          <>
            {order.readyBy && !isRound && !order.listing && <div className={`due ${late ? 'late' : ''}`}>{late ? 'เลยเวลาที่บอกลูกค้าแล้ว' : `ควรวางของภายใน ${Math.ceil((new Date(order.readyBy).getTime() - now) / 60_000)} นาที`}</div>}
            {order.zone !== 'door' && (
              <>
                <label htmlFor={`slot-${order.id}`}>ช่องที่</label>
                <input id={`slot-${order.id}`} inputMode="numeric" maxLength={20} placeholder="เช่น 12" value={slot} onChange={(e) => setSlot(e.target.value)} />
              </>
            )}
            <label>รูปถ่ายของที่วาง</label>
            <PhotoPicker value={photo?.url ?? null} onChange={(blob, url) => setPhoto({ blob, url })} capture />
          </>
        )}
        {order.listing && <>
          <label htmlFor={`payment-${order.id}`}>แจ้งวิธีรับเงิน</label>
          <select id={`payment-${order.id}`} value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
            <option value="promptpay">พร้อมเพย์</option>
            <option value="bank_transfer">บัญชีธนาคาร</option>
            <option value="external">นัดโอนกันเองนอกรอบ</option>
          </select>
          {method === 'promptpay' && <input inputMode="numeric" placeholder="เบอร์หรือเลขพร้อมเพย์" value={payment.promptpayId} onChange={(e) => setPayment({ ...payment, promptpayId: e.target.value })} />}
          {method === 'bank_transfer' && <>
            <input placeholder="ธนาคาร" value={payment.bankName} onChange={(e) => setPayment({ ...payment, bankName: e.target.value })} />
            <input placeholder="ชื่อบัญชี" value={payment.bankAccountName} onChange={(e) => setPayment({ ...payment, bankAccountName: e.target.value })} />
            <input inputMode="numeric" placeholder="เลขที่บัญชี" value={payment.bankAccountNumber} onChange={(e) => setPayment({ ...payment, bankAccountNumber: e.target.value })} />
          </>}
          {method === 'external' && <input placeholder="รายละเอียดนัดโอน (ถ้ามี)" value={payment.instructions} onChange={(e) => setPayment({ ...payment, instructions: e.target.value })} />}
          <small className="meta">ข้อมูลที่กรอกจะบันทึกไว้ใน “ฉัน” เพื่อใช้ครั้งต่อไป</small>
        </>}
        <div style={{ height: 10 }} />
        <button className="btn y" disabled={busy || !ready} onClick={send}>
          {meet
            ? ready ? 'ส่งนัดให้ผู้ซื้อ' : 'บอกจุดนัดก่อน'
            : !ready ? (order.zone === 'door' ? 'ถ่ายรูปของก่อน' : 'ถ่ายรูปและใส่เลขช่องก่อน') : isRound ? 'วางของแล้ว' : 'วางของแล้ว แจ้งลูกค้าจ่ายเงิน'}
        </button>
      </div>
      {/* Plans change: the seller can still cancel before handing over (no money has moved yet). */}
      <button className="btn g" style={{ color: 'var(--acc)' }} disabled={busy} onClick={() => setCancelling(true)}>
        ยกเลิกออเดอร์นี้
      </button>
      <Sheet open={cancelling} onClose={() => setCancelling(false)} title="ยกเลิกเพราะอะไร">
        <p className="meta" style={{ marginTop: 0 }}>{order.buyer.nickname} จะได้รับแจ้งพร้อมเหตุผล ยังไม่มีการเก็บเงิน</p>
        {cancelReasons.map((r) => (
          <button key={r} className="btn g" style={{ marginTop: 8 }} disabled={busy} onClick={() => act('reject', { reason: r }, 'ยกเลิกออเดอร์แล้ว').then(() => setCancelling(false))}>
            {r}
          </button>
        ))}
      </Sheet>
      </>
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
              <ZoomAuthImage path={`/orders/${order.id}/slip`} alt="สลิปโอนเงิน" />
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
              <b>{order.meet ? dropText(order) : `วางของไว้ที่ ${dropText(order)}`}</b>
              {!market && order.deliveryPhotoUrl && (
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
  if (order.status === 'completed') return market ? null : <p className="ok">ออเดอร์สำเร็จ ได้รับเงินแล้ว</p>;
  return null;
}
