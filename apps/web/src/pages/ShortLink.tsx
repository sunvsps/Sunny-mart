import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ErrorBox, Loading } from '../components/ui';
import { api, ApiFailure } from '../lib/api';

/**
 * Short share link: /s/<shop>[/<menu item>] or /m/<listing>. Looks the shop or listing up by the
 * start of its id, then opens its page.
 */
export function ShortLinkPage({ kind }: { kind: 'shop' | 'listing' }) {
  const { code, item } = useParams();
  const nav = useNavigate();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    const lookup = kind === 'shop' ? '/shops/by-code/' : '/listings/by-code/';
    api<{ id: string }>(lookup + encodeURIComponent(code ?? ''))
      .then(({ id }) => {
        if (!active) return;
        const to = kind === 'shop' ? `/shop/${id}${item ? `?item=${encodeURIComponent(item)}` : ''}` : `/market/item/${id}`;
        nav(to, { replace: true });
      })
      .catch((e: unknown) => { if (active) setError(e instanceof ApiFailure ? e.message : 'ไม่พบหน้านี้ หรือลิงก์หมดอายุแล้ว'); });
    return () => { active = false; };
  }, [kind, code, item, nav]);
  return error ? <ErrorBox message={error} /> : <Loading />;
}
