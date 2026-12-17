import { formatBaht, formatThaiTime, type OrderDto } from '@sunnymart/shared';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { dropText } from '../components/OrderBits';
import { SellerOrderActions } from '../components/SellerOrderActions';
import { AuthImage, Img, Sheet, TopBar, orderHeadline } from '../components/ui';
import { BuyerActions, ReportButton } from './Order';

type Tone = 'ok' | 'wait' | 'end';

const PAY_METHOD: Record<string, string> = { promptpay: 'PromptPay', bank_transfer: 'โอนบัญชีธนาคาร', external: 'นัดโอนกันเอง' };
const shortDate = (iso: string) => new Date(iso).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', timeZone: 'Asia/Bangkok' });

/** Status banner of a market order, in the buyer's or the seller's words. */
function head(o: OrderDto, seller: boolean): [Tone, string, string] {
  const p = o.payment;
  if (o.status === 'cancelled' || o.status === 'rejected') return ['end', orderHeadline(o).text, o.cancelReason ? `เหตุผล: ${o.cancelReason}` : 'ไม่มีการเก็บเงิน'];
  if (o.status === 'completed')
    return seller
      ? ['ok', 'ขายสำเร็จ', p?.confirmedAt ? `ได้รับเงินแล้ว ${formatThaiTime(p.confirmedAt)} · ส่งมอบแล้ว` : 'ได้รับเงินแล้ว · ส่งมอบแล้ว']
      : ['ok', 'ได้รับของแล้ว', 'ซื้อสำเร็จ · ขอบคุณที่อุดหนุนเพื่อนบ้าน'];
  if (seller) {
    if (p?.status === 'slip_uploaded') return ['wait', 'ผู้ซื้อส่งสลิปแล้ว', 'เช็กยอดในแอปธนาคาร แล้วกดยืนยันด้านล่าง'];
    if (o.status === 'dropped') return ['wait', o.meet ? 'นัดส่งแล้ว รอเจอผู้ซื้อ' : o.payRequestedAt ? 'วางของแล้ว รอผู้ซื้อจ่ายเงิน' : 'วางของแล้ว', dropText(o)];
    if (o.status === 'accepted') return ['wait', 'รับออเดอร์แล้ว', 'เลือกนัดเจอส่งเอง หรือวางไว้ที่ช่องรับของ แล้วแจ้งด้านล่าง'];
    return ['wait', 'ออเดอร์ใหม่', `${o.buyer.nickname} รอคุณกดรับออเดอร์`];
  }
  if (p?.status === 'slip_uploaded') return ['wait', 'รอผู้ขายยืนยันรับเงิน', 'ส่งสลิปแล้ว'];
  if (p?.status === 'not_received') return ['wait', 'ผู้ขายแจ้งว่ายอดยังไม่เข้า', 'ตรวจสอบแล้วแนบสลิปอีกครั้ง หรือทักแชทผู้ขาย'];
  if (o.payRequestedAt && p?.status !== 'confirmed')
    return ['wait', o.meet ? '🤝 ผู้ขายนัดส่งของแล้ว' : o.status === 'dropped' ? 'ของวางแล้ว ไปรับและจ่ายเงินได้เลย' : 'จ่ายเงินได้เลย', o.meet ? `${dropText(o)} · จ่ายตอนรับของได้เลย` : o.status === 'dropped' ? dropText(o) : 'ผู้ขายขอให้จ่ายก่อนส่งของ'];
  if (o.status === 'dropped') return ['wait', 'ผู้ขายวางของแล้ว', `${dropText(o)} · รอผู้ขายแจ้งให้จ่ายเงิน`];
  if (o.status === 'accepted') return ['wait', 'ผู้ขายรับออเดอร์แล้ว', 'รอผู้ขายนัดเวลาส่งของ ทักแชทคุยกันได้เลย'];
  return ['wait', 'รอผู้ขายยืนยัน', 'ยังไม่ต้องจ่ายเงิน ยกเลิกได้จนกว่าผู้ขายจะกดรับ'];
}

