import type { FoodOrderChatDto } from '@sunnymart/shared';
import { Link } from 'react-router-dom';
import { EmptyState } from '../components/EmptyState';
import { ErrorBox, Loading, TopBar } from '../components/ui';
import { UnreadDot } from '../components/TabBar';
import { useApi } from '../lib/hooks';
import { formatThaiTime } from '@sunnymart/shared';

export function FoodChatPage() {
  const chats = useApi<FoodOrderChatDto[]>('/orders/chats', { pollMs: 10_000, quiet: true });
  return (
    <>
      <TopBar title="แชท" back={false} />
      <div className="pad">
        {chats.error && <ErrorBox message={chats.error} onRetry={chats.reload} />}
        {!chats.data && !chats.error && <Loading />}
        {chats.data?.map((chat) => (
          <Link className={'box' + (chat.unread ? ' has-unread' : '')} style={{ display: 'block', marginBottom: 10 }} key={chat.id} to={`/order/${chat.id}/chat`}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <b>{chat.otherName}</b>
              <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="meta">{formatThaiTime(chat.lastMessage.sentAt)}</span>
                <UnreadDot n={chat.unread} />
              </span>
            </div>
            <div className="meta">{chat.shopName} · ออเดอร์ #{chat.number}</div>
            <div className="meta" style={{ marginTop: 6 }}>
              {chat.lastMessage.mine ? 'คุณ: ' : ''}{chat.lastMessage.text || (chat.lastMessage.photo ? '📷 ส่งรูปภาพ' : 'มีข้อความใหม่')}
            </div>
          </Link>
        ))}
        {chats.data?.length === 0 && (
          <EmptyState icon="chat" title="ยังไม่มีแชท" hint="แชทกับร้านจะเปิดให้เมื่อคุณสั่งอาหาร ดูได้จากหน้าออเดอร์ และจะถูกลบหลังจบออเดอร์ 12 ชม." action={<Link className="btn y" to="/food">ดูร้านอาหาร</Link>} />
        )}
      </div>
    </>
  );
}
