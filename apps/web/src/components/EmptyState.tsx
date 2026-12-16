import type { ReactNode } from 'react';
import { NavIcon, type NavIconName } from './navIcons';

/** Empty page: an icon, a title, a line of help and one action, shown in the page flow
 * (never as a fixed bar, so it cannot cover the footer). */
export function EmptyState({ icon, title, hint, action }: { icon: NavIconName; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="empty-state">
      <span className="empty-state-ic">
        <NavIcon n={icon} />
      </span>
      <b>{title}</b>
      {hint && <span className="meta">{hint}</span>}
      {action}
    </div>
  );
}
