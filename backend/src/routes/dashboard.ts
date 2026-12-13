import { Router } from 'express';
import { eq, desc } from 'drizzle-orm';
import { z } from 'zod';
import type { AppDatabase } from '../db/index.js';
import { entries, monthLocks } from '../db/schema.js';
import { requireAdmin } from '../middleware/rbac.js';
import { logAudit } from '../services/audit.js';
import { getStockBalances } from '../services/stockEngine.js';

export function createDashboardRouter(db: AppDatabase) {
  const router = Router();

  // Admin dashboard: Pending count + Low-stock list (Spec Section 7)
  router.get('/summary', async (req, res, next) => {
    try {
      const user = req.user!;
      const pendingRows = await db.select().from(entries).where(eq(entries.status, 'pending'));
      const stock = await getStockBalances(db);

      const canSeeAll = user.role === 'admin' || user.role === 'view_only_admin' || user.isFullView;
      const lowStock = stock.filter(
        (s) => s.isLowStock && (canSeeAll || user.warehouseIds.includes(s.warehouseId))
      );

      return res.json({
        pendingCount: canSeeAll ? pendingRows.length : pendingRows.filter((p) => p.postedBy === user.id).length,
        lowStockItems: lowStock,
      });
    } catch (err) {
      return next(err);
    }
  });

  // Month locks
  router.get('/month-locks', async (_req, res, next) => {
    try {
      const locks = await db.select().from(monthLocks).orderBy(desc(monthLocks.yearMonth));
      return res.json({ locks });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/month-locks', requireAdmin, async (req, res, next) => {
    try {
      const parsed = z.object({ yearMonth: z.string().regex(/^\d{4}-\d{2}$/) }).safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid yearMonth (YYYY-MM)' } });
      }

      const pendingInMonth = (await db.select().from(entries).where(eq(entries.status, 'pending'))).filter((e) =>
        e.entryDate.startsWith(parsed.data.yearMonth)
      );

      if (pendingInMonth.length > 0) {
        return res.status(400).json({
          error: {
            code: 'PENDING_ENTRIES_EXIST',
            message: `Cannot lock ${parsed.data.yearMonth}: ${pendingInMonth.length} pending entries exist in this month.`,
          },
        });
      }

      const [created] = await db
        .insert(monthLocks)
        .values({
          yearMonth: parsed.data.yearMonth,
          lockedBy: req.user!.id,
          lockedAt: new Date().toISOString(),
        })
        .returning();

      await logAudit(db, {
        actorUserId: req.user!.id,
        actorUsername: req.user!.username,
        action: 'month.lock',
        entityType: 'month_lock',
        entityId: parsed.data.yearMonth,
      });

      return res.status(201).json({ lock: created });
    } catch (err) {
      return next(err);
    }
  });

  router.delete('/month-locks/:yearMonth', requireAdmin, async (req, res, next) => {
    try {
      const ym = String(req.params.yearMonth);
      await db.delete(monthLocks).where(eq(monthLocks.yearMonth, ym));
      await logAudit(db, {
        actorUserId: req.user!.id,
        actorUsername: req.user!.username,
        action: 'month.unlock',
        entityType: 'month_lock',
        entityId: ym,
      });
      return res.json({ ok: true });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
