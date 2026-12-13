import { config } from './config.js';
import { getDefaultDb } from './db/index.js';
import { seedInitialData } from './db/seed.js';
import { createApp } from './app.js';

async function start() {
  const ctx = getDefaultDb();
  await seedInitialData(ctx);

  const app = createApp({ db: ctx.db, client: ctx.client });
  app.listen(config.port, () => {
    console.log(`Lotus Inventory API listening on http://localhost:${config.port}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
