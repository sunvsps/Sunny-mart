import type { ReactNode } from 'react';

/** Two stacked receipts, drawn in the app's own colours. */
function ReceiptsArt() {
  return (
    <svg className="empty-orders-art" viewBox="0 0 240 120" aria-hidden="true">
      <path d="M12 52 L110 14 L232 72 L130 118 Z" fill="#cfe6da" />
      <path d="M6 42 L102 6 L226 62 L124 108 Z" fill="#f7faf8" stroke="#dce6df" strokeWidth="1.5" />
      <g stroke="#9fd3b8" strokeWidth="5" strokeLinecap="round">
        <path d="M46 40 L62 34" />
        <path d="M58 48 L116 26" />
        <path d="M72 55 L138 30" />
        <path d="M88 63 L152 38" />
        <path d="M106 71 L170 45" />
        <path d="M128 80 L162 66" />
      </g>
    </svg>
  );
}

/** Whole-page state for an order list with nothing in it yet. */
export function EmptyOrders({ title = 'ยังไม่มีรายการตอนนี้', hint, action }: { title?: string; hint: string; action?: ReactNode }) {
  return (
    <div className="empty-orders" role="status">
      <ReceiptsArt />
      <b>{title}</b>
      <p>{hint}</p>
      {action}
    </div>
  );
}
