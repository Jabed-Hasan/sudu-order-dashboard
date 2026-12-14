import type { Db } from './db.js';

/**
 * Forward-only, append-only migrations. Each runs once, inside a transaction,
 * and is recorded in `schema_migrations`. Never edit a shipped migration; add a new one.
 */
export const MIGRATIONS: ReadonlyArray<{ id: string; sql: string }> = [
  {
    id: '001_initial_schema',
    sql: /* sql */ `
      CREATE TABLE users (
        id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        email         TEXT        NOT NULL UNIQUE,
        name          TEXT        NOT NULL,
        password_hash TEXT        NOT NULL,
        role          TEXT        NOT NULL DEFAULT 'viewer'
                                  CHECK (role IN ('viewer', 'planner', 'manager')),
        created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      -- Human-readable order numbers (PO-2026-0001) come from their own sequence,
      -- so they stay gap-tolerant and never collide under concurrent inserts.
      CREATE SEQUENCE order_no_seq;

      CREATE TABLE orders (
        id           INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        order_no     TEXT        NOT NULL UNIQUE,
        product_name TEXT        NOT NULL CHECK (char_length(product_name) BETWEEN 2 AND 120),
        quantity     INTEGER     NOT NULL CHECK (quantity BETWEEN 1 AND 1000000),
        status       TEXT        NOT NULL DEFAULT 'pending'
                                 CHECK (status IN ('pending', 'in_progress', 'completed')),
        due_date     DATE        NOT NULL,
        completed_on DATE,
        version      INTEGER     NOT NULL DEFAULT 1 CHECK (version >= 1),
        created_by   INTEGER     REFERENCES users (id) ON DELETE SET NULL,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT completed_on_matches_status CHECK ((status = 'completed') = (completed_on IS NOT NULL))
      );

      -- Serves the dashboard's hottest questions: open work by due date, overdue, due this week.
      CREATE INDEX idx_orders_status_due ON orders (status, due_date);
      -- Newest-first listing with a stable tie-breaker for paging.
      CREATE INDEX idx_orders_created ON orders (created_at DESC, id DESC);

      -- Append-only audit trail: one row per creation and status change.
      CREATE TABLE order_events (
        id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        order_id    INTEGER     NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
        from_status TEXT,
        to_status   TEXT        NOT NULL,
        actor_id    INTEGER     REFERENCES users (id) ON DELETE SET NULL,
        at          TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX idx_order_events_order ON order_events (order_id, at);
    `,
  },
];

export async function migrate(db: Db): Promise<string[]> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id         TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  const applied = new Set((await db.query<{ id: string }>('SELECT id FROM schema_migrations')).map((row) => row.id));

  const ran: string[] = [];
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.id)) continue;
    await db.transaction(async (tx) => {
      await tx.exec(migration.sql);
      await tx.query('INSERT INTO schema_migrations (id) VALUES ($1)', [migration.id]);
    });
    ran.push(migration.id);
  }
  return ran;
}
