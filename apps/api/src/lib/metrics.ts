export type Metrics = { startedAt: number; requests: number; errors: number; byRoute: Record<string, { requests: number; errors: number; totalMs: number }> };
export const metrics: Metrics = { startedAt: Date.now(), requests: 0, errors: 0, byRoute: Object.create(null) };
export function recordRequest(route: string, status: number, ms: number) {
  metrics.requests++;
  if (status >= 500) metrics.errors++;
  const row = metrics.byRoute[route] ??= { requests: 0, errors: 0, totalMs: 0 };
  row.requests++;
  row.totalMs += ms;
  if (status >= 500) row.errors++;
}
