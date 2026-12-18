import { LISTING_MAX_PHOTOS } from '@sunnymart/shared';
import { useRef, useState } from 'react';
import { Cropper } from '../ix/kit';
import { Ic } from '../ix/icons';
import { apiUrl } from '../lib/api';
import { compressImage } from '../lib/image';

/** A photo already saved on a listing has only `url`; a new one also has the blob still to upload. */
export type ListingPhoto = { url: string; blob?: Blob };

const srcOf = (p: ListingPhoto) => (p.blob ? p.url : apiUrl(p.url));

/**
 * Listing photos, picked several at once from the phone's photo library (or taken with the camera).
 * The first photo is the cover; tap another to make it the cover, × removes one, ✎ crops a new one.
 */
export function ListingPhotos({ photos, onChange, max = LISTING_MAX_PHOTOS }: { photos: ListingPhoto[]; onChange: (next: ListingPhoto[]) => void; max?: number }) {
  const input = useRef<HTMLInputElement>(null);
  const [preparing, setPreparing] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [cropAt, setCropAt] = useState<number | null>(null);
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
      const blob = await compressImage(file);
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
              {p.blob && <button type="button" className="lp-crop" onClick={() => setCropAt(i)} aria-label={`ครอปรูปที่ ${i + 1}`}>✎</button>}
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
      {cropAt !== null && photos[cropAt]?.blob && (
        <Cropper
          src={photos[cropAt]!.url}
          ratios={[[1, '1:1']]}
          onCancel={() => setCropAt(null)}
          onDone={(blob, url) => {
            const old = photos[cropAt]!;
            URL.revokeObjectURL(old.url);
            onChange(photos.map((p, j) => (j === cropAt ? { blob, url } : p)));
            setCropAt(null);
          }}
        />
      )}
    </div>
  );
}
