import type { Me, TokenPair } from '@sunnymart/shared';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, tokenStore } from './api';

type AuthState = {
  me: Me | null;
  loading: boolean;
  signIn: (pair: TokenPair, me: Me) => void;
  signOut: () => Promise<void>;
  setMe: (me: Me) => void;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(() => tokenStore.get() !== null);

  useEffect(() => {
    if (!tokenStore.get()) return;
    api<Me>('/me')
      .then(setMe)
      .catch(() => tokenStore.set(null))
      .finally(() => setLoading(false));
  }, []);

  const signIn = useCallback((pair: TokenPair, user: Me) => {
    tokenStore.set(pair);
    setMe(user);
  }, []);

  const signOut = useCallback(async () => {
    const t = tokenStore.get();
    tokenStore.set(null);
    setMe(null);
    if (t) await api('/auth/logout', { body: { refreshToken: t.refreshToken } }).catch(() => undefined);
  }, []);

  return <AuthContext.Provider value={{ me, loading, signIn, signOut, setMe }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
