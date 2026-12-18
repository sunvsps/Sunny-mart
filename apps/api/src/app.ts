import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import { z, ZodError } from 'zod';
import type { Db, User } from './db.js';
import type { Env } from './env.js';
import { FieldCipher } from './lib/crypto.js';
import { HttpError, forbidden, unauthorized } from './lib/errors.js';
import { BrevoEmail, ConsoleEmail, ConsoleSms, DisabledEmail, DisabledSms, ThsmsSms, type EmailSender, type SmsSender } from './lib/sms.js';
import { LocalStorage, MAX_UPLOAD_BYTES, R2Storage, type Storage } from './lib/storage.js';
import { TokenService } from './lib/tokens.js';
import { DisabledPush, Pusher, WebPushSender, type PushSender } from './lib/push.js';
import { setPusher } from './lib/notifications.js';
import { pushRoutes } from './routes/push.js';
import { adminRoutes } from './routes/admin.js';
import { adminContentRoutes } from './routes/admin-content.js';
import { adminAccounts } from './lib/admin-accounts.js';
import { metrics, recordRequest } from './lib/metrics.js';
import { fileRoutes } from './routes/files.js';
import { neighbourhoodRoutes } from './routes/neighbourhood.js';
import { listingRoutes } from './routes/listings.js';
import { myShopRoutes } from './routes/my-shop.js';
import { orderRoutes } from './routes/orders.js';
import { salesRoutes } from './routes/sales.js';
import { shopRoutes } from './routes/shops.js';
import { authRoutes } from './routes/auth.js';
import { meRoutes } from './routes/me.js';

declare module 'fastify' {
  interface FastifyInstance {
    deps: AppDeps;
    authenticate: (req: FastifyRequest) => Promise<void>;
    authenticateAdmin: (req: FastifyRequest) => Promise<void>;
    browseAuthenticate: (req: FastifyRequest) => Promise<void>;
  }
  interface FastifyRequest {
    user?: User;
    adminIdentity?: { username: string };
  }
}

export type AppDeps = {
  env: Env;
  db: Db;
  sms: SmsSender;
  mail: EmailSender;
  storage: Storage;
  cipher: FieldCipher;
  tokens: TokenService;
  push: PushSender;
};

function smsSender(env: Env, log: FastifyBaseLogger): SmsSender {
  const thsmsKey = env.THSMS_API_KEY ?? env.THSMS_API_TOKEN;
  if (env.SMS_PROVIDER === 'thsms' && thsmsKey && env.THSMS_SENDER) {
    return new ThsmsSms(thsmsKey, env.THSMS_SENDER, env.THSMS_API_URL, env.THSMS_MESSAGE_TYPE);
  }
  if (env.SMS_PROVIDER === 'disabled') return new DisabledSms();
  return new ConsoleSms(log);
}

