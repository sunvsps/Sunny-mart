import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { PostCardDto, PostDetailDto, PostTag } from '@sunnymart/shared';
import { api, apiUrl, upload } from '../lib/api';
import { compressImage } from '../lib/image';
import { useAction, useApi } from '../lib/hooks';
import { useLang } from '../lib/lang';
import { useLoginGate } from '../lib/login-gate';
import { useAuth } from '../lib/auth';
import { Avatar, Bar, Ix, useAgo } from './kit';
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
        className="section-body narrow"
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
export function EditPost() {
  const { id } = useParams();
  const nav = useNavigate();
  const { L } = useLang();
  const { run, busy } = useAction();
  const path = '/posts/' + id;
  const { data: post, error } = useApi<PostDetailDto>(path);
  const [tag, setTag] = useState<PostTag>('q');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [savedPhotos, setSavedPhotos] = useState<string[]>([]);
  const [newPhotos, setNewPhotos] = useState<{ blob: Blob; url: string }[]>([]);
  const [initializedPostId, setInitializedPostId] = useState('');

  useEffect(() => {
    if (!post || initializedPostId === post.id) return;
    setTag(post.tag);
    setTitle(post.title);
    setBody(post.body);
    setSavedPhotos(post.photoUrls);
    setInitializedPostId(post.id);
  }, [post, initializedPostId]);

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    run(async () => {
      const photoUrls = [...savedPhotos];
      for (const photo of newPhotos) photoUrls.push((await upload<{ url: string }>('/uploads', photo.blob)).url);
      await api(path, { method: 'PUT', body: { tag, title, body, photoUrls } });
      nav('/board/' + id, { replace: true });
    }, L('บันทึกการแก้ไขแล้ว', 'Changes saved')).catch(() => {});
  };

  if (error) return <Ix><Bar back="/board" title={L('แก้ไขกระทู้', 'Edit post')} /><div className="pad">{error}</div></Ix>;
  if (!post || initializedPostId !== post.id) return <Ix><Bar back="/board" title={L('แก้ไขกระทู้', 'Edit post')} /><div className="pad" aria-busy="true">{L('กำลังโหลด…', 'Loading…')}</div></Ix>;

  return (
    <Ix>
      <Bar back={'/board/' + id} title={L('แก้ไขกระทู้', 'Edit post')} />
      <form className="section-body" onSubmit={submit}>
        <select aria-label={L('หมวด', 'Topic')} value={tag} onChange={(e) => setTag(e.target.value as PostTag)}>
          {TAGS.map(([key, thai, english]) => <option key={key} value={key}>{L(thai, english)}</option>)}
        </select>
        <input maxLength={120} required placeholder={L('หัวข้อกระทู้', 'Title')} value={title} onChange={(e) => setTitle(e.target.value)} />
        <textarea rows={8} maxLength={5000} placeholder={L('รายละเอียด', 'Details')} value={body} onChange={(e) => setBody(e.target.value)} />
        <label className="forum-upload">📷 {L('เพิ่มรูปประกอบกระทู้ (ไม่เกิน 4 รูป)', 'Add photos (up to 4)')}
          <input type="file" accept="image/*" multiple hidden onChange={async (e) => {
            const slots = Math.max(0, 4 - savedPhotos.length - newPhotos.length);
            const picked = [...(e.target.files ?? [])].slice(0, slots);
            const next = await Promise.all(picked.map(async (file) => { const blob = await compressImage(file); return { blob, url: URL.createObjectURL(blob) }; }));
            setNewPhotos((rows) => [...rows, ...next]);
            e.target.value = '';
          }} />
        </label>
        {!!(savedPhotos.length || newPhotos.length) && <div className="post-photos">
          {savedPhotos.map((url) => <div className="post-photo-edit" key={url}><img src={apiUrl(url)} alt={L('รูปประกอบกระทู้', 'Post photo')} /><button type="button" className="btn g sm" disabled={busy} onClick={() => setSavedPhotos((rows) => rows.filter((item) => item !== url))}>{L('เอารูปออก', 'Remove photo')}</button></div>)}
          {newPhotos.map((photo) => <div className="post-photo-edit" key={photo.url}><img src={photo.url} alt={L('รูปใหม่', 'New photo')} /><button type="button" className="btn g sm" disabled={busy} onClick={() => { URL.revokeObjectURL(photo.url); setNewPhotos((rows) => rows.filter((item) => item.url !== photo.url)); }}>{L('เอารูปออก', 'Remove photo')}</button></div>)}
        </div>}
        <button disabled={busy || !title.trim()} className="btn y">{busy ? L('กำลังบันทึก…', 'Saving…') : L('บันทึกการแก้ไข', 'Save changes')}</button>
      </form>
    </Ix>
  );
}
export function Topic() {
  const requireLogin = useLoginGate();
  const { me } = useAuth();
  const { id } = useParams(),
    nav = useNavigate(),
    { L } = useLang(),
    ago = useAgo(),
    { busy, run } = useAction();
  const path = '/posts/' + id;
  const { data: p, error, reload } = useApi<PostDetailDto>(path, { pollMs: 15000 });
  const [body, set] = useState('');
  const [photos, setPhotos] = useState<{ blob: Blob; url: string }[]>([]);
  const [parent, setParent] = useState<{ id: string; n: number } | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const input = useRef<HTMLTextAreaElement>(null);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!requireLogin()) return;
    run(async () => {
      const photoUrls = [];
      for (const photo of photos) photoUrls.push((await upload<{ url: string }>('/uploads', photo.blob)).url);
      await api(path + '/comments', { body: { body, photoUrls, parentId: parent?.id } });
      if (parent) setExpanded(old => ({ ...old, [parent.id]: true }));
      setParent(null);
      set('');
      setPhotos([]);
      await reload();
    }).catch(() => {});
  };
  return (
    <Ix>
      <Bar back="/board" title={L('กระทู้', 'Community')} />
      {error ? <div className="pad">{error}</div> : !p ? (
        <div className="section-body topic-detail topic-loading" aria-busy="true" aria-label={L('กำลังโหลดกระทู้', 'Loading post')}>
          <i /><i /><i /><i />
        </div>
      ) : (
        <div className="section-body topic-detail">
          <article className="topic-post">
            <TagChip k={p.tag} />
            {p.author.id === me?.id && <div className="post-owner-actions">
              <Link className="btn g sm" to={`/board/${id}/edit`}>{L('แก้ไขกระทู้', 'Edit post')}</Link>
              <button type="button" className="btn g sm post-delete" disabled={busy} onClick={() => {
                if (!window.confirm(L('ลบกระทู้นี้ใช่ไหม? กระทู้จะหายจากหน้าสาธารณะ', 'Delete this post? It will be removed from public view.'))) return;
                void run(async () => { await api(path, { method: 'DELETE' }); nav('/board', { replace: true }); }, L('ลบกระทู้แล้ว', 'Post deleted')).catch(() => {});
              }}>{L('ลบกระทู้', 'Delete post')}</button>
            </div>}
            <h1>{p.title}</h1>
            <div className="topic-author"><Avatar size={40} name={p.author.nickname} src={null} /><div><b>{p.author.nickname}</b><small>{ago(p.createdAt)}</small></div></div>
            {p.body && <p className="topic-post-body">{p.body}</p>}
            {!!p.photoUrls?.length && <div className="post-photos">{p.photoUrls.map((url) => <img key={url} src={apiUrl(url)} alt="รูปประกอบกระทู้" />)}</div>}
            <div className="topic-actions">
              <button
                disabled={busy}
                className={'topic-like ' + (p.liked ? 'on' : '')}
                onClick={() => requireLogin() && run(async () => {
                  await api(path + '/like', { method: 'PUT', body: { liked: !p.liked } });
                  await reload();
                }).catch(() => {})}
              >
                <span aria-hidden>{p.liked ? '♥' : '♡'}</span> {L('ถูกใจ', 'Like')} <b>{p.likes}</b>
              </button>
              <span className="topic-comment-count">▤ {p.comments} {L('ความคิดเห็น', 'replies')}</span>
            </div>
          </article>

          <section className="topic-comments" aria-label={L('ความคิดเห็น', 'Replies')}>
            <h2>{L('ความคิดเห็น', 'Replies')} <span>({p.comments})</span></h2>
            {!p.commentList.length && <p className="topic-empty">{L('ยังไม่มีความคิดเห็น มาเริ่มคุยกันได้เลย', 'No replies yet. Start the conversation.')}</p>}
            {p.commentList.map((c) => (
              <article className="topic-comment" key={c.id}>
                <header><Avatar size={38} name={c.author.nickname} src={null} /><div className="topic-comment-meta"><b>#{c.n} · {c.author.nickname}</b><small>{ago(c.createdAt)}</small></div></header>
                <p>{c.body}</p>
                {!!c.photoUrls?.length && <div className="post-photos">{c.photoUrls.map((url) => <img key={url} src={apiUrl(url)} alt="รูปประกอบคำตอบ" />)}</div>}
                <div className="thread-actions">
                  <button type="button" disabled={busy} onClick={() => { setParent({ id: c.id, n: c.n }); input.current?.focus(); }}>
                    {L('ตอบกลับ', 'Reply')}
                  </button>
                  {c.replies.length > 0 && <button type="button" aria-expanded={!!expanded[c.id]} onClick={() => setExpanded(old => ({ ...old, [c.id]: !old[c.id] }))}>
                    {expanded[c.id] ? L('ซ่อนความเห็นย่อย', 'Hide replies') : L('ดูความเห็นย่อย', 'Show replies')} ({c.replies.length})
                  </button>}
                </div>
                {expanded[c.id] && c.replies.map(reply => (
                  <article className="thread-child" key={reply.id}>
                    <header><b>#{c.n}-{reply.n} · {reply.author.nickname}</b><small>{ago(reply.createdAt)}</small></header>
                    <p>{reply.body}</p>
                    {!!reply.photoUrls.length && <div className="post-photos">{reply.photoUrls.map(url => <img key={url} src={apiUrl(url)} alt={L('รูปคำตอบ', 'Reply photo')} />)}</div>}
                  </article>
                ))}
              </article>
            ))}
          </section>
        </div>
      )}
      {p && <form className="topic-reply-composer" onSubmit={submit}>
        <Avatar size={38} />
        <div className="topic-reply-controls">
          {!!photos.length && <div className="post-photos">{photos.map((photo) => <img key={photo.url} src={photo.url} alt="รูปคำตอบ" />)}</div>}
          {parent && <div className="thread-target">
            {L('ตอบความคิดเห็นที่', 'Reply to')} #{parent.n}
            <button type="button" disabled={busy} onClick={() => setParent(null)}>{L('ยกเลิก', 'Cancel')}</button>
          </div>}
          <textarea ref={input}
            disabled={busy}
            maxLength={2000}
            placeholder={L('เขียนความคิดเห็น…', 'Write a reply…')}
            value={body}
            onChange={(e) => set(e.target.value)}
            rows={1}
          />
          <div className="topic-reply-actions">
            <label className="topic-photo-button" aria-label={L('เพิ่มรูปในคำตอบ', 'Add reply photo')}>
              📷
              <input type="file" accept="image/*" multiple hidden onChange={async (e) => {
                const picked = [...(e.target.files ?? [])].slice(0, 4 - photos.length);
                const next = await Promise.all(picked.map(async (f) => { const blob = await compressImage(f); return { blob, url: URL.createObjectURL(blob) }; }));
                setPhotos((x) => [...x, ...next]); e.target.value = '';
              }} />
            </label>
            <button type="submit" disabled={busy || !body.trim()}>{busy ? L('กำลังส่ง…', 'Sending…') : L('ตอบ', 'Reply')}</button>
          </div>
        </div>
      </form>}
    </Ix>
  );
}
