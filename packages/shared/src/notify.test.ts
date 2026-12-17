import { describe, expect, it } from 'vitest';
import { loudest, notificationLevel } from './notify.js';

describe('notification levels', () => {
  it('rings loudest for what must not be missed', () => {
    expect(notificationLevel('order_new')).toBe('urgent');
    expect(notificationLevel('order_pay_requested')).toBe('urgent');
    expect(notificationLevel('order_accepted')).toBe('normal');
    expect(notificationLevel('post_comment')).toBe('silent');
    expect(notificationLevel('something_new')).toBe('silent');
  });
  it('picks the loudest of several', () => {
    expect(loudest([])).toBeNull();
    expect(loudest(['silent', undefined, 'normal'])).toBe('normal');
    expect(loudest(['normal', 'urgent', 'silent'])).toBe('urgent');
  });
});
