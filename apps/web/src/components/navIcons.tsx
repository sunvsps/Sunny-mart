/* Footer (bottom nav) icons: one set shared by every section's footer.
 * 24px grid, 1.8 stroke, rounded joins. Each icon has an outline form for
 * tabs that are off and a solid form for the tab that is on:
 *   solid: the main shape, outlined when off and filled when on
 *   knock: details inside the shape, cut out of the fill when on
 *   outer: details outside the shape, always drawn as lines */

type Shape = { solid: string; knock?: string; outer?: string };

const NAV: Record<NavIconName, Shape> = {
  /** หน้าแรก: a house */
  home: {
    solid: 'M5.5 9.3 12 3.8l6.5 5.5V19a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19z',
    knock: 'M10 20.5v-4a2 2 0 0 1 4 0v4',
    outer: 'M3.5 11 5.5 9.3M20.5 11l-2-1.7',
  },
  /** รายการ: a clipboard with ticks */
  orders: {
    solid: 'M6 4.5h12A1.5 1.5 0 0 1 19.5 6v13.5A1.5 1.5 0 0 1 18 21H6a1.5 1.5 0 0 1-1.5-1.5V6A1.5 1.5 0 0 1 6 4.5z',
    knock: 'M8 11l1.5 1.5L12 10M14.5 11.3h2M8 16l1.5 1.5L12 15M14.5 16.3h2',
    outer: 'M9 3h6v3H9z',
  },
  /** ฉัน: a profile badge */
  me: {
    solid: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
    knock: 'M12 12.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6.3 18.4c1.2-2.2 3.3-3.4 5.7-3.4s4.5 1.2 5.7 3.4',
  },
  /** อาหาร: a steaming bowl */
  food: {
    solid: 'M3.5 11h17a8.5 7.5 0 0 1-17 0z',
    outer: 'M8.5 20.5h7M9 3.5c-1 1.2 1 2.3 0 3.5M12 3c-1 1.2 1 2.3 0 3.5M15 3.5c-1 1.2 1 2.3 0 3.5',
  },
  /** ซื้อขาย: a price tag */
  market: {
    solid: 'M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7a1 1 0 0 1 .7.3l8 8a1 1 0 0 1 0 1.4l-7.7 7.7a1 1 0 0 1-1.4 0l-8-8a1 1 0 0 1-.3-.7z',
    knock: 'M8 9.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
  },
  /** บริการ: sparkles */
  svc: {
    solid: 'M10.5 3.5l1.7 4.6 4.6 1.7-4.6 1.7-1.7 4.6-1.7-4.6-4.6-1.7 4.6-1.7zM17.5 14l.9 2.3 2.3.9-2.3.9-.9 2.4-.9-2.4-2.3-.9 2.3-.9z',
  },
  /** รถเข็น: a shopping basket */
  cart: {
    solid: 'M3 9.5h18l-1.6 9.2a2 2 0 0 1-2 1.8H6.6a2 2 0 0 1-2-1.8z',
    knock: 'M9.5 13v4M14.5 13v4',
    outer: 'M8 9.5 10.5 4M16 9.5 13.5 4',
  },
  /** แชท: a speech bubble */
  chat: {
    solid: 'M5 4.5h14a2 2 0 0 1 2 2V15a2 2 0 0 1-2 2h-7.5L7 20.5V17H5a2 2 0 0 1-2-2V6.5a2 2 0 0 1 2-2z',
    knock: 'M8.5 11h.01M12 11h.01M15.5 11h.01',
  },
  /** ร้านของฉัน: a storefront with an awning */
  shop: {
    solid: 'M5 11.8V20h14v-8.2z',
    knock: 'M10 20v-4.5h4V20',
    outer: 'M3.5 9 5 4.5h14L20.5 9M3.5 9a2.83 2.83 0 0 0 5.67 0 2.83 2.83 0 0 0 5.66 0 2.83 2.83 0 0 0 5.67 0',
  },
};

export type NavIconName = 'home' | 'orders' | 'me' | 'food' | 'market' | 'svc' | 'cart' | 'chat' | 'shop';

/** Footer icon. The knock-out colour comes from CSS (`.tabbar .k`), so it matches the tab's pill. */
export function NavIcon({ n, on = false }: { n: NavIconName; on?: boolean }) {
  const s = NAV[n];
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={s.solid} fill={on ? 'currentColor' : 'none'} />
      {s.knock && <path d={s.knock} className={on ? 'k' : undefined} />}
      {s.outer && <path d={s.outer} />}
    </svg>
  );
}
