import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { CommentDto, PostCardDto, PostDetailDto, PostTag } from '@sunnymart/shared';
import { api, apiUrl, upload } from '../lib/api';
import { compressImage } from '../lib/image';
import { confirmDialog, useAction, useApi, useDebounced } from '../lib/hooks';
import { dropCache } from '../lib/apiCache';
import { useLang } from '../lib/lang';
import { useLoginGate } from '../lib/login-gate';
import { useAuth } from '../lib/auth';
import { Avatar, Bar, Ix, PhotoViewer, useAgo } from './kit';
import { PostRow, TAGS, TagChip } from './cards';

/** Posts asked for at a time; "ดูกระทู้เพิ่ม" asks for the next lot. */
const PAGE = 30;
/** After a post changes, every screen showing it or a list of posts loads it fresh. */
const forgetPosts = () => dropCache((path) => path.startsWith('/posts'));

export function Board() {
  const { L } = useLang();
  const [tag, choose] = useState(''),
    [q, set] = useState(''),
    [hot, sort] = useState(false),
    [pages, setPages] = useState(1);
  const dq = useDebounced(q);
  // Search and topic filters run on the server, so they reach every post, not only the ones loaded.
  const base = '/posts?' + new URLSearchParams({ sort: hot ? 'hot' : 'new', limit: String(PAGE), ...(tag ? { tag } : {}), ...(dq ? { q: dq } : {}) });
  useEffect(() => setPages(1), [base]);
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
      {Array.from({ length: pages }, (_, i) => (
        <BoardPage key={base + i} path={base + '&offset=' + i * PAGE} first={i === 0} last={i === pages - 1} searching={!!(dq || tag)} more={() => setPages((n) => n + 1)} />
      ))}
    </Ix>
  );
}
function BoardPage({ path, first, last, searching, more }: { path: string; first: boolean; last: boolean; searching: boolean; more: () => void }) {
  const { L } = useLang();
  const { data, error } = useApi<PostCardDto[]>(path);
  if (error) return <div className="pad">{error}</div>;
  if (!data) return null;
  return (
    <>
      {data.map((p) => <PostRow key={p.id} p={p} />)}
      {first && data.length === 0 && <p className="empty">{searching ? L('ไม่พบกระทู้ที่ค้นหา', 'No matching posts') : L('ยังไม่มีกระทู้', 'No posts yet')}</p>}
      {last && data.length === PAGE && <div className="pad"><button type="button" className="btn g board-more" onClick={more}>{L('ดูกระทู้เพิ่ม', 'More posts')}</button></div>}
    </>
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
            forgetPosts();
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
        <label className="forum-upload">📷 {L('เพิ่มรูปประกอบกระทู้ (ไม่เกิน 4 รูป)', 'Add photos (up to 4)')}
          <input type="file" accept="image/*" multiple hidden onChange={async (e) => {
            const picked = [...(e.target.files ?? [])].slice(0, 4 - photos.length);
            const next = await Promise.all(picked.map(async (f) => { const blob = await compressImage(f); return { blob, url: URL.createObjectURL(blob) }; }));
            setPhotos((x) => [...x, ...next]); e.target.value = '';
          }} />
        </label>
        {!!photos.length && <div className="post-photos">{photos.map((p) => (
          <div className="post-photo-edit" key={p.url}>
            <img src={p.url} alt={L('รูปที่เลือก', 'Selected photo')} />
            <button type="button" className="btn g sm" disabled={busy} onClick={() => { URL.revokeObjectURL(p.url); setPhotos((x) => x.filter((item) => item.url !== p.url)); }}>{L('เอารูปออก', 'Remove photo')}</button>
          </div>
        ))}</div>}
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
      forgetPosts();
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
/** A row of post or reply photos; tapping one opens the full-screen viewer at that photo. */
function PostPhotos({ urls, alt }: { urls: string[]; alt: string }) {
  const { L } = useLang();
  const [open, setOpen] = useState<number | null>(null);
  const full = urls.map(apiUrl);
  return (
    <>
      <div className="post-photos">
        {full.map((url, i) => (
          <button type="button" className="post-photo" key={url} onClick={() => setOpen(i)} aria-label={L(`ดูรูปที่ ${i + 1} เต็มจอ`, `View photo ${i + 1} full screen`)}>
            <img src={url} alt={alt} />
          </button>
        ))}
      </div>
      {open !== null && <PhotoViewer urls={full} start={open} onClose={() => setOpen(null)} />}
    </>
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
      if (input.current) input.current.style.height = '';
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
              <button type="button" className="btn g sm post-delete" disabled={busy} onClick={async () => {
                if (!(await confirmDialog({ title: L('ลบกระทู้นี้?', 'Delete this post?'), message: L('กระทู้จะหายจากหน้าสาธารณะ', 'It will be removed from public view.'), confirmText: L('ลบกระทู้', 'Delete'), cancelText: L('ไม่ลบ', 'Keep'), danger: true }))) return;
                void run(async () => { await api(path, { method: 'DELETE' }); forgetPosts(); nav('/board', { replace: true }); }, L('ลบกระทู้แล้ว', 'Post deleted')).catch(() => {});
              }}>{L('ลบกระทู้', 'Delete post')}</button>
            </div>}
            <h1>{p.title}</h1>
            <div className="topic-author"><Avatar size={40} name={p.author.nickname} src={null} /><div><b>{p.author.nickname}</b><small>{ago(p.createdAt)}{p.editedAt && ' · ' + L('แก้ไขแล้ว', 'edited')}</small></div></div>
            {p.body && <p className="topic-post-body">{p.body}</p>}
            {!!p.photoUrls?.length && <PostPhotos urls={p.photoUrls} alt={L('รูปประกอบกระทู้', 'Post photo')} />}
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
                <header><Avatar size={38} name={c.author.nickname} src={null} /><div className="topic-comment-meta"><b>#{c.n} · {c.author.nickname}</b><small>{ago(c.createdAt)}{c.editedAt && !c.deleted && ' · ' + L('แก้ไขแล้ว', 'edited')}</small></div></header>
                <ReplyContent c={c} url={path + '/comments/' + c.id} reload={reload} />
                <div className="thread-actions">
                  {!c.deleted && <button type="button" disabled={busy} onClick={() => { if (!requireLogin()) return; setParent({ id: c.id, n: c.n }); input.current?.focus(); }}>
                    {L('ตอบกลับ', 'Reply')}
                  </button>}
                  {c.replies.length > 0 && <button type="button" aria-expanded={!!expanded[c.id]} onClick={() => setExpanded(old => ({ ...old, [c.id]: !old[c.id] }))}>
                    {expanded[c.id] ? L('ซ่อนความเห็นย่อย', 'Hide replies') : L('ดูความเห็นย่อย', 'Show replies')} ({c.replies.length})
                  </button>}
                </div>
                {expanded[c.id] && c.replies.map(reply => (
                  <article className="thread-child" key={reply.id}>
                    <header><b>#{c.n}-{reply.n} · {reply.author.nickname}</b><small>{ago(reply.createdAt)}{reply.editedAt && !reply.deleted && ' · ' + L('แก้ไขแล้ว', 'edited')}</small></header>
                    <ReplyContent c={reply} url={path + '/comments/' + reply.id} reload={reload} />
                  </article>
                ))}
              </article>
            ))}
          </section>
        </div>
      )}
      {p && <form className="topic-reply-composer" onSubmit={submit}>
        {parent && <div className="thread-target">
          {L('ตอบความคิดเห็นที่', 'Reply to')} #{parent.n}
          <button type="button" disabled={busy} onClick={() => setParent(null)}>{L('ยกเลิก', 'Cancel')}</button>
        </div>}
        {!!photos.length && <div className="reply-previews">{photos.map((photo, i) => (
          <span key={photo.url}>
            <img src={photo.url} alt={L('รูปคำตอบ', 'Reply photo')} />
            <button type="button" disabled={busy} aria-label={L('เอารูปออก', 'Remove photo')} onClick={() => { URL.revokeObjectURL(photo.url); setPhotos((x) => x.filter((_, j) => j !== i)); }}>×</button>
          </span>
        ))}</div>}
        <div className="reply-row">
          <label className="reply-attach" aria-label={L('เพิ่มรูปในคำตอบ', 'Add reply photo')}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 7h3l1.5-2h7L17 7h3v12H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z" />
            </svg>
            <input type="file" accept="image/*" multiple hidden disabled={busy || photos.length >= 4} onChange={async (e) => {
              const picked = [...(e.target.files ?? [])].slice(0, 4 - photos.length);
              const next = await Promise.all(picked.map(async (f) => { const blob = await compressImage(f); return { blob, url: URL.createObjectURL(blob) }; }));
              setPhotos((x) => [...x, ...next]); e.target.value = '';
            }} />
          </label>
          <textarea ref={input}
            disabled={busy}
            maxLength={2000}
            placeholder={L('เขียนความคิดเห็น…', 'Write a reply…')}
            aria-label={L('ความคิดเห็น', 'Reply')}
            value={body}
            onChange={(e) => {
              set(e.target.value);
              const t = e.currentTarget;
              t.style.height = 'auto';
              t.style.height = Math.min(t.scrollHeight, 110) + 'px';
            }}
            rows={1}
          />
          <button type="submit" className="reply-send" disabled={busy || (!body.trim() && !photos.length)} aria-label={busy ? L('กำลังส่ง…', 'Sending…') : L('ส่ง', 'Send')}>
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12.6 2-12.6 2z" /></svg>
          </button>
        </div>
      </form>}
    </Ix>
  );
}

