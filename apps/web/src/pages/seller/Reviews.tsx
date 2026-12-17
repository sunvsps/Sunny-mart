import { useState } from 'react';
import { EmptyState } from '../../components/EmptyState';
import { Loading, Sheet, TopBar } from '../../components/ui';
import { api, apiUrl } from '../../lib/api';
import { useAction, useApi } from '../../lib/hooks';

type MyReview = { id: string; rating: number; tags: string[]; text: string | null; photoUrls: string[]; reply: string | null; reviewer: string; orderNumber: number };

/** รีวิวร้าน, opened from the shop hub's top row (prototype food.html `vMyRevs`). */
export function ShopReviewsPage() {
  const list = useApi<MyReview[]>('/my/reviews');
  const [draft, setDraft] = useState<Record<string, string>>({});
  const { busy, run } = useAction();
  const [confirm, setConfirm] = useState<MyReview | null>(null);
  const send = (x: MyReview) => void run(async () => {
    await api(`/reviews/${x.id}/reply`, { body: { reply: draft[x.id]!.trim() } });
    setConfirm(null);
    await list.reload();
  }, 'ตอบรีวิวแล้ว').catch(() => undefined);
  return (
    <>
      <TopBar title="รีวิวร้าน" />
      <div className="pad">
        <p className="meta" style={{ marginTop: 0 }}>
          รีวิวมาจากผู้ซื้อจริงเท่านั้น ตอบกลับได้ครั้งละหนึ่งข้อความ ลูกค้าทุกคนจะเห็นคำตอบ
        </p>
        {!list.data && <Loading />}
        {list.data?.length === 0 && <EmptyState icon="shop" title="ยังไม่มีรีวิว" hint="ลูกค้าจะรีวิวได้หลังออเดอร์สำเร็จ" />}
        {list.data?.map((x) => (
          <div key={x.id} className="box">
            <span className="stars">{'★'.repeat(x.rating) + '☆'.repeat(5 - x.rating)}</span> <b>{x.reviewer}</b>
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
                  onClick={() => setConfirm(x)}
                >
                  ตอบ
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      <Sheet open={!!confirm} onClose={() => setConfirm(null)} title="ส่งคำตอบนี้?">
        {confirm && <>
          <p className="meta" style={{ marginTop: 0 }}>ตอบได้ครั้งเดียว แก้ไขภายหลังไม่ได้ และลูกค้าทุกคนจะเห็นคำตอบนี้</p>
          <div className="reply"><b>คุณตอบ {confirm.reviewer}:</b> {draft[confirm.id]?.trim()}</div>
          <div className="two" style={{ marginTop: 12 }}>
            <button className="btn g" onClick={() => setConfirm(null)}>แก้ข้อความ</button>
            <button className="btn y" disabled={busy} onClick={() => send(confirm)}>{busy ? 'กำลังส่ง…' : 'ส่งคำตอบ'}</button>
          </div>
        </>}
      </Sheet>
    </>
  );
}