export async function buildApp(opts: { env: Env; db: Db; sms?: SmsSender; mail?: EmailSender; storage?: Storage; push?: PushSender; logger?: boolean }): Promise<FastifyInstance> {
  const app = Fastify({
    logger:
      opts.logger === false
        ? false
        : {
            level: opts.env.NODE_ENV === 'production' ? 'info' : 'debug',
            // PDPA: request logs carry user ids only — never phones, OTP codes, tokens or chat text.
            redact: {
              paths: ['req.url', 'req.headers.authorization', 'req.headers.cookie', '*.phone', '*.email', '*.password', '*.code', '*.credential', '*.refreshToken', '*.signupToken', 'otpDev'],
              censor: '[redacted]',
            },
          },
    trustProxy: true,
  });

  const deps: AppDeps = {
    env: opts.env,
    db: opts.db,
    sms: opts.sms ?? smsSender(opts.env, app.log),
    mail: opts.mail ?? (opts.env.BREVO_API_KEY && opts.env.BREVO_SENDER_EMAIL
      ? new BrevoEmail(opts.env.BREVO_API_KEY, opts.env.BREVO_SENDER_EMAIL, opts.env.BREVO_SENDER_NAME)
      : opts.env.NODE_ENV === 'production' ? new DisabledEmail() : new ConsoleEmail(app.log)),
    storage: opts.storage ?? (opts.env.STORAGE_PROVIDER !== 'local' && opts.env.R2_BUCKET_NAME && opts.env.R2_ENDPOINT && opts.env.R2_ACCESS_KEY_ID && opts.env.R2_SECRET_ACCESS_KEY
      ? new R2Storage(opts.env.R2_BUCKET_NAME, opts.env.R2_ENDPOINT, opts.env.R2_ACCESS_KEY_ID, opts.env.R2_SECRET_ACCESS_KEY)
      : new LocalStorage(opts.env.UPLOAD_DIR)),
    cipher: new FieldCipher(opts.env.DATA_ENCRYPTION_KEY),
    tokens: new TokenService(opts.env.JWT_SECRET),
    push: opts.push ?? (opts.env.VAPID_PUBLIC_KEY && opts.env.VAPID_PRIVATE_KEY && opts.env.VAPID_SUBJECT
      ? new WebPushSender({ subject: opts.env.VAPID_SUBJECT, publicKey: opts.env.VAPID_PUBLIC_KEY, privateKey: opts.env.VAPID_PRIVATE_KEY })
      : new DisabledPush()),
  };
  app.decorate('deps', deps);
  const pusher = new Pusher(deps.db, deps.push, app.log);
  setPusher(pusher);
  app.addHook('onResponse', async (req, reply) => {
    const started = (req as typeof req & { metricsStarted?: number }).metricsStarted ?? Date.now();
    recordRequest(req.routeOptions.url ?? 'unmatched', reply.statusCode, Date.now() - started);
  });
  app.addHook('onRequest', async (req) => {
    (req as typeof req & { metricsStarted?: number }).metricsStarted = Date.now();
  });

  const allowedOrigins = opts.env.WEB_ORIGIN.split(',').map((origin) => origin.trim()).filter(Boolean);
  await app.register(cors, { origin: allowedOrigins, credentials: true });
  app.addHook('onSend', async (_req, reply) => {
    reply.header('x-content-type-options', 'nosniff');
    reply.header('x-frame-options', 'DENY');
    reply.header('referrer-policy', 'no-referrer');
    reply.header('permissions-policy', 'camera=(), microphone=(), geolocation=()');
    if (opts.env.NODE_ENV === 'production') reply.header('strict-transport-security', 'max-age=31536000; includeSubDomains');
  });
  await app.register(rateLimit, { max: 300, timeWindow: '1 minute' });
  await app.register(multipart, { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } });

  // All :id routes address UUID records. Reject stale pre-migration links before querying Postgres.
  const idParam = z.object({ id: z.uuid().optional() });
  app.addHook('preValidation', async req => { idParam.parse(req.params); });
  app.decorateRequest('user', undefined);
  app.decorateRequest('adminIdentity', undefined);
  app.decorate('authenticate', async (req) => {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw unauthorized();
    let userId: string;
    try {
      ({ userId } = await deps.tokens.verifyAccess(header.slice(7)));
    } catch {
      throw unauthorized();
    }
    if (!z.string().uuid().safeParse(userId).success) throw unauthorized();
    const user = await deps.db.user.findUnique({ where: { id: userId } });
    if (!user || user.status === 'deleted') throw unauthorized();
    if (user.status === 'suspended') throw forbidden('suspended', 'บัญชีนี้ถูกพักการใช้งาน ติดต่อแอดมินคอนโด');
    req.user = user;
  });
  app.decorate('authenticateAdmin', async (req) => {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw unauthorized();
    try {
      const { username } = await deps.tokens.verifyAdminAccess(header.slice(7));
      // Removing a login from the environment ends its sessions at once.
      if (!adminAccounts(deps.env).some((a) => a.username === username)) throw new Error('admin credential removed');
      req.adminIdentity = { username };
    } catch {
      throw unauthorized();
    }
  });
  app.decorate('browseAuthenticate', async (req) => {
    if (req.headers.authorization) await app.authenticate(req);
  });

  app.setErrorHandler((err, req, reply) => {
    // Users only ever see plain Thai sentences. Our schemas carry Thai messages; anything else
    // (a library default such as "Required") stays in the log and the user gets a plain sentence.
    if (err instanceof ZodError) {
      const first = err.issues[0];
      const thai = first?.message && /[\u0E00-\u0E7F]/.test(first.message) ? first.message : null;
      if (!thai) req.log.info({ path: first?.path?.join('.'), issue: first?.message }, 'invalid input');
      return reply.status(400).send({ error: { code: 'invalid_input', message: thai ?? 'ข้อมูลไม่ถูกต้อง กรุณาตรวจสอบแล้วลองใหม่' } });
    }
    if (err instanceof HttpError) {
      return reply.status(err.statusCode).send({ error: { code: err.code, message: err.message, ...err.extra } });
    }
    const status = (err as { statusCode?: number }).statusCode;
    if (status === 429) {
      return reply.status(429).send({ error: { code: 'too_many_requests', message: 'ทำรายการถี่เกินไป ลองใหม่อีกครั้งในอีกสักครู่' } });
    }
    // Framework errors (file too large, broken request body): the detail goes to the log only.
    if (status === 413) {
      req.log.info({ err: (err as Error).message }, 'request too large');
      return reply.status(413).send({ error: { code: 'too_large', message: 'ไฟล์ใหญ่เกินไป ลองใช้รูปที่เล็กลง' } });
    }
    if (status && status >= 400 && status < 500) {
      req.log.info({ err: (err as Error).message, status }, 'bad request');
      return reply.status(status).send({ error: { code: 'bad_request', message: 'ข้อมูลไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง' } });
    }
    req.log.error({ err }, 'unhandled error');
    return reply.status(500).send({ error: { code: 'internal', message: 'ระบบขัดข้อง ลองใหม่อีกครั้ง' } });
  });

  app.setNotFoundHandler((_req, reply) => reply.status(404).send({ error: { code: 'not_found', message: 'ไม่พบหน้าที่ต้องการ' } }));

  app.get('/health', async () => {
    const started = Date.now();
    await deps.db.$queryRaw`SELECT 1`;
    return { ok: true, dbMs: Date.now() - started, uptimeSeconds: Math.round(process.uptime()), requests: metrics.requests, errors: metrics.errors };
  });
  app.get('/ready', async () => {
    await deps.db.$queryRaw`SELECT 1`;
    return { ready: true };
  });

  await app.register(authRoutes, { prefix: '/auth' });
  await app.register(meRoutes);
  await app.register(pushRoutes(pusher));
  await app.register(fileRoutes);
  await app.register(shopRoutes);
  await app.register(myShopRoutes);
  await app.register(orderRoutes);
  await app.register(salesRoutes);
  await app.register(listingRoutes);
  await app.register(neighbourhoodRoutes);
  await app.register(adminRoutes);
  await app.register(adminContentRoutes);

  return app;
}
