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

dns.setDefaultResultOrder('ipv4first');

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(helmet());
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
