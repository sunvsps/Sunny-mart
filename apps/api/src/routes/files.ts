import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { notFound } from '../lib/errors.js';
import { MIME_BY_EXT } from '../lib/storage.js';
import { readImageUpload } from '../lib/upload.js';

const SAMPLE_MENU_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#fff1c2"/><circle cx="200" cy="150" r="70" fill="#ffc61a"/><text x="200" y="265" font-family="sans-serif" font-size="22" text-anchor="middle" fill="#6e6650">ภาพตัวอย่าง</text></svg>`;

/** Public photos (menu, shop, listing). Delivery photos and slips are served by the order routes. */
export const fileRoutes: FastifyPluginAsync = async (app) => {
  const { storage } = app.deps;

  app.post('/uploads', { preHandler: app.authenticate, config: { rateLimit: { max: 60, timeWindow: '10 minutes' } } }, async (req, reply) => {
    const { file } = await readImageUpload(req);
    const key = await storage.put('public', file!.ext, file!.data);
    reply.status(201);
    return { url: `/files/${key}` };
  });

  app.get('/files/public/:name', async (req, reply) => {
    const { name } = z.object({ name: z.string().regex(/^[\w-]+\.(jpg|png|webp|heic)$/) }).parse(req.params);
    const data = await storage.get(`public/${name}`);
    if (!data) throw notFound('ไม่พบรูป');
    return reply
      .header('content-type', MIME_BY_EXT[name.split('.').pop()!] ?? 'image/jpeg')
      .header('cache-control', 'public, max-age=31536000, immutable')
      .send(data);
  });

  app.get('/files/chat/:name', { preHandler: app.authenticate }, async (req, reply) => {
    const { name } = z.object({ name: z.string().regex(/^[\w-]+\.(jpg|png|webp|heic)$/) }).parse(req.params);
    const data = await storage.get(`private/${name}`);
    if (!data) throw notFound('ไม่พบรูป');
    return reply.header('content-type', MIME_BY_EXT[name.split('.').pop()!] ?? 'image/jpeg').header('cache-control', 'private, no-store').send(data);
  });

  app.get('/files/sample/menu.svg', async (_req, reply) =>
    reply.header('content-type', 'image/svg+xml').header('cache-control', 'public, max-age=86400').send(SAMPLE_MENU_SVG),
  );
};
