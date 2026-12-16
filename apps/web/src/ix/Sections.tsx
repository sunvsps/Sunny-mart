import { useLoginGate } from '../lib/login-gate';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { formatBaht, formatThaiTime, type ThreadDto, type ThreadInfoDto, type ThreadMessageDto } from '@sunnymart/shared';
import { ChatView, type ChatMsg } from '../components/ChatView';
import { api, apiUrl, upload } from '../lib/api';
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
          [root, market ? 'market' : 'svc', market ? 'ซื้อขาย' : 'หน้าแรก', market ? 'Buy & sell' : 'Home'],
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
  // Guests can browse market pages too, so they get a basket on this device until they sign in.
  const key = 'sm.basket.' + section + '.' + (me?.id ?? 'guest');
  const [items, set] = useState<T[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? '[]') as T[];
    } catch {
      return [];
    }
  });
  function save(rows: T[]) {
    localStorage.setItem(key, JSON.stringify(rows));
    set(rows);
  }
  const remove = (id: string) => save(items.filter((i) => i.id !== id));
  const add = (item: T) => save([...items.filter((i) => i.id !== item.id), item]);
  return { items, add, remove };
}
export function ChatButton({ section, id, compact }: { section: Section; id: string; compact?: boolean }) {
  const requireLogin = useLoginGate();
  const { L } = useLang(),
    nav = useNavigate(),
    { run, busy } = useAction();
  return (
    <button
      className={compact ? 'btn g sm' : 'btn g'}
      disabled={busy}
      onClick={() =>
        requireLogin() && run(async () => {
          const t = await api<ThreadDto>('/threads', { body: { kind: section === 'svc' ? 'service' : 'market', subjectId: id } });
          nav('/' + section + '/chat/' + t.id);
        }).catch(() => {})
      }
    >
      {compact ? L('แชท', 'Chat') : section === 'market' ? L('แชทถามผู้ขาย', 'Ask the seller') : L('แชทกับร้าน', 'Chat with shop')}
    </button>
  );
}
/** Time for a chat list: 14:05 today, เมื่อวาน, or 3 ธ.ค. */
function whenShort(iso: string, L: (th: string, en: string) => string) {
  const day = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
  const at = new Date(iso);
  if (day(at) === day(new Date())) return formatThaiTime(iso);
  if (day(at) === day(new Date(Date.now() - 86_400_000))) return L('เมื่อวาน', 'Yesterday');
  return at.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', timeZone: 'Asia/Bangkok' });
}
export function Inbox({ section }: { section: Section }) {
  const { L } = useLang();
  const { data, error } = useApi<ThreadDto[]>('/threads?kind=' + (section === 'market' ? 'market' : 'service'), { pollMs: 10000 });
  return (
    <SectionPage section={section} title={L('แชท', 'Chats')} back={'/' + section}>
      {error ||
        data?.map((t) => (
          <Link className={'row inbox-row' + (t.unread ? ' has-unread' : '')} key={t.id} to={'/' + section + '/chat/' + t.id}>
            <span className="inbox-av" aria-hidden="true">{t.other.nickname.charAt(0).toUpperCase()}</span>
            <div className="b">
              <h3>{t.other.nickname}</h3>
              <div className="inbox-about">{t.about}</div>
              <div className="meta">
                {!t.last ? L('ยังไม่มีข้อความ', 'No messages yet') : (t.last.mine ? L('คุณ: ', 'You: ') : '') + (t.last.photo ? L('ส่งรูปภาพ', 'Sent a photo') : t.last.body)}
              </div>
            </div>
            <span className="inbox-side">
              {t.last && <small>{whenShort(t.last.at, L)}</small>}
              <UnreadDot n={t.unread} />
            </span>
          </Link>
        ))}
      {data?.length === 0 && <p className="empty">{L('ยังไม่มีแชท', 'No chats yet')}</p>}
    </SectionPage>
  );
}
const QUICK: Record<Section, Record<'buyer' | 'seller', string[]>> = {
  market: {
    buyer: ['ยังมีของอยู่ไหม', 'ลดราคาได้ไหม', 'สภาพเป็นยังไงบ้าง', 'นัดรับได้ที่ไหน'],
    seller: ['ยังมีอยู่', 'ขายไปแล้ว ขออภัย', 'นัดรับที่ล็อบบี้ได้', 'ขอบคุณที่สนใจ'],
  },
  svc: {
    buyer: ['ว่างวันไหนบ้าง', 'ราคานี้รวมอะไรบ้าง', 'ขอดูผลงานหน่อย'],
    seller: ['ว่างอยู่ จองได้เลย', 'ขอเช็คคิวก่อนนะ', 'ขอบคุณที่สนใจ'],
  },
};
const SUBJECT_STATUS: Partial<Record<ThreadInfoDto['subject']['status'], [string, string]>> = {
  pending: ['มีคนจองแล้ว', 'Reserved'],
  sold: ['ขายแล้ว', 'Sold'],
  closed: ['ปิดรับแล้ว', 'Closed'],
  hidden: ['ไม่มีประกาศนี้แล้ว', 'No longer listed'],
};
const toMsg = (m: ThreadMessageDto): ChatMsg => ({ id: m.id, mine: m.mine, text: m.body, photoUrl: m.photoUrl, at: m.at, readAt: m.readAt });

/** A market or service conversation: who it is with and which item it is about, then the chat. */
export function Conversation({ section }: { section: Section }) {
  const { id } = useParams(),
    { L } = useLang();
  const path = '/threads/' + id;
  const info = useApi<ThreadInfoDto>(path + '/info').data;
  const { data, error } = useApi<ThreadMessageDto[]>(path, { pollMs: 4000 });
  const s = info?.subject;
  const status = s && SUBJECT_STATUS[s.status];
  const to = s ? (section === 'market' ? '/market/item/' + s.id : '/svc/p/' + s.id) : null;
  return (
    <ChatView
      back={'/' + section + '/chat'}
      title={info?.other.nickname ?? L('แชท', 'Chat')}
      subtitle={info ? (info.role === 'seller' ? L('สนใจสินค้าของคุณ', 'Asking about your item') : section === 'market' ? L('ผู้ขาย', 'Seller') : L('ผู้ให้บริการ', 'Provider')) : undefined}
      context={
        s && to ? (
          <Link className="cv-ctx" to={to}>
            {s.photoUrl ? <img src={apiUrl(s.photoUrl)} alt="" /> : <i className="ph" aria-hidden="true" />}
            <span>
              <b>{s.title}</b>
              <small>
                {s.priceSatang != null ? formatBaht(s.priceSatang) : section === 'svc' ? L('ร้านบริการ', 'Service shop') : ''}
                {status && <i className="tag">{L(...status)}</i>}
              </small>
            </span>
            <em>{section === 'market' ? L('ดูสินค้า', 'View item') : L('ดูร้าน', 'View shop')}</em>
          </Link>
        ) : undefined
      }
      messages={data?.map(toMsg) ?? null}
      error={error}
      sendText={async (text) => toMsg(await api<ThreadMessageDto>(path, { body: { body: text } }))}
      sendPhoto={async (photo) => toMsg(await upload<ThreadMessageDto>(path + '/photo', photo))}
      quick={info ? QUICK[section][info.role] : []}
      emptyHint={info ? L(`ทักทาย ${info.other.nickname} หรือเลือกข้อความด่วนด้านล่าง`, `Say hi to ${info.other.nickname} or pick a quick reply below`) : undefined}
    />
  );
}
