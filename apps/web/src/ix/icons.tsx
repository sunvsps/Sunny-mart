/* Icons and drawn art from the approved ตลาดลูกบ้าน prototype (index.html), unchanged. */
import type { CSSProperties } from 'react';

const PATHS = {
  home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  list: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h4',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.6-7 8-7s8 3 8 7',
  cart: 'M3 4h2l2.4 11h10.2L20 7H6.2M9 20.5h.01M17 20.5h.01',
  chat: 'M4 5h16v11H9l-5 4z',
  store: 'M4 10v10h16V10M3 4h18l-1 6H4zM9 20v-5h6v5',
  back: 'M15 5l-7 7 7 7',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  heart: 'M12 20s-7-4.3-9-8.6C1.6 8.3 3.6 5 6.8 5c2 0 3.4 1.1 4.2 2.3h2C13.8 6.1 15.2 5 17.2 5c3.2 0 5.2 3.3 3.8 6.4C19 15.7 12 20 12 20z',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  check: 'M5 12l5 5 9-10',
  x: 'M6 6l12 12M18 6L6 18',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  pin: 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  book: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 21V5M8 7h7M8 11h7',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  mega: 'M3 10v4h4l7 4V6L7 10zM17 9a4 4 0 0 1 0 6',
  copy: 'M8 8h12v12H8zM4 16V4h12',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z',
  mail: 'M3 6h18v12H3zM3 7l9 6 9-6',
  chev: 'M9 5l7 7-7 7',
  crop: 'M6 2v16h16M2 6h16v16',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4',
  send: 'M4 12l16-8-6 16-2-7z',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v6M12 7.5h.01',
  cmt: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5',
  cal: 'M4 6h16v15H4zM4 10h16M8 3v4M16 3v4',
  bag: 'M5 8h14l-1 13H6zM9 8V6a3 3 0 0 1 6 0v2',
  wand: 'M4 20L16 8M14 4v2M18 8h2M18 4l-1.5 1.5M12 2v1',
} as const;
export type IcName = keyof typeof PATHS | 'star' | 'heartF';

/** Line icon (prototype `ic.*`). */
export function Ic({ n, style }: { n: IcName; style?: CSSProperties }) {
  if (n === 'star')
    return (
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={style}>
        <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" />
      </svg>
    );
  if (n === 'heartF')
    return (
      <svg viewBox="0 0 24 24" fill="#d93a22" aria-hidden="true" style={style}>
        <path d="M12 20s-7-4.3-9-8.6C1.6 8.3 3.6 5 6.8 5c2 0 3.4 1.1 4.2 2.3h2C13.8 6.1 15.2 5 17.2 5c3.2 0 5.2 3.3 3.8 6.4C19 15.7 12 20 12 20z" />
      </svg>
    );
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={style}>
      <path d={PATHS[n]} />
    </svg>
  );
}

