import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import { ENV } from './config/env.js';
import { errorHandler } from './modules/v1/errors.js';
import { v1Routes } from './modules/v1/routes.js';

export function buildApp() {
  const app = Fastify({
    logger: ENV.NODE_ENV !== 'test',
    bodyLimit: 1024 * 1024,
  });

  app.decorateRequest('authUser', null);
  app.decorateRequest('authTokenId', null);
  app.decorateRequest('authTokenExpiresAt', null);
  app.register(helmet, { crossOriginResourcePolicy: { policy: 'cross-origin' } });
  app.register(cors, {
    origin: ENV.FRONTEND_ORIGIN,
    credentials: true,
  });
  app.register(rateLimit, { global: false });
  app.register(multipart, {
    limits: { fileSize: 10 * 1024 * 1024, files: 1, parts: 2 },
  });

  app.get('/api/health', async () => ({ status: 'ok', timestamp: new Date().toISOString() }));
  app.register(v1Routes, { prefix: '/api/v1' });

  errorHandler(app);
  return app;
}

export const app = buildApp();
