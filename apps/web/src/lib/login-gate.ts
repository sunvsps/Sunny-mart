import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from './auth';

/** Returns false and opens login when an action requires a session. */
export function useLoginGate() {
  const { me } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  return () => {
    if (me) return true;
    navigate('/login', { state: { from: location.pathname + location.search } });
    return false;
  };
}

/** Where to go back to after logging in; kept in sessionStorage so a LINE/Google round trip keeps it. */
const AFTER_LOGIN = 'sm:after-login';
export function rememberAfterLogin(from: unknown) {
  if (typeof from === 'string' && from.startsWith('/') && !from.startsWith('/login')) sessionStorage.setItem(AFTER_LOGIN, from);
}
export function takeAfterLogin(from: unknown): string {
  const saved = sessionStorage.getItem(AFTER_LOGIN);
  sessionStorage.removeItem(AFTER_LOGIN);
  const target = typeof from === 'string' ? from : saved;
  return target && target.startsWith('/') && !target.startsWith('/login') ? target : '/';
}
