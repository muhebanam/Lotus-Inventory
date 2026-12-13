import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { eq, and, asc } from 'drizzle-orm';
import { z } from 'zod';
import { config } from '../config.js';
import type { AppDatabase } from '../db/index.js';
import {
  users,
  sessions,
  warehouses,
  customers,
  userWarehouseAccess,
  userCustomerAccess,
  USER_ROLES,
} from '../db/schema.js';
import { requireAdmin, requireAdminOrViewOnly } from '../middleware/rbac.js';
import { logAudit } from '../services/audit.js';

const createUserSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(40)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Username may contain letters, numbers, dots, underscores, and hyphens'),
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  password: z
    .string()
    .min(config.passwordMinLength, `Password must be at least ${config.passwordMinLength} characters`),
  role: z.enum(USER_ROLES),
  isFullView: z.boolean().optional().default(false),
});

const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  email: z.string().trim().email().optional(),
  role: z.enum(USER_ROLES).optional(),
  isActive: z.boolean().optional(),
});

const adminResetPasswordSchema = z.object({
  newPassword: z
    .string()
    .min(config.passwordMinLength, `Password must be at least ${config.passwordMinLength} characters`),
});

const updatePermissionsSchema = z.object({
  isFullView: z.boolean(),
  warehouseIds: z.array(z.number().int().positive()),
  customerIds: z.array(z.number().int().positive()),
});

