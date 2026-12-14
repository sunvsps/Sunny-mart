import { useState } from 'react';
import { Loading, TopBar } from '../../components/ui';
import { apiUrl } from '../../lib/api';
import { api } from '../../lib/api';
import { useAction, useApi } from '../../lib/hooks';

type MyReview = { id: string; rating: number; tags: string[]; text: string | null; photoUrls: string[]; reply: string | null; reviewer: string; reviewerRoom: string; orderNumber: number };

/** รีวิวร้าน, opened from the shop hub's top row (prototype food.html `vMyRevs`). */
export function ShopReviewsPage() {
  const list = useApi<MyReview[]>('/my/reviews');
  const [draft, setDraft] = useState<Record<string, string>>({});
  const { busy, run } = useAction();
  return (
    <>
      <TopBar title="รีวิวร้าน" />
      <div className="pad">
        <p className="meta" style={{ marginTop: 0 }}>
          รีวิวมาจากผู้ซื้อจริงเท่านั้น ตอบกลับได้ครั้งละหนึ่งข้อความ ลูกค้าทุกคนจะเห็นคำตอบ
        </p>
        {!list.data && <Loading />}
        {list.data?.length === 0 && <div className="empty">ยังไม่มีรีวิว</div>}
        {list.data?.map((x) => (
          <div key={x.id} className="box">
            <span className="stars">{'★'.repeat(x.rating) + '☆'.repeat(5 - x.rating)}</span> <b>{x.reviewer}</b> <span className="meta">ห้อง {x.reviewerRoom}</span>
            {x.text && <div>{x.text}</div>}
            {!!x.photoUrls?.length && <div className="review-photos">{x.photoUrls.map((p) => <img key={p} src={apiUrl(p)} alt="รูปจากรีวิว" />)}</div>}
            {x.tags.map((g) => (
              <span key={g} className="rtag">
                {g}
              </span>
            ))}
            {x.reply ? (
              <div className="reply">
                <b>คุณตอบ:</b> {x.reply}
              </div>
            ) : (
              <div className="two" style={{ gridTemplateColumns: '1fr auto', marginTop: 8 }}>
                <input placeholder="ตอบกลับลูกค้า" maxLength={200} value={draft[x.id] ?? ''} onChange={(e) => setDraft({ ...draft, [x.id]: e.target.value })} aria-label="ตอบกลับลูกค้า" />
                <button
                  className="btn"
                  style={{ width: 'auto', padding: '0 16px' }}
                  disabled={busy || !draft[x.id]?.trim()}
                  onClick={() => void run(async () => {
                    await api(`/reviews/${x.id}/reply`, { body: { reply: draft[x.id]!.trim() } });
                    await list.reload();
                  }, 'ตอบรีวิวแล้ว').catch(() => undefined)}
                >
                  ตอบ
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
