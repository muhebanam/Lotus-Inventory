import { Router } from 'express';
import { eq, and, desc, asc, inArray } from 'drizzle-orm';
import { z } from 'zod';
import type { AppDatabase } from '../db/index.js';
import {
  entries,
  entryLines,
  entryPayments,
  customers,
  items,
  monthLocks,
  reversalRequests,
  ENTRY_TYPES,
} from '../db/schema.js';
import { requireAdmin, requireWriteAccess } from '../middleware/rbac.js';
import { logAudit } from '../services/audit.js';
import { getCustomerDue } from '../services/duesEngine.js';
import { getItemWarehouseStock } from '../services/stockEngine.js';

async function isMonthLocked(db: AppDatabase, entryDate: string): Promise<boolean> {
  const ym = entryDate.slice(0, 7);
  const rows = await db.select().from(monthLocks).where(eq(monthLocks.yearMonth, ym));
  return rows.length > 0;
}

async function generateNextInvoiceNo(db: AppDatabase, entryDate: string): Promise<string> {
  const year = entryDate.slice(0, 4);
  const prefix = `${year}-`;
  const existing = await db
    .select({ invoiceNo: entries.invoiceNo })
    .from(entries);
  let maxSeq = 0;
  for (const row of existing) {
    if (row.invoiceNo && row.invoiceNo.startsWith(prefix)) {
      const seq = Number(row.invoiceNo.slice(prefix.length));
      if (Number.isInteger(seq) && seq > maxSeq) maxSeq = seq;
    }
  }
  return `${year}-${String(maxSeq + 1).padStart(4, '0')}`;
}

const lineSchema = z.object({
  itemId: z.number().int().positive(),
  warehouseId: z.number().int().positive(),
  quantity: z.number(),
  unitPrice: z.number().min(0).optional().default(0),
  discountType: z.enum(['amount', 'percent']).optional().default('amount'),
  discountValue: z.number().min(0).optional().default(0),
  originalLineId: z.number().int().positive().optional().nullable(),
});

const paymentSchema = z.object({
  paymentModeId: z.number().int().positive(),
  amount: z.number().positive(),
  reference: z.string().trim().optional().nullable(),
});

const createEntrySchema = z.object({
  type: z.enum(ENTRY_TYPES),
  entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  customerId: z.number().int().positive().optional().nullable(),
  originalEntryId: z.number().int().positive().optional().nullable(),
  fromWarehouseId: z.number().int().positive().optional().nullable(),
  toWarehouseId: z.number().int().positive().optional().nullable(),
  reason: z.string().trim().optional().nullable(),
  batchNo: z.string().trim().optional().nullable(),
  expenseCategoryId: z.number().int().positive().optional().nullable(),
  totalAmount: z.number().optional(),
  paidAmount: z.number().min(0).optional().default(0),
  note: z.string().trim().optional().nullable(),
  lines: z.array(lineSchema).optional().default([]),
  payments: z.array(paymentSchema).optional().default([]),
});

