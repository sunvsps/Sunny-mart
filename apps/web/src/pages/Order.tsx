import { REPORT_REASONS, ZONE_LABELS, formatBaht, formatThaiDateTime, formatThaiTime, type ChatMessageDto, type OrderDto } from '@sunnymart/shared';
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { SellerOrderActions } from '../components/SellerOrderActions';
import { AuthImage, ErrorBox, Loading, Money, PAY_STATUS_TH, PhotoPicker, QrCode, Sheet, StatusPill, TopBar, orderHeadline } from '../components/ui';
import { api, upload } from '../lib/api';
import { toast, useAction, useApi } from '../lib/hooks';

const STEPS = ['สั่งแล้ว', 'ร้านรับ', 'วางของ', 'จ่ายเงิน', 'สำเร็จ'];

function stepIndex(o: OrderDto) {
  if (o.status === 'completed') return 4;
  if (o.payment?.status === 'slip_uploaded' || o.payment?.status === 'confirmed') return 3;
  if (o.status === 'dropped') return o.payRequestedAt ? 3 : 2;
  if (o.status === 'accepted') return 1;
  return 0;
}

export function OrderPage() {
  const { id } = useParams();
  const { data: o, error, reload, setData } = useApi<OrderDto>(`/orders/${id}`, { pollMs: 10_000 });
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!o) return <Loading />;
  const seller = o.viewerRole === 'seller';
  const ended = o.status === 'cancelled' || o.status === 'rejected';
  const step = stepIndex(o);

  return (
    <main className="page">
      <TopBar title={`ออเดอร์ #${o.number}`} right={<StatusPill order={o} />} />
      <section className="pad">
        <h2>{seller ? `${o.buyer.nickname} · ห้อง ${o.buyer.room}` : (o.shop?.name ?? o.listing?.title)}</h2>
        {!ended && (
          <ol className="steps" aria-label="ขั้นตอน">
            {STEPS.map((s, i) => (
              <li key={s} className={i < step ? 'done' : i === step ? 'now' : ''}>
                {s}
              </li>
            ))}
          </ol>
        )}
        {ended && <div className="banner banner-bad">{orderHeadline(o).text}{o.cancelReason ? `: ${o.cancelReason}` : ''}</div>}

        {!seller && <BuyerStatus o={o} onChange={setData} />}
        {seller && <SellerOrderActions order={o} onChange={setData} />}
      </section>

      {o.deliveryPhotoUrl && (
        <section className="card-block">
          <b>
            📍 {ZONE_LABELS[o.zone]} · ช่อง {o.slot}
          </b>
          <AuthImage path={o.deliveryPhotoUrl} alt="รูปถุงที่ร้านวางไว้" className="drop-photo" />
          {o.droppedAt && <div className="note">วางเมื่อ {formatThaiTime(o.droppedAt)}</div>}
        </section>
      )}

      <section className="card-block">
        <b>รายการ</b>
        {o.items.map((i, idx) => (
          <div key={idx} className="row-between line">
            <div>
              {i.qty} × {i.name}
              {(i.options.length > 0 || i.note) && <div className="note">{[...i.options.map((x) => x.name), i.note].filter(Boolean).join(', ')}</div>}
            </div>
            <Money satang={i.unitPriceSatang * i.qty} />
          </div>
        ))}
        {o.note && <div className="note">หมายเหตุ: {o.note}</div>}
        <div className="row-between total-row">
          <span>รวม</span>
          <b>
            <Money satang={o.totalSatang} />
          </b>
        </div>
        {seller && o.gpSatang > 0 && <div className="note">GP {formatBaht(o.gpSatang)} · สุทธิ {formatBaht(o.totalSatang - o.gpSatang)}</div>}
        <div className="note">
          สั่งเมื่อ {formatThaiDateTime(o.placedAt)} · ส่งที่ {ZONE_LABELS[o.zone]}
          {o.round && ` · ${o.round.name} ส่ง ${formatThaiTime(o.round.deliverAt)}`}
        </div>
      </section>

      {!seller && o.status === 'completed' && !o.review && <ReviewBox o={o} onChange={setData} />}
      {o.review && (
        <section className="card-block">
          <b>รีวิว</b> <span className="star">{'★'.repeat(o.review.rating)}</span>
          {o.review.text && <div>{o.review.text}</div>}
          {o.review.reply && <div className="reply">ร้านตอบ: {o.review.reply}</div>}
        </section>
      )}

      {o.viewerRole !== 'admin' && <Chat o={o} />}
      <ReportLink o={o} />
    </main>
  );
}

