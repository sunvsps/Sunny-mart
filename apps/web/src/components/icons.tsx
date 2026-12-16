/* Icons copied from the SunnyMart prototype so the app looks the same. */
const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

export const IconBack = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
    <path d="M15 5l-7 7 7 7" />
  </svg>
);
export const IconX = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);
export const IconHome = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />
  </svg>
);
export const IconNeighbourhood = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 11 8 6l5 5v9H4v-8M13 9l4-4 5 4v11h-9M7 20v-5h3v5M17 12h2M17 16h2" />
  </svg>
);
export const IconUtensils = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M7 3v6M4 3v4a3 3 0 0 0 6 0V3M7 10v11M17 3v18M17 3c-2 2-3 5-3 8h3" />
  </svg>
);
export const IconPlus = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
    <path d="M12 5v14M5 12h14" />
  </svg>
);
export const IconBag = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M5 8h14l-1 12H6z" />
    <path d="M9 8a3 3 0 0 1 6 0" />
  </svg>
);
export const IconShop = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M4 9l1.5-5h13L20 9M4 9h16v11H4zM4 9c0 2 4 2 4 0 0 2 4 2 4 0 0 2 4 2 4 0 0 2 4 2 4 0" />
  </svg>
);
export const IconMe = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21a8 8 0 0 1 16 0" />
  </svg>
);
export const IconSun = () => (
  <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
    <circle cx="16" cy="16" r="7" fill="#1d1a10" />
    <g stroke="#1d1a10" strokeWidth="2.6" strokeLinecap="round">
      <path d="M16 2v4M16 26v4M2 16h4M26 16h4M6 6l3 3M23 23l3 3M6 26l3-3M23 9l3-3" />
    </g>
  </svg>
);
export const IconSearch = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-4-4" />
  </svg>
);
export const IconCart = () => (
  <svg viewBox="0 0 24 24" {...line} aria-hidden="true">
    <path d="M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h9.2a1 1 0 0 0 1-.8L20 8H6.2" />
    <circle cx="9" cy="20" r="1.4" />
    <circle cx="17" cy="20" r="1.4" />
  </svg>
);
export const IconChat = () => (
  <svg viewBox="0 0 24 24" {...line} aria-hidden="true">
    <path d="M4 5h16v11H9l-5 4z" />
  </svg>
);
export const IconCall = () => (
  <svg viewBox="0 0 24 24" {...line} aria-hidden="true">
    <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" />
  </svg>
);
export const IconSend = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M3 20l18-8L3 4l2 7 9 1-9 1z" />
  </svg>
);

/** Order stepper icons */
export const StepIcon = ({ k }: { k: 'bag' | 'chef' | 'box' | 'scoot' | 'qr' | 'ok' }) => {
  switch (k) {
    case 'bag':
      return (
        <svg viewBox="0 0 24 24" {...line} aria-hidden="true">
          <path d="M6 8h12l-1 12H7z" />
          <path d="M9 8a3 3 0 0 1 6 0" />
        </svg>
      );
    case 'chef':
      return (
        <svg viewBox="0 0 24 24" {...line} aria-hidden="true">
          <path d="M7 14a4 4 0 1 1 2-7.5A4 4 0 0 1 17 7a3.5 3.5 0 0 1 0 7z" />
          <path d="M8 14v5h8v-5" />
        </svg>
      );
    case 'box':
      return (
        <svg viewBox="0 0 24 24" {...line} aria-hidden="true">
          <path d="M3 8l9-4 9 4-9 4z" />
          <path d="M3 8v8l9 4 9-4V8" />
          <path d="M12 12v8" />
        </svg>
      );
    case 'scoot':
      return (
        <svg viewBox="0 0 24 24" {...line} aria-hidden="true">
          <circle cx="6" cy="17" r="2.5" />
          <circle cx="18" cy="17" r="2.5" />
          <path d="M8.5 17h7M14 6h3l2 8M4 11h6l2 3" />
        </svg>
      );
    case 'qr':
      return (
        <svg viewBox="0 0 24 24" {...line} aria-hidden="true">
          <rect x="4" y="4" width="6" height="6" rx="1" />
          <rect x="14" y="4" width="6" height="6" rx="1" />
          <rect x="4" y="14" width="6" height="6" rx="1" />
          <path d="M14 14h2v2M20 14v6h-6" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      );
  }
};

/** Home category tiles */
export const Tile = ({ k }: { k: 'food' | 'snack' | 'used' | 'pre' }) => {
  if (k === 'food')
    return (
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <ellipse cx="24" cy="32" rx="20" ry="8" fill="#3f8f4a" />
        <ellipse cx="24" cy="30" rx="16" ry="6" fill="#fff" />
        <path d="M12 29c2-9 22-9 24 0z" fill="#f4c542" />
        <circle cx="27" cy="22" r="6" fill="#fff" />
        <circle cx="27" cy="22" r="3" fill="#f39a1e" />
        <path d="M14 27l5-2" stroke="#d93a22" strokeWidth="3" strokeLinecap="round" />
      </svg>
    );
  if (k === 'snack')
    return (
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <path d="M10 24h28l-3 16H13z" fill="#e9b85e" />
        <path d="M10 24c0-9 28-9 28 0z" fill="#6b3f22" />
        <circle cx="24" cy="12" r="4" fill="#d93a22" />
        <path d="M16 28v8M24 28v8M32 28v8" stroke="#c98d3e" strokeWidth="2" />
      </svg>
    );
  if (k === 'used')
    return (
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <rect x="6" y="20" width="36" height="14" rx="5" fill="#5b7fb8" />
        <rect x="10" y="12" width="28" height="12" rx="5" fill="#7d9fd4" />
        <rect x="4" y="22" width="7" height="14" rx="3" fill="#4a6aa0" />
        <rect x="37" y="22" width="7" height="14" rx="3" fill="#4a6aa0" />
        <path d="M10 36v4M38 36v4" stroke="#3a2a14" strokeWidth="3" strokeLinecap="round" />
      </svg>
    );
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <path d="M10 16h28l-3 26H13z" fill="#e2462c" />
      <path d="M18 16v-3a6 6 0 0 1 12 0v3" stroke="#3a2a14" strokeWidth="3" fill="none" />
      <path d="M6 30l14-4 10-10 4 2-6 10 12-1 3 3-14 4z" fill="#fff" opacity=".9" />
    </svg>
  );
};
export const IconGear = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="3" />
    <path d="M10.2 3.5 9.8 5a7.3 7.3 0 0 0-1.5.9l-1.5-.5-1.5 2.6 1.1 1a7.6 7.6 0 0 0 0 1.8l-1.1 1 1.5 2.6 1.5-.5a7.3 7.3 0 0 0 1.5.9l.4 1.6h3.1l.4-1.6a7.3 7.3 0 0 0 1.5-.9l1.5.5 1.5-2.6-1.1-1a7.6 7.6 0 0 0 0-1.8l1.1-1-1.5-2.6-1.5.5a7.3 7.3 0 0 0-1.5-.9l-.4-1.6h-3.1z" />
  </svg>
);
export const IconEye = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);