/** A reply's words and photos, with edit and remove for its author; a removed reply says so. */
function ReplyContent({ c, url, reload }: { c: CommentDto; url: string; reload: () => Promise<void> }) {
  const { me } = useAuth();
  const { L } = useLang();
  const { busy, run } = useAction();
  const [draft, setDraft] = useState<string | null>(null);
  if (c.deleted) return <p className="topic-removed">{L('ความคิดเห็นนี้ถูกลบแล้ว', 'This reply was removed')}</p>;
  if (draft !== null) {
    return (
      <form className="comment-edit" onSubmit={(e) => {
        e.preventDefault();
        run(async () => { await api(url, { method: 'PUT', body: { body: draft } }); setDraft(null); await reload(); }, L('บันทึกการแก้ไขแล้ว', 'Changes saved')).catch(() => {});
      }}>
        <textarea rows={3} maxLength={2000} value={draft} aria-label={L('แก้ไขความคิดเห็น', 'Edit reply')} onChange={(e) => setDraft(e.target.value)} />
        <div className="thread-actions">
          <button type="submit" disabled={busy || (!draft.trim() && !c.photoUrls.length)}>{busy ? L('กำลังบันทึก…', 'Saving…') : L('บันทึก', 'Save')}</button>
          <button type="button" disabled={busy} onClick={() => setDraft(null)}>{L('ยกเลิก', 'Cancel')}</button>
        </div>
      </form>
    );
  }
  return (
    <>
      {c.body && <p>{c.body}</p>}
      {!!c.photoUrls.length && <PostPhotos urls={c.photoUrls} alt={L('รูปประกอบคำตอบ', 'Reply photo')} />}
      {c.author.id === me?.id && (
        <div className="thread-actions comment-owner">
          <button type="button" disabled={busy} onClick={() => setDraft(c.body)}>{L('แก้ไข', 'Edit')}</button>
          <button type="button" className="post-delete" disabled={busy} onClick={async () => {
            if (!(await confirmDialog({ title: L('ลบความคิดเห็นนี้?', 'Remove this reply?'), confirmText: L('ลบ', 'Remove'), cancelText: L('ไม่ลบ', 'Keep'), danger: true }))) return;
            run(async () => { await api(url, { method: 'DELETE' }); forgetPosts(); await reload(); }, L('ลบความคิดเห็นแล้ว', 'Reply removed')).catch(() => {});
          }}>{L('ลบ', 'Remove')}</button>
        </div>
      )}
    </>
  );
}
