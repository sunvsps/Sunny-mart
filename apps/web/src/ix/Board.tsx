import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { PostCardDto, PostDetailDto } from '@sunnymart/shared';
import { api, apiUrl, upload } from '../lib/api';
import { compressImage } from '../lib/image';
import { useAction, useApi } from '../lib/hooks';
import { useLang } from '../lib/lang';
import { Bar, Ix, useAgo } from './kit';
import { PostRow, TAGS, TagChip } from './cards';

export function Board() {
  const { L } = useLang();
  const [tag, choose] = useState(''),
    [q, set] = useState(''),
    [hot, sort] = useState(false);
  const { data, error } = useApi<PostCardDto[]>('/posts?sort=' + (hot ? 'hot' : 'new'));
  const rows = data?.filter((p) => (!tag || tag === p.tag) && (p.title + ' ' + p.body).toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Ix>
      <Bar
        back="/"
        title={L('กระทู้ลูกบ้าน', 'Community')}
        right={
          <Link className="btn y sm" to="/board/new">
            {L('+ ตั้งกระทู้', '+ Post')}
          </Link>
        }
      />
      <div className="pad">
        <input type="search" value={q} placeholder={L('ค้นหากระทู้', 'Search posts')} onChange={(e) => set(e.target.value)} />
      </div>
      <div className="chips">
        {([['', 'ทั้งหมด', 'All'], ...TAGS] as const).map(([k, t, en]) => (
          <button key={k} onClick={() => choose(k)} className={'chip ' + (k === tag ? 'on' : '')}>
            {L(t, en)}
          </button>
        ))}
      </div>
      <div className="chips">
        {[false, true].map((v) => (
          <button key={String(v)} className={'chip ' + (hot === v ? 'on' : '')} onClick={() => sort(v)}>
            {v ? L('มาแรง', 'Trending') : L('ล่าสุด', 'Latest')}
          </button>
        ))}
      </div>
      {error || rows?.map((p) => <PostRow key={p.id} p={p} />)}
      {rows?.length === 0 && <p className="empty">{L('ยังไม่มีกระทู้', 'No posts yet')}</p>}
    </Ix>
  );
}
export function NewPost() {
  const nav = useNavigate(),
    { L } = useLang(),
    { run, busy } = useAction();
  const [photos, setPhotos] = useState<{ blob: Blob; url: string }[]>([]);
  return (
    <Ix>
      <Bar back="/" title={L('ตั้งกระทู้', 'New post')} />
      <form
        className="section-body"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            const form = new FormData(e.currentTarget);
            const photoUrls = [];
            for (const photo of photos) photoUrls.push((await upload<{ url: string }>('/uploads', photo.blob)).url);
            const p = await api<PostCardDto>('/posts', { body: { tag: form.get('tag'), title: form.get('title'), body: form.get('body'), photoUrls } });
            nav('/board/' + p.id, { replace: true });
          }).catch(() => {});
        }}
      >
        <select name="tag" aria-label={L('หมวด', 'Topic')}>
          {TAGS.map(([k, t, en]) => (
            <option key={k} value={k}>
              {L(t, en)}
            </option>
          ))}
        </select>
        <input name="title" maxLength={120} required placeholder={L('หัวข้อกระทู้', 'Title')} />
        <textarea rows={8} name="body" maxLength={5000} placeholder={L('รายละเอียด', 'Details')} />
        <label className="forum-upload">📷 เพิ่มรูปประกอบกระทู้ (ไม่เกิน 4 รูป)
          <input type="file" accept="image/*" multiple hidden onChange={async (e) => {
            const picked = [...(e.target.files ?? [])].slice(0, 4 - photos.length);
            const next = await Promise.all(picked.map(async (f) => { const blob = await compressImage(f); return { blob, url: URL.createObjectURL(blob) }; }));
            setPhotos((x) => [...x, ...next]); e.target.value = '';
          }} />
        </label>
        {!!photos.length && <div className="post-photos">{photos.map((p) => <img key={p.url} src={p.url} alt="รูปที่เลือก" />)}</div>}
        <button disabled={busy} className="btn y">
          {L('โพสต์', 'Post')}
        </button>
      </form>
    </Ix>
  );
}
export function Topic() {
  const { id } = useParams(),
    { L } = useLang(),
    ago = useAgo(),
    { busy, run } = useAction();
  const path = '/posts/' + id;
  const { data: p, error, reload } = useApi<PostDetailDto>(path, { pollMs: 15000 });
  const [body, set] = useState('');
  const [photos, setPhotos] = useState<{ blob: Blob; url: string }[]>([]);
  return (
    <Ix>
      <Bar
        back="/"
        title={L('กระทู้', 'Community')}
        right={
          <Link className="ib t" to="/board">
            {L('ทุกกระทู้', 'All posts')}
          </Link>
        }
      />
      {error ||
        (p && (
          <div className="section-body">
            <div>
              <TagChip k={p.tag} />
            </div>
            <h2>{p.title}</h2>
            <small>
              {p.author.nickname} · {ago(p.createdAt)}
            </small>
            <div style={{ whiteSpace: 'pre-wrap' }}>{p.body}</div>
            {!!p.photoUrls?.length && <div className="post-photos">{p.photoUrls.map((url) => <img key={url} src={apiUrl(url)} alt="รูปประกอบกระทู้" />)}</div>}
            <button
              disabled={busy}
              className={'btn ' + (p.liked ? 'y' : 'g')}
              onClick={() =>
                run(async () => {
                  await api(path + '/like', { method: 'PUT', body: { liked: !p.liked } });
                  await reload();
                }).catch(() => {})
              }
            >
              {p.liked ? '♥' : '♡'} {L('ถูกใจ', 'Like')} {p.likes}
            </button>
            <h3>
              {L('ความคิดเห็น', 'Replies')} ({p.comments})
            </h3>
            {p.commentList.map((c) => (
              <article className="box" key={c.id}>
                <b>
                  #{c.n} · {c.author.nickname}
                </b>{' '}
                · {ago(c.createdAt)}
                <div style={{ whiteSpace: 'pre-wrap' }}>{c.body}</div>
                {!!c.photoUrls?.length && <div className="post-photos">{c.photoUrls.map((url) => <img key={url} src={apiUrl(url)} alt="รูปประกอบคำตอบ" />)}</div>}
              </article>
            ))}
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                run(async () => {
                  const photoUrls = [];
                  for (const photo of photos) photoUrls.push((await upload<{ url: string }>('/uploads', photo.blob)).url);
                  await api(path + '/comments', { body: { body, photoUrls } });
                  set('');
                  setPhotos([]);
                  await reload();
                }).catch(() => {});
              }}
            >
              <textarea
                disabled={busy}
                maxLength={2000}
                placeholder={L('เขียนความคิดเห็น', 'Write a reply')}
                value={body}
                onChange={(e) => set(e.target.value)}
              />
              <label className="forum-upload">📷 เพิ่มรูปในคำตอบ (ไม่เกิน 4 รูป)
                <input type="file" accept="image/*" multiple hidden onChange={async (e) => {
                  const picked = [...(e.target.files ?? [])].slice(0, 4 - photos.length);
                  const next = await Promise.all(picked.map(async (f) => { const blob = await compressImage(f); return { blob, url: URL.createObjectURL(blob) }; }));
                  setPhotos((x) => [...x, ...next]); e.target.value = '';
                }} />
              </label>
              {!!photos.length && <div className="post-photos">{photos.map((photo) => <img key={photo.url} src={photo.url} alt="รูปคำตอบ" />)}</div>}
              <button disabled={busy || !body.trim()} className="btn y">
                {L('ตอบกระทู้', 'Reply')}
              </button>
            </form>
          </div>
        ))}
    </Ix>
  );
}
