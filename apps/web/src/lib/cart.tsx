import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type CartLine = {
  key: string;
  itemId: string;
  name: string;
  photoUrl: string;
  qty: number;
  optionIds: string[];
  optionLabels: string[];
  unitSatang: number;
  note: string;
};
export type CartShop = { shopId: string; shopName: string; roundId: string | null; roundName: string | null; note: string; lines: CartLine[] };
type Cart = Record<string, CartShop>;

const KEY = 'sm.cart';

type CartApi = {
  cart: Cart;
  shops: CartShop[];
  count: number;
  totalSatang: number;
  add: (shop: Omit<CartShop, 'lines' | 'note'>, line: Omit<CartLine, 'key'>) => void;
  setQty: (shopId: string, key: string, qty: number) => void;
  setNote: (shopId: string, note: string) => void;
  removeShop: (shopId: string) => void;
  clear: () => void;
};

const Ctx = createContext<CartApi | null>(null);

/** Multi-shop cart, kept on the device until checkout. */
export function CartProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<Cart>(() => {
    try {
      return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Cart;
    } catch {
      return {};
    }
  });
  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(cart));
  }, [cart]);

  const api = useMemo<CartApi>(() => {
    const shops = Object.values(cart).filter((s) => s.lines.length);
    return {
      cart,
      shops,
      count: shops.reduce((n, s) => n + s.lines.reduce((m, l) => m + l.qty, 0), 0),
      totalSatang: shops.reduce((n, s) => n + s.lines.reduce((m, l) => m + l.qty * l.unitSatang, 0), 0),
      add: (shop, line) =>
        setCart((c) => {
          const existing = c[shop.shopId];
          // A different round of the same shop replaces the old basket.
          const base: CartShop = existing && existing.roundId === shop.roundId ? existing : { ...shop, note: '', lines: [] };
          const key = `${line.itemId}|${[...line.optionIds].sort().join(',')}|${line.note}`;
          const same = base.lines.find((l) => l.key === key);
          const lines = same ? base.lines.map((l) => (l.key === key ? { ...l, qty: l.qty + line.qty } : l)) : [...base.lines, { ...line, key }];
          return { ...c, [shop.shopId]: { ...base, lines } };
        }),
      setQty: (shopId, key, qty) =>
        setCart((c) => {
          const s = c[shopId];
          if (!s) return c;
          const lines = qty <= 0 ? s.lines.filter((l) => l.key !== key) : s.lines.map((l) => (l.key === key ? { ...l, qty } : l));
          if (!lines.length) {
            const { [shopId]: _gone, ...rest } = c;
            return rest;
          }
          return { ...c, [shopId]: { ...s, lines } };
        }),
      setNote: (shopId, note) => setCart((c) => (c[shopId] ? { ...c, [shopId]: { ...c[shopId]!, note } } : c)),
      removeShop: (shopId) =>
        setCart((c) => {
          const { [shopId]: _gone, ...rest } = c;
          return rest;
        }),
      clear: () => setCart({}),
    };
  }, [cart]);

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useCart() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useCart outside CartProvider');
  return c;
}
