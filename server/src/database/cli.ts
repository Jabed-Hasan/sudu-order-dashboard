/**
 * Database tasks:  npm run db:migrate | db:seed | db:reset
 * Targets DATABASE_URL when set, otherwise the local embedded database.
 */
import config from '../config/index.js';
import { clock } from '../helpers/clock.js';
import { connectLocal } from './connect.js';
import { migrate } from './migrations.js';
import { DEMO_PASSWORD, DEMO_USERS, seed } from './seed.js';

const COMMANDS = ['migrate', 'seed', 'reset'] as const;
const command = process.argv[2] as (typeof COMMANDS)[number];
if (!COMMANDS.includes(command)) {
  console.error(`Usage: tsx server/src/database/cli.ts <${COMMANDS.join('|')}>`);
  process.exit(1);
}

const { db, description } = await connectLocal(config);
console.log(`Using ${description}`);

try {
  if (command === 'reset') {
    await db.exec('DROP TABLE IF EXISTS order_events, orders, users, schema_migrations CASCADE; DROP SEQUENCE IF EXISTS order_no_seq;');
    console.log('Dropped all tables.');
  }

  const applied = await migrate(db);
  console.log(applied.length ? `Applied migrations: ${applied.join(', ')}` : 'Schema is up to date.');

  if (command !== 'migrate') {
    const result = await seed(db, { today: clock.today() });
    if (result.users === 0) {
      console.log('Users already exist, so seeding was skipped. Run "npm run db:reset" to start over.');
    } else {
      console.log(`Seeded ${result.users} users and ${result.orders} orders. Password for every demo user: ${DEMO_PASSWORD}`);
      for (const user of DEMO_USERS) console.log(`  ${user.role.padEnd(8)} ${user.email}`);
    }
  }
} finally {
  await db.close();
}