export function createEntriesRouter(db: AppDatabase) {
  const router = Router();

  // Customer panel for entry screen (Spec Section 5)
  router.get('/customer-panel/:customerId', async (req, res, next) => {
    try {
      const user = req.user!;
      const customerId = Number(req.params.customerId);
      const [cust] = await db.select().from(customers).where(eq(customers.id, customerId));
      if (!cust) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Customer not found' } });

      const canSeeHistory =
        user.role === 'admin' ||
        user.role === 'view_only_admin' ||
        user.isFullView ||
        user.customerIds.includes(customerId);

      if (!canSeeHistory) {
        return res.json({
          hasAccess: false,
          customer: { id: cust.id, code: cust.code, name: cust.name, salesmanId: cust.salesmanId },
          lastPrices: {},
        });
      }

      const currentDue = await getCustomerDue(db, customerId);
      const threeMonthsAgo = new Date();
      threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);
      const cutoff = threeMonthsAgo.toISOString().slice(0, 10);

      const custEntries = await db
        .select()
        .from(entries)
        .where(and(eq(entries.customerId, customerId), eq(entries.status, 'approved')))
        .orderBy(desc(entries.entryDate), desc(entries.id));

      let bought3m = 0;
      let paid3m = 0;
      const saleIds3m: number[] = [];
      const allSaleIds: number[] = [];

      for (const e of custEntries) {
        if (e.type === 'sale') allSaleIds.push(e.id);
        if (e.entryDate >= cutoff) {
          if (e.type === 'sale') {
            bought3m += e.totalAmount;
            paid3m += e.paidAmount;
            saleIds3m.push(e.id);
          } else if (e.type === 'payment_received') {
            paid3m += e.paidAmount;
          }
        }
      }

      const itemQuantities: Record<number, number> = {};
      const lastPrices: Record<number, number> = {};

      if (allSaleIds.length > 0) {
        const lines = await db
          .select()
          .from(entryLines)
          .where(inArray(entryLines.entryId, allSaleIds));
        const saleIdSet3m = new Set(saleIds3m);
        // custEntries is ordered desc, so first encounter of itemId in allSaleIds is latest approved price
        const linesByEntry = new Map<number, typeof lines>();
        for (const l of lines) {
          const arr = linesByEntry.get(l.entryId) ?? [];
          arr.push(l);
          linesByEntry.set(l.entryId, arr);
          if (saleIdSet3m.has(l.entryId)) {
            itemQuantities[l.itemId] = (itemQuantities[l.itemId] ?? 0) + l.quantity;
          }
        }
        for (const saleId of allSaleIds) {
          for (const l of linesByEntry.get(saleId) ?? []) {
            if (lastPrices[l.itemId] === undefined) {
              lastPrices[l.itemId] = l.unitPrice;
            }
          }
        }
      }

      return res.json({
        hasAccess: true,
        customer: cust,
        currentDue,
        creditLimit: cust.creditLimit,
        last3Months: {
          boughtAmount: Number(bought3m.toFixed(2)),
          paidAmount: Number(paid3m.toFixed(2)),
          itemQuantities,
        },
        lastPrices,
        recentTransactions: custEntries.slice(0, 5).map((e) => ({
          id: e.id,
          entryDate: e.entryDate,
          type: e.type,
          invoiceNo: e.invoiceNo,
          totalAmount: e.totalAmount,
          paidAmount: e.paidAmount,
          status: e.status,
        })),
      });
    } catch (err) {
      return next(err);
    }
  });

  // List entries (Manager sees own; Admin/View-only/Full-view sees all)
  router.get('/', async (req, res, next) => {
    try {
      const user = req.user!;
      const status = req.query.status as string | undefined;
      const limit = Math.min(Number(req.query.limit ?? 100) || 100, 500);
      const canSeeAll = user.role === 'admin' || user.role === 'view_only_admin' || user.isFullView;

      const rows = canSeeAll
        ? status
          ? await db.select().from(entries).where(eq(entries.status, status as any)).orderBy(desc(entries.id)).limit(limit)
          : await db.select().from(entries).orderBy(desc(entries.id)).limit(limit)
        : await db
            .select()
            .from(entries)
            .where(eq(entries.postedBy, user.id))
            .orderBy(desc(entries.id))
            .limit(limit);

      const entryIds = rows.map((r) => r.id);
      const [lines, payments, allCustomers] = entryIds.length
        ? await Promise.all([
            db.select().from(entryLines).where(inArray(entryLines.entryId, entryIds)),
            db.select().from(entryPayments).where(inArray(entryPayments.entryId, entryIds)),
            db.select({ id: customers.id, code: customers.code, name: customers.name }).from(customers),
          ])
        : [[], [], []];
      const custLookup = new Map(allCustomers.map((c) => [c.id, c]));

      const linesMap = new Map<number, typeof lines>();
      for (const l of lines) {
        const arr = linesMap.get(l.entryId) ?? [];
        arr.push(l);
        linesMap.set(l.entryId, arr);
      }
      const payMap = new Map<number, typeof payments>();
      for (const p of payments) {
        const arr = payMap.get(p.entryId) ?? [];
        arr.push(p);
        payMap.set(p.entryId, arr);
      }

      // For pending queue, compute warnings (negative stock, credit limit, price diff)
      const enriched = await Promise.all(
        rows.map(async (e) => {
          const eLines = linesMap.get(e.id) ?? [];
          const ePayments = payMap.get(e.id) ?? [];
          const warnings: string[] = [];
          if (e.status === 'pending' && canSeeAll) {
            if (e.type === 'sale') {
              for (const l of eLines) {
                const curStock = await getItemWarehouseStock(db, l.itemId, l.warehouseId);
                if (curStock - l.quantity < 0) {
                  warnings.push(`Negative stock on item #${l.itemId} in warehouse #${l.warehouseId}`);
                }
              }
              if (e.customerId) {
                const [cust] = await db.select().from(customers).where(eq(customers.id, e.customerId));
                if (cust?.creditLimit != null) {
                  const curDue = await getCustomerDue(db, e.customerId);
                  if (curDue + (e.totalAmount - e.paidAmount) > cust.creditLimit) {
                    warnings.push('Exceeds customer credit limit');
                  }
                }
              }
            }
          }
          const custInfo = e.customerId ? custLookup.get(e.customerId) : null;
          return {
            ...e,
            customerName: custInfo?.name ?? null,
            customerCode: custInfo?.code ?? null,
            lines: eLines,
            payments: ePayments,
            warnings,
          };
        })
      );

      return res.json({ entries: enriched });
    } catch (err) {
      return next(err);
    }
  });

  // Post a new entry (starts as Pending)
  router.post('/', requireWriteAccess, async (req, res, next) => {
    try {
      const user = req.user!;
      const parsed = createEntrySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid entry' } });
      }
      const data = parsed.data;

      if (await isMonthLocked(db, data.entryDate)) {
        return res.status(400).json({ error: { code: 'MONTH_LOCKED', message: 'This month is locked' } });
      }

      // Validate entry-type specific rules
      if (data.type === 'transfer') {
        if (!data.fromWarehouseId || !data.toWarehouseId || data.fromWarehouseId === data.toWarehouseId) {
          return res.status(400).json({ error: { code: 'INVALID_TRANSFER', message: 'Source and destination warehouses must differ' } });
        }
        if (data.lines.length === 0) {
          return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Transfer requires an item line' } });
        }
      }

      if (['stock_adjustment', 'due_adjustment', 'refund_to_customer'].includes(data.type) && !data.reason) {
        return res.status(400).json({ error: { code: 'REASON_REQUIRED', message: 'Reason is required for this entry type' } });
      }

      // Compute line totals & invoice total
      let computedTotal = data.totalAmount ?? 0;
      const preparedLines = data.lines.map((l) => {
        const gross = l.quantity * l.unitPrice;
        const discAmt = l.discountType === 'percent' ? (gross * l.discountValue) / 100 : l.discountValue;
        const lineTotal = Math.max(0, gross - discAmt);
        return { ...l, discountAmount: Number(discAmt.toFixed(2)), lineTotal: Number(lineTotal.toFixed(2)) };
      });

      if (data.type === 'sale' || data.type === 'sales_return') {
        if (!data.customerId) {
          return res.status(400).json({ error: { code: 'CUSTOMER_REQUIRED', message: 'Customer is required' } });
        }
        if (preparedLines.length === 0) {
          return res.status(400).json({ error: { code: 'LINES_REQUIRED', message: 'At least one item line is required' } });
        }
        // Spec Section 5: Invoice total rounded to nearest whole taka
        computedTotal = Math.round(preparedLines.reduce((s, l) => s + l.lineTotal, 0));
      }

      // Validate sales_return against original invoice
      if (data.type === 'sales_return' && data.originalEntryId) {
        const origLines = await db.select().from(entryLines).where(eq(entryLines.entryId, data.originalEntryId));
        const priorReturns = await db
          .select()
          .from(entries)
          .where(and(eq(entries.originalEntryId, data.originalEntryId), eq(entries.type, 'sales_return')));
        const activeReturnIds = priorReturns
          .filter((r) => r.status === 'approved' || r.status === 'pending')
          .map((r) => r.id);
        const priorRetLines = activeReturnIds.length
          ? await db.select().from(entryLines).where(inArray(entryLines.entryId, activeReturnIds))
          : [];

        for (const retLine of preparedLines) {
          const soldQty = origLines
            .filter((ol) => ol.itemId === retLine.itemId)
            .reduce((s, ol) => s + ol.quantity, 0);
          const alreadyRetQty = priorRetLines
            .filter((rl) => rl.itemId === retLine.itemId)
            .reduce((s, rl) => s + rl.quantity, 0);
          if (retLine.quantity > soldQty - alreadyRetQty) {
            return res.status(400).json({
              error: { code: 'OVER_RETURN', message: 'Cannot return more than was sold and not yet returned' },
            });
          }
        }
      }

      // Validate split payments sum
      if (data.paidAmount > 0 && data.payments.length > 0) {
        const sumPay = Number(data.payments.reduce((s, p) => s + p.amount, 0).toFixed(2));
        if (Math.abs(sumPay - data.paidAmount) > 0.01) {
          return res.status(400).json({
            error: { code: 'PAYMENT_MISMATCH', message: 'Payment mode lines must add up to paid amount' },
          });
        }
      }

      let salesmanSnapshot: number | null = null;
      let areaSnapshot: number | null = null;
      let creditLimitExceeded = false;

      if (data.customerId) {
        const [cust] = await db.select().from(customers).where(eq(customers.id, data.customerId));
        if (!cust) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Customer not found' } });
        salesmanSnapshot = cust.salesmanId ?? null;
        areaSnapshot = cust.areaId ?? null;

        if (data.type === 'sale' && cust.creditLimit != null) {
          const curDue = await getCustomerDue(db, cust.id);
          if (curDue + (computedTotal - data.paidAmount) > cust.creditLimit) {
            creditLimitExceeded = true;
          }
        }
      }

      const invoiceNo =
        data.type === 'sale' || data.type === 'sales_return'
          ? await generateNextInvoiceNo(db, data.entryDate)
          : null;

      const now = new Date().toISOString();
      const created = await db.transaction(async (tx) => {
        const [entry] = await tx
          .insert(entries)
          .values({
            type: data.type,
            status: 'pending',
            entryDate: data.entryDate,
            invoiceNo,
            postedBy: user.id,
            customerId: data.customerId ?? null,
            salesmanIdSnapshot: salesmanSnapshot,
            areaIdSnapshot: areaSnapshot,
            originalEntryId: data.originalEntryId ?? null,
            fromWarehouseId: data.fromWarehouseId ?? null,
            toWarehouseId: data.toWarehouseId ?? null,
            reason: data.reason ?? null,
            batchNo: data.batchNo ?? null,
            expenseCategoryId: data.expenseCategoryId ?? null,
            totalAmount: computedTotal,
            paidAmount: data.paidAmount,
            note: data.note ?? null,
            isImported: false,
            createdAt: now,
            updatedAt: now,
          })
          .returning();

        for (const l of preparedLines) {
          await tx.insert(entryLines).values({
            entryId: entry.id,
            itemId: l.itemId,
            warehouseId: l.warehouseId,
            quantity: l.quantity,
            unitPrice: l.unitPrice,
            discountType: l.discountType,
            discountValue: l.discountValue,
            discountAmount: l.discountAmount,
            lineTotal: l.lineTotal,
            originalLineId: l.originalLineId ?? null,
          });
        }

        for (const p of data.payments) {
          await tx.insert(entryPayments).values({
            entryId: entry.id,
            paymentModeId: p.paymentModeId,
            amount: p.amount,
            reference: p.reference ?? null,
          });
        }

        return entry;
      });

      await logAudit(db, {
        actorUserId: user.id,
        actorUsername: user.username,
        action: 'entry.create',
        entityType: 'entry',
        entityId: created.id,
        newValue: { type: created.type, invoiceNo: created.invoiceNo, totalAmount: created.totalAmount },
      });

      return res.status(201).json({
        entry: created,
        creditLimitExceeded,
      });
    } catch (err) {
      return next(err);
    }
  });

  // Manager edits own pending or rejected entry (resubmits as pending); Admin can edit pending before approving
  router.patch('/:id', requireWriteAccess, async (req, res, next) => {
    try {
      const user = req.user!;
      const id = Number(req.params.id);
      const [existing] = await db.select().from(entries).where(eq(entries.id, id));
      if (!existing) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Entry not found' } });

      if (existing.status === 'approved' || existing.status === 'cancelled') {
        return res.status(400).json({ error: { code: 'ENTRY_LOCKED', message: 'Approved or cancelled entries cannot be edited' } });
      }
      if (user.role !== 'admin' && existing.postedBy !== user.id) {
        return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'You can only edit your own entries' } });
      }
      if (await isMonthLocked(db, existing.entryDate)) {
        return res.status(400).json({ error: { code: 'MONTH_LOCKED', message: 'This month is locked' } });
      }

      const note = req.body.note !== undefined ? req.body.note : existing.note;
      const totalAmount = req.body.totalAmount !== undefined ? Number(req.body.totalAmount) : existing.totalAmount;
      const paidAmount = req.body.paidAmount !== undefined ? Number(req.body.paidAmount) : existing.paidAmount;
      const now = new Date().toISOString();

      const [updated] = await db
        .update(entries)
        .set({
          note,
          totalAmount,
          paidAmount,
          status: 'pending',
          rejectReason: null,
          updatedAt: now,
        })
        .where(eq(entries.id, id))
        .returning();

      await logAudit(db, {
        actorUserId: user.id,
        actorUsername: user.username,
        action: 'entry.edit',
        entityType: 'entry',
        entityId: id,
        oldValue: { totalAmount: existing.totalAmount, paidAmount: existing.paidAmount, note: existing.note },
        newValue: { totalAmount: updated.totalAmount, paidAmount: updated.paidAmount, note: updated.note },
      });

      return res.json({ entry: updated });
    } catch (err) {
      return next(err);
    }
  });

  // Cancel own pending entry
  router.post('/:id/cancel', requireWriteAccess, async (req, res, next) => {
    try {
      const user = req.user!;
      const id = Number(req.params.id);
      const [existing] = await db.select().from(entries).where(eq(entries.id, id));
      if (!existing) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Entry not found' } });
      if (existing.status !== 'pending') {
        return res.status(400).json({ error: { code: 'INVALID_STATUS', message: 'Only pending entries can be cancelled' } });
      }
      if (existing.postedBy !== user.id && user.role !== 'admin') {
        return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Cannot cancel another user entry' } });
      }

      const [updated] = await db
        .update(entries)
        .set({ status: 'cancelled', updatedAt: new Date().toISOString() })
        .where(eq(entries.id, id))
        .returning();

      await logAudit(db, {
        actorUserId: user.id,
        actorUsername: user.username,
        action: 'entry.cancel',
        entityType: 'entry',
        entityId: id,
      });
      return res.json({ entry: updated });
    } catch (err) {
      return next(err);
    }
  });

  // Approve entry (Admin only, NEVER own entry)
  router.post('/:id/approve', requireAdmin, async (req, res, next) => {
    try {
      const user = req.user!;
      const id = Number(req.params.id);
      const [existing] = await db.select().from(entries).where(eq(entries.id, id));
      if (!existing) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Entry not found' } });
      if (existing.status !== 'pending') {
        return res.status(400).json({ error: { code: 'INVALID_STATUS', message: 'Entry is not pending' } });
      }
      if (existing.postedBy === user.id) {
        return res.status(403).json({ error: { code: 'NO_SELF_APPROVAL', message: 'An admin can never approve their own entry' } });
      }
      if (await isMonthLocked(db, existing.entryDate)) {
        return res.status(400).json({ error: { code: 'MONTH_LOCKED', message: 'This month is locked' } });
      }

      const now = new Date().toISOString();
      const [updated] = await db
        .update(entries)
        .set({ status: 'approved', actedBy: user.id, actedAt: now, updatedAt: now })
        .where(eq(entries.id, id))
        .returning();

      await logAudit(db, {
        actorUserId: user.id,
        actorUsername: user.username,
        action: 'entry.approve',
        entityType: 'entry',
        entityId: id,
      });
      return res.json({ entry: updated });
    } catch (err) {
      return next(err);
    }
  });

  // Reject entry with required reason (Admin only, NEVER own entry)
  router.post('/:id/reject', requireAdmin, async (req, res, next) => {
    try {
      const user = req.user!;
      const id = Number(req.params.id);
      const parsed = z.object({ reason: z.string().trim().min(1) }).safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: 'REASON_REQUIRED', message: 'Rejection reason is required' } });
      }

      const [existing] = await db.select().from(entries).where(eq(entries.id, id));
      if (!existing) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Entry not found' } });
      if (existing.status !== 'pending') {
        return res.status(400).json({ error: { code: 'INVALID_STATUS', message: 'Entry is not pending' } });
      }
      if (existing.postedBy === user.id) {
        return res.status(403).json({ error: { code: 'NO_SELF_APPROVAL', message: 'An admin cannot reject their own entry' } });
      }

      const now = new Date().toISOString();
      const [updated] = await db
        .update(entries)
        .set({ status: 'rejected', rejectReason: parsed.data.reason, actedBy: user.id, actedAt: now, updatedAt: now })
        .where(eq(entries.id, id))
        .returning();

      await logAudit(db, {
        actorUserId: user.id,
        actorUsername: user.username,
        action: 'entry.reject',
        entityType: 'entry',
        entityId: id,
        newValue: { reason: parsed.data.reason },
      });
      return res.json({ entry: updated });
    } catch (err) {
      return next(err);
    }
  });

  // Reversal request on an approved entry
  router.post('/:id/reversal-request', requireWriteAccess, async (req, res, next) => {
    try {
      const user = req.user!;
      const id = Number(req.params.id);
      const parsed = z.object({ reason: z.string().trim().min(1) }).safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: 'REASON_REQUIRED', message: 'Reason is required' } });
      }

      const [existing] = await db.select().from(entries).where(eq(entries.id, id));
      if (!existing || existing.status !== 'approved') {
        return res.status(400).json({ error: { code: 'INVALID_ENTRY', message: 'Only approved entries can be reversed' } });
      }

      const [reqRow] = await db
        .insert(reversalRequests)
        .values({
          entryId: id,
          reason: parsed.data.reason,
          status: 'pending',
          requestedBy: user.id,
          createdAt: new Date().toISOString(),
        })
        .returning();

      await logAudit(db, {
        actorUserId: user.id,
        actorUsername: user.username,
        action: 'entry.reversal_request',
        entityType: 'reversal_request',
        entityId: reqRow.id,
        newValue: { entryId: id, reason: parsed.data.reason },
      });
      return res.status(201).json({ reversalRequest: reqRow });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/reversal-requests/:reqId/approve', requireAdmin, async (req, res, next) => {
    try {
      const user = req.user!;
      const reqId = Number(req.params.reqId);
      const [revReq] = await db.select().from(reversalRequests).where(eq(reversalRequests.id, reqId));
      if (!revReq || revReq.status !== 'pending') {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Pending reversal request not found' } });
      }
      if (revReq.requestedBy === user.id) {
        return res.status(403).json({ error: { code: 'NO_SELF_APPROVAL', message: 'An admin cannot approve their own reversal request' } });
      }

      const [orig] = await db.select().from(entries).where(eq(entries.id, revReq.entryId));
      if (!orig) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Original entry not found' } });
      const origLines = await db.select().from(entryLines).where(eq(entryLines.entryId, orig.id));

      const now = new Date().toISOString();
      const reversingEntry = await db.transaction(async (tx) => {
        await tx
          .update(reversalRequests)
          .set({ status: 'approved', actedBy: user.id, actedAt: now })
          .where(eq(reversalRequests.id, reqId));

        // Post reversing entry as approved
        const [rev] = await tx
          .insert(entries)
          .values({
            type: orig.type,
            status: 'approved',
            entryDate: orig.entryDate,
            postedBy: revReq.requestedBy,
            actedBy: user.id,
            actedAt: now,
            customerId: orig.customerId,
            salesmanIdSnapshot: orig.salesmanIdSnapshot,
            areaIdSnapshot: orig.areaIdSnapshot,
            reversesEntryId: orig.id,
            fromWarehouseId: orig.toWarehouseId,
            toWarehouseId: orig.fromWarehouseId,
            reason: `Reversal: ${revReq.reason}`,
            expenseCategoryId: orig.expenseCategoryId,
            totalAmount: -orig.totalAmount,
            paidAmount: -orig.paidAmount,
            note: `Reverses entry #${orig.id}`,
            isImported: false,
            createdAt: now,
            updatedAt: now,
          })
          .returning();

        for (const l of origLines) {
          await tx.insert(entryLines).values({
            entryId: rev.id,
            itemId: l.itemId,
            warehouseId: l.warehouseId,
            quantity: -l.quantity,
            unitPrice: l.unitPrice,
            discountType: l.discountType,
            discountValue: l.discountValue,
            discountAmount: -l.discountAmount,
            lineTotal: -l.lineTotal,
          });
        }
        return rev;
      });

      await logAudit(db, {
        actorUserId: user.id,
        actorUsername: user.username,
        action: 'entry.reversal_approved',
        entityType: 'entry',
        entityId: reversingEntry.id,
        newValue: { reversesEntryId: orig.id },
      });

      return res.json({ reversingEntry });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
