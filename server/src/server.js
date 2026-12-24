import dns from 'node:dns';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { connectDatabase } from './config/db.js';
import { loadKjvDataset } from './services/bibleService.js';
import { resumeIncompleteJobsOnBoot } from './services/ibsAnalysisService.js';

dns.setDefaultResultOrder('ipv4first');

async function main() {
  loadKjvDataset();
  const dbConnected = await connectDatabase();
  if (dbConnected) {
    await resumeIncompleteJobsOnBoot();
  }
  const app = createApp();
  app.listen(env.port, () => {
    console.log(`[server] Listening on port ${env.port} (${env.nodeEnv})`);
  });
}

main().catch((err) => {
  console.error('[server] Fatal startup error:', err.message);
  process.exit(1);
});
