import { Router } from 'express';
import type { AppDatabase } from '../db/index.js';
import { requireAdmin } from '../middleware/rbac.js';
import { runExcelImport } from '../services/excelImporter.js';
import { logAudit } from '../services/audit.js';

export function createImportRouter(db: AppDatabase) {
  const router = Router();

  // Accepts base64-encoded .xlsx/.xlsm file in JSON body to avoid multipart dependency
  router.post('/excel', requireAdmin, async (req, res, next) => {
    try {
      const { fileBase64, compareOnly, cutOffDate } = req.body as {
        fileBase64?: string;
        compareOnly?: boolean;
        cutOffDate?: string;
      };

      if (!fileBase64) {
        return res.status(400).json({ error: { code: 'FILE_REQUIRED', message: 'Excel file is required' } });
      }

      const buffer = Buffer.from(fileBase64, 'base64');
      const report = await runExcelImport(db, buffer, { compareOnly, cutOffDate });

      await logAudit(db, {
        actorUserId: req.user!.id,
        actorUsername: req.user!.username,
        action: compareOnly ? 'import.compare' : 'import.run',
        entityType: 'import',
        newValue: report.importedCounts,
      });

      return res.json({ report });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