/** Five steps with the time each happened; the first step not yet done is the current one. */
function Timeline({ o, seller }: { o: OrderDto; seller: boolean }) {
  const steps: [string, string | null | undefined][] = [
    ['สั่งซื้อ', o.placedAt],
    [seller ? 'รับออเดอร์' : 'ผู้ขายรับ', o.acceptedAt],
    ['วางของ', o.droppedAt],
    [seller ? 'รับเงิน' : 'จ่ายเงิน', o.payment?.confirmedAt],
    ['สำเร็จ', o.completedAt],
  ];
  const cur = steps.findIndex(([, at]) => !at);
  return (
    <ol className="mo-tl" aria-label="ขั้นตอนออเดอร์">
      {steps.map(([label, at], i) => (
        <li key={label} className={at ? 'done' : i === cur ? 'cur' : ''} aria-current={i === cur ? 'step' : undefined}>
          <i aria-hidden="true">{at ? '✓' : i + 1}</i>
          <b>{label}</b>
          <small>{at ? formatThaiTime(at) : '–'}</small>
        </li>
      ))}
    </ol>
  );
}

function PayPill({ o, seller }: { o: OrderDto; seller: boolean }) {
  const p = o.payment;
  if (!p) return null;
  if (p.status === 'confirmed') return <span className="mo-pill ok">✓ {seller ? 'ได้รับเงินแล้ว' : 'ผู้ขายยืนยันรับเงิน'}</span>;
  if (p.status === 'slip_uploaded') return <span className="mo-pill">{seller ? 'รอคุณยืนยัน' : 'ส่งสลิปแล้ว รอยืนยัน'}</span>;
  if (p.status === 'not_received') return <span className="mo-pill bad">ยอดยังไม่เข้า</span>;
  return <span className="mo-pill">{o.payRequestedAt ? 'รอจ่ายเงิน' : 'ยังไม่ต้องจ่าย'}</span>;
}