export function createUsersRouter(db: AppDatabase) {
  const router = Router();

  // Admin & View-only Admin can view the user list and each user's permissions
  router.get('/', requireAdminOrViewOnly, async (_req, res, next) => {
    try {
      const [allUsers, whAccess, custAccess] = await Promise.all([
        db
          .select({
            id: users.id,
            username: users.username,
            name: users.name,
            email: users.email,
            role: users.role,
            isFullView: users.isFullView,
            isActive: users.isActive,
            lastLoginAt: users.lastLoginAt,
            createdAt: users.createdAt,
          })
          .from(users)
          .orderBy(asc(users.id)),
        db.select().from(userWarehouseAccess),
        db.select().from(userCustomerAccess),
      ]);

      const whMap = new Map<number, number[]>();
      for (const row of whAccess) {
        const list = whMap.get(row.userId) ?? [];
        list.push(row.warehouseId);
        whMap.set(row.userId, list);
      }

      const custMap = new Map<number, number[]>();
      for (const row of custAccess) {
        const list = custMap.get(row.userId) ?? [];
        list.push(row.customerId);
        custMap.set(row.userId, list);
      }

      return res.json({
        users: allUsers.map((u) => ({
          ...u,
          isFullView: u.role === 'manager' && Boolean(u.isFullView),
          warehouseIds: whMap.get(u.id) ?? [],
          customerIds: custMap.get(u.id) ?? [],
        })),
      });
    } catch (err) {
      return next(err);
    }
  });

  // Options for permission checkboxes (warehouses & customers)
  router.get('/permission-options', requireAdminOrViewOnly, async (_req, res, next) => {
    try {
      const [whList, custList] = await Promise.all([
        db.select().from(warehouses).orderBy(asc(warehouses.id)),
        db.select().from(customers).orderBy(asc(customers.code)),
      ]);
      return res.json({ warehouses: whList, customers: custList });
    } catch (err) {
      return next(err);
    }
  });

  // Create user (Admin only)
  router.post('/', requireAdmin, async (req, res, next) => {
    try {
      const parsed = createUserSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: parsed.error.issues[0]?.message ?? 'Invalid input',
          },
        });
      }

      const username = parsed.data.username.toLowerCase();
      const email = parsed.data.email.toLowerCase();
      const isFullView = parsed.data.role === 'manager' ? parsed.data.isFullView : false;
      const now = new Date().toISOString();

      const existingUsername = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.username, username));
      if (existingUsername.length > 0) {
        return res.status(409).json({
          error: { code: 'DUPLICATE_USERNAME', message: 'Username already exists' },
        });
      }

      const existingEmail = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, email));
      if (existingEmail.length > 0) {
        return res.status(409).json({
          error: { code: 'DUPLICATE_EMAIL', message: 'Email already exists' },
        });
      }

      const passwordHash = await bcrypt.hash(parsed.data.password, 10);

      const [created] = await db
        .insert(users)
        .values({
          username,
          name: parsed.data.name,
          email,
          passwordHash,
          role: parsed.data.role,
          isFullView,
          isActive: true,
          failedLoginAttempts: 0,
          createdAt: now,
          updatedAt: now,
        })
        .returning({
          id: users.id,
          username: users.username,
          name: users.name,
          email: users.email,
          role: users.role,
          isFullView: users.isFullView,
          isActive: users.isActive,
          createdAt: users.createdAt,
        });

      await logAudit(db, {
        actorUserId: req.user!.id,
        actorUsername: req.user!.username,
        action: 'user.create',
        entityType: 'user',
        entityId: created.id,
        newValue: {
          username: created.username,
          name: created.name,
          email: created.email,
          role: created.role,
          isFullView: created.isFullView,
        },
      });

      return res.status(201).json({
        user: { ...created, warehouseIds: [], customerIds: [] },
      });
    } catch (err) {
      return next(err);
    }
  });

  // Update user / disable / enable (Admin only)
  router.patch('/:id', requireAdmin, async (req, res, next) => {
    try {
      const targetId = Number(req.params.id);
      if (!Number.isInteger(targetId) || targetId <= 0) {
        return res.status(400).json({ error: { code: 'INVALID_ID', message: 'Invalid user ID' } });
      }

      const parsed = updateUserSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: parsed.error.issues[0]?.message ?? 'Invalid input',
          },
        });
      }

      const [existing] = await db.select().from(users).where(eq(users.id, targetId));
      if (!existing) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'User not found' } });
      }

      const nextRole = parsed.data.role ?? existing.role;
      const nextActive = parsed.data.isActive ?? existing.isActive;

      // Spec Section 3: System needs at least two active admins (view-only admin does not count)
      const wasActiveAdmin = existing.role === 'admin' && existing.isActive;
      const willBeActiveAdmin = nextRole === 'admin' && nextActive;
      if (wasActiveAdmin && !willBeActiveAdmin) {
        const activeAdmins = await db
          .select({ id: users.id })
          .from(users)
          .where(and(eq(users.role, 'admin'), eq(users.isActive, true)));

        if (activeAdmins.length <= 2) {
          return res.status(400).json({
            error: {
              code: 'MIN_ADMINS_REQUIRED',
              message: 'At least two active admins must remain in the system',
            },
          });
        }
      }

      const nextEmail = parsed.data.email ? parsed.data.email.toLowerCase() : existing.email;
      if (nextEmail !== existing.email) {
        const dup = await db.select({ id: users.id }).from(users).where(eq(users.email, nextEmail));
        if (dup.length > 0) {
          return res.status(409).json({
            error: { code: 'DUPLICATE_EMAIL', message: 'Email already in use' },
          });
        }
      }

      const now = new Date().toISOString();
      const nextFullView = nextRole === 'manager' ? existing.isFullView : false;

      await db.transaction(async (tx) => {
        await tx
          .update(users)
          .set({
            name: parsed.data.name ?? existing.name,
            email: nextEmail,
            role: nextRole,
            isActive: nextActive,
            isFullView: nextFullView,
            updatedAt: now,
          })
          .where(eq(users.id, targetId));

        if (!nextActive) {
          await tx.delete(sessions).where(eq(sessions.userId, targetId));
        }
      });

      const action =
        existing.isActive && !nextActive
          ? 'user.disable'
          : !existing.isActive && nextActive
            ? 'user.enable'
            : 'user.update';

      await logAudit(db, {
        actorUserId: req.user!.id,
        actorUsername: req.user!.username,
        action,
        entityType: 'user',
        entityId: targetId,
        oldValue: {
          name: existing.name,
          email: existing.email,
          role: existing.role,
          isActive: existing.isActive,
        },
        newValue: {
          name: parsed.data.name ?? existing.name,
          email: nextEmail,
          role: nextRole,
          isActive: nextActive,
        },
      });

      return res.json({ ok: true });
    } catch (err) {
      return next(err);
    }
  });

  // Admin resets a user's password directly
  router.post('/:id/reset-password', requireAdmin, async (req, res, next) => {
    try {
      const targetId = Number(req.params.id);
      if (!Number.isInteger(targetId) || targetId <= 0) {
        return res.status(400).json({ error: { code: 'INVALID_ID', message: 'Invalid user ID' } });
      }

      const parsed = adminResetPasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: parsed.error.issues[0]?.message ?? 'Invalid password',
          },
        });
      }

      const [existing] = await db.select().from(users).where(eq(users.id, targetId));
      if (!existing) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'User not found' } });
      }

      const passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
      const now = new Date().toISOString();

      await db.transaction(async (tx) => {
        await tx
          .update(users)
          .set({
            passwordHash,
            failedLoginAttempts: 0,
            lockedUntil: null,
            updatedAt: now,
          })
          .where(eq(users.id, targetId));

        await tx.delete(sessions).where(eq(sessions.userId, targetId));
      });

      await logAudit(db, {
        actorUserId: req.user!.id,
        actorUsername: req.user!.username,
        action: 'user.password_reset',
        entityType: 'user',
        entityId: targetId,
      });

      return res.json({ ok: true });
    } catch (err) {
      return next(err);
    }
  });

  // Set manager permissions (full-view, warehouses, customers) — Admin only
  router.put('/:id/permissions', requireAdmin, async (req, res, next) => {
    try {
      const targetId = Number(req.params.id);
      if (!Number.isInteger(targetId) || targetId <= 0) {
        return res.status(400).json({ error: { code: 'INVALID_ID', message: 'Invalid user ID' } });
      }

      const parsed = updatePermissionsSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: parsed.error.issues[0]?.message ?? 'Invalid permissions payload',
          },
        });
      }

      const [existing] = await db.select().from(users).where(eq(users.id, targetId));
      if (!existing) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'User not found' } });
      }

      if (existing.role !== 'manager') {
        return res.status(400).json({
          error: {
            code: 'INVALID_ROLE',
            message: 'Granular permissions apply only to manager accounts',
          },
        });
      }

      const uniqueWarehouseIds = [...new Set(parsed.data.warehouseIds)];
      const uniqueCustomerIds = [...new Set(parsed.data.customerIds)];

      const [oldWhRows, oldCustRows] = await Promise.all([
        db
          .select({ warehouseId: userWarehouseAccess.warehouseId })
          .from(userWarehouseAccess)
          .where(eq(userWarehouseAccess.userId, targetId)),
        db
          .select({ customerId: userCustomerAccess.customerId })
          .from(userCustomerAccess)
          .where(eq(userCustomerAccess.userId, targetId)),
      ]);

      const now = new Date().toISOString();

      await db.transaction(async (tx) => {
        await tx
          .update(users)
          .set({ isFullView: parsed.data.isFullView, updatedAt: now })
          .where(eq(users.id, targetId));

        await tx.delete(userWarehouseAccess).where(eq(userWarehouseAccess.userId, targetId));
        if (uniqueWarehouseIds.length > 0) {
          await tx.insert(userWarehouseAccess).values(
            uniqueWarehouseIds.map((warehouseId) => ({ userId: targetId, warehouseId }))
          );
        }

        await tx.delete(userCustomerAccess).where(eq(userCustomerAccess.userId, targetId));
        if (uniqueCustomerIds.length > 0) {
          await tx.insert(userCustomerAccess).values(
            uniqueCustomerIds.map((customerId) => ({ userId: targetId, customerId }))
          );
        }
      });

      await logAudit(db, {
        actorUserId: req.user!.id,
        actorUsername: req.user!.username,
        action: 'user.permissions.update',
        entityType: 'user',
        entityId: targetId,
        oldValue: {
          isFullView: Boolean(existing.isFullView),
          warehouseIds: oldWhRows.map((r) => r.warehouseId),
          customerIds: oldCustRows.map((r) => r.customerId),
        },
        newValue: {
          isFullView: parsed.data.isFullView,
          warehouseIds: uniqueWarehouseIds,
          customerIds: uniqueCustomerIds,
        },
      });

      return res.json({
        ok: true,
        permissions: {
          isFullView: parsed.data.isFullView,
          warehouseIds: uniqueWarehouseIds,
          customerIds: uniqueCustomerIds,
        },
      });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
