/**
 * Object id of PostgreSQL's DATE type. Both drivers are told to return DATE values
 * as the ISO text Postgres sends ('2026-03-24') instead of a JavaScript Date: a Date
 * is a point in time, so it would be created at local midnight and shift a calendar
 * day backwards on any server east of UTC.
 */
export const PG_DATE_OID = 1082;
export const keepDateAsText = (value: string) => value;

/**
 * The only seam between the application and a PostgreSQL driver.
 *
 * Repositories depend on this interface, never on `pg` directly, which lets the
 * same SQL run against a hosted server (Neon, Supabase, RDS) in production and
 * against PGlite (Postgres compiled to WebAssembly) in local development and tests.
 */
export interface Db {
  /** Runs one parameterised statement and returns its rows. */
  query<T = Record<string, unknown>>(sql: string, params?: readonly unknown[]): Promise<T[]>;
  /** Runs `work` inside BEGIN/COMMIT; any thrown error rolls the whole unit back. */
  transaction<T>(work: (tx: Db) => Promise<T>): Promise<T>;
  /** Runs a multi-statement script without parameters (migrations only). */
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}
