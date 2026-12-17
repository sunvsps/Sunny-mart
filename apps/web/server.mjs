import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dist = fileURLToPath(new URL('./dist/', import.meta.url));
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
};

// The web app uses a single global rule, also understood by Cloudflare Pages.
export function parseGlobalHeaders(source) {
  const lines = source.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.shift() !== '/*') throw new Error('Expected a global _headers rule');
  return Object.fromEntries(lines.map((line) => {
    const colon = line.indexOf(':');
    if (colon < 1) throw new Error('Invalid _headers entry');
    return [line.slice(0, colon), line.slice(colon + 1).trim()];
  }));
}

/**
 * Short share link → the app's hash route: /s/<shop>[/<menu item>] for food, /m/<listing> for the
 * marketplace, 8 hex characters each, and /go for the home page. Inside LINE's in-app browser it also asks LINE to open the
 * page in the phone's own browser.
 */
const SHORT_LINK = /^\/(?:s\/[0-9a-f]{8}(?:\/[0-9a-f]{8})?|m\/[0-9a-f]{8})\/?$/i;
export function shortLinkTarget(pathname, userAgent = '') {
  // /go: the app's home page, always asking LINE to open the phone's own browser.
  if (/^\/go\/?$/i.test(pathname)) return '/?openExternalBrowser=1';
  if (!SHORT_LINK.test(pathname)) return null;
  const route = pathname.toLowerCase().replace(/\/$/, '');
  return `/${/\bLine\//i.test(userAgent) ? '?openExternalBrowser=1' : ''}#${route}`;
}

export async function createWebServer() {
  const headers = parseGlobalHeaders(await readFile(resolve(dist, '_headers'), 'utf8'));
  return createServer(async (req, res) => {
    for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    try {
      let pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
      const target = shortLinkTarget(pathname, req.headers['user-agent']);
      if (target) {
        res.writeHead(302, { Location: target, 'Cache-Control': 'no-store', Vary: 'User-Agent' }).end();
        return;
      }
      // A service worker from an older deploy may answer /s/… or /m/… with the app shell, whose
      // relative asset URLs then point under it. Serve those from the root.
      pathname = pathname.replace(/^\/[sm]\/(?:[0-9a-f]{8}\/)*/i, '/');
      const file = resolve(dist, '.' + (pathname === '/' ? '/index.html' : pathname));
      if (!file.startsWith(resolve(dist) + sep) || pathname.split('/').some((part) => part.startsWith('.'))) {
        res.writeHead(404).end();
        return;
      }
      const info = await stat(file);
      if (!info.isFile()) {
        res.writeHead(404).end();
        return;
      }
      res.setHeader('Content-Type', types[extname(file)] ?? 'application/octet-stream');
      // Vite fingerprints files in assets. Revalidate the shell and worker on each load.
      res.setHeader('Cache-Control', pathname.startsWith('/assets/') && /-[\w-]{8,}\.[\w]+$/.test(pathname)
        ? 'public, max-age=31536000, immutable' : 'no-cache');
      res.setHeader('Content-Length', info.size);
      if (req.method === 'HEAD') res.end();
      else createReadStream(file).on('error', () => res.destroy()).pipe(res);
    } catch {
      res.writeHead(404).end();
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const server = await createWebServer();
  server.listen(Number(process.env.PORT ?? 5173), '0.0.0.0', () => {
    console.log('Web server listening on port ' + (process.env.PORT ?? 5173));
  });
}
