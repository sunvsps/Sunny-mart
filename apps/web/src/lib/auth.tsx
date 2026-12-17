import type { Me, TokenPair } from '@sunnymart/shared';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { disablePush } from './push';
import { api, refreshSession, tokenStore } from './api';
import { clearApiCache } from './apiCache';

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
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    refreshSession()
      .then((ok) => (ok ? api<Me>('/me').then(setMe) : undefined))
      .catch(() => tokenStore.set(null))
      .finally(() => setLoading(false));
  }, []);

  const signIn = useCallback((pair: TokenPair, user: Me) => {
    // Pages seen before signing in (or as someone else) must not show their cached data.
    clearApiCache();
    tokenStore.set(pair);
    setMe(user);
  }, []);

  const signOut = useCallback(async () => {
    // While still signed in: stop this device getting the account's notifications.
    await disablePush().catch(() => undefined);
    tokenStore.set(null);
    setMe(null);
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
  }, []);

  return <AuthContext.Provider value={{ me, loading, signIn, signOut, setMe }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
