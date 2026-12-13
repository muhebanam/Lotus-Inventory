import { Router } from 'express';
import { eq, asc, desc } from 'drizzle-orm';
import { z } from 'zod';
import type { AppDatabase } from '../db/index.js';
import {
  items,
  itemMinLevels,
  customers,
  warehouses,
  areas,
  salesmen,
  salesmanCommissionRules,
  salesmanTargets,
  paymentModes,
  expenseCategories,
  companySettings,
} from '../db/schema.js';
import { requireAdmin, requireWriteAccess } from '../middleware/rbac.js';
import { logAudit } from '../services/audit.js';
import { getWarehouseTotalStock } from '../services/stockEngine.js';

export function createMasterRouter(db: AppDatabase) {
  const router = Router();

  // ==================== ITEMS ====================
  router.get('/items', async (_req, res, next) => {
    try {
      const [allItems, mins] = await Promise.all([
        db.select().from(items).orderBy(asc(items.code)),
        db.select().from(itemMinLevels),
      ]);
      const minMap = new Map<number, Record<number, number>>();
      for (const m of mins) {
        const obj = minMap.get(m.itemId) ?? {};
        obj[m.warehouseId] = m.minLevel;
        minMap.set(m.itemId, obj);
      }
      return res.json({
        items: allItems.map((i) => ({ ...i, minLevels: minMap.get(i.id) ?? {} })),
      });
    } catch (err) {
      return next(err);
    }
  });

  const itemSchema = z.object({
    code: z.number().int().positive().optional(),
    name: z.string().trim().min(1),
    unit: z.string().trim().min(1).default('kg'),
    standardPrice: z.number().min(0).optional(),
    isActive: z.boolean().optional().default(true),
    minLevels: z.record(z.string(), z.number().min(0)).optional(),
  });

  router.post('/items', requireWriteAccess, async (req, res, next) => {
    try {
      const user = req.user!;
      if (user.role !== 'admin' && !user.isFullView) {
        return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Not allowed to manage items' } });
      }
      const parsed = itemSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid item' } });
      }
      // Spec Section 3 & 4: Only Admin can set/change standard price
      if (user.role !== 'admin' && parsed.data.standardPrice !== undefined && parsed.data.standardPrice !== 0) {
        return res.status(403).json({
          error: { code: 'PRICE_ADMIN_ONLY', message: 'Only an admin can set or change an item standard price' },
        });
      }

      const existingAll = await db.select({ code: items.code }).from(items).orderBy(desc(items.code));
      const nextCode = parsed.data.code ?? ((existingAll[0]?.code ?? 100) + 1);
      const dup = existingAll.find((i) => i.code === nextCode);
      if (dup) {
        return res.status(409).json({ error: { code: 'DUPLICATE_CODE', message: 'Item code already exists' } });
      }

      const now = new Date().toISOString();
      const [created] = await db
        .insert(items)
        .values({
          code: nextCode,
          name: parsed.data.name,
          unit: parsed.data.unit,
          standardPrice: user.role === 'admin' ? (parsed.data.standardPrice ?? 0) : 0,
          isActive: parsed.data.isActive,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      if (parsed.data.minLevels) {
        for (const [whIdStr, level] of Object.entries(parsed.data.minLevels)) {
          const whId = Number(whIdStr);
          if (Number.isInteger(whId) && whId > 0) {
            await db.insert(itemMinLevels).values({ itemId: created.id, warehouseId: whId, minLevel: level });
          }
        }
      }

      await logAudit(db, {
        actorUserId: user.id,
        actorUsername: user.username,
        action: 'item.create',
        entityType: 'item',
        entityId: created.id,
        newValue: created,
      });

      return res.status(201).json({ item: created });
    } catch (err) {
      return next(err);
    }
  });

  router.patch('/items/:id', requireWriteAccess, async (req, res, next) => {
    try {
      const user = req.user!;
      if (user.role !== 'admin' && !user.isFullView) {
        return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Not allowed to edit items' } });
      }
      const id = Number(req.params.id);
      const [existing] = await db.select().from(items).where(eq(items.id, id));
      if (!existing) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Item not found' } });
      }

      const parsed = itemSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid input' } });
      }

      // Spec: Only admin can change standard price
      if (
        user.role !== 'admin' &&
        parsed.data.standardPrice !== undefined &&
        parsed.data.standardPrice !== existing.standardPrice
      ) {
        return res.status(403).json({
          error: { code: 'PRICE_ADMIN_ONLY', message: 'Only an admin can change an item standard price' },
        });
      }

      const now = new Date().toISOString();
      const [updated] = await db
        .update(items)
        .set({
          name: parsed.data.name ?? existing.name,
          unit: parsed.data.unit ?? existing.unit,
          standardPrice:
            user.role === 'admin' && parsed.data.standardPrice !== undefined
              ? parsed.data.standardPrice
              : existing.standardPrice,
          isActive: parsed.data.isActive ?? existing.isActive,
          updatedAt: now,
        })
        .where(eq(items.id, id))
        .returning();

      if (parsed.data.minLevels) {
        await db.delete(itemMinLevels).where(eq(itemMinLevels.itemId, id));
        for (const [whIdStr, level] of Object.entries(parsed.data.minLevels)) {
          const whId = Number(whIdStr);
          if (Number.isInteger(whId) && whId > 0) {
            await db.insert(itemMinLevels).values({ itemId: id, warehouseId: whId, minLevel: level });
          }
        }
      }

      await logAudit(db, {
        actorUserId: user.id,
        actorUsername: user.username,
        action: 'item.update',
        entityType: 'item',
        entityId: id,
        oldValue: existing,
        newValue: updated,
      });

      return res.json({ item: updated });
    } catch (err) {
      return next(err);
    }
  });

  // ==================== CUSTOMERS ====================
  router.get('/customers', async (_req, res, next) => {
    try {
      const list = await db.select().from(customers).orderBy(asc(customers.code));
      return res.json({ customers: list });
    } catch (err) {
      return next(err);
    }
  });

  const customerSchema = z.object({
    name: z.string().trim().min(1),
    address: z.string().trim().optional().nullable(),
    mobile1: z.string().trim().optional().nullable(),
    mobile2: z.string().trim().optional().nullable(),
    mobile3: z.string().trim().optional().nullable(),
    salesmanId: z.number().int().positive().optional().nullable(),
    areaId: z.number().int().positive().optional().nullable(),
    creditLimit: z.number().min(0).optional().nullable(),
    isActive: z.boolean().optional().default(true),
  });

  router.post('/customers', requireWriteAccess, async (req, res, next) => {
    try {
      const user = req.user!;
      const parsed = customerSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid customer' } });
      }

      const allCusts = await db.select().from(customers).orderBy(desc(customers.code));
      const nextCode = (allCusts[0]?.code ?? 5000) + 1;

      // Duplicate name or mobile warning (non-blocking per spec Section 3)
      const normName = parsed.data.name.toLowerCase();
      const mobiles = [parsed.data.mobile1, parsed.data.mobile2, parsed.data.mobile3].filter(Boolean) as string[];
      const duplicates = allCusts.filter((c) => {
        if (c.name.toLowerCase() === normName) return true;
        const cMobs = [c.mobile1, c.mobile2, c.mobile3].filter(Boolean);
        return mobiles.some((m) => cMobs.includes(m));
      });

      const now = new Date().toISOString();
      const [created] = await db
        .insert(customers)
        .values({
          code: nextCode,
          name: parsed.data.name,
          address: parsed.data.address ?? null,
          mobile1: parsed.data.mobile1 ?? null,
          mobile2: parsed.data.mobile2 ?? null,
          mobile3: parsed.data.mobile3 ?? null,
          salesmanId: parsed.data.salesmanId ?? null,
          // Spec Section 3: Admin sets area; manager cannot set area on creation
          areaId: user.role === 'admin' ? (parsed.data.areaId ?? null) : null,
          creditLimit: parsed.data.creditLimit ?? null,
          createdBy: user.id,
          isActive: parsed.data.isActive,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      await logAudit(db, {
        actorUserId: user.id,
        actorUsername: user.username,
        action: 'customer.create',
        entityType: 'customer',
        entityId: created.id,
        newValue: created,
      });

      return res.status(201).json({
        customer: created,
        duplicateWarning: duplicates.length > 0 ? duplicates.map((d) => ({ id: d.id, code: d.code, name: d.name })) : null,
      });
    } catch (err) {
      return next(err);
    }
  });

  router.patch('/customers/:id', requireWriteAccess, async (req, res, next) => {
    try {
      const user = req.user!;
      const id = Number(req.params.id);
      const [existing] = await db.select().from(customers).where(eq(customers.id, id));
      if (!existing) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Customer not found' } });
      }

      // Spec Section 3: Manager can edit ONLY customers they added; Admin (or full-view manager? Spec says: "A manager can edit the details of only the customers they added; admin can edit any customer.")
      if (user.role !== 'admin' && existing.createdBy !== user.id) {
        return res.status(403).json({
          error: { code: 'FORBIDDEN', message: 'Managers can only edit customers they added' },
        });
      }

      const parsed = customerSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid input' } });
      }

      const now = new Date().toISOString();
      const [updated] = await db
        .update(customers)
        .set({
          name: parsed.data.name ?? existing.name,
          address: parsed.data.address !== undefined ? parsed.data.address : existing.address,
          mobile1: parsed.data.mobile1 !== undefined ? parsed.data.mobile1 : existing.mobile1,
          mobile2: parsed.data.mobile2 !== undefined ? parsed.data.mobile2 : existing.mobile2,
          mobile3: parsed.data.mobile3 !== undefined ? parsed.data.mobile3 : existing.mobile3,
          salesmanId:
            user.role === 'admin' && parsed.data.salesmanId !== undefined
              ? parsed.data.salesmanId
              : existing.salesmanId,
          areaId:
            user.role === 'admin' && parsed.data.areaId !== undefined
              ? parsed.data.areaId
              : existing.areaId,
          creditLimit:
            user.role === 'admin' && parsed.data.creditLimit !== undefined
              ? parsed.data.creditLimit
              : existing.creditLimit,
          isActive:
            user.role === 'admin' && parsed.data.isActive !== undefined
              ? parsed.data.isActive
              : existing.isActive,
          updatedAt: now,
        })
        .where(eq(customers.id, id))
        .returning();

      const reassigned =
        existing.salesmanId !== updated.salesmanId || existing.areaId !== updated.areaId;

      await logAudit(db, {
        actorUserId: user.id,
        actorUsername: user.username,
        action: reassigned ? 'customer.reassign' : 'customer.update',
        entityType: 'customer',
        entityId: id,
        oldValue: existing,
        newValue: updated,
      });

      return res.json({ customer: updated });
    } catch (err) {
      return next(err);
    }
  });

  // ==================== WAREHOUSES ====================
  router.get('/warehouses', async (_req, res, next) => {
    try {
      const list = await db.select().from(warehouses).orderBy(asc(warehouses.id));
      return res.json({ warehouses: list });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/warehouses', requireAdmin, async (req, res, next) => {
    try {
      const parsed = z
        .object({ name: z.string().trim().min(1), nameBn: z.string().trim().optional().nullable() })
        .safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Warehouse name required' } });
      }
      const now = new Date().toISOString();
      const [created] = await db
        .insert(warehouses)
        .values({
          name: parsed.data.name,
          nameBn: parsed.data.nameBn ?? null,
          isActive: true,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      await logAudit(db, {
        actorUserId: req.user!.id,
        actorUsername: req.user!.username,
        action: 'warehouse.create',
        entityType: 'warehouse',
        entityId: created.id,
        newValue: created,
      });
      return res.status(201).json({ warehouse: created });
    } catch (err) {
      return next(err);
    }
  });

  router.patch('/warehouses/:id', requireAdmin, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const [existing] = await db.select().from(warehouses).where(eq(warehouses.id, id));
      if (!existing) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Warehouse not found' } });

      const parsed = z
        .object({
          name: z.string().trim().min(1).optional(),
          nameBn: z.string().trim().optional().nullable(),
          isActive: z.boolean().optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid input' } });
      }

      // Spec Section 4: A warehouse can be deactivated only when its stock is zero
      if (parsed.data.isActive === false && existing.isActive) {
        const totalStock = await getWarehouseTotalStock(db, id);
        if (totalStock > 0) {
          return res.status(400).json({
            error: {
              code: 'WAREHOUSE_HAS_STOCK',
              message: 'Cannot deactivate warehouse while it still has stock. Transfer stock out first.',
            },
          });
        }
      }

      const now = new Date().toISOString();
      const [updated] = await db
        .update(warehouses)
        .set({
          name: parsed.data.name ?? existing.name,
          nameBn: parsed.data.nameBn !== undefined ? parsed.data.nameBn : existing.nameBn,
          isActive: parsed.data.isActive ?? existing.isActive,
          updatedAt: now,
        })
        .where(eq(warehouses.id, id))
        .returning();

      await logAudit(db, {
        actorUserId: req.user!.id,
        actorUsername: req.user!.username,
        action: 'warehouse.update',
        entityType: 'warehouse',
        entityId: id,
        oldValue: existing,
        newValue: updated,
      });
      return res.json({ warehouse: updated });
    } catch (err) {
      return next(err);
    }
  });

  // ==================== AREAS ====================
  router.get('/areas', async (_req, res, next) => {
    try {
      const list = await db.select().from(areas).orderBy(asc(areas.name));
      return res.json({ areas: list });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/areas', requireAdmin, async (req, res, next) => {
    try {
      const parsed = z.object({ name: z.string().trim().min(1) }).safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Area name required' } });
      const now = new Date().toISOString();
      const [created] = await db
        .insert(areas)
        .values({ name: parsed.data.name, isActive: true, createdAt: now, updatedAt: now })
        .returning();
      await logAudit(db, {
        actorUserId: req.user!.id,
        actorUsername: req.user!.username,
        action: 'area.create',
        entityType: 'area',
        entityId: created.id,
        newValue: created,
      });
      return res.status(201).json({ area: created });
    } catch (err) {
      return next(err);
    }
  });

  router.patch('/areas/:id', requireAdmin, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const [existing] = await db.select().from(areas).where(eq(areas.id, id));
      if (!existing) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Area not found' } });
      const parsed = z.object({ name: z.string().trim().min(1).optional(), isActive: z.boolean().optional() }).safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid input' } });
      const [updated] = await db
        .update(areas)
        .set({
          name: parsed.data.name ?? existing.name,
          isActive: parsed.data.isActive ?? existing.isActive,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(areas.id, id))
        .returning();
      await logAudit(db, {
        actorUserId: req.user!.id,
        actorUsername: req.user!.username,
        action: 'area.update',
        entityType: 'area',
        entityId: id,
        oldValue: existing,
        newValue: updated,
      });
      return res.json({ area: updated });
    } catch (err) {
      return next(err);
    }
  });

  // ==================== SALESMEN + COMMISSION RULES + TARGETS ====================
  router.get('/salesmen', async (_req, res, next) => {
    try {
      const [list, rules, targets] = await Promise.all([
        db.select().from(salesmen).orderBy(asc(salesmen.name)),
        db.select().from(salesmanCommissionRules).orderBy(desc(salesmanCommissionRules.effectiveDate)),
        db.select().from(salesmanTargets).orderBy(desc(salesmanTargets.yearMonth)),
      ]);
      return res.json({ salesmen: list, commissionRules: rules, targets });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/salesmen', requireAdmin, async (req, res, next) => {
    try {
      const parsed = z.object({ name: z.string().trim().min(1), phone: z.string().trim().optional().nullable() }).safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Salesman name required' } });
      const now = new Date().toISOString();
      const [created] = await db
        .insert(salesmen)
        .values({ name: parsed.data.name, phone: parsed.data.phone ?? null, isActive: true, createdAt: now, updatedAt: now })
        .returning();
      await logAudit(db, {
        actorUserId: req.user!.id,
        actorUsername: req.user!.username,
        action: 'salesman.create',
        entityType: 'salesman',
        entityId: created.id,
        newValue: created,
      });
      return res.status(201).json({ salesman: created });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/salesmen/:id/commission-rules', requireAdmin, async (req, res, next) => {
    try {
      const salesmanId = Number(req.params.id);
      const parsed = z
        .object({
          basis: z.enum(['sales', 'collections']),
          method: z.enum(['percent', 'per_unit']),
          rate: z.number().min(0),
          itemId: z.number().int().positive().optional().nullable(),
          effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid rule' } });
      }
      const [created] = await db
        .insert(salesmanCommissionRules)
        .values({
          salesmanId,
          basis: parsed.data.basis,
          method: parsed.data.method,
          rate: parsed.data.rate,
          itemId: parsed.data.itemId ?? null,
          effectiveDate: parsed.data.effectiveDate,
          createdAt: new Date().toISOString(),
        })
        .returning();
      await logAudit(db, {
        actorUserId: req.user!.id,
        actorUsername: req.user!.username,
        action: 'salesman.commission_rule.create',
        entityType: 'salesman',
        entityId: salesmanId,
        newValue: created,
      });
      return res.status(201).json({ rule: created });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/salesmen/:id/targets', requireAdmin, async (req, res, next) => {
    try {
      const salesmanId = Number(req.params.id);
      const parsed = z
        .object({
          yearMonth: z.string().regex(/^\d{4}-\d{2}$/),
          amount: z.number().min(0),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid target' } });
      }
      const [created] = await db
        .insert(salesmanTargets)
        .values({
          salesmanId,
          yearMonth: parsed.data.yearMonth,
          amount: parsed.data.amount,
          createdAt: new Date().toISOString(),
        })
        .returning();
      await logAudit(db, {
        actorUserId: req.user!.id,
        actorUsername: req.user!.username,
        action: 'salesman.target.create',
        entityType: 'salesman',
        entityId: salesmanId,
        newValue: created,
      });
      return res.status(201).json({ target: created });
    } catch (err) {
      return next(err);
    }
  });

  // ==================== PAYMENT MODES & EXPENSE CATEGORIES ====================
  router.get('/payment-modes', async (_req, res, next) => {
    try {
      const list = await db.select().from(paymentModes).orderBy(asc(paymentModes.id));
      return res.json({ paymentModes: list });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/payment-modes', requireAdmin, async (req, res, next) => {
    try {
      const parsed = z
        .object({
          name: z.string().trim().min(1),
          nameBn: z.string().trim().optional().nullable(),
          requiresReference: z.boolean().optional().default(false),
          openingBalance: z.number().optional().default(0),
        })
        .safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid payment mode' } });
      const [created] = await db
        .insert(paymentModes)
        .values({
          name: parsed.data.name,
          nameBn: parsed.data.nameBn ?? null,
          requiresReference: parsed.data.requiresReference,
          openingBalance: parsed.data.openingBalance,
          isActive: true,
          createdAt: new Date().toISOString(),
        })
        .returning();
      return res.status(201).json({ paymentMode: created });
    } catch (err) {
      return next(err);
    }
  });

  router.patch('/payment-modes/:id', requireAdmin, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const [existing] = await db.select().from(paymentModes).where(eq(paymentModes.id, id));
      if (!existing) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Payment mode not found' } });
      const parsed = z
        .object({
          openingBalance: z.number().optional(),
          isActive: z.boolean().optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid input' } });
      const [updated] = await db
        .update(paymentModes)
        .set({
          openingBalance: parsed.data.openingBalance ?? existing.openingBalance,
          isActive: parsed.data.isActive ?? existing.isActive,
        })
        .where(eq(paymentModes.id, id))
        .returning();
      return res.json({ paymentMode: updated });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/expense-categories', async (_req, res, next) => {
    try {
      const list = await db.select().from(expenseCategories).orderBy(asc(expenseCategories.id));
      return res.json({ expenseCategories: list });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/expense-categories', requireAdmin, async (req, res, next) => {
    try {
      const parsed = z
        .object({ name: z.string().trim().min(1), nameBn: z.string().trim().optional().nullable() })
        .safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid category' } });
      const [created] = await db
        .insert(expenseCategories)
        .values({
          name: parsed.data.name,
          nameBn: parsed.data.nameBn ?? null,
          isActive: true,
          createdAt: new Date().toISOString(),
        })
        .returning();
      return res.status(201).json({ expenseCategory: created });
    } catch (err) {
      return next(err);
    }
  });

  // ==================== COMPANY SETTINGS ====================
  router.get('/company-settings', async (_req, res, next) => {
    try {
      const [row] = await db.select().from(companySettings).where(eq(companySettings.id, 1));
      return res.json({ settings: row ?? null });
    } catch (err) {
      return next(err);
    }
  });

  router.put('/company-settings', requireAdmin, async (req, res, next) => {
    try {
      const parsed = z
        .object({
          name: z.string().trim().min(1),
          nameBn: z.string().trim().optional().default(''),
          address: z.string().trim().optional().default(''),
          addressBn: z.string().trim().optional().default(''),
          phones: z.string().trim().optional().default(''),
          bankDetails: z.string().trim().optional().default(''),
          bkashDetails: z.string().trim().optional().default(''),
          logoDataUrl: z.string().optional().default(''),
        })
        .safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid company settings' } });
      const now = new Date().toISOString();
      await db
        .update(companySettings)
        .set({ ...parsed.data, updatedAt: now })
        .where(eq(companySettings.id, 1));
      const [updated] = await db.select().from(companySettings).where(eq(companySettings.id, 1));
      await logAudit(db, {
        actorUserId: req.user!.id,
        actorUsername: req.user!.username,
        action: 'company_settings.update',
        entityType: 'company_settings',
        entityId: 1,
        newValue: updated,
      });
      return res.json({ settings: updated });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
