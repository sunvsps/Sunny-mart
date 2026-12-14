import { formatThaiTime, type ChatMessageDto, type OrderDto } from '@sunnymart/shared';
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { IconSend } from '../components/icons';
import { AuthImage, Loading, TopBar } from '../components/ui';
import { api, upload } from '../lib/api';
import { compressImage } from '../lib/image';
import { toast, useApi } from '../lib/hooks';

const QUICK_BUYER = ['ขอบคุณค่ะ/ครับ', 'ได้ของแล้ว', 'โอนแล้วนะ', 'ใกล้เสร็จหรือยัง'];
const QUICK_SELLER = ['รับออเดอร์แล้ว', 'วางของแล้วนะ', 'ขอบคุณที่อุดหนุน', 'ของหมด ขอเปลี่ยนเมนูได้ไหม'];

/** Order chat, full screen (prototype `vChat`). Deleted 12 h after the order ends. */
export function ChatPage() {
  const { id } = useParams();
  const o = useApi<OrderDto>(`/orders/${id}`).data;
  const { data, reload, setData } = useApi<ChatMessageDto[]>(`/orders/${id}/messages`, { pollMs: 5000 });
  const [text, setText] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [data?.length]);
  if (!o) return <Loading />;
  const seller = o.viewerRole === 'seller';
  const other = seller ? `${o.buyer.nickname} · ห้อง ${o.buyer.room}` : `${o.shop?.name ?? o.seller.nickname} · ห้อง ${o.seller.room}`;

  const send = async (raw: string) => {
    const t = raw.trim();
    if (!t) return;
    setText('');
    try {
      const m = await api<ChatMessageDto>(`/orders/${id}/messages`, { body: { text: t } });
      setData([...(data ?? []), m]);
    } catch {
      toast('ส่งข้อความไม่สำเร็จ', 'error');
      setText(t);
      void reload();
    }
  };
  const sendPhoto = async (f: File) => {
    try {
      const m = await upload<ChatMessageDto>(`/orders/${id}/messages/photo`, await compressImage(f));
      setData([...(data ?? []), m]);
    } catch {
      toast('ส่งรูปไม่สำเร็จ', 'error');
    }
  };

  return (
    <>
      <TopBar title={other} />
      <div className="chatpg">
        <div className="chnote">แชทในออเดอร์ #{o.number} · ถูกลบ 12 ชม. หลังออเดอร์จบ</div>
        {data?.map((m) => (
          <div key={m.id} className={`bub ${m.mine ? 'mine' : ''}`}>
            {m.photoUrl && <AuthImage path={m.photoUrl} alt="รูปภาพในแชท" className="chatphoto" />}
            {m.text && <div>{m.text}</div>}
            <span>{formatThaiTime(m.sentAt)} {m.mine && <i className={`ticks ${m.readAt ? 'read' : ''}`} aria-label={m.readAt ? 'อ่านแล้ว' : 'ส่งแล้ว'}>{m.readAt ? '✓✓' : '✓'}</i>}</span>
          </div>
        ))}
        {data && !data.length && <div className="sys">ยังไม่มีข้อความ</div>}
        <div ref={end} />
      </div>
      <div className="chfoot">
        {o.chatOpen ? (
          <>
            <div>
              {(seller ? QUICK_SELLER : QUICK_BUYER).map((q) => (
                <button key={q} className="qr2" onClick={() => void send(q)}>
                  {q}
                </button>
              ))}
            </div>
            <form
              className="chin"
              onSubmit={(e) => {
                e.preventDefault();
                void send(text);
              }}
            >
              <button type="button" className="attach" aria-label="แนบรูปภาพ" onClick={() => file.current?.click()}>＋</button>
              <input value={text} onChange={(e) => setText(e.target.value)} placeholder="พิมพ์ข้อความ" maxLength={1000} aria-label="ข้อความ" />
              <button className="snd" aria-label="ส่ง" disabled={!text.trim()}>
                <IconSend />
              </button>
            </form>
            <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void sendPhoto(f); }} />
          </>
        ) : (
          <p className="note" style={{ textAlign: 'center' }}>
            แชทปิดแล้ว
          </p>
        )}
      </div>
    </>
  );
}
