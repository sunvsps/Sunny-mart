import { describe, expect, it } from 'vitest';
// @ts-expect-error The production static server is a Node ESM file.
import { shortLinkTarget } from '../../server.mjs';
import { shareUrl } from '../components/ShareButton';
import { inLineBrowser } from './lineBrowser';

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

  it('keeps the full link for other pages', () => {
    expect(shareUrl('/board/abc', 'https://talatlukbaan.com/#/board')).toBe('https://talatlukbaan.com/?openExternalBrowser=1#/board/abc');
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
});
