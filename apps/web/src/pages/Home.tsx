import { formatBaht, type OrderDto } from '@sunnymart/shared';
import { Link } from 'react-router-dom';
import { IconBag } from '../components/icons';
import { orderHeadline } from '../components/ui';

/** Blue banner for the most urgent order in progress (prototype `activeBanner`). */
export function ActiveBanner({ orders }: { orders: OrderDto[] }) {
  if (!orders.length) return null;
  const rank = (o: OrderDto) => (o.payRequestedAt && o.payment?.status !== 'confirmed' ? 0 : o.status === 'dropped' ? 1 : o.status === 'accepted' ? 2 : 3);
  const sorted = [...orders].sort((a, b) => rank(a) - rank(b));
  const o = sorted[0]!;
  const who = o.listing && !o.shop ? 'ผู้ขาย' : 'ร้าน';
  const msg =
    rank(o) === 0
      ? o.payment?.status === 'slip_uploaded'
        ? `รอ${who}ยืนยันรับเงิน`
        : who === 'ผู้ขาย' ? 'ได้ของแล้ว จ่ายเงินได้เลย' : 'ของวางแล้ว ไปรับและจ่ายเงินได้เลย'
      : o.status === 'accepted'
        ? who === 'ผู้ขาย' ? 'ผู้ขายรับออเดอร์แล้ว' : 'ร้านกำลังเตรียมของ'
        : o.status === 'pending'
          ? `รอ${who}ยืนยัน`
          : orderHeadline(o).text;
  return (
    <Link className="ab" to={`/order/${o.id}`}>
      <IconBag />
      <span>
        <b>{msg}</b>
        <small>
          {o.shop?.name ?? o.listing?.title}
          {o.status === 'dropped' && o.meet ? ` · นัดรับ ${o.meet.place}` : o.status === 'dropped' && o.zone !== 'door' ? ` · ตึก ${o.zone}${o.slot ? ` ช่อง ${o.slot}` : ''}` : ''}
          {sorted.length > 1 ? ` · และอีก ${sorted.length - 1} ออเดอร์` : ''}
        </small>
      </span>
      {/* When money is due, the next step is right on the banner. */}
      {rank(o) === 0 && o.payment && o.payment.status !== 'slip_uploaded' ? (
        <span className="abpay">จ่าย {formatBaht(o.payment.amountSatang)}</span>
      ) : (
        <span className="go">›</span>
      )}
    </Link>
  );
}
