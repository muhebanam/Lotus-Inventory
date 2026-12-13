import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { Router } from 'express';
import type { Client } from '@libsql/client';
import { requireAdminOrViewOnly } from '../middleware/rbac.js';

export function createBackupRouter(client: Client) {
  const router = Router();

  // One-tap full SQLite backup download (Admin & View-only Admin)
  router.get('/download', requireAdminOrViewOnly, async (_req, res, next) => {
    const tmpFile = path.join(os.tmpdir(), `lotus-backup-${crypto.randomUUID()}.db`);
    try {
      await client.execute(`VACUUM INTO '${tmpFile.replace(/'/g, "''")}'`);
      const data = fs.readFileSync(tmpFile);
      const stamp = new Date().toISOString().slice(0, 10);
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="lotus-inventory-backup-${stamp}.db"`);
      return res.send(data);
    } catch (err) {
      return next(err);
    } finally {
      try {
        fs.unlinkSync(tmpFile);
      } catch {
        // ignore
      }
    }
  });

  return router;
}
