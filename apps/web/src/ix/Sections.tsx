import { useLoginGate } from '../lib/login-gate';
import { useState, useEffect, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { ThreadDto, ThreadMessageDto } from '@sunnymart/shared';
import { api } from '../lib/api';
import { useAction, useApi } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import { useLang } from '../lib/lang';
import { Bar, Footer, Ix } from './kit';
import { UnreadDot, useBasketCount, useNewBookingsCount, useNewSalesCount, useToPayCount, useUnreadChats } from '../components/TabBar';

export type Section = 'market' | 'svc';
export function SectionPage({
  section,
  title,
  children,
  right,
  back = '/',
}: {
  section: Section;
  title: string;
  children: ReactNode;
  right?: ReactNode;
  back?: string;
}) {
  const root = '/' + section,
    market = section === 'market';
  const basket = useBasketCount(section);
  const toPay = useToPayCount('market');
  const newSales = useNewSalesCount('market');
  const newBookings = useNewBookingsCount();
  const unread = useUnreadChats()[market ? 'market' : 'service'];
  return (
    <Ix>
      <Bar title={title} back={back} right={right} />
      <div className="section-body">{children}</div>
      <Footer
        label={market ? 'เมนูซื้อขาย' : 'เมนูบริการ'}
        items={[
          [root, market ? 'market' : 'svc', 'หน้าแรก', 'Home'],
          [root + '/cart', 'cart', 'รถเข็น', 'Cart', basket],
          [market ? '/market/orders' : '/orders', 'orders', 'รายการ', 'Orders', market ? toPay : 0],
          [root + '/chat', 'chat', 'แชท', 'Chat', unread],
          [root + '/mine', 'shop', 'ร้านฉัน', market ? 'My shop' : 'My services', market ? newSales : newBookings],
        ]}
      />
    </Ix>
  );
}
export function useBasket<T extends { id: string }>(section: Section) {
  const { me } = useAuth();
  const key = 'sm.basket.' + section + '.' + me!.id;
  const [items, set] = useState<T[]>(() => JSON.parse(localStorage.getItem(key) ?? '[]'));
  function save(rows: T[]) {
    localStorage.setItem(key, JSON.stringify(rows));
    set(rows);
  }
  const remove = (id: string) => save(items.filter((i) => i.id !== id));
  const add = (item: T) => save([...items.filter((i) => i.id !== item.id), item]);
  return { items, add, remove };
}
export function ChatButton({ section, id }: { section: Section; id: string }) {
  const requireLogin = useLoginGate();
  const { L } = useLang(),
    nav = useNavigate(),
    { run, busy } = useAction();
  return (
    <button
      className="btn g"
      disabled={busy}
      onClick={() =>
        requireLogin() && run(async () => {
          const t = await api<ThreadDto>('/threads', { body: { kind: section === 'svc' ? 'service' : 'market', subjectId: id } });
          nav('/' + section + '/chat/' + t.id);
        }).catch(() => {})
      }
    >
      {L('แชทกับร้าน', 'Chat with shop')}
    </button>
  );
}
export function Inbox({ section }: { section: Section }) {
  const { L } = useLang();
  const { data, error } = useApi<ThreadDto[]>('/threads?kind=' + (section === 'market' ? 'market' : 'service'), { pollMs: 10000 });
  return (
    <SectionPage section={section} title={L('แชท', 'Chats')} back={'/' + section}>
      {error ||
        data?.map((t) => (
          <Link className={'row' + (t.unread ? ' has-unread' : '')} key={t.id} to={'/' + section + '/chat/' + t.id}>
            <div className="b">
              <h3>
                {t.other.nickname} · {t.about}
              </h3>
              <div className="meta">{t.last?.body || L('เริ่มสนทนา', 'Start a chat')}</div>
            </div>
            <UnreadDot n={t.unread} />
          </Link>
        ))}
      {data?.length === 0 && <p className="empty">{L('ยังไม่มีแชท', 'No chats yet')}</p>}
    </SectionPage>
  );
}
export function Conversation({ section }: { section: Section }) {
  const { id } = useParams(),
    { L } = useLang(),
    { busy, run } = useAction();
  const [body, set] = useState('');
  const path = '/threads/' + id;
  const { data, error, reload } = useApi<ThreadMessageDto[]>(path, { pollMs: 4000 });
  useEffect(() => {
    if (data?.length) window.scrollTo(0, document.body.scrollHeight);
  }, [data?.length]);
  return (
    <Ix>
      <Bar back={'/' + section + '/chat'} title={L('แชท', 'Chat')} />
      <div className="pad">
        {error ||
          data?.map((m) => (
            <div className={'bub' + (m.mine ? ' me' : '')} key={m.id}>
              {m.body}
            </div>
          ))}
      </div>
      <form
        className="compose"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await api(path, { body: { body } });
            set('');
            await reload();
          }).catch(() => {});
        }}
      >
        <input disabled={busy} placeholder={L('ข้อความ', 'Message')} value={body} maxLength={2000} onChange={(e) => set(e.target.value)} />
        <button disabled={busy || !body.trim()} className="btn y sm">
          {L('ส่ง', 'Send')}
        </button>
      </form>
    </Ix>
  );
}
