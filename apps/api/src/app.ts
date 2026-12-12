import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import type { Db, User } from './db.js';
import type { Env } from './env.js';
import { FieldCipher } from './lib/crypto.js';
import { HttpError, forbidden, unauthorized } from './lib/errors.js';
import { ConsoleSms, type SmsSender } from './lib/sms.js';
import { TokenService } from './lib/tokens.js';
import { authRoutes } from './routes/auth.js';
import { meRoutes } from './routes/me.js';

declare module 'fastify' {
  interface FastifyInstance {
    deps: AppDeps;
    authenticate: (req: FastifyRequest) => Promise<void>;
  }
  interface FastifyRequest {
    user?: User;
  }
}

export type AppDeps = {
  env: Env;
  db: Db;
  sms: SmsSender;
  cipher: FieldCipher;
  tokens: TokenService;
};

export async function buildApp(opts: { env: Env; db: Db; sms?: SmsSender; logger?: boolean }): Promise<FastifyInstance> {
  const app = Fastify({
    logger:
      opts.logger === false
        ? false
        : {
            level: opts.env.NODE_ENV === 'production' ? 'info' : 'debug',
            // PDPA: request logs carry user ids only — never phones, OTP codes, tokens or chat text.
            redact: {
              paths: ['req.headers.authorization', '*.phone', '*.code', '*.refreshToken', '*.signupToken', 'otpDev'],
              censor: '[redacted]',
            },
          },
    trustProxy: true,
  });

  const deps: AppDeps = {
    env: opts.env,
    db: opts.db,
    sms: opts.sms ?? new ConsoleSms(app.log),
    cipher: new FieldCipher(opts.env.DATA_ENCRYPTION_KEY),
    tokens: new TokenService(opts.env.JWT_SECRET),
  };
  app.decorate('deps', deps);

  await app.register(cors, { origin: opts.env.WEB_ORIGIN.split(','), credentials: false });
  await app.register(rateLimit, { max: 300, timeWindow: '1 minute' });

  app.decorateRequest('user', undefined);
  app.decorate('authenticate', async (req) => {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw unauthorized();
    let userId: string;
    try {
      ({ userId } = await deps.tokens.verifyAccess(header.slice(7)));
    } catch {
      throw unauthorized();
    }
    const user = await deps.db.user.findUnique({ where: { id: userId } });
    if (!user || user.status === 'deleted') throw unauthorized();
    if (user.status === 'suspended') throw forbidden('suspended', 'บัญชีนี้ถูกพักการใช้งาน ติดต่อแอดมินคอนโด');
    req.user = user;
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof ZodError) {
      const first = err.issues[0];
      return reply.status(400).send({ error: { code: 'invalid_input', message: first?.message ?? 'ข้อมูลไม่ถูกต้อง' } });
    }
    if (err instanceof HttpError) {
      return reply.status(err.statusCode).send({ error: { code: err.code, message: err.message } });
    }
    const status = (err as { statusCode?: number }).statusCode;
    if (status === 429) {
      return reply.status(429).send({ error: { code: 'too_many_requests', message: 'ทำรายการถี่เกินไป ลองใหม่อีกครั้งในอีกสักครู่' } });
    }
    req.log.error({ err }, 'unhandled error');
    return reply.status(500).send({ error: { code: 'internal', message: 'ระบบขัดข้อง ลองใหม่อีกครั้ง' } });
  });

  app.get('/health', async () => {
    await deps.db.$queryRaw`SELECT 1`;
    return { ok: true };
  });

  await app.register(authRoutes, { prefix: '/auth' });
  await app.register(meRoutes);

  return app;
}
