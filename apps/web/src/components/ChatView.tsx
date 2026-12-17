import { formatThaiTime } from '@sunnymart/shared';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { compressImage } from '../lib/image';
import { useLang } from '../lib/lang';
import { AuthImage } from './ui';

/** One message, the same shape for order chats and market/service conversations. */
export type ChatMsg = { id: string; mine: boolean; text: string; photoUrl: string | null; at: string; readAt: string | null; offer?: { satang: number; fromBuyer: boolean } | null };

type Pending = { key: string; text: string; preview: string | null; file: Blob | null; failed: boolean };

/** Full-screen chat used by every chat in the app: header, optional context card, messages
 * grouped by day, sent / read marks on my messages, photos, quick replies and a composer.
 * Sending is optimistic: the message shows at once as "กำลังส่ง" and can be retried if it fails. */
export function ChatView({
  back,
  title,
  subtitle,
  context,
  note,
  messages,
  error,
  sendText,
  sendPhoto,
  onSent,
  quick = [],
  closed,
  emptyHint,
  renderOffer,
  tools,
}: {
  back: string;
  title: string;
  subtitle?: string;
  context?: ReactNode;
  note?: string;
  messages: ChatMsg[] | null;
  error?: string | null;
  sendText: (text: string) => Promise<ChatMsg>;
  sendPhoto: (photo: Blob) => Promise<ChatMsg>;
  onSent?: (m: ChatMsg) => void;
  quick?: string[];
  /** When set, the chat is read-only and this explains why. */
  closed?: string | null;
  emptyHint?: string;
  /** Draws a price-offer message as a card with its own buttons. */
  renderOffer?: (m: ChatMsg) => ReactNode;
  /** Extra buttons above the composer, such as "เสนอราคา". */
  tools?: ReactNode;
}) {
  const { L, lang } = useLang();
  const nav = useNavigate();
  const [text, setText] = useState('');
  const [pending, setPending] = useState<Pending[]>([]);
  // Sent messages stay on screen until a refresh from the server includes them, so a poll that
  // started before the send finished cannot make them blink out.
  const [sent, setSent] = useState<ChatMsg[]>([]);
  const [zoom, setZoom] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const known = new Set((messages ?? []).map((m) => m.id));
  const rows = [...(messages ?? []), ...sent.filter((m) => !known.has(m.id))];
  const count = rows.length + pending.length;
  useEffect(() => {
    // Scroll the page itself to the bottom: the composer is fixed, and the body's bottom padding
    // keeps the last message and its "อ่านแล้ว" line above it.
    window.scrollTo({ top: document.documentElement.scrollHeight });
  }, [count]);

  const deliver = async (p: Pending) => {
    setPending((rows) => rows.map((r) => (r.key === p.key ? { ...r, failed: false } : r)));
    try {
      const m = p.file ? await sendPhoto(p.file) : await sendText(p.text);
      setSent((rows) => [...rows, m]);
      onSent?.(m);
      setPending((rows) => rows.filter((r) => r.key !== p.key));
      if (p.preview) URL.revokeObjectURL(p.preview);
    } catch {
      setPending((rows) => rows.map((r) => (r.key === p.key ? { ...r, failed: true } : r)));
    }
  };
  const queue = (p: Omit<Pending, 'key' | 'failed'>) => {
    const row = { ...p, key: Math.random().toString(36).slice(2), failed: false };
    setPending((rows) => [...rows, row]);
    void deliver(row);
  };
  const submit = (raw: string) => {
    const t = raw.trim();
    if (!t) return;
    setText('');
    queue({ text: t, preview: null, file: null });
  };
  const pick = async (f: File) => {
    const photo = await compressImage(f);
    queue({ text: '', preview: URL.createObjectURL(photo), file: photo });
  };

  const lastMine = [...rows].reverse().find((m) => m.mine);
  const dayOf = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
  const dayLabel = (iso: string) => {
    const d = dayOf(iso);
    const today = dayOf(new Date().toISOString());
    const yesterday = dayOf(new Date(Date.now() - 86_400_000).toISOString());
    if (d === today) return L('วันนี้', 'Today');
    if (d === yesterday) return L('เมื่อวาน', 'Yesterday');
    return new Date(iso).toLocaleDateString(lang === 'th' ? 'th-TH' : 'en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Bangkok' });
  };

  // Step back to wherever the chat was opened from (order page, chat list, a heads-up).
  // Only when the chat is the first page of the visit, swap it for `back` so back never loops.
  const goBack = () => ((window.history.state?.idx ?? 0) > 0 ? nav(-1) : nav(back, { replace: true }));

  return (
    <div className="cv">
      <header className="cv-head">
        <button type="button" className="cv-back" aria-label={L('กลับ', 'Back')} onClick={goBack}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
        </button>
        <span className="cv-av" aria-hidden="true">{title.trim().charAt(0).toUpperCase() || '?'}</span>
        <span className="cv-title">
          <b>{title}</b>
          {subtitle && <small>{subtitle}</small>}
        </span>
      </header>
      {context && <div className="cv-context">{context}</div>}

      <main className="cv-body" aria-live="polite">
        {note && <p className="cv-note">{note}</p>}
        {error && <p className="cv-note cv-err">{error}</p>}
        {messages && !rows.length && !pending.length && (
          <div className="cv-empty">
            <b>{L('ยังไม่มีข้อความ', 'No messages yet')}</b>
            {emptyHint && <span>{emptyHint}</span>}
          </div>
        )}
        {rows.map((m, i) => (
          <div key={m.id} className="cv-group">
            {(i === 0 || dayOf(rows[i - 1]!.at) !== dayOf(m.at)) && <div className="cv-day"><span>{dayLabel(m.at)}</span></div>}
            <div className={`cv-row ${m.mine ? 'mine' : ''}`}>
              {m.offer && renderOffer ? (
                <div className="cv-bub offer">
                  {renderOffer(m)}
                  <span className="cv-meta">
                    {formatThaiTime(m.at)}
                    {m.mine && <Ticks read={!!m.readAt} />}
                  </span>
                </div>
              ) : (
              <div className={`cv-bub ${m.photoUrl ? 'photo' : ''}`}>
                {m.photoUrl && (
                  <button type="button" className="cv-photo" aria-label={L('ดูรูปขนาดเต็ม', 'View photo')} onClick={() => setZoom(m.photoUrl)}>
                    <AuthImage path={m.photoUrl} alt={L('รูปภาพในแชท', 'Photo in chat')} />
                  </button>
                )}
                {m.text && <span className="cv-text">{m.text}</span>}
                <span className="cv-meta">
                  {formatThaiTime(m.at)}
                  {m.mine && <Ticks read={!!m.readAt} />}
                </span>
              </div>
              )}
            </div>
            {m === lastMine && !pending.length && (
              <div className="cv-status">{m.readAt ? L(`อ่านแล้ว ${formatThaiTime(m.readAt)}`, `Read ${formatThaiTime(m.readAt)}`) : L('ส่งแล้ว', 'Sent')}</div>
            )}
          </div>
        ))}
        {pending.map((p) => (
          <div key={p.key} className="cv-group">
            <div className="cv-row mine">
              <div className={`cv-bub pending ${p.preview ? 'photo' : ''} ${p.failed ? 'failed' : ''}`}>
                {p.preview && (
                  <span className="cv-photo">
                    <img src={p.preview} alt="" />
                  </span>
                )}
                {p.text && <span className="cv-text">{p.text}</span>}
              </div>
            </div>
            <div className="cv-status">
              {p.failed ? (
                <button type="button" className="cv-retry" onClick={() => void deliver(p)}>
                  {L('ส่งไม่สำเร็จ · แตะเพื่อลองใหม่', 'Not sent · tap to retry')}
                </button>
              ) : (
                L('กำลังส่ง…', 'Sending…')
              )}
            </div>
          </div>
        ))}
      </main>

      <footer className="cv-foot">
        {closed ? (
          <p className="cv-closed">{closed}</p>
        ) : (
          <>
            {(quick.length > 0 || tools) && (
              <div className="cv-quick" role="group" aria-label={L('ข้อความด่วน', 'Quick replies')}>
                {tools}
                {quick.map((q) => (
                  <button key={q} type="button" onClick={() => submit(q)}>
                    {q}
                  </button>
                ))}
              </div>
            )}
            <form
              className="cv-compose"
              onSubmit={(e) => {
                e.preventDefault();
                submit(text);
              }}
            >
              <button type="button" className="cv-attach" aria-label={L('ส่งรูปภาพ', 'Send a photo')} onClick={() => file.current?.click()}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 7h3l1.5-2h7L17 7h3v12H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z" />
                </svg>
              </button>
              <input value={text} onChange={(e) => setText(e.target.value)} placeholder={L('พิมพ์ข้อความ', 'Type a message')} maxLength={1000} aria-label={L('ข้อความ', 'Message')} enterKeyHint="send" />
              <button className="cv-send" aria-label={L('ส่ง', 'Send')} disabled={!text.trim()}>
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12.6 2-12.6 2z" /></svg>
              </button>
            </form>
            <input
              ref={file}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void pick(f);
              }}
            />
          </>
        )}
      </footer>

      {zoom && (
        <div className="cv-zoom" role="dialog" aria-label={L('รูปภาพ', 'Photo')} onClick={() => setZoom(null)}>
          <AuthImage path={zoom} alt="" />
          <button type="button" className="cv-zoom-x" aria-label={L('ปิด', 'Close')}>×</button>
        </div>
      )}
    </div>
  );
}

/** ✓ sent, ✓✓ read. */
function Ticks({ read }: { read: boolean }) {
  const { L } = useLang();
  return (
    <svg className={`cv-ticks ${read ? 'read' : ''}`} viewBox="0 0 24 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label={read ? L('อ่านแล้ว', 'Read') : L('ส่งแล้ว', 'Sent')}>
      <path d="M2 8.5l4 4 8-9" />
      {read && <path d="M11.5 11l1.5 1.5 8-9" />}
    </svg>
  );
}
