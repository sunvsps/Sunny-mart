import { REPORT_REASONS, ZONE_LABELS, formatBaht, formatThaiTime, type OrderDto } from '@sunnymart/shared';
import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Stepper, dropText } from '../components/OrderBits';
import { SellerOrderActions } from '../components/SellerOrderActions';
import { dayLabel } from '../components/cards';
import { IconChat } from '../components/icons';
import { AuthImage, ErrorBox, Loading, QrCode, Sheet, StatusPill, TopBar, copyText, orderHeadline, saveQrImage } from '../components/ui';
import { api, upload } from '../lib/api';
import { compressImage } from '../lib/image';
import { confirmDialog, toast, useAction, useApi } from '../lib/hooks';
import { MarketOrderView } from './MarketOrder';

/** Food orders come from a ร้าน; market orders come from a neighbour, the ผู้ขาย. */
const sellerWord = (o: OrderDto) => (o.listing ? 'ผู้ขาย' : 'ร้าน');

function buyerHead(o: OrderDto): [string, string] {
  const who = sellerWord(o);
  if (o.status === 'cancelled' || o.status === 'rejected') return [orderHeadline(o).text, o.cancelReason ? `เหตุผล: ${o.cancelReason} · ไม่มีการเก็บเงิน` : 'ไม่มีการเก็บเงิน'];
  if (o.status === 'completed') return ['ออเดอร์สำเร็จ', 'ขอบคุณที่อุดหนุนเพื่อนบ้าน'];
  if (o.payment?.status === 'slip_uploaded') return [`รอ${who}ยืนยันรับเงิน`, 'ส่งสลิปแล้ว ไม่ต้องทำอะไรเพิ่ม'];
  if (o.payment?.status === 'not_received') return [`${who}แจ้งว่ายอดยังไม่เข้า`, `ตรวจสอบแล้วแนบสลิปอีกครั้ง หรือทักแชท${who}`];
  if (o.payRequestedAt && o.payment?.status !== 'confirmed')
    return o.status === 'dropped' ? ['ของมาถึงแล้ว ไปรับและจ่ายเงินได้เลย', dropText(o)] : ['จ่ายเงินได้เลย', `${who}เก็บเงินก่อนทำ`];
  if (o.status === 'dropped') return [`${who}วางของแล้ว`, `${dropText(o)} · รอ${who}แจ้งให้จ่ายเงิน`];
  // A free order (฿0) is never asked to pay; say so instead of "pay after you get it".
  if (o.totalSatang <= 0 && (o.status === 'accepted' || o.status === 'pending'))
    return [o.status === 'pending' ? `รอ${who}ยืนยันออเดอร์` : o.listing ? 'ผู้ขายรับออเดอร์แล้ว' : 'ร้านกำลังเตรียมของ', 'รายการนี้ฟรี ไม่ต้องจ่ายเงิน'];
  if (o.status === 'accepted')
    return o.round
      ? ['จองรอบส่งแล้ว', `ส่ง${dayLabel(o.round.deliverAt)} ${formatThaiTime(o.round.deliverAt)} ที่${ZONE_LABELS[o.zone]} · จ่ายเงินหลังได้ของ`]
      : o.listing
        ? ['ผู้ขายรับออเดอร์แล้ว', `กำลังเตรียมส่งมอบที่${ZONE_LABELS[o.zone]} · จ่ายเงินหลังได้ของ`]
        : ['ร้านกำลังเตรียมของ', o.readyBy ? `วางของประมาณ ${formatThaiTime(o.readyBy)}` : 'ร้านรับออเดอร์แล้ว'];
  return [`รอ${who}ยืนยันออเดอร์`, `ยังไม่ต้องจ่ายเงิน รอ${who}ตรวจสอบและกดรับออเดอร์`];
}

function sellerHead(o: OrderDto) {
  if (o.status === 'completed') return 'ออเดอร์สำเร็จ ได้รับเงินแล้ว';
  if (o.payment?.status === 'slip_uploaded') return 'ลูกค้าส่งสลิปแล้ว รอคุณยืนยัน';
  if (o.status === 'dropped') return o.payRequestedAt ? 'วางของแล้ว รอลูกค้าจ่ายเงิน' : 'วางของแล้ว รอแจ้งจ่ายในหน้ารอบส่ง';
  if (o.status === 'accepted') return o.round ? 'จองรอบแล้ว รอส่งตามรอบ' : 'กำลังเตรียมของ';
  return 'ออเดอร์ใหม่ รอคุณกดรับ';
}

