import dns from 'node:dns';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import {
  corsOptions,
  noSqlSanitizeMiddleware,
  apiIpRateLimiter,
  errorHandler
} from './middleware/security.js';
import { apiRouter } from './routes/api.js';

import { env } from './config/env.js';

dns.setDefaultResultOrder('ipv4first');

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'no-referrer' },
    hsts: env.nodeEnv === 'production'
      ? { maxAge: 15552000, includeSubDomains: true }
      : false
  }));
  app.use(cors(corsOptions()));
  app.use(express.json({ limit: '512kb' }));
  app.use(noSqlSanitizeMiddleware);
  app.use('/api', apiIpRateLimiter);

  app.use('/api', apiRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  app.use(errorHandler);
  return app;
}
