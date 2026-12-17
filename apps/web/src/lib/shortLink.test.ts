import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
// @ts-expect-error The production static server is a Node ESM file.
import { shortLinkTarget } from '../../server.mjs';
import { shareUrl } from '../components/ShareButton';
import { externalBrowserName, inLineBrowser, LINE_SHEET_PAUSE_MS, lineSheetDue } from './lineBrowser';

const SHOP = 'd7e5b16b-e8f3-43f0-a8dd-3d9e9b30fb3c';
const ITEM = '0a1b2c3d-1111-4222-8333-444455556666';
const LINE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.20.0';
const SAFARI_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

describe('short share links', () => {
  it('shares a shop or a menu item as a short link', () => {
    const base = `https://talatlukbaan.com/#/shop/${SHOP}`;
    expect(shareUrl(`/shop/${SHOP}`, base)).toBe('https://talatlukbaan.com/s/d7e5b16b');
    expect(shareUrl(`/shop/${SHOP}?item=${ITEM}`, base)).toBe('https://talatlukbaan.com/s/d7e5b16b/0a1b2c3d');
  });

  it('shares a market listing as a short link', () => {
    expect(shareUrl(`/market/item/${ITEM}`, 'https://talatlukbaan.com/#/market')).toBe('https://talatlukbaan.com/m/0a1b2c3d');
  });

  it('keeps the full link for other pages, without LINE\'s parameter', () => {
    expect(shareUrl('/board/abc', 'https://talatlukbaan.com/#/board')).toBe('https://talatlukbaan.com/#/board/abc');
  });

  it('redirects to the app, asking LINE to open the phone browser', () => {
    expect(shortLinkTarget('/s/d7e5b16b', SAFARI_UA)).toBe('/#/s/d7e5b16b');
    expect(shortLinkTarget('/s/D7E5B16B/0a1b2c3d/', SAFARI_UA)).toBe('/#/s/d7e5b16b/0a1b2c3d');
    expect(shortLinkTarget('/s/d7e5b16b', LINE_UA)).toBe('/?openExternalBrowser=1#/s/d7e5b16b');
    expect(shortLinkTarget('/m/0A1B2C3D', LINE_UA)).toBe('/?openExternalBrowser=1#/m/0a1b2c3d');
    expect(shortLinkTarget('/m/0a1b2c3d/d7e5b16b', SAFARI_UA)).toBeNull();
    expect(shortLinkTarget('/s/assets/index.js', SAFARI_UA)).toBeNull();
    expect(shortLinkTarget('/s/xyz', SAFARI_UA)).toBeNull();
  });

  it('recognises LINE in-app browser', () => {
    expect(inLineBrowser(LINE_UA)).toBe(true);
    expect(inLineBrowser(SAFARI_UA)).toBe(false);
  });

  it('names the phone browser', () => {
    expect(externalBrowserName(LINE_UA)).toBe('Safari');
    expect(externalBrowserName('Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/131.0 Mobile Safari/537.36 Line/14.20.0')).toBe('Chrome');
  });

  it('shows the explaining sheet again a week after someone stayed in LINE', () => {
    const now = 1_800_000_000_000;
    expect(lineSheetDue(null, now)).toBe(true);
    expect(lineSheetDue(String(now - 1000), now)).toBe(false);
    expect(lineSheetDue(String(now - LINE_SHEET_PAUSE_MS), now)).toBe(true);
    expect(lineSheetDue('junk', now)).toBe(true);
  });
});

describe('short link script in the app shell', () => {
  const source = readFileSync(new URL('../../public/short-link.js', import.meta.url), 'utf8');
  const run = (href: string, userAgent: string) => {
    let target: string | null = null;
    const url = new URL(href, 'https://talatlukbaan.com');
    const location = { pathname: url.pathname, search: url.search, hash: url.hash, replace: (to: string) => { target = to; } };
    new Function('location', 'navigator', source)(location, { userAgent });
    return target;
  };

  it('goes to the same hash route as the server redirect', () => {
    for (const [path, ua] of [['/m/9B89F0CF', SAFARI_UA], ['/m/9b89f0cf/', LINE_UA], ['/s/d7e5b16b/0a1b2c3d', SAFARI_UA], ['/s/d7e5b16b', LINE_UA]] as const) {
      expect(run(path, ua)).toBe(shortLinkTarget(path, ua));
    }
  });

  it('leaves other pages alone', () => {
    expect(run('/', SAFARI_UA)).toBeNull();
    expect(run('/m/assets/index.js', SAFARI_UA)).toBeNull();
    expect(run('/s/xyz', SAFARI_UA)).toBeNull();
  });

  it('sends the bare home page opened in LINE to the phone browser', () => {
    expect(run('/', LINE_UA)).toBe('/?openExternalBrowser=1');
    expect(run('/?utm_source=line', LINE_UA)).toBe('/?utm_source=line&openExternalBrowser=1');
  });

  it('leaves the home page alone outside LINE, with a hash route, or once LINE was asked', () => {
    expect(run('/', SAFARI_UA)).toBeNull();
    expect(run('/#/login?line=ready', LINE_UA)).toBeNull();
    expect(run('/#/market', LINE_UA)).toBeNull();
    expect(run('/?openExternalBrowser=1', LINE_UA)).toBeNull();
  });
});
