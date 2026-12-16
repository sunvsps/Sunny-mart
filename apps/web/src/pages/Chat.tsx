import { formatBaht, type ChatMessageDto, type OrderDto } from '@sunnymart/shared';
import { Link, useParams } from 'react-router-dom';
import { ChatView, type ChatMsg } from '../components/ChatView';
import { Loading, orderHeadline } from '../components/ui';
import { api, upload } from '../lib/api';
import { useApi } from '../lib/hooks';

const QUICK_BUYER = ['ขอบคุณค่ะ/ครับ', 'ได้ของแล้ว', 'โอนแล้วนะ', 'ใกล้เสร็จหรือยัง'];
const QUICK_SELLER = ['รับออเดอร์แล้ว', 'วางของแล้วนะ', 'ขอบคุณที่อุดหนุน', 'ของหมด ขอเปลี่ยนเมนูได้ไหม'];

const toMsg = (m: ChatMessageDto): ChatMsg => ({ id: m.id, mine: m.mine, text: m.text, photoUrl: m.photoUrl, at: m.sentAt, readAt: m.readAt });

/** Order chat, full screen. Deleted 12 h after the order ends. */
export function ChatPage() {
  const { id } = useParams();
  const o = useApi<OrderDto>(`/orders/${id}`).data;
  const { data, error } = useApi<ChatMessageDto[]>(`/orders/${id}/messages`, { pollMs: 5000 });
  if (!o) return <Loading />;
  const seller = o.viewerRole === 'seller';
  const other = seller ? o.buyer.nickname : (o.shop?.name ?? o.seller.nickname);
  const items = o.items.map((i) => `${i.name} × ${i.qty}`).join(', ');
  return (
    <ChatView
      back={`/order/${o.id}`}
      title={other}
      subtitle={seller ? `ลูกค้า · ห้อง ${o.buyer.room}` : `ออเดอร์ #${o.number}`}
      context={
        <Link className="cv-ctx" to={`/order/${o.id}`}>
          <span>
            <b>ออเดอร์ #{o.number} · {orderHeadline(o).text}</b>
            <small>{items} · {formatBaht(o.totalSatang)}</small>
          </span>
          <em>ดูออเดอร์</em>
        </Link>
      }
      note="แชทนี้จะถูกลบ 12 ชม. หลังออเดอร์จบ"
      messages={data?.map(toMsg) ?? null}
      error={error}
      sendText={async (text) => toMsg(await api<ChatMessageDto>(`/orders/${id}/messages`, { body: { text } }))}
      sendPhoto={async (photo) => toMsg(await upload<ChatMessageDto>(`/orders/${id}/messages/photo`, photo))}
      quick={seller ? QUICK_SELLER : QUICK_BUYER}
      closed={o.chatOpen ? null : 'แชทของออเดอร์นี้ปิดแล้ว'}
    />
  );
}