export function OrderPage() {
  const { id } = useParams();
  const { data: o, error, reload, setData } = useApi<OrderDto>(`/orders/${id}`, { pollMs: 10_000 });
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!o) return <Loading />;
  if (o.listing && !o.shop) return <MarketOrderView o={o} onChange={setData} />;
  const seller = o.viewerRole === 'seller';
  const ended = o.status === 'cancelled' || o.status === 'rejected';
  const other = { name: seller ? o.buyer.nickname : o.seller.nickname };
  const [h1, h2] = buyerHead(o);

  return (
    <>
      <TopBar title={`ออเดอร์ #${o.number}`} />
      <div className="pad order-page">
        <StatusPill order={o} /> <span className="meta">สั่งเมื่อ {formatThaiTime(o.placedAt)}</span>
        {!seller ? (
          <>
            <div className={`hero2 ${orderHeadline(o).tone}`}>
              <b>{h1}</b>
              <div>{h2}</div>
            </div>
            {/* Paying is the one thing to do now: it goes first, not under the receipt. */}
            {mustPayNow(o) && <PayBox o={o} onChange={setData} />}
            {!ended && (
              <div className="box stpbox">
                <Stepper o={o} />
              </div>
            )}
            {o.status === 'completed' && !o.review && o.viewerRole === 'buyer' && <ReviewBox o={o} onChange={setData} />}
          </>
        ) : (
          !ended && (
            <div className="box stpbox">
              <div className="stnow">{sellerHead(o)}</div>
              <Stepper o={o} />
            </div>
          )
        )}
        {seller && ended && (
          <div className="hero2" style={{ background: 'var(--mut)' }}>
            <b>{orderHeadline(o).text}</b>
            <div>{o.cancelReason ?? ''}</div>
          </div>
        )}

        <div className="who2">
          <span className="av">{other.name.slice(0, 1)}</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <b>{other.name}</b>
            <div className="meta">
              {seller ? `ลูกค้า · ห้อง ${o.buyer.room}` : sellerWord(o)}
            </div>
          </div>
          {o.viewerRole !== 'admin' && (
            <Link className="cic" to={`/order/${o.id}/chat`} aria-label={`แชทกับ ${other.name}`}>
              <IconChat />
            </Link>
          )}
        </div>

        <Link className="oc" to={o.shop ? `/shop/${o.shop.id}` : `/market/item/${o.listing?.id}`} style={{ marginTop: 10 }}>
          <div style={{ flex: 1 }}>
            <b>{o.shop?.name ?? o.listing?.title}</b>
            <div className="meta">
              {o.items.map((i) => `${i.name} × ${i.qty}`).join(', ')} · {o.zone === 'door' ? 'นัดรับที่ล็อบบี้' : `รับที่จุดวางของ ตึก ${o.zone}`}
              {o.round ? ` · ${o.round.name} ส่ง ${formatThaiTime(o.round.deliverAt)}` : ''}
            </div>
          </div>
        </Link>

        <div className="box">
          {o.items.map((i, idx) => (
            <div className="kv" key={idx}>
              <span>
                {i.qty}× {i.name}
                {i.options.length > 0 && (
                  <>
                    <br />
                    <span className="meta">{i.options.map((x) => x.name).join(', ')}</span>
                  </>
                )}
                {i.note && (
                  <>
                    <br />
                    <span className="meta">โน้ต: {i.note}</span>
                  </>
                )}
              </span>
              <span>{formatBaht(i.unitPriceSatang * i.qty)}</span>
            </div>
          ))}
        </div>
        {o.note && <p className="meta">โน้ต: {o.note}</p>}

        <div className="box">
          <div className="kv">
            <span>ยอดชำระ</span>
            <b>{formatBaht(o.totalSatang)}</b>
          </div>
          {seller && o.gpSatang > 0 && (
            <>
              <div className="kv">
                <span>ค่า GP ตลาดลูกบ้าน</span>
                <span>−{formatBaht(o.gpSatang)}</span>
              </div>
              <div className="kv t">
                <span>ร้านได้รับ</span>
                <span>{formatBaht(o.totalSatang - o.gpSatang)}</span>
              </div>
            </>
          )}
        </div>

        {seller ? <SellerOrderActions order={o} onChange={setData} /> : <BuyerActions o={o} onChange={setData} payShown />}

        {o.review && (
          <div className="box">
            <b>รีวิว</b> <span className="stars">{'★'.repeat(o.review.rating)}</span>
            {o.review.text && <div>{o.review.text}</div>}
            {o.review.reply && (
              <div className="reply">
                <b>ร้านตอบกลับ:</b> {o.review.reply}
              </div>
            )}
          </div>
        )}
        {o.viewerRole !== 'admin' && !(o.viewerRole === 'buyer' && o.status === 'pending') && <ReportButton o={o} />}
      </div>
    </>
  );
}

