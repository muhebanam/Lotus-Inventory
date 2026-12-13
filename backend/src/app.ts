import express, { type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { config } from './config.js';
import type { Client } from '@libsql/client';
import type { AppDatabase } from './db/index.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { createAuthRouter } from './routes/auth.js';
import { createUsersRouter } from './routes/users.js';
import { createAuditRouter } from './routes/audit.js';
import { createMasterRouter } from './routes/master.js';
import { createEntriesRouter } from './routes/entries.js';
import { createDashboardRouter } from './routes/dashboard.js';
import { createImportRouter } from './routes/import.js';
import { createReportsRouter } from './routes/reports.js';
import { createBackupRouter } from './routes/backup.js';
import { createEmailSender, type EmailSender } from './services/email.js';

export interface CreateAppOptions {
  db: AppDatabase;
  client?: Client;
  emailSender?: EmailSender;
  getNow?: () => Date;
}

export function createApp({ db, client, emailSender, getNow }: CreateAppOptions) {
  const app = express();
  const mailer = emailSender ?? createEmailSender();
  const nowFn = getNow ?? (() => new Date());

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: config.appOrigin,
      credentials: true,
    })
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/v1/health', (_req, res) => {
    res.json({ status: 'up', service: 'lotus-inventory' });
  });

  const requireAuth = createAuthMiddleware(db, nowFn);

  app.use('/api/v1/auth', createAuthRouter(db, mailer, requireAuth, nowFn));
  app.use('/api/v1/users', requireAuth, createUsersRouter(db));
  app.use('/api/v1/audit', requireAuth, createAuditRouter(db));
  app.use('/api/v1/master', requireAuth, createMasterRouter(db));
  app.use('/api/v1/entries', requireAuth, createEntriesRouter(db));
  app.use('/api/v1/dashboard', requireAuth, createDashboardRouter(db));
  app.use('/api/v1/import', requireAuth, createImportRouter(db));
  app.use('/api/v1/reports', requireAuth, createReportsRouter(db));
  if (client) {
    app.use('/api/v1/backup', requireAuth, createBackupRouter(client));
  }

  app.use('/api/v1', (_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Endpoint not found' } });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (process.env.NODE_ENV !== 'test') {
      console.error(err);
    }
    res.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' },
    });
  });

  return app;
}
