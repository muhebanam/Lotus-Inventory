import { Router } from 'express';
import { desc, eq } from 'drizzle-orm';
import type { AppDatabase } from '../db/index.js';
import { auditLog } from '../db/schema.js';

export function createAuditRouter(db: AppDatabase) {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const user = req.user!;
      const limit = Math.min(Number(req.query.limit ?? 100) || 100, 500);

      // Admin, View-only Admin, and Full-view Manager see all audit logs.
      // Regular Manager sees ONLY their own actions (spec Section 10).
      const canSeeAll =
        user.role === 'admin' || user.role === 'view_only_admin' || user.isFullView;

      const rows = canSeeAll
        ? await db.select().from(auditLog).orderBy(desc(auditLog.id)).limit(limit)
        : await db
            .select()
            .from(auditLog)
            .where(eq(auditLog.actorUserId, user.id))
            .orderBy(desc(auditLog.id))
            .limit(limit);

      return res.json({ logs: rows });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
