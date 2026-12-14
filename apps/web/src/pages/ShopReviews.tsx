import type { ShopDetailDto } from '@sunnymart/shared';
import { useParams } from 'react-router-dom';
import { ErrorBox, Loading, TopBar } from '../components/ui';
import { apiUrl } from '../lib/api';
import { useApi } from '../lib/hooks';

export function ShopReviewsPage() {
  const { id } = useParams();
  const { data, error, reload } = useApi<ShopDetailDto>(`/shops/${id}`);
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  return <><TopBar title={`รีวิวทั้งหมด · ${data.name}`} /><div className="pad">
    <div className="box"><span className="stars">★</span> <b>{data.rating?.avg ?? '-'}</b> <span className="meta">({data.rating?.count ?? 0} รีวิวจริง)</span></div>
    {data.reviews.map((r, i) => <div className="rev" key={`${r.createdAt}-${i}`}>
      <span className="stars">{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</span> <b>{r.reviewer}</b> <span className="meta">· ซื้อแล้ว</span>
      {r.text && <div>{r.text}</div>}
      {!!r.photoUrls?.length && <div className="review-photos">{r.photoUrls.map((p) => <img key={p} src={apiUrl(p)} alt="รูปจากรีวิว" />)}</div>}
      {r.reply && <div className="reply"><b>ร้านตอบกลับ:</b> {r.reply}</div>}
    </div>)}
    {!data.reviews.length && <div className="empty">ยังไม่มีรีวิวจากผู้ซื้อจริง</div>}
  </div></>;
}
