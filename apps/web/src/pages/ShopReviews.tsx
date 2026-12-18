import type { ShopDetailDto } from '@sunnymart/shared';
import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ErrorBox, Loading, TopBar } from '../components/ui';
import { apiUrl } from '../lib/api';
import { useApi } from '../lib/hooks';

type RatingFilter = 'all' | 'images' | 5 | 4 | 3 | 2 | 1;

function relativeDate(value: string) {
  const days = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 86_400_000));
  if (days === 0) return 'วันนี้';
  if (days === 1) return '1 วันที่แล้ว';
  if (days < 30) return `${days} วันที่แล้ว`;
  const months = Math.floor(days / 30);
  return months < 12 ? `${months} เดือนที่แล้ว` : `${Math.floor(months / 12)} ปีที่แล้ว`;
}

export function ShopReviewsPage() {
  const { id } = useParams();
  const [filter, setFilter] = useState<RatingFilter>('all');
  const shop = useApi<ShopDetailDto>(`/shops/${id}`, { quiet: true });
  const reviews = useApi<ShopDetailDto['reviews']>(`/shops/${id}/reviews`);
  const counts = useMemo(() => [5, 4, 3, 2, 1].map((rating) => reviews.data?.filter((r) => r.rating === rating).length ?? 0), [reviews.data]);
  const average = shop.data?.rating?.avg ?? (reviews.data?.length ? reviews.data.reduce((sum, review) => sum + review.rating, 0) / reviews.data.length : 0);
  const shownReviews = reviews.data?.filter((review) => filter === 'all' || (filter === 'images' ? review.photoUrls.length > 0 : review.rating === filter)) ?? [];

  if (shop.error) return <ErrorBox message={shop.error} onRetry={shop.reload} />;
  if (!shop.data || !reviews.data) return <Loading />;

  const total = shop.data.rating?.count ?? reviews.data.length;
  return (
    <div className="shop-reviews">
      <TopBar title="รีวิวจากผู้ใช้บริการ" />
      <main className="shop-reviews-content">
        <section className="review-summary" aria-label="สรุปคะแนนรีวิว">
          <div className="review-score">
            <strong>{average ? average.toFixed(1) : '–'}</strong>
            <div className="review-stars" aria-label={`${average.toFixed(1)} จาก 5 ดาว`}>★★★★★</div>
            <span>ทั้งหมด {total} รีวิว</span>
          </div>
          <div className="review-bars">
            {counts.map((count, index) => {
              const rating = 5 - index;
              return <div className="review-bar-row" key={rating}>
                <span>{rating}</span><div className="review-bar-track"><i style={{ width: `${total ? Math.min(100, count / total * 100) : 0}%` }} /></div><span>{count}</span>
              </div>;
            })}
          </div>
        </section>

        <div className="review-filters" role="tablist" aria-label="กรองรีวิวตามคะแนน">
          <button type="button" role="tab" aria-selected={filter === 'all'} className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>ทั้งหมด {total}</button>
          {([5, 4, 3, 2, 1] as const).map((rating, index) => <button key={rating} type="button" role="tab" aria-selected={filter === rating} className={filter === rating ? 'active' : ''} onClick={() => setFilter(rating)}>{rating}<span aria-hidden="true">☆</span><small>{counts[index]}</small></button>)}
          <button type="button" role="tab" aria-selected={filter === 'images'} className={filter === 'images' ? 'active' : ''} onClick={() => setFilter('images')}>มีรูป ▧</button>
        </div>

        <section className="review-list" aria-label="รายการรีวิว">
          {shownReviews.map((review, index) => (
            <article className="review-card" key={`${review.createdAt}-${index}`}>
              <div className="review-card-heading">
                <div><h3>{review.reviewer}</h3></div>
              </div>
              <div className="review-stars-row" aria-label={`${review.rating} จาก 5 ดาว`}><span>{'★'.repeat(review.rating)}</span><i>{'★'.repeat(5 - review.rating)}</i><b>·</b><time dateTime={review.createdAt}>{relativeDate(review.createdAt)}</time></div>
              {review.text && <p>{review.text}</p>}
              {!!review.photoUrls?.length && <div className="review-photos">{review.photoUrls.map((photo) => <img key={photo} src={apiUrl(photo)} alt="รูปจากรีวิว" />)}</div>}
              {review.reply && <div className="review-reply"><b>ร้านตอบกลับ:</b> {review.reply}</div>}
            </article>
          ))}
          {!shownReviews.length && <div className="empty">ยังไม่มีรีวิวในตัวกรองนี้</div>}
        </section>
      </main>
    </div>
  );
}
