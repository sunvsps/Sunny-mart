import { LISTING_MAX_PHOTOS } from '@sunnymart/shared';
import { useRef, useState } from 'react';
import { Ic } from '../ix/icons';
import { apiUrl } from '../lib/api';
import { compressImage } from '../lib/image';
import { PHOTO_SIDE, PhotoEditor } from './PhotoEditor';

/** A photo already saved on a listing has only `url`; a new one also has the blob still to upload. */
export type ListingPhoto = { url: string; blob?: Blob };

const srcOf = (p: ListingPhoto) => (p.blob ? p.url : apiUrl(p.url));

/**
 * Listing photos, picked several at once from the phone's photo library (or taken with the camera).
 * The first photo is the cover; tap another to make it the cover, × removes one, ✎ opens the editor (crop, rotate, square).
 */
export function ListingPhotos({ photos, onChange, max = LISTING_MAX_PHOTOS }: { photos: ListingPhoto[]; onChange: (next: ListingPhoto[]) => void; max?: number }) {
  const input = useRef<HTMLInputElement>(null);
  const [preparing, setPreparing] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ at: number; src: string } | null>(null);
  const left = max - photos.length;
  const pick = () => {
    setNotice(null);
    input.current?.click();
  };

  const add = async (files: File[]) => {
    const images = files.filter((f) => f.type.startsWith('image/') || /\.(heic|heif|jpe?g|png|webp)$/i.test(f.name));
    const taken = images.slice(0, Math.max(0, left));
    setNotice(images.length > taken.length ? `ใส่รูปได้สูงสุด ${max} รูป เพิ่มให้ ${taken.length} รูปแรกที่เลือก` : null);
    if (!taken.length) return;
    setPreparing(taken.length);
    const added: ListingPhoto[] = [];
    for (const file of taken) {
      const blob = await compressImage(file, PHOTO_SIDE, true);
      added.push({ blob, url: URL.createObjectURL(blob) });
    }
    setPreparing(0);
    onChange([...photos, ...added].slice(0, max));
  };

  const remove = (i: number) => {
    const gone = photos[i];
    if (gone?.blob) URL.revokeObjectURL(gone.url);
    onChange(photos.filter((_, j) => j !== i));
  };
  const openEditor = async (i: number) => {
    const p = photos[i];
    if (!p) return;
    if (p.blob) return setEdit({ at: i, src: p.url });
    // A photo already on the listing: edit a local copy, so the canvas can read it.
    try {
      const blob = await fetch(apiUrl(p.url)).then((r) => (r.ok ? r.blob() : Promise.reject(new Error('load'))));
      setEdit({ at: i, src: URL.createObjectURL(blob) });
    } catch {
      setNotice('โหลดรูปนี้มาแก้ไม่ได้ ลองใหม่อีกครั้ง');
    }
  };
  const makeCover = (i: number) => {
    if (i === 0) return;
    onChange([photos[i]!, ...photos.filter((_, j) => j !== i)]);
  };

  return (
    <div className="lp">
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          void add(files);
        }}
      />
      {photos.length === 0 && !preparing ? (
        <button type="button" className="lp-empty" onClick={pick}>
          <span className="lp-empty-ic"><Ic n="camera" /></span>
          <b>เพิ่มรูป</b>
          <small>เลือกจากอัลบั้มได้หลายรูปพร้อมกัน หรือถ่ายใหม่</small>
        </button>
      ) : (
        <div className="lp-row">
          {photos.map((p, i) => (
            <div key={p.url + i} className={`lp-item ${i === 0 ? 'cover' : ''}`}>
              <button type="button" className="lp-img" onClick={() => makeCover(i)} aria-label={i === 0 ? 'รูปหลัก' : `ตั้งรูปที่ ${i + 1} เป็นรูปหลัก`}>
                <img src={srcOf(p)} alt="" />
                {i === 0 && <span className="lp-badge">รูปหลัก</span>}
              </button>
              <button type="button" className="lp-x" onClick={() => remove(i)} aria-label={`ลบรูปที่ ${i + 1}`}><Ic n="x" /></button>
              <button type="button" className="lp-crop" onClick={() => void openEditor(i)} aria-label={`แก้ไขรูปที่ ${i + 1}`}>✎</button>
            </div>
          ))}
          {Array.from({ length: preparing }, (_, i) => <div key={`prep-${i}`} className="lp-item lp-prep" aria-hidden="true" />)}
          {left > 0 && !preparing && (
            <button type="button" className="lp-item lp-add" onClick={pick}>
              <Ic n="plus" />
              <span>เพิ่มรูป</span>
            </button>
          )}
        </div>
      )}
      <p className="lp-meta">
        รูป {photos.length}/{max}
        {photos.length > 1 ? ' · รูปแรกคือรูปหลัก แตะรูปอื่นเพื่อตั้งเป็นรูปหลัก' : ' · รูปแรกจะเป็นรูปหลักของประกาศ'}
      </p>
      {preparing > 0 && <p className="lp-meta" role="status">กำลังเตรียม {preparing} รูป…</p>}
      {notice && <p className="lp-notice" role="status">{notice}</p>}
      {edit && (
        <PhotoEditor
          src={edit.src}
          onCancel={() => {
            if (!photos[edit.at]?.blob) URL.revokeObjectURL(edit.src);
            setEdit(null);
          }}
          onDone={(blob, url) => {
            const old = photos[edit.at];
            if (old?.blob) URL.revokeObjectURL(old.url);
            else URL.revokeObjectURL(edit.src);
            onChange(photos.map((p, j) => (j === edit.at ? { blob, url } : p)));
            setEdit(null);
          }}
        />
      )}
    </div>
  );
}
