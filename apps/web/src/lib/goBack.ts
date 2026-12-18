import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

/**
 * True when the previous history entry is a screen of this app. `history.length` also counts pages
 * outside it (a chat, the /s/… short link that redirected here), so going back from a page opened
 * by a link would leave the app or land on the redirect again. React Router keeps its own index in
 * history.state: 0 is the first entry of the app in this tab.
 */
export const canGoBackInApp = () => ((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0;

/** Back to the previous screen of the app, or to `fallback` when there is none. */
export function useGoBack(fallback = '/') {
  const nav = useNavigate();
  return useCallback(() => (canGoBackInApp() ? nav(-1) : nav(fallback, { replace: true })), [nav, fallback]);
}