function BuyerStatus({ o, onChange }: { o: OrderDto; onChange: (o: OrderDto) => void }) {
  const { busy, run } = useAction();
  const [slip, setSlip] = useState<{ blob: Blob; url: string } | null>(null);
  const cancel = () => run(async () => onChange(await api<OrderDto>(`/orders/${o.id}/cancel`, { body: {} })), 'ยกเลิกออเดอร์แล้ว').catch(() => undefined);

  if (o.status === 'pending')
    return (
      <div className="status-box">
        <p>⏳ รอร้านยืนยัน ยังไม่ต้องจ่ายเงิน ถ้าร้านไม่รับใน 15 นาที ระบบยกเลิกให้อัตโนมัติ</p>
        <button className="btn btn-outline" disabled={busy} onClick={cancel}>
          ยกเลิกออเดอร์
        </button>
      </div>
    );

  const payBox =
    o.payRequestedAt && o.payment && o.payment.status !== 'confirmed' && o.status !== 'cancelled' && o.status !== 'rejected' ? (
      <div className="pay-box">
        <h3>จ่ายเงินให้ {o.seller.nickname}</h3>
        <div className="pay-amount">
          <Money satang={o.payment.amountSatang} />
        </div>
        <QrCode payload={o.payment.qrPayload} />
        <p className="note">สแกนด้วยแอปธนาคาร หรือกดค้างที่รูปเพื่อบันทึก แล้วเปิดในแอปธนาคาร เงินเข้าบัญชี PromptPay ของร้านโดยตรง</p>
        {o.payment.status === 'slip_uploaded' ? (
          <div className="banner">ส่งสลิปแล้ว รอร้านตรวจ</div>
        ) : (
          <>
            {o.payment.status === 'not_received' && <div className="banner banner-bad">ร้านแจ้งว่ายอดยังไม่เข้า ตรวจสอบแล้วส่งสลิปอีกครั้ง หรือทักแชทร้าน</div>}
            <PhotoPicker value={slip?.url ?? null} onChange={(blob, url) => setSlip({ blob, url })} label="แนบสลิปโอนเงิน" />
            <button
              className="btn btn-primary"
              disabled={busy || !slip}
              onClick={() => run(async () => onChange(await upload<OrderDto>(`/orders/${o.id}/slip`, slip!.blob)), 'ส่งสลิปแล้ว').catch(() => undefined)}
            >
              ส่งสลิป
            </button>
          </>
        )}
      </div>
    ) : null;

  return (
    <div className="status-box">
      {o.status === 'accepted' && (
        <p>
          👩‍🍳 ร้านกำลังเตรียม
          {o.readyBy && !o.round && <> น่าจะวางของประมาณ <b>{formatThaiTime(o.readyBy)}</b></>}
          {o.round && <> ส่งรอบ {o.round.name} ประมาณ <b>{formatThaiTime(o.round.deliverAt)}</b></>}
        </p>
      )}
      {o.round && o.status === 'accepted' && !o.droppedAt && (
        <button className="btn btn-ghost" disabled={busy} onClick={cancel}>
          ยกเลิก (ได้ก่อนปิดรับ)
        </button>
      )}
      {o.status === 'dropped' && !o.payRequestedAt && <p>📦 วางของแล้ว รอร้านแจ้งให้จ่ายเงิน</p>}
      {o.status === 'dropped' && o.payment?.status === 'confirmed' && <p>✅ ร้านได้รับเงินแล้ว</p>}
      {o.status === 'completed' && <p>✅ ออเดอร์สำเร็จ ขอบคุณที่อุดหนุนเพื่อนบ้าน</p>}
      {payBox}
      {o.payment?.status === 'confirmed' && <p className="note">{PAY_STATUS_TH.confirmed}</p>}
    </div>
  );
}

const REVIEW_TAGS = ['อร่อย', 'ส่งไว', 'ห่อดี', 'คุ้มค่า', 'ร้านใจดี'];

