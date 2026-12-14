/** Local development server (`npm run dev:api`). On Vercel, `api/index.ts` serves the same app. */
import type { Server } from 'node:http';
import app from './app.js';
import config from './config/index.js';
import { connectLocal } from './database/connect.js';
import { database } from './database/index.js';
import { migrate } from './database/migrations.js';
import { seed } from './database/seed.js';
import { clock } from './helpers/clock.js';

async function main() {
  const { db, description } = await connectLocal(config);
  database.connect(db);

  // First run convenience: bring the schema up to date and add demo data to an empty database.
  await migrate(db);
  const seeded = await seed(db, { today: clock.today() });

  const server: Server = app.listen(config.port, () => {
    console.log(`API running on http://localhost:${config.port}/api/v1 (${description})`);
    if (seeded.users) console.log('Seeded demo data. Sign in as manager@plant.test / demo1234');
  });

  const shutdown = () => server.close(() => void database.disconnect().then(() => process.exit(0)));
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((error) => {
  console.error('Failed to start the API:', error);
  process.exit(1);
});
