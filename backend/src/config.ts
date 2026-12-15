import 'dotenv/config';
import path from 'node:path';

export const config = {
  port: Number(process.env.PORT ?? 4000),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  isProd: process.env.NODE_ENV === 'production',
  dbPath: process.env.DB_PATH ?? path.resolve(process.cwd(), '../data/lotus-inventory.db'),
  tursoUrl: process.env.TURSO_DATABASE_URL ?? '',
  tursoAuthToken: process.env.TURSO_AUTH_TOKEN ?? '',
  appOrigin: process.env.APP_ORIGIN ?? 'http://localhost:5173',
  sessionSecret: process.env.SESSION_SECRET ?? 'dev-only-secret-change-in-production',
  sessionCookieName: 'lotus_sid',
  sessionTimeoutMs: 30 * 60 * 1000, // 30 minutes of inactivity
  passwordMinLength: 8,
  maxFailedLogins: 5,
  lockoutDurationMs: 15 * 60 * 1000, // 15 minutes temporary lockout
  resetTokenTtlMs: 60 * 60 * 1000, // 1 hour
  smtp: {
    host: process.env.SMTP_HOST ?? '',
    port: Number(process.env.SMTP_PORT ?? 587),
    user: process.env.SMTP_USER ?? '',
    pass: process.env.SMTP_PASS ?? '',
    from: process.env.SMTP_FROM ?? 'Lotus Inventory <no-reply@lotuspowdercoat.local>',
  },
  seed: {
    admin1: {
      username: process.env.SEED_ADMIN1_USERNAME ?? 'admin1',
      name: process.env.SEED_ADMIN1_NAME ?? 'Primary Admin',
      email: process.env.SEED_ADMIN1_EMAIL ?? 'admin1@lotus.local',
      password: process.env.SEED_ADMIN1_PASSWORD ?? 'Admin1234!',
    },
    admin2: {
      username: process.env.SEED_ADMIN2_USERNAME ?? 'admin2',
      name: process.env.SEED_ADMIN2_NAME ?? 'Secondary Admin',
      email: process.env.SEED_ADMIN2_EMAIL ?? 'admin2@lotus.local',
      password: process.env.SEED_ADMIN2_PASSWORD ?? 'Admin1234!',
    },
  },
};
