import dns from 'node:dns';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { connectDatabase } from './config/db.js';
import { loadKjvDataset } from './services/bibleService.js';
import { resumeIncompleteJobsOnBoot } from './services/ibsAnalysisService.js';

dns.setDefaultResultOrder('ipv4first');

async function main() {
  loadKjvDataset();
  const app = createApp();
  app.listen(env.port, () => {
    console.log(`[server] Listening on port ${env.port} (${env.nodeEnv})`);
  });

  // Connect to MongoDB without blocking port binding so Render health checks pass immediately
  connectDatabase()
    .then(async (dbConnected) => {
      if (dbConnected) {
        await resumeIncompleteJobsOnBoot();
      }
    })
    .catch((err) => {
      console.error('[db] Background init error:', err.message);
    });
}

main().catch((err) => {
  console.error('[server] Fatal startup error:', err.message);
  process.exit(1);
});