const ART: Record<string, (c: string) => string> = {dish:(c)=>`<circle cx="50" cy="56" r="34" fill="#fff"/><circle cx="50" cy="56" r="25" fill="${c}"/><circle cx="40" cy="50" r="6" fill="#fff8"/><circle cx="58" cy="62" r="5" fill="#0002"/><circle cx="56" cy="47" r="4" fill="#3c8f3a"/>`,bowl:(c)=>`<path d="M14 48h72a36 30 0 0 1-72 0z" fill="#fff"/><ellipse cx="50" cy="48" rx="36" ry="8" fill="${c}"/><path d="M38 30c-4-6 4-8 0-14M52 30c-4-6 4-8 0-14M66 30c-4-6 4-8 0-14" stroke="#fff" stroke-width="3" fill="none"/>`,cake:(c)=>`<path d="M20 70L50 28l30 42z" fill="#f7e2b5"/><path d="M20 70L50 28l30 42" fill="none" stroke="${c}" stroke-width="7"/><circle cx="50" cy="30" r="7" fill="#d93a22"/>`,cup:(c)=>`<path d="M30 30h40l-5 52H35z" fill="${c}"/><rect x="27" y="24" width="46" height="8" rx="3" fill="#fff"/><path d="M56 24l8-16" stroke="#1d1a10" stroke-width="4"/><circle cx="44" cy="62" r="3" fill="#1d1a10aa"/><circle cx="53" cy="70" r="3" fill="#1d1a10aa"/><circle cx="56" cy="58" r="3" fill="#1d1a10aa"/>`,box:(c)=>`<rect x="20" y="30" width="60" height="48" rx="6" fill="${c}"/><rect x="20" y="30" width="60" height="12" fill="#0002"/><rect x="45" y="30" width="10" height="48" fill="#fff6"/>`,sofa:(c)=>`<rect x="14" y="38" width="72" height="26" rx="8" fill="${c}"/><rect x="22" y="28" width="56" height="20" rx="6" fill="${c}"/><rect x="10" y="44" width="12" height="24" rx="5" fill="${c}"/><rect x="78" y="44" width="12" height="24" rx="5" fill="${c}"/><path d="M20 68v8M80 68v8" stroke="#1d1a10" stroke-width="4"/>`,plant:(c)=>`<path d="M36 62h28l-4 22H40z" fill="#c8794a"/><path d="M50 62C30 50 26 30 34 20c10 8 16 24 16 42zM50 62c20-12 24-30 16-42-10 8-16 24-16 42z" fill="${c}"/>`,shirt:(c)=>`<path d="M34 22l-18 10 8 14 8-4v38h36V42l8 4 8-14-18-10c-2 6-8 9-16 9s-14-3-16-9z" fill="${c}"/><circle cx="50" cy="52" r="8" fill="#ffc61a"/>`,bike:(c)=>`<circle cx="28" cy="62" r="14" fill="none" stroke="#1d1a10" stroke-width="4"/><circle cx="72" cy="62" r="14" fill="none" stroke="#1d1a10" stroke-width="4"/><path d="M28 62l14-24h20l10 24M42 38l12 24h18" fill="none" stroke="${c}" stroke-width="5"/>`,fan:(c)=>`<circle cx="50" cy="42" r="26" fill="#fff" stroke="${c}" stroke-width="5"/><path d="M50 42c-10-4-10-16 0-18 4 8 2 14 0 18zm0 0c10 2 14 14 4 18-6-6-6-12-4-18zm0 0c-4 10-16 10-18 2 8-4 14-4 18-2z" fill="${c}"/><path d="M50 68v12M36 82h28" stroke="#1d1a10" stroke-width="5"/>`,fruit:(c)=>`<ellipse cx="50" cy="56" rx="28" ry="24" fill="${c}"/><path d="M30 46l4 4M40 38l3 5M56 36l-2 5M68 44l-4 4M36 64l4-2M62 66l-4-3M50 72v-5" stroke="#4d6b1a" stroke-width="3"/><path d="M50 32v-10" stroke="#5a4020" stroke-width="4"/>`,pot:(c)=>`<rect x="22" y="40" width="56" height="34" rx="10" fill="${c}"/><rect x="30" y="30" width="40" height="12" rx="5" fill="#1d1a10"/><circle cx="50" cy="57" r="9" fill="#fff8"/>`,person:(c)=>`<circle cx="50" cy="36" r="14" fill="#f2c9a0"/><path d="M24 86c0-18 12-30 26-30s26 12 26 30z" fill="${c}"/>`,ac:(c)=>`<rect x="14" y="24" width="72" height="30" rx="8" fill="#fff" stroke="${c}" stroke-width="4"/><path d="M24 46h52" stroke="${c}" stroke-width="3"/><path d="M30 62c4 6-4 10 0 16M50 62c4 6-4 10 0 16M70 62c4 6-4 10 0 16" stroke="#6fb7ff" stroke-width="4" fill="none"/>`,swim:(c)=>`<path d="M10 64c8-6 14-6 20 0s14 6 20 0 14-6 20 0 14 6 20 0" stroke="${c}" stroke-width="6" fill="none"/><path d="M10 78c8-6 14-6 20 0s14 6 20 0 14-6 20 0 14 6 20 0" stroke="${c}" stroke-width="6" fill="none" opacity=".5"/><circle cx="56" cy="38" r="9" fill="#f2c9a0"/><path d="M30 56l16-12 18 8" stroke="#1d1a10" stroke-width="5" fill="none"/>`,broom:(c)=>`<path d="M62 14L42 56" stroke="#8a5a2b" stroke-width="6"/><path d="M30 52l24 10-6 24-30-12z" fill="${c}"/>`,dumb:(c)=>`<rect x="20" y="36" width="12" height="28" rx="3" fill="${c}"/><rect x="68" y="36" width="12" height="28" rx="3" fill="${c}"/><rect x="12" y="42" width="8" height="16" rx="2" fill="${c}"/><rect x="80" y="42" width="8" height="16" rx="2" fill="${c}"/><rect x="32" y="46" width="36" height="8" fill="#1d1a10"/>`,hands:(c)=>`<circle cx="50" cy="50" r="30" fill="${c}"/><path d="M34 54c6 10 26 10 32 0M38 42h.1M62 42h.1" stroke="#fff" stroke-width="6" fill="none"/>`};

/** Drawn placeholder picture as a data URL (prototype `art(kind, colour)`). */
export const art = (k: string, c: string) =>
  'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${c}44"/>${(ART[k] ?? ART.box!)(c)}</svg>`);

const TI: Record<'food' | 'market' | 'svc' | 'com', string> = {food:`<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M6 32h52a26 22 0 0 1-52 0z" fill="#fff"/><ellipse cx="32" cy="32" rx="26" ry="6" fill="#d93a22"/><path d="M22 20c-3-5 3-6 0-12M32 20c-3-5 3-6 0-12M42 20c-3-5 3-6 0-12" stroke="#1d1a10" stroke-width="3" fill="none" stroke-linecap="round"/></svg>`,
market:`<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M12 22h40l-3 36H15z" fill="#2f6fde"/><path d="M23 24v-6a9 9 0 0 1 18 0v6" stroke="#1d1a10" stroke-width="3.5" fill="none"/><rect x="24" y="34" width="16" height="10" rx="3" fill="#ffc61a"/></svg>`,
svc:`<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 6l4 12 12 4-12 4-4 12-4-12-12-4 12-4z" fill="#17804a"/><path d="M50 36l2.5 6.5L59 45l-6.5 2.5L50 54l-2.5-6.5L41 45l6.5-2.5z" fill="#ffc61a"/><path d="M14 40l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#1d1a10"/></svg>`,
com:`<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M6 10h34v22H20l-8 7v-7H6z" fill="#d93a22"/><path d="M24 28h34v20h-6v7l-8-7H24z" fill="#1d1a10"/><path d="M32 38h18M32 43h11" stroke="#ffc61a" stroke-width="3" stroke-linecap="round"/></svg>`};

/** The four category pictures on the home page (prototype `TI`). Static markup. */
export const TileArt = ({ k }: { k: keyof typeof TI }) => <span style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: TI[k] }} />;