/** `market` leaves out what the market order page already shows: the drop photo and the done line. */
export function BuyerActions({ o, onChange, market = false, payShown = false }: { o: OrderDto; onChange: (o: OrderDto) => void; market?: boolean; payShown?: boolean }) {
  const { busy, run } = useAction();
  const cancel = async () => {
    if (!(await confirmDialog({ title: 'ยกเลิกออเดอร์นี้?', message: 'ยกเลิกแล้วต้องสั่งใหม่', confirmText: 'ยกเลิกออเดอร์', cancelText: 'ไม่ยกเลิก', danger: true }))) return;
    void run(async () => onChange(await api<OrderDto>(`/orders/${o.id}/cancel`, { body: {} })), 'ยกเลิกออเดอร์แล้ว').catch(() => undefined);
  };
  const ended = o.status === 'cancelled' || o.status === 'rejected';
  const p = o.payment;
  const mustPay = mustPayNow(o);

  return (
    <>
      {o.status === 'pending' && (
        <>
          <div className="box ycan">
            <b>ยกเลิกได้จนกว่า{sellerWord(o)}จะกดรับออเดอร์</b>
            <div className="meta">ส่งออเดอร์แล้ว รอ {o.seller.nickname} กดรับ ยังไม่ต้องจ่ายเงิน</div>
          </div>
          <button className="btn g" disabled={busy} onClick={cancel}>
            ยกเลิกออเดอร์
          </button>
        </>
      )}
      {o.status === 'accepted' && !mustPay && (
        <>
          <p className="meta">
            {o.round ? `ร้านจะส่ง ${formatThaiTime(o.round.deliverAt)} ที่${ZONE_LABELS[o.zone]} แล้วแจ้งให้จ่ายเงินในหน้านี้` : `${o.seller.nickname} รับออเดอร์แล้ว กำลังเตรียมของ · มีอะไรสงสัยทักแชทได้เลย`}
          </p>
          {o.round && (
            <button className="btn g" disabled={busy} onClick={cancel}>
              ยกเลิก (ได้ก่อนปิดรับ)
            </button>
          )}
        </>
      )}
      {!market && o.deliveryPhotoUrl && (
        <div className="box">
          <b>ของวางไว้ที่ {dropText(o)}</b>
          <div className="zph" style={{ marginTop: 8 }}>
            <AuthImage path={o.deliveryPhotoUrl} alt="รูปของที่ร้านวางไว้" />
          </div>
          {o.droppedAt && <div className="meta">วางเมื่อ {formatThaiTime(o.droppedAt)}</div>}
        </div>
      )}
      {mustPay && !payShown && <PayBox o={o} onChange={onChange} />}
      {p?.status === 'slip_uploaded' && !ended && <p className="meta">ส่งสลิปแล้ว รอ {o.seller.nickname} ยืนยันรับเงิน</p>}
      {o.status === 'dropped' && !o.payRequestedAt && <p className="meta">วางของแล้ว รอ{sellerWord(o)}แจ้งให้จ่ายเงิน</p>}
      {market && o.status === 'completed' && !o.review && <ReviewBox o={o} onChange={onChange} />}
      {!market && o.status === 'completed' && <p className="ok">ออเดอร์สำเร็จ {sellerWord(o)}ได้รับเงินแล้ว{o.review ? ' · รีวิวแล้ว' : ''}</p>}
      {o.status === 'completed' && o.shop && (
        <Link className="btn g" style={{ marginTop: 8 }} to={`/shop/${o.shop.id}`}>
          สั่งอีกครั้ง
        </Link>
      )}
    </>
  );
}

/** The buyer has been asked to pay and has not sent a slip that is waiting for a check. */
const mustPayNow = (o: OrderDto) =>
  o.viewerRole === 'buyer' && o.status !== 'cancelled' && o.status !== 'rejected' && !!o.payRequestedAt && !!o.payment && (o.payment.status === 'awaiting_slip' || o.payment.status === 'not_received');

/**
 * Everything needed to pay from the phone in hand: amount, the payee's name and number to copy,
 * the QR with a save button (bank apps scan from a saved image), then the slip with a preview.
 */
