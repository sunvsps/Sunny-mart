/**
 * Shared copy of what GET requests last returned, per path, for this signed-in session.
 *
 * - A screen opened again shows what it had at once, then refreshes in the background.
 * - Screens asking for the same path at the same moment share one request.
 * - Every screen showing a path gets the newer data whichever of them fetched it.
 *
 * Kept free of React so it can be tested on its own.
 */

/** `at`: when the data was true on the server (a fetch counts from when it started). */
type Entry = { data: unknown; at: number };
type Listener = (data: unknown) => void;

/** Enough for every screen of a session; the least recently used path goes first. */
const MAX_ENTRIES = 120;

const entries = new Map<string, Entry>();
const inflight = new Map<string, { p: Promise<unknown>; startedAt: number }>();
const listeners = new Map<string, Set<Listener>>();
/** When a path was last dropped: an answer to a request started before that is out of date. */
const dropped = new Map<string, number>();
/** Bumped on clear, so a request started for the previous user never lands in the new cache. */
let generation = 0;

export function readCache<T>(path: string): { data: T; at: number } | undefined {
  const e = entries.get(path);
  if (!e) return undefined;
  entries.delete(path);
  entries.set(path, e);
  return e as { data: T; at: number };
}

export function writeCache<T>(path: string, data: T, at = Date.now()) {
  entries.delete(path);
  entries.set(path, { data, at });
  while (entries.size > MAX_ENTRIES) entries.delete(entries.keys().next().value!);
  listeners.get(path)?.forEach((l) => l(data));
}

/**
 * Fetch `path`, joining a request for it already on its way if that one started at or after
 * `notBefore` (pass Date.now() after a change, so an answer from before it is not reused).
 * An answer is kept only if nothing newer has been stored for the path meanwhile.
 */
export function fetchShared<T>(path: string, load: (path: string) => Promise<T>, notBefore = -Infinity): Promise<T> {
  const running = inflight.get(path);
  if (running && running.startedAt >= notBefore) return running.p as Promise<T>;
  const gen = generation;
  const startedAt = Date.now();
  const p: Promise<T> = load(path)
    .then((data) => {
      const have = entries.get(path);
      if (gen === generation && !(have && have.at > startedAt) && !((dropped.get(path) ?? -Infinity) > startedAt)) writeCache(path, data, startedAt);
      return data;
    })
    .finally(() => {
      if (inflight.get(path)?.p === p) inflight.delete(path);
    });
  inflight.set(path, { p, startedAt });
  return p;
}

export function subscribeCache(path: string, l: Listener): () => void {
  let set = listeners.get(path);
  if (!set) listeners.set(path, (set = new Set()));
  set.add(l);
  return () => {
    set.delete(l);
    if (!set.size) listeners.delete(path);
  };
}

/**
 * Forget the paths `match` picks after a change to them (e.g. a post edited or deleted), so the next
 * screen that opens one loads it fresh instead of showing the old copy first.
 */
export function dropCache(match: (path: string) => boolean) {
  const now = Date.now();
  for (const path of new Set([...entries.keys(), ...inflight.keys()])) {
    if (!match(path)) continue;
    entries.delete(path);
    inflight.delete(path);
    dropped.set(path, now);
  }
}

/** Forget everything: on sign-in, sign-out or an expired session, so no one sees another user's data. */
export function clearApiCache() {
  generation++;
  entries.clear();
  inflight.clear();
  dropped.clear();
}
