import type { OrderDto } from '@sunnymart/shared';
import { StepIcon } from './icons';

/** 0..4 = current step, 5 = all done. */
export function stepIndex(o: OrderDto) {
  if (o.status === 'completed') return 5;
  if (o.payment?.status === 'slip_uploaded' || o.payment?.status === 'confirmed') return 3;
  if (o.status === 'dropped') return o.payRequestedAt ? 3 : 2;
  if (o.status === 'accepted') return 1;
  return 0;
}

/** Five-step tracker with icons (prototype `stepper`). */
export function Stepper({ o }: { o: OrderDto }) {
  const k = stepIndex(o);
  const round = !!o.round;
  const lab = round
    ? ['สั่งแล้ว', 'จองรอบ', 'ร้านส่งของ', 'จ่ายเงิน', 'สำเร็จ']
    : o.listing
      ? ['สั่งแล้ว', 'ผู้ขายรับ', 'ส่งมอบ', 'จ่ายเงิน', 'สำเร็จ']
      : ['สั่งแล้ว', 'ร้านรับ', 'วางของ', 'จ่ายเงิน', 'สำเร็จ'];
  if (o.totalSatang <= 0) lab[3] = 'ฟรี'; // nothing to pay
  const ic = ['bag', 'chef', round ? 'scoot' : 'box', 'qr', 'ok'] as const;
  return (
    <div className="stp" role="list" aria-label="สถานะออเดอร์">
      {lab.map((t, i) => (
        <span key={t} style={{ display: 'contents' }}>
          <div className={`nd ${i < k ? 'done' : i === k ? 'cur' : ''}`} role="listitem" aria-current={i === k ? 'step' : undefined}>
            <span className="ic">
              <StepIcon k={ic[i]!} />
            </span>
            <span className="lb">{t}</span>
          </div>
          {i < lab.length - 1 && <span className={`sg ${i + 1 < k ? 'done' : i + 1 === k ? 'run' : ''}`} aria-hidden="true" />}
        </span>
      ))}
    </div>
  );
}

export const dropText = (o: OrderDto) =>
  o.meet ? `นัดรับที่ ${o.meet.place}${o.meet.at ? ` · ${o.meet.at}` : ''}` : o.zone === 'door' ? 'นัดรับที่ล็อบบี้' : `ตึก ${o.zone}${o.slot ? ` ช่อง ${o.slot}` : ''}`;