function PayBox({ o, onChange }: { o: OrderDto; onChange: (o: OrderDto) => void }) {
  const p = o.payment!;
  const { busy, run } = useAction();
  const file = useRef<HTMLInputElement>(null);
  const [slip, setSlip] = useState<{ blob: Blob; url: string } | null>(null);
  const who = sellerWord(o);
  const send = () =>
    slip && run(async () => onChange(await upload<OrderDto>(`/orders/${o.id}/slip`, slip.blob)), `ส่งสลิปแล้ว รอ${who}ยืนยัน`).then(() => setSlip(null)).catch(() => undefined);
  return (
    <div className="box paybox">
      <div className="kv" style={{ alignItems: 'baseline' }}>
        <b>{o.status === 'dropped' ? 'รับของแล้ว โอนเงินได้เลย' : 'โอนเงินได้เลย'}</b>
        <span className="payamt">{formatBaht(p.amountSatang)}</span>
      </div>
      {p.status === 'not_received' && <p className="warnline">{who}แจ้งว่ายอดยังไม่เข้า ตรวจสอบแล้วแนบสลิปใหม่</p>}
      {p.method === 'promptpay' && (p.promptpayId || p.promptpayName) && (
        <div className="payee">
          <div>
            <div className="meta">พร้อมเพย์ของ{who}</div>
            {p.promptpayId && <b className="payid">{p.promptpayId}</b>}
            {p.promptpayName && <div className="meta">ชื่อบัญชี: {p.promptpayName}</div>}
          </div>
          {p.promptpayId && (
            <button type="button" className="copybtn" onClick={async () => (await copyText(p.promptpayId!)) ? toast('คัดลอกเลขพร้อมเพย์แล้ว') : toast('คัดลอกไม่สำเร็จ', 'error')}>
              คัดลอกเลข
            </button>
          )}
        </div>
      )}
      {p.qrPayload && (
        <div style={{ textAlign: 'center' }}>
          <QrCode payload={p.qrPayload} size={180} />
          <button type="button" className="btn g" onClick={() => void saveQrImage(p.qrPayload!, `จ่าย-${o.shop?.name ?? o.seller.nickname}-${p.amountSatang / 100}บาท`).then(() => toast('บันทึก QR แล้ว เปิดแอปธนาคารแล้วเลือกสแกนจากรูปได้เลย'))}>
            ⬇ บันทึก QR ลงเครื่อง
          </button>
          <p className="meta howto">จ่ายจากมือถือเครื่องนี้: บันทึก QR ▸ เปิดแอปธนาคาร ▸ สแกน ▸ เลือกรูปจากอัลบั้ม</p>
        </div>
      )}
      {p.instructions && p.method !== 'promptpay' && <p className="note" style={{ whiteSpace: 'pre-line' }}>{p.instructions}</p>}
      <p className="meta" style={{ textAlign: 'center' }}>โอนให้{who}โดยตรง แอปไม่เก็บเงิน</p>
      {p.method !== 'external' && (
        slip ? (
          <div className="slipprev">
            <img src={slip.url} alt="สลิปที่เลือก" />
            <button className="btn y" disabled={busy} onClick={send}>{busy ? 'กำลังส่งสลิป…' : 'ส่งสลิปนี้'}</button>
            <button className="btn g" disabled={busy} onClick={() => file.current?.click()}>เลือกรูปใหม่</button>
          </div>
        ) : (
          <button className="btn y" disabled={busy} onClick={() => file.current?.click()}>📎 แนบสลิปการโอน</button>
        )
      )}
      <input
        ref={file}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          const blob = await compressImage(f);
          setSlip({ blob, url: URL.createObjectURL(blob) });
        }}
      />
    </div>
  );
}

const REVIEW_TAGS = ['อร่อย', 'ตรงปก', 'ตรงเวลา', 'แพ็คดี', 'คุ้มราคา', 'ร้านคุยง่าย'];
const MARKET_REVIEW_TAGS = ['ตรงปก', 'สภาพตามที่บอก', 'นัดรับง่าย', 'ตรงเวลา', 'คุ้มราคา', 'คุยง่าย'];

