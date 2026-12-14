import { z } from 'zod';

const DEV_JWT_SECRET = 'dev-only-secret-change-me-dev-only-secret-change-me';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.url().optional(),
  DATABASE_SSL: z.enum(['verify', 'no-verify', 'disable']).optional(),
  /** PEM certificate of a private CA the database uses (Supabase, RDS). Literal \n sequences are accepted. */
  DATABASE_CA: z.string().optional(),
  JWT_SECRET: z.string().optional(),
  JWT_EXPIRES_IN: z.coerce.number().int().min(60).max(86_400).default(3600),
  PLANT_TIME_ZONE: z.string().default('UTC'),
  CORS_ORIGINS: z.string().default(''),
  LOGIN_RATE_LIMIT: z.coerce.number().int().positive().default(10),
});

export interface AppConfig {
  env: 'development' | 'test' | 'production';
  port: number;
  database: { url?: string; ssl?: 'verify' | 'no-verify' | 'disable'; ca?: string };
  jwt: { secret: string; expiresInSeconds: number };
  auth: { loginRateLimit: number };
  /** The plant's IANA time zone; decides what "today", "overdue" and "due this week" mean. */
  plantTimeZone: string;
  /** Browser origins allowed to call the API cross-origin. Empty means same-origin only. */
  corsOrigins: string[];
}

export class ConfigError extends Error {}

/** Validates the environment once, failing fast with a readable message instead of at first use. */
export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
    throw new ConfigError(`Invalid environment: ${problems}`);
  }
  const env = parsed.data;

  const secret = env.JWT_SECRET ?? (env.NODE_ENV === 'production' ? undefined : DEV_JWT_SECRET);
  if (!secret) throw new ConfigError('JWT_SECRET is required in production.');
  if (env.NODE_ENV === 'production' && secret.length < 32) {
    throw new ConfigError('JWT_SECRET must be at least 32 characters in production.');
  }

  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: env.PLANT_TIME_ZONE });
  } catch {
    throw new ConfigError(`PLANT_TIME_ZONE "${env.PLANT_TIME_ZONE}" is not a valid IANA time zone.`);
  }

  return {
    env: env.NODE_ENV,
    port: env.PORT,
    database: { url: env.DATABASE_URL, ssl: env.DATABASE_SSL, ca: env.DATABASE_CA?.replace(/\\n/g, '\n').trim() || undefined },
    jwt: { secret, expiresInSeconds: env.JWT_EXPIRES_IN },
    auth: { loginRateLimit: env.LOGIN_RATE_LIMIT },
    plantTimeZone: env.PLANT_TIME_ZONE,
    corsOrigins: env.CORS_ORIGINS.split(',').map((origin) => origin.trim()).filter(Boolean),
  };
}

// Local development reads `.env`; hosted environments (Vercel) inject variables directly.
if (process.env.NODE_ENV !== 'test' && process.env.NODE_ENV !== 'production') {
  try {
    process.loadEnvFile();
  } catch {
    // No .env file: defaults apply.
  }
}

const config = loadConfig();
export default config;
