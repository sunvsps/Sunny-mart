import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearApiCache, dropCache, fetchShared, readCache, subscribeCache, writeCache } from './apiCache';

const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
};

beforeEach(() => {
  clearApiCache();
  vi.useRealTimers();
});

describe('apiCache', () => {
  it('shares one request between screens asking at the same time', async () => {
    const load = vi.fn(async () => ({ n: 1 }));
    const [a, b] = await Promise.all([fetchShared('/x', load), fetchShared('/x', load)]);
    expect(load).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
    expect(readCache('/x')?.data).toEqual({ n: 1 });
  });

  it('starts a new request when asked not to reuse one from before a change', async () => {
    vi.useFakeTimers({ now: 1000 });
    const first = deferred<string>();
    const load = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValueOnce('after');
    const old = fetchShared('/x', load);
    vi.setSystemTime(2000);
    await fetchShared('/x', load, Date.now());
    expect(load).toHaveBeenCalledTimes(2);
    // The older answer arrives last but must not replace the newer one.
    first.resolve('before');
    await old;
    expect(readCache('/x')?.data).toBe('after');
  });

  it('keeps a local update over an answer requested before it', async () => {
    vi.useFakeTimers({ now: 1000 });
    const req = deferred<string>();
    const p = fetchShared('/x', () => req.promise);
    vi.setSystemTime(1500);
    writeCache('/x', 'from action');
    req.resolve('stale');
    await p;
    expect(readCache('/x')?.data).toBe('from action');
  });

  it('tells every subscriber of a path about new data', () => {
    const a = vi.fn();
    const b = vi.fn();
    const other = vi.fn();
    subscribeCache('/x', a);
    const off = subscribeCache('/x', b);
    subscribeCache('/y', other);
    off();
    writeCache('/x', 5);
    expect(a).toHaveBeenCalledWith(5);
    expect(b).not.toHaveBeenCalled();
    expect(other).not.toHaveBeenCalled();
  });

  it('drops everything on clear, including answers still on their way', async () => {
    writeCache('/x', 'mine');
    const req = deferred<string>();
    const p = fetchShared('/y', () => req.promise);
    clearApiCache();
    req.resolve('previous user');
    await p;
    expect(readCache('/x')).toBeUndefined();
    expect(readCache('/y')).toBeUndefined();
  });

  it('drops matching paths after a change, and ignores answers requested before it', async () => {
    writeCache('/posts?sort=new', ['old']);
    writeCache('/posts/1', 'old post');
    writeCache('/shops', 'keep');
    const req = deferred<string>();
    const p = fetchShared('/posts/2', () => req.promise);
    await new Promise((r) => setTimeout(r, 2));
    dropCache((path) => path.startsWith('/posts'));
    req.resolve('from before the change');
    await p;
    expect(readCache('/posts?sort=new')).toBeUndefined();
    expect(readCache('/posts/1')).toBeUndefined();
    expect(readCache('/posts/2')).toBeUndefined();
    expect(readCache('/shops')?.data).toBe('keep');
    await new Promise((r) => setTimeout(r, 2));
    await fetchShared('/posts/2', async () => 'fresh');
    expect(readCache('/posts/2')?.data).toBe('fresh');
  });

  it('forgets the least recently used paths past its limit', () => {
    for (let i = 0; i < 130; i++) writeCache(`/p${i}`, i);
    readCache('/p0'); // gone already: it was the oldest
    expect(readCache('/p0')).toBeUndefined();
    expect(readCache('/p129')?.data).toBe(129);
    expect(readCache('/p10')?.data).toBe(10);
  });
});