function ReviewBox({ o, onChange }: { o: OrderDto; onChange: (o: OrderDto) => void }) {
  const [rating, setRating] = useState(5);
  const [tags, setTags] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [photos, setPhotos] = useState<{ blob: Blob; url: string }[]>([]);
  const { busy, run } = useAction();
  return (
    <div className="box">
      <b>รีวิว {o.shop?.name ?? o.seller.nickname}</b>
      <div className="starpick" role="radiogroup" aria-label="คะแนน">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} role="radio" aria-checked={rating === n} aria-label={`${n} ดาว`} className={n <= rating ? 'on' : ''} onClick={() => setRating(n)}>
            ★
          </button>
        ))}
      </div>
      <div className="meta" style={{ marginTop: 6 }}>
        ชอบอะไรบ้าง
      </div>
      <div className="tags">
        {(o.shop ? REVIEW_TAGS : MARKET_REVIEW_TAGS).map((t) => (
          <button key={t} className={`tg ${tags.includes(t) ? 'on' : ''}`} aria-pressed={tags.includes(t)} disabled={!tags.includes(t) && tags.length >= 5} onClick={() => setTags((x) => (x.includes(t) ? x.filter((y) => y !== t) : x.length >= 5 ? x : [...x, t]))}>
            {t}
          </button>
        ))}
      </div>
      <input placeholder="เล่าเพิ่มได้ (ไม่บังคับ)" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} />
      <label className="review-upload">📷 เพิ่มรูปรีวิว (ไม่เกิน 4 รูป)
        <input type="file" accept="image/*" multiple hidden onChange={async (e) => {
          const picked = [...(e.target.files ?? [])].slice(0, 4 - photos.length);
          const next = await Promise.all(picked.map(async (f) => { const blob = await compressImage(f); return { blob, url: URL.createObjectURL(blob) }; }));
          setPhotos((x) => [...x, ...next]); e.target.value = '';
        }} />
      </label>
      {!!photos.length && <div className="review-photos">{photos.map((p, i) => <img key={p.url} src={p.url} alt={`รูปรีวิว ${i + 1}`} />)}</div>}
      <div style={{ height: 10 }} />
      <button className="btn y" disabled={busy} onClick={() => run(async () => {
        const photoUrls = [];
        for (const p of photos) photoUrls.push((await upload<{ url: string }>('/uploads', p.blob)).url);
        onChange(await api<OrderDto>(`/orders/${o.id}/review`, { body: { rating, tags, text: text || null, photoUrls } }));
      }, 'ขอบคุณสำหรับรีวิว').catch(() => undefined)}>
        ส่งรีวิว
      </button>
      <p className="note">รีวิวจะขึ้นป้าย “ซื้อแล้ว” เพราะมาจากออเดอร์จริง</p>
    </div>
  );
}

export function ReportButton({ o, link = false }: { o: OrderDto; link?: boolean }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<keyof typeof REPORT_REASONS>('not_received');
  const [detail, setDetail] = useState('');
  const { busy, run } = useAction();
  return (
    <>
      {link ? (
        <button type="button" className="mo-report" onClick={() => setOpen(true)}>
          มีปัญหากับออเดอร์นี้? แจ้งแอดมิน
        </button>
      ) : (
        <>
          <div style={{ height: 8 }} />
          <button className="btn g" style={{ fontSize: 15 }} onClick={() => setOpen(true)}>
            {o.viewerRole === 'seller' ? 'มีปัญหากับออเดอร์นี้ แจ้งแอดมิน' : o.listing ? 'ไม่ได้รับของ / ของไม่ตรงปก แจ้งแอดมิน' : 'ไม่เจอของ / ของไม่ครบ แจ้งแอดมิน'}
          </button>
        </>
      )}
      <Sheet open={open} onClose={() => setOpen(false)} title="แจ้งปัญหา">
        {(Object.keys(REPORT_REASONS) as (keyof typeof REPORT_REASONS)[]).map((k) => (
          <label key={k} className="opt">
            <input type="radio" name="reason" checked={reason === k} onChange={() => setReason(k)} />
            <span>{REPORT_REASONS[k]}</span>
          </label>
        ))}
        <label htmlFor="rdetail">เล่าเหตุการณ์</label>
        <textarea id="rdetail" placeholder="แชทจะถูกลบใน 12 ชม. คัดลอกข้อความสำคัญมาไว้ที่นี่" maxLength={1000} value={detail} onChange={(e) => setDetail(e.target.value)} />
        <div style={{ height: 10 }} />
        <button
          className="btn y"
          disabled={busy}
          onClick={() => run(() => api('/reports', { body: { orderId: o.id, reason, detail: detail || null } }), 'ส่งเรื่องถึงแอดมินแล้ว').then(() => setOpen(false)).catch(() => undefined)}
        >
          ส่งเรื่อง
        </button>
      </Sheet>
    </>
  );
}