/** Order page for a ซื้อขาย (listing) order: one card per topic, in the market's own words. */
export function MarketOrderView({ o, onChange }: { o: OrderDto; onChange: (o: OrderDto) => void }) {
  const seller = o.viewerRole === 'seller';
  const admin = o.viewerRole === 'admin';
  const ended = o.status === 'cancelled' || o.status === 'rejected';
  const [tone, h1, h2] = head(o, seller);
  const [zoom, setZoom] = useState(false);
  const [slip, setSlip] = useState(false);
  const listing = o.listing!;
  const qty = o.items.reduce((n, i) => n + i.qty, 0);
  const other = seller ? { name: o.buyer.nickname, sub: `ผู้ซื้อ · ห้อง ${o.buyer.room}` } : { name: o.seller.nickname, sub: 'ผู้ขาย · ลูกบ้านคอนโดนี้' };
  const p = o.payment;

  return (
    <>
      <TopBar title={`คำสั่งซื้อ #${o.number}`} right={<span className="mo-date">{shortDate(o.placedAt)} {formatThaiTime(o.placedAt)}</span>} />
      <div className="pad mo">
        <div className={`mo-hero ${tone}`} role="status">
          <span className="mo-hero-ic" aria-hidden="true">{tone === 'ok' ? '✓' : tone === 'end' ? '×' : '⏳'}</span>
          <div>
            <b>{h1}</b>
            <span>{h2}</span>
          </div>
        </div>

        {!ended && (
          <div className="mo-card">
            <Timeline o={o} seller={seller} />
          </div>
        )}

        {seller && (
          <div className="mo-card">
            <p className="mo-t">ผู้ซื้อ</p>
            <Who o={o} name={other.name} sub={other.sub} admin={admin} />
          </div>
        )}

        <div className="mo-card">
          <p className="mo-t">สินค้า</p>
          <Link className="mo-item" to={`/market/item/${listing.id}`} state={{ from: `/order/${o.id}` }}>
            <Img src={listing.photoUrl} alt="" className="mo-ph" />
            <span className="mo-item-t">
              <b>{listing.title}</b>
              <small>
                {listing.kind === 'preorder' ? 'พรีออเดอร์' : 'พร้อมส่ง'} · {qty} ชิ้น
              </small>
            </span>
            <span className="mo-price">{formatBaht(o.subtotalSatang)}</span>
          </Link>
          {o.note && <p className="mo-note">โน้ตจากผู้ซื้อ: {o.note}</p>}
          <div className="mo-kv tot">
            <span>{seller ? 'ยอดขาย' : 'ยอดชำระ'}</span>
            <span>{formatBaht(o.totalSatang)}</span>
          </div>
          {seller && o.gpSatang > 0 && (
            <>
              <div className="mo-kv">
                <span className="m">ค่า GP ตลาดลูกบ้าน</span>
                <span className="m">−{formatBaht(o.gpSatang)}</span>
              </div>
              <div className="mo-kv">
                <b>คุณได้รับ</b>
                <b className="net">{formatBaht(o.totalSatang - o.gpSatang)}</b>
              </div>
            </>
          )}
          {p && (
            <div className="mo-kv">
              <span className="m">ชำระผ่าน {PAY_METHOD[p.method] ?? p.method}</span>
              {seller && p.hasSlip && p.status !== 'slip_uploaded' ? (
                <button type="button" className="mo-pill ok" onClick={() => setSlip(true)}>
                  ดูสลิป
                </button>
              ) : (
                <PayPill o={o} seller={seller} />
              )}
            </div>
          )}
        </div>

        {!seller && (
          <div className="mo-card">
            <p className="mo-t">ผู้ขาย</p>
            <Who o={o} name={other.name} sub={other.sub} admin={admin} />
          </div>
        )}

        <div className="mo-card">
          <p className="mo-t">{seller ? 'จุดส่งมอบ' : 'จุดรับของ'}</p>
          <div className="mo-pick">
            {o.deliveryPhotoUrl ? (
              <button type="button" className="mo-shot" aria-label="ดูรูปจุดวางของ" onClick={() => setZoom(true)}>
                <AuthImage path={o.deliveryPhotoUrl} alt="" />
                <span aria-hidden="true">⤢</span>
              </button>
            ) : (
              <span className="mo-shot empty" aria-hidden="true">📍</span>
            )}
            <span>
              <b>{dropText(o)}</b>
              <small>
                {o.deliveryPhotoUrl
                  ? `${seller ? 'รูปที่คุณถ่ายตอนวางของ' : 'รูปจุดวางของจากผู้ขาย'}${o.droppedAt ? ` · ${formatThaiTime(o.droppedAt)}` : ''} · แตะเพื่อดูรูปใหญ่`
                  : o.meet ? 'นัดเจอส่งของกันเอง' : 'ยังไม่ได้วางของ'}
              </small>
            </span>
          </div>
        </div>

        {seller ? <SellerOrderActions order={o} onChange={onChange} market /> : !admin && <BuyerActions o={o} onChange={onChange} market />}

        {o.review && (
          <div className="mo-card">
            <p className="mo-t">รีวิวจากผู้ซื้อ</p>
            <span className="stars">{'★'.repeat(o.review.rating)}</span>
            {o.review.text && <div>{o.review.text}</div>}
          </div>
        )}

        {o.status === 'completed' && !admin && (
          <div className="mo-btns">
            <Link className="btn g" to={`/market/item/${listing.id}`} state={{ from: `/order/${o.id}` }}>
              ดูประกาศ
            </Link>
            {seller ? (
              <Link className="btn y" to="/sell/new">
                ลงขายชิ้นใหม่
              </Link>
            ) : (
              <Link className="btn y" to="/market">
                เลือกซื้อของอื่น
              </Link>
            )}
          </div>
        )}
        {!admin && !(o.viewerRole === 'buyer' && o.status === 'pending') && <ReportButton o={o} link />}
      </div>

      {zoom && o.deliveryPhotoUrl && (
        <div className="mo-zoom" role="dialog" aria-label="รูปจุดวางของ" onClick={() => setZoom(false)}>
          <AuthImage path={o.deliveryPhotoUrl} alt="รูปจุดวางของ" />
          <button type="button" aria-label="ปิด">×</button>
        </div>
      )}
      <Sheet open={slip} onClose={() => setSlip(false)} title={`สลิปจาก ${o.buyer.nickname}`}>
        {slip && (
          <div className="mo-slip">
            <AuthImage path={`/orders/${o.id}/slip`} alt="สลิปโอนเงิน" />
          </div>
        )}
      </Sheet>
    </>
  );
}

function Who({ o, name, sub, admin }: { o: OrderDto; name: string; sub: string; admin: boolean }) {
  return (
    <div className="mo-who">
      <span className="mo-av" aria-hidden="true">{name.slice(0, 1)}</span>
      <span className="mo-who-t">
        <b>{name}</b>
        <small>{sub}</small>
      </span>
      {!admin && (
        <Link className="mo-chat" to={`/order/${o.id}/chat`} aria-label={`แชทกับ ${name}`}>
          💬 แชท
        </Link>
      )}
    </div>
  );
}
