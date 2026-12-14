import type { ShopDetailDto } from '@sunnymart/shared';
import { Link, useParams } from 'react-router-dom';
import { ErrorBox, Loading, TopBar } from '../components/ui';
import { apiUrl } from '../lib/api';
import { useApi } from '../lib/hooks';

export function ShopReviewsPage() {
  const { id } = useParams();
  const shop = useApi<ShopDetailDto>(`/shops/${id}`);
  const reviews = useApi<ShopDetailDto['reviews']>(`/shops/${id}/reviews`);
  if (shop.error) return <ErrorBox message={shop.error} onRetry={shop.reload} />;
  if (!shop.data || !reviews.data) return <Loading />;
  return (
    <>
      <TopBar title={`รีวิวทั้งหมด · ${shop.data.name}`} />
      <div className="pad">
        <div className="box"><span className="stars">★</span> <b>{shop.data.rating?.avg ?? '-'}</b> <span className="meta">({shop.data.rating?.count ?? 0} รีวิวจริง)</span></div>
        {reviews.data.map((r, i) => (
          <div className="rev" key={`${r.createdAt}-${i}`}>
            <span className="stars">{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</span> <b>{r.reviewer}</b> <span className="meta">· ซื้อแล้ว</span>
            {r.text && <div>{r.text}</div>}
            {!!r.photoUrls?.length && <div className="review-photos">{r.photoUrls.map((p) => <img key={p} src={apiUrl(p)} alt="รูปจากรีวิว" />)}</div>}
            {r.reply && <div className="reply"><b>ร้านตอบกลับ:</b> {r.reply}</div>}
          </div>
        ))}
        {!reviews.data.length && <div className="empty">ยังไม่มีรีวิวจากผู้ซื้อจริง</div>}
        <Link className="btn g" to={`/shop/${id}`}>กลับไปหน้าร้าน</Link>
      </div>
    </>
  );
}