function ReviewBox({ o, onChange }: { o: OrderDto; onChange: (o: OrderDto) => void }) {
  const [rating, setRating] = useState(5);
  const [tags, setTags] = useState<string[]>([]);
  const [text, setText] = useState('');
  const { busy, run } = useAction();
  return (
    <section className="card-block">
      <b>ให้คะแนนร้าน</b>
      <div className="stars-input" role="radiogroup" aria-label="คะแนน">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} role="radio" aria-checked={rating === n} aria-label={`${n} ดาว`} className={n <= rating ? 'on' : ''} onClick={() => setRating(n)}>
            ★
          </button>
        ))}
      </div>
      <div className="chips">
        {REVIEW_TAGS.map((t) => (
          <button key={t} className={`chip ${tags.includes(t) ? 'on' : ''}`} onClick={() => setTags((x) => (x.includes(t) ? x.filter((y) => y !== t) : [...x, t]))}>
            {t}
          </button>
        ))}
      </div>
      <textarea placeholder="เล่าให้เพื่อนบ้านฟัง (ไม่บังคับ)" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} />
      <button className="btn btn-primary" disabled={busy} onClick={() => run(async () => onChange(await api<OrderDto>(`/orders/${o.id}/review`, { body: { rating, tags, text: text || null } })), 'ขอบคุณสำหรับรีวิว').catch(() => undefined)}>
        ส่งรีวิว
      </button>
    </section>
  );
}

function Chat({ o }: { o: OrderDto }) {
  const [open, setOpen] = useState(false);
  const { data, reload, setData } = useApi<ChatMessageDto[]>(open ? `/orders/${o.id}/messages` : null, { pollMs: 5000 });
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [data?.length]);
  const send = async () => {
    const t = text.trim();
    if (!t) return;
    setText('');
    try {
      const m = await api<ChatMessageDto>(`/orders/${o.id}/messages`, { body: { text: t } });
      setData([...(data ?? []), m]);
    } catch {
      toast('ส่งข้อความไม่สำเร็จ', 'error');
      setText(t);
      void reload();
    }
  };
  return (
    <section className="card-block">
      <button className="row-between btn-link full" onClick={() => setOpen((x) => !x)} aria-expanded={open}>
        <b>💬 แชทกับ{o.viewerRole === 'seller' ? 'ลูกค้า' : 'ร้าน'}</b>
        <span>{open ? 'ซ่อน' : 'เปิด'}</span>
      </button>
      {open && (
        <>
          <p className="note">แชทนี้ลบอัตโนมัติ 12 ชั่วโมงหลังออเดอร์จบ ถ้ามีปัญหาให้แจ้งปัญหาพร้อมหลักฐาน</p>
          <div className="chat">
            {data?.map((m) => (
              <div key={m.id} className={`bubble ${m.mine ? 'mine' : ''}`}>
                {m.text}
                <span className="time">{formatThaiTime(m.sentAt)}</span>
              </div>
            ))}
            <div ref={end} />
          </div>
          {o.chatOpen ? (
            <form
              className="chat-input"
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              <input value={text} onChange={(e) => setText(e.target.value)} placeholder="พิมพ์ข้อความ" maxLength={1000} aria-label="ข้อความ" />
              <button className="btn btn-primary small" disabled={!text.trim()}>
                ส่ง
              </button>
            </form>
          ) : (
            <p className="note">แชทปิดแล้ว</p>
          )}
        </>
      )}
    </section>
  );
}

function ReportLink({ o }: { o: OrderDto }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<keyof typeof REPORT_REASONS>('not_received');
  const [detail, setDetail] = useState('');
  const { busy, run } = useAction();
  return (
    <div className="pad center">
      <button className="btn-link muted" onClick={() => setOpen(true)}>
        แจ้งปัญหาออเดอร์นี้
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="แจ้งปัญหา">
        {(Object.keys(REPORT_REASONS) as (keyof typeof REPORT_REASONS)[]).map((k) => (
          <label key={k} className={`opt ${reason === k ? 'on' : ''}`}>
            <input type="radio" name="reason" checked={reason === k} onChange={() => setReason(k)} />
            <span>{REPORT_REASONS[k]}</span>
          </label>
        ))}
        <textarea placeholder="เล่าเหตุการณ์ (แชทจะถูกลบใน 12 ชม. คัดลอกข้อความสำคัญมาไว้ที่นี่)" maxLength={1000} value={detail} onChange={(e) => setDetail(e.target.value)} />
        <button
          className="btn btn-primary"
          disabled={busy}
          onClick={() => run(() => api('/reports', { body: { orderId: o.id, reason, detail: detail || null } }), 'ส่งเรื่องถึงแอดมินแล้ว').then(() => setOpen(false)).catch(() => undefined)}
        >
          ส่งเรื่อง
        </button>
      </Sheet>
    </div>
  );
}
