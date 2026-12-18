import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { ORPHAN_PHOTO_GRACE_MS, purgeOrphanPublicPhotos } from '../src/jobs.js';
import { resident, setupApp } from './helpers.js';

let ctx: Awaited<ReturnType<typeof setupApp>>;
beforeEach(async () => {
  if (ctx) {
    await ctx.app.close();
    await ctx.db.$disconnect();
  }
  ctx = await setupApp();
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.db.$disconnect();
});

const later = () => new Date(Date.now() + ORPHAN_PHOTO_GRACE_MS + 60_000);
const sweep = (now = later()) => purgeOrphanPublicPhotos({ db: ctx.db, storage: ctx.storage, log: ctx.app.log }, now);

describe('unused public photo cleanup', () => {
  it('deletes photos nothing uses once they are a day old, and keeps every photo still in use', async () => {
    const seller = await resident(ctx.app, '0811111111', 'เจ');
    const up = async () => (await seller.upload('/uploads')).json().url as string;
    const [kept, removedInEdit, neverSent, avatar] = [await up(), await up(), await up(), await up()];
    const listing = (await seller.call('POST', '/my/listings', { kind: 'used', title: 'โต๊ะพับ', category: 'ของใช้', condition: 'good', priceSatang: 30000, qty: 1, photoUrls: [kept, removedInEdit], pickup: ['A'] })).json();
    expect((await seller.call('PUT', `/my/listings/${listing.id}`, { kind: 'used', title: 'โต๊ะพับ', category: 'ของใช้', condition: 'good', priceSatang: 30000, qty: 1, photoUrls: [kept], pickup: ['A'] })).statusCode).toBe(200);
    await ctx.db.user.update({ where: { id: seller.me.id }, data: { avatarUrl: avatar } });
    const key = (url: string) => url.replace('/files/', '');

    // Fresh uploads are left alone: the seller may still be filling in the form.
    expect(await sweep(new Date())).toBe(0);

    expect(await sweep()).toBe(2);
    expect(ctx.storage.files.has(key(kept))).toBe(true);
    expect(ctx.storage.files.has(key(avatar))).toBe(true);
    expect(ctx.storage.files.has(key(removedInEdit))).toBe(false);
    expect(ctx.storage.files.has(key(neverSent))).toBe(false);
    expect((await ctx.app.inject({ method: 'GET', url: kept })).statusCode).toBe(200);
  });
});
