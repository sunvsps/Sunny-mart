import type { ShopDetailDto } from '@sunnymart/shared';
import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ErrorBox, TopBar } from '../components/ui';
import { apiUrl } from '../lib/api';
import { useApi } from '../lib/hooks';

type RatingFilter = 'all' | 5 | 4;

export function ShopReviewsPage() {
  const { id } = useParams();
  const [filter, setFilter] = useState<RatingFilter>('all');
  const shop = useApi<ShopDetailDto>(`/shops/${id}`);
  const reviews = useApi<ShopDetailDto['reviews']>(`/shops/${id}/reviews`);
  const counts = useMemo(() => [5, 4, 3, 2, 1].map((rating) => reviews.data?.filter((r) => r.rating === rating).length ?? 0), [reviews.data]);
  const average = shop.data?.rating?.avg ?? (reviews.data?.length ? reviews.data.reduce((sum, review) => sum + review.rating, 0) / reviews.data.length : 0);
  const shownReviews = reviews.data?.filter((review) => filter === 'all' || review.rating === filter) ?? [];

  if (shop.error) return <ErrorBox message={shop.error} onRetry={shop.reload} />;
  if (reviews.error) return <ErrorBox message={reviews.error} onRetry={reviews.reload} />;
  if (!shop.data || !reviews.data) return (
    <div className="shop-reviews">
      <TopBar title="รีวิวจากผู้ใช้บริการ" />
      <main className="shop-reviews-content review-loading" aria-label="กำลังโหลดรีวิว" aria-busy="true">
        <div className="review-summary review-skeleton"><i /><i /><i /></div>
        <div className="review-skeleton-filters"><i /><i /><i /></div>
        {[0, 1, 2].map((item) => <div className="review-card review-skeleton-card" key={item}><i /><i /><i /></div>)}
        <span className="review-loading-label">กำลังโหลดรีวิว…</span>
      </main>
    </div>
  );

  const total = shop.data.rating?.count ?? reviews.data.length;
  const filters: { value: RatingFilter; label: string }[] = [
    { value: 'all', label: `ทั้งหมด (${total})` },
    { value: 5, label: `5 ดาว (${counts[0]})` },
    { value: 4, label: `4 ดาว (${counts[1]})` },
  ];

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
          {filters.map((item) => <button key={item.value} type="button" role="tab" aria-selected={filter === item.value} className={filter === item.value ? 'active' : ''} onClick={() => setFilter(item.value)}>{item.label}</button>)}
        </div>

        <section className="review-list" aria-label="รายการรีวิว">
          {shownReviews.map((review, index) => (
            <article className="review-card" key={`${review.createdAt}-${index}`}>
              <div className="review-card-heading">
                <div><h3>{review.reviewer}</h3><time dateTime={review.createdAt}>{new Date(review.createdAt).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })}</time></div>
                <span className="review-rating">★ {review.rating.toFixed(1)}</span>
              </div>
              {review.text && <p>{review.text}</p>}
              {!!review.photoUrls?.length && <div className="review-photos">{review.photoUrls.map((photo) => <img key={photo} src={apiUrl(photo)} alt="รูปจากรีวิว" />)}</div>}
              {review.reply && <div className="review-reply"><b>ร้านตอบกลับ:</b> {review.reply}</div>}
            </article>
          ))}
          {!shownReviews.length && <div className="empty">ยังไม่มีรีวิวในคะแนนนี้</div>}
        </section>
      </main>
    </div>
  );
}
