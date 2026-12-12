import { useAuth } from './lib/auth';
import { HomePage } from './pages/Home';
import { LoginPage } from './pages/Login';

export function App() {
  const { me, loading } = useAuth();
  if (loading) return <div className="splash">กำลังโหลด…</div>;
  return me ? <HomePage /> : <LoginPage />;
}
