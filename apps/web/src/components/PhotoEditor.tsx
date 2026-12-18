import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

/** Crop box in fractions (0–1) of the shown, upright photo. */
type Box = { x: number; y: number; w: number; h: number };
type Grip = 'move' | 'nw' | 'ne' | 'sw' | 'se';
const FULL: Box = { x: 0, y: 0, w: 1, h: 1 };
/** Every listing photo comes out this long on its long side: a small crop is enlarged (zoomed) to it. */
export const PHOTO_SIDE = 1280;
/** The crop can't go below this many source pixels a side, so the zoom stays at most PHOTO_SIDE / MIN_PX (4×). */
const MIN_PX = 320;

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/** Turns the photo a quarter to the right and returns it as a new blob URL. */
async function rotateRight(src: string) {
  const img = await loadImage(src);
  const cv = document.createElement('canvas');
  cv.width = img.naturalHeight;
  cv.height = img.naturalWidth;
  const ctx = cv.getContext('2d')!;
  ctx.translate(cv.width, 0);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(img, 0, 0);
  const blob = await new Promise<Blob | null>((r) => cv.toBlob(r, 'image/jpeg', 0.92));
  return URL.createObjectURL(blob!);
}

/**
 * Full-screen photo editor (like a marketplace app's): the whole photo with a crop frame to drag by its corners,
 * Rotate turns it a quarter, Square makes the frame square. Done hands back the edited JPEG.
 */
export function PhotoEditor({ src, onCancel, onDone }: { src: string; onCancel: () => void; onDone: (blob: Blob, url: string) => void }) {
  const [current, setCurrent] = useState(src);
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const [box, setBox] = useState<Box>(FULL);
  const [square, setSquare] = useState(false);
  const [busy, setBusy] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState<{ w: number; h: number } | null>(null);
  const drag = useRef<{ grip: Grip; px: number; py: number; start: Box } | null>(null);
  const made = useRef<string[]>([]);

  useEffect(() => () => made.current.forEach((u) => URL.revokeObjectURL(u)), []);
  useEffect(() => {
    let live = true;
    loadImage(current).then((img) => live && setNat({ w: img.naturalWidth, h: img.naturalHeight })).catch(() => undefined);
    return () => { live = false; };
  }, [current]);
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const measure = () => setArea({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  // The photo shown whole ("contain") inside the stage.
  const scale = nat && area ? Math.min(area.w / nat.w, area.h / nat.h) : 0;
  const shown = nat && scale ? { w: nat.w * scale, h: nat.h * scale } : null;

  /** Largest square (in pixels) centred in `b`. */
  const squareIn = (b: Box): Box => {
    if (!nat) return b;
    const side = Math.min(b.w * nat.w, b.h * nat.h);
    const w = side / nat.w;
    const h = side / nat.h;
    return { x: b.x + (b.w - w) / 2, y: b.y + (b.h - h) / 2, w, h };
  };

  const onDown = (grip: Grip) => (e: ReactPointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    drag.current = { grip, px: e.clientX, py: e.clientY, start: box };
  };
  const onMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d || !shown || !nat) return;
    const dx = (e.clientX - d.px) / shown.w;
    const dy = (e.clientY - d.py) / shown.h;
    const s = d.start;
    if (d.grip === 'move') {
      setBox({ ...s, x: Math.min(1 - s.w, Math.max(0, s.x + dx)), y: Math.min(1 - s.h, Math.max(0, s.y + dy)) });
      return;
    }
    const west = d.grip === 'nw' || d.grip === 'sw';
    const north = d.grip === 'nw' || d.grip === 'ne';
    // The corner opposite the one being dragged stays put.
    const ax = west ? s.x + s.w : s.x;
    const ay = north ? s.y + s.h : s.y;
    // Smallest frame allowed, as a fraction of each side (a tiny photo can't be cropped at all).
    const minW = Math.min(s.w, MIN_PX / nat.w);
    const minH = Math.min(s.h, MIN_PX / nat.h);
    let w = Math.max(minW, west ? s.w - dx : s.w + dx);
    let h = Math.max(minH, north ? s.h - dy : s.h + dy);
    w = Math.min(w, west ? ax : 1 - ax);
    h = Math.min(h, north ? ay : 1 - ay);
    if (square) {
      // Same size in pixels, limited by both the drag and the room left.
      const room = Math.min((west ? ax : 1 - ax) * nat.w, (north ? ay : 1 - ay) * nat.h);
      const side = Math.min(Math.max(w * nat.w, h * nat.h, Math.min(MIN_PX, s.w * nat.w)), room);
      w = side / nat.w;
      h = side / nat.h;
    }
    setBox({ x: west ? ax - w : ax, y: north ? ay - h : ay, w, h });
  };
  const onUp = () => { drag.current = null; };

  const rotate = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const url = await rotateRight(current);
      made.current.push(url);
      setNat(null);
      setCurrent(url);
      setBox(FULL);
      setSquare(false);
    } finally {
      setBusy(false);
    }
  };
  const toggleSquare = () => {
    if (square) {
      setSquare(false);
      return;
    }
    setSquare(true);
    setBox(squareIn(FULL));
  };
  const done = async () => {
    if (!nat || busy) return;
    setBusy(true);
    try {
      const img = await loadImage(current);
      const sx = box.x * nat.w;
      const sy = box.y * nat.h;
      const sw = box.w * nat.w;
      const sh = box.h * nat.h;
      const k = PHOTO_SIDE / Math.max(sw, sh);
      const cv = document.createElement('canvas');
      cv.width = Math.round(sw * k);
      cv.height = Math.round(sh * k);
      const ctx = cv.getContext('2d')!;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
      const blob = await new Promise<Blob | null>((r) => cv.toBlob(r, 'image/jpeg', 0.85));
      if (blob) onDone(blob, URL.createObjectURL(blob));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pe" role="dialog" aria-modal="true" aria-label="แก้ไขรูป">
      <div className="pe-top">
        <button type="button" onClick={onCancel}>ยกเลิก</button>
        <button type="button" className="pe-done" disabled={!nat || busy} onClick={() => void done()}>เสร็จ</button>
      </div>
      <div className="pe-stage" ref={stage} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        {shown && (
          <div className="pe-photo" style={{ width: shown.w, height: shown.h }}>
            <img src={current} alt="" draggable={false} />
            <div
              className="pe-crop"
              style={{ left: box.x * shown.w, top: box.y * shown.h, width: box.w * shown.w, height: box.h * shown.h }}
              onPointerDown={onDown('move')}
            >
              <i className="pe-grid" />
              {(['nw', 'ne', 'sw', 'se'] as const).map((g) => (
                <span key={g} className={`pe-grip pe-${g}`} onPointerDown={onDown(g)} />
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="pe-tools">
        <button type="button" onClick={() => void rotate()} disabled={busy}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v4h-4" /></svg>
          หมุน
        </button>
        <button type="button" className={square ? 'on' : ''} onClick={toggleSquare} aria-pressed={square}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="1" /></svg>
          จัตุรัส
        </button>
      </div>
    </div>
  );
}
