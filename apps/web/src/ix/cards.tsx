import { formatBaht, type PostCardDto, type PostTag, type ProviderCardDto, type ServiceCategory } from '@sunnymart/shared';
import { Link } from 'react-router-dom';
import { apiUrl } from '../lib/api';
import { useLang } from '../lib/lang';
import { Ic, art } from './icons';
import { useAgo } from './kit';

export type { PostCardDto, ProviderCardDto };

/** Service categories with their drawn picture (prototype `svcCats`). */
export const SVC_CATS: [ServiceCategory, string, string, string, string][] = [
  ['ac', 'ล้างแอร์', 'AC cleaning', 'ac', '#2f9ec2'],
  ['maid', 'แม่บ้าน', 'Housekeeping', 'broom', '#e8792f'],
  ['swim', 'สอนว่ายน้ำ', 'Swim lessons', 'swim', '#2f6fde'],
  ['ot', 'กิจกรรมบำบัด', 'Occupational therapy', 'hands', '#3c8f3a'],
  ['trainer', 'เทรนเนอร์', 'Personal trainer', 'dumb', '#d93a22'],
];
export const svcCat = (k: ServiceCategory) => SVC_CATS.find((c) => c[0] === k)!;

export function ProviderRow({ p }: { p: ProviderCardDto }) {
  const { L } = useLang();
  const c = svcCat(p.category);
  const min = Math.min(...p.packages.map((x) => x.priceSatang));
  return (
    <Link className="row" to={`/svc/p/${p.id}`}>
      <img className="th" src={p.photoUrl ? apiUrl(p.photoUrl) : art(c[3], c[4])} alt="" />
      <div className="b">
        <h3>{p.name}</h3>
        <div className="meta">
          {L(c[1], c[2])} · {L('ห้อง', 'Rm')} {p.owner.room}
        </div>
        <div className="meta">
          {p.rating && (
            <>
              <span className="stars">
                <Ic n="star" />
              </span>
              {p.rating.avg} ({p.rating.count})
            </>
          )}
          {p.packages.length > 0 && (
            <span>
              {L('เริ่ม', 'From')}{' '}
              <b className="price" style={{ fontSize: 14, color: 'var(--ink)' }}>
                {formatBaht(min)}
              </b>
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}

/** Board topics (prototype `tags`). */
export const TAGS: [PostTag, string, string, string][] = [
  ['q', 'ถาม-ตอบ', 'Q&A', '#2f6fde'],
  ['news', 'แจ้งข่าว', 'News', '#d93a22'],
  ['lost', 'ของหาย/เจอของ', 'Lost & found', '#b26b00'],
  ['rev', 'รีวิวร้าน', 'Reviews', '#17804a'],
  ['act', 'ชวนทำกิจกรรม', 'Activities', '#8a4fc2'],
];
export function TagChip({ k }: { k: PostTag }) {
  const { L } = useLang();
  const t = TAGS.find((x) => x[0] === k)!;
  return (
    <span className="tagc" style={{ background: `${t[3]}22`, color: t[3] }}>
      {L(t[1], t[2])}
    </span>
  );
}

export function PostRow({ p }: { p: PostCardDto }) {
  const ago = useAgo();
  return (
    <Link className="post" to={`/board/${p.id}`}>
      <TagChip k={p.tag} />
      <h3>{p.title}</h3>
      <p>{p.body}</p>
      {!!p.photoUrls?.length && <div className="post-photos">{p.photoUrls.slice(0, 3).map((url) => <img key={url} src={apiUrl(url)} alt="รูปประกอบกระทู้" />)}</div>}
      <div className="meta" style={{ marginTop: 4 }}>
        <span>
          {p.author.nickname} · {p.author.room}
        </span>
        <span>{ago(p.createdAt)}</span>
        <span>
          <Ic n="cmt" /> {p.comments}
        </span>
        <span>
          <Ic n={p.liked ? 'heartF' : 'heart'} /> {p.likes}
        </span>
      </div>
    </Link>
  );
}
