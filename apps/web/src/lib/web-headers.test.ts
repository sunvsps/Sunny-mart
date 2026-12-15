import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error The production static server is a Node ESM file.
import { parseGlobalHeaders } from '../../server.mjs';

describe('web response headers', () => {
  const headers = parseGlobalHeaders(readFileSync(new URL('../../public/_headers', import.meta.url), 'utf8')) as Record<string, string>;
  const directives = Object.fromEntries((headers['Content-Security-Policy'] ?? '').split(';').map((part: string) => {
    const [name, ...sources] = part.trim().split(/\s+/);
    return [name, sources];
  })) as Record<string, string[]>;

  it('allows Google Identity Services while retaining the script allowlist', () => {
    expect(directives['script-src']).toContain('https://accounts.google.com/gsi/client');
    expect(directives['frame-src']).toContain('https://accounts.google.com/gsi/');
    expect(directives['style-src']).toContain('https://accounts.google.com/gsi/style');
    expect(directives['connect-src']).toContain('https:');
    expect(directives['script-src']).not.toContain('*');
  });
});
