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
