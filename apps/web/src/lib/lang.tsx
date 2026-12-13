import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

export type Lang = 'th' | 'en';
const KEY = 'lukbaan.lang';

type LangState = { lang: Lang; setLang: (l: Lang) => void; L: (th: string, en: string) => string };
const LangContext = createContext<LangState | null>(null);

/** TH / EN switch shared by the whole app (หน้าแรก top bar and หน้า "ฉัน"). Saved on this device. */
export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => (localStorage.getItem(KEY) === 'en' ? 'en' : 'th'));
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const setLang = useCallback((l: Lang) => {
    localStorage.setItem(KEY, l);
    setLangState(l);
  }, []);
  const L = useCallback((th: string, en: string) => (lang === 'th' ? th : en), [lang]);
  return <LangContext.Provider value={{ lang, setLang, L }}>{children}</LangContext.Provider>;
}

export function useLang() {
  const ctx = useContext(LangContext);
  if (!ctx) throw new Error('useLang must be used inside LangProvider');
  return ctx;
}
