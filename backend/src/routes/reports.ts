import { Router } from 'express';
import { eq, asc, desc } from 'drizzle-orm';
import { z } from 'zod';
import type { AppDatabase } from '../db/index.js';
import {
  entries,
  entryLines,
  entryPayments,
  customers,
  items,
  warehouses,
  areas,
  salesmen,
  salesmanCommissionRules,
  salesmanTargets,
  paymentModes,
  expenseCategories,
  companySettings,
  customerNotes,
} from '../db/schema.js';
import { requireWriteAccess } from '../middleware/rbac.js';
import { getStockBalances } from '../services/stockEngine.js';
import { computeAllDues } from '../services/duesEngine.js';

export function createReportsRouter(db: AppDatabase) {
  const router = Router();

  function requireAdminView(req: any, res: any): boolean {
    const u = req.user!;
    if (u.role === 'admin' || u.role === 'view_only_admin' || u.isFullView) return true;
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Admin or full-view access required' } });
    return false;
  }

  // 1. Invoice
  router.get('/invoice/:entryId', async (req, res, next) => {
    try {
      const entryId = Number(req.params.entryId);
      const [entry] = await db.select().from(entries).where(eq(entries.id, entryId));
      if (!entry || entry.status !== 'approved' || entry.type !== 'sale') {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Approved sale invoice not found' } });
      }
      const [lines, payments, [customer], [settings], allItems, allWh, allModes, allSalesmen] = await Promise.all([
        db.select().from(entryLines).where(eq(entryLines.entryId, entryId)),
        db.select().from(entryPayments).where(eq(entryPayments.entryId, entryId)),
        entry.customerId ? db.select().from(customers).where(eq(customers.id, entry.customerId)) : Promise.resolve([]),
        db.select().from(companySettings).where(eq(companySettings.id, 1)),
        db.select().from(items),
        db.select().from(warehouses),
        db.select().from(paymentModes),
        db.select().from(salesmen),
      ]);
      const itemMap = new Map(allItems.map((i) => [i.id, i]));
      const whMap = new Map(allWh.map((w) => [w.id, w]));
      const modeMap = new Map(allModes.map((m) => [m.id, m]));
      const salesmanName = entry.salesmanIdSnapshot
        ? (allSalesmen.find((s) => s.id === entry.salesmanIdSnapshot)?.name ?? null)
        : null;

      return res.json({
        invoice: {
          ...entry,
          customer: customer ?? null,
          salesmanName,
          lines: lines.map((l) => ({
            ...l,
            itemName: itemMap.get(l.itemId)?.name ?? '',
            unit: itemMap.get(l.itemId)?.unit ?? '',
            warehouseName: whMap.get(l.warehouseId)?.name ?? '',
          })),
          payments: payments.map((p) => ({
            ...p,
            modeName: modeMap.get(p.paymentModeId)?.name ?? '',
          })),
          settings: settings ?? null,
        },
      });
    } catch (err) {
      return next(err);
    }
  });

  // 2. Customer Ledger
  router.get('/customer-ledger/:customerId', async (req, res, next) => {
    try {
      const user = req.user!;
      const customerId = Number(req.params.customerId);
      const canSee =
        user.role === 'admin' ||
        user.role === 'view_only_admin' ||
        user.isFullView ||
        user.customerIds.includes(customerId);
      if (!canSee) {
        return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No access to this customer ledger' } });
      }

      const from = (req.query.from as string) || '0000-01-01';
      const to = (req.query.to as string) || '9999-12-31';

      const [cust] = await db.select().from(customers).where(eq(customers.id, customerId));
      if (!cust) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Customer not found' } });

      const custEntries = (
        await db
          .select()
          .from(entries)
          .where(eq(entries.customerId, customerId))
          .orderBy(asc(entries.entryDate), asc(entries.id))
      ).filter((e) => e.status === 'approved');

      let runningBalance = 0;
      let openingBalance = 0;
      const rows: any[] = [];

      for (const e of custEntries) {
        let debit = 0;
        let credit = 0;
        if (e.type === 'sale') {
          debit = e.totalAmount;
          credit = e.paidAmount;
        } else if (e.type === 'sales_return') {
          credit = e.totalAmount;
        } else if (e.type === 'payment_received') {
          credit = e.paidAmount;
        } else if (e.type === 'refund_to_customer') {
          debit = e.totalAmount;
        } else if (e.type === 'due_adjustment') {
          if (e.totalAmount >= 0) debit = e.totalAmount;
          else credit = Math.abs(e.totalAmount);
        }

        const delta = debit - credit;
        if (e.entryDate < from) {
          openingBalance = Number((openingBalance + delta).toFixed(2));
          runningBalance = openingBalance;
        } else if (e.entryDate <= to) {
          runningBalance = Number((runningBalance + delta).toFixed(2));
          rows.push({
            id: e.id,
            entryDate: e.entryDate,
            type: e.type,
            invoiceNo: e.invoiceNo,
            note: e.note ?? e.reason,
            debit,
            credit,
            balance: runningBalance,
          });
        }
      }

      return res.json({ customer: cust, openingBalance, closingDue: runningBalance, rows });
    } catch (err) {
      return next(err);
    }
  });

  // 3. Stock Report
  router.get('/stock', async (req, res, next) => {
    try {
      const user = req.user!;
      const warehouseId = req.query.warehouseId ? Number(req.query.warehouseId) : undefined;
      const lowStockOnly = req.query.lowStockOnly === 'true';
      const canSeeAll = user.role === 'admin' || user.role === 'view_only_admin' || user.isFullView;

      if (warehouseId && !canSeeAll && !user.warehouseIds.includes(warehouseId)) {
        return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No access to this warehouse' } });
      }

      let rows = await getStockBalances(db, { warehouseId });
      if (!canSeeAll) {
        rows = rows.filter((r) => user.warehouseIds.includes(r.warehouseId));
      }
      if (lowStockOnly) {
        rows = rows.filter((r) => r.isLowStock);
      }
      return res.json({ stock: rows });
    } catch (err) {
      return next(err);
    }
  });

  // 4. Due List + Follow-up Notes
  router.get('/due-list', async (req, res, next) => {
    try {
      if (!requireAdminView(req, res)) return;
      const [{ byCustomer }, allCusts, allNotes, allApproved, allLines] = await Promise.all([
        computeAllDues(db),
        db.select().from(customers),
        db.select().from(customerNotes).orderBy(desc(customerNotes.id)),
        db.select().from(entries).where(eq(entries.status, 'approved')),
        db.select().from(entryLines),
      ]);

      const noteByCust = new Map<number, typeof allNotes[0]>();
      for (const n of allNotes) {
        if (!noteByCust.has(n.customerId)) noteByCust.set(n.customerId, n);
      }

      const linesByEntry = new Map<number, number>();
      for (const l of allLines) {
        linesByEntry.set(l.entryId, (linesByEntry.get(l.entryId) ?? 0) + l.quantity);
      }

      const monthlyByCust = new Map<number, Record<string, { due: number; qty: number }>>();
      for (const e of allApproved) {
        if (!e.customerId || e.type !== 'sale') continue;
        const ym = e.entryDate.slice(0, 7);
        const custMonths = monthlyByCust.get(e.customerId) ?? {};
        const cur = custMonths[ym] ?? { due: 0, qty: 0 };
        cur.due = Number((cur.due + (e.totalAmount - e.paidAmount)).toFixed(2));
        cur.qty = Number((cur.qty + (linesByEntry.get(e.id) ?? 0)).toFixed(4));
        custMonths[ym] = cur;
        monthlyByCust.set(e.customerId, custMonths);
      }

      const list = allCusts
        .map((c) => {
          const due = byCustomer.get(c.id)?.totalDue ?? 0;
          const latestNote = noteByCust.get(c.id) ?? null;
          return {
            customerId: c.id,
            code: c.code,
            name: c.name,
            due,
            monthly: monthlyByCust.get(c.id) ?? {},
            latestNote: latestNote ? { note: latestNote.note, promiseToPayDate: latestNote.promiseToPayDate, createdAt: latestNote.createdAt } : null,
          };
        })
        .filter((r) => r.due > 0)
        .sort((a, b) => b.due - a.due);

      return res.json({ dueList: list });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/customer-notes', requireWriteAccess, async (req, res, next) => {
    try {
      const user = req.user!;
      const parsed = z
        .object({
          customerId: z.number().int().positive(),
          note: z.string().trim().min(1),
          promiseToPayDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid note' } });
      }

      const canAdd =
        user.role === 'admin' || user.isFullView || user.customerIds.includes(parsed.data.customerId);
      if (!canAdd) {
        return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No access to this customer' } });
      }

      const [created] = await db
        .insert(customerNotes)
        .values({
          customerId: parsed.data.customerId,
          note: parsed.data.note,
          promiseToPayDate: parsed.data.promiseToPayDate ?? null,
          authorId: user.id,
          createdAt: new Date().toISOString(),
        })
        .returning();

      return res.status(201).json({ note: created });
    } catch (err) {
      return next(err);
    }
  });

  // 5. Daily & Monthly Reports
  async function summarizePeriod(from: string, to: string) {
    const [approved, allPay, allModes] = await Promise.all([
      db.select().from(entries).where(eq(entries.status, 'approved')),
      db.select().from(entryPayments),
      db.select().from(paymentModes),
    ]);
    const modeMap = new Map(allModes.map((m) => [m.id, m.name]));
    const periodEntries = approved.filter((e) => e.entryDate >= from && e.entryDate <= to);
    const entryIds = new Set(periodEntries.map((e) => e.id));

    let sales = 0;
    let returns = 0;
    let collections = 0;
    let productionCount = 0;
    let transferCount = 0;

    for (const e of periodEntries) {
      if (e.type === 'sale') {
        sales += e.totalAmount;
        collections += e.paidAmount;
      } else if (e.type === 'sales_return') {
        returns += e.totalAmount;
      } else if (e.type === 'payment_received') {
        collections += e.paidAmount;
      } else if (e.type === 'production') {
        productionCount += 1;
      } else if (e.type === 'transfer') {
        transferCount += 1;
      }
    }

    const collectionsByMode: Record<string, number> = {};
    for (const p of allPay) {
      if (!entryIds.has(p.entryId)) continue;
      const e = periodEntries.find((x) => x.id === p.entryId);
      if (!e || (e.type !== 'sale' && e.type !== 'payment_received')) continue;
      const name = modeMap.get(p.paymentModeId) ?? 'Other';
      collectionsByMode[name] = Number(((collectionsByMode[name] ?? 0) + p.amount).toFixed(2));
    }

    return {
      sales: Number(sales.toFixed(2)),
      returns: Number(returns.toFixed(2)),
      netSales: Number((sales - returns).toFixed(2)),
      collections: Number(collections.toFixed(2)),
      collectionsByMode,
      productionCount,
      transferCount,
    };
  }

  router.get('/daily', async (req, res, next) => {
    try {
      if (!requireAdminView(req, res)) return;
      const date = (req.query.date as string) || new Date().toISOString().slice(0, 10);
      const summary = await summarizePeriod(date, date);
      return res.json({ date, ...summary });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/monthly', async (req, res, next) => {
    try {
      if (!requireAdminView(req, res)) return;
      const ym = (req.query.yearMonth as string) || new Date().toISOString().slice(0, 7);
      const [y, m] = ym.split('-').map(Number);
      const prevDate = new Date(y, m - 2, 1);
      const prevYm = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;

      const [current, previous] = await Promise.all([
        summarizePeriod(`${ym}-01`, `${ym}-31`),
        summarizePeriod(`${prevYm}-01`, `${prevYm}-31`),
      ]);
      return res.json({ yearMonth: ym, current, previousYearMonth: prevYm, previous });
    } catch (err) {
      return next(err);
    }
  });

  // 6. Performance Reports (Product, Area, Salesman)
  router.get('/performance', async (req, res, next) => {
    try {
      if (!requireAdminView(req, res)) return;
      const from = (req.query.from as string) || '0000-01-01';
      const to = (req.query.to as string) || '9999-12-31';
      const ym = to.slice(0, 7);

      const [approved, allLines, allItems, allAreas, allSalesmen, targets, { bySalesman }] = await Promise.all([
        db.select().from(entries).where(eq(entries.status, 'approved')),
        db.select().from(entryLines),
        db.select().from(items),
        db.select().from(areas),
        db.select().from(salesmen),
        db.select().from(salesmanTargets),
        computeAllDues(db),
      ]);

      const periodEntries = approved.filter((e) => e.entryDate >= from && e.entryDate <= to);
      const periodEntryMap = new Map(periodEntries.map((e) => [e.id, e]));

      const productPerf = new Map<number, { itemId: number; name: string; unit: string; qty: number; sales: number; discount: number; returns: number; netSales: number }>();
      for (const it of allItems) {
        productPerf.set(it.id, { itemId: it.id, name: it.name, unit: it.unit, qty: 0, sales: 0, discount: 0, returns: 0, netSales: 0 });
      }

      for (const l of allLines) {
        const e = periodEntryMap.get(l.entryId);
        if (!e) continue;
        const p = productPerf.get(l.itemId);
        if (!p) continue;
        if (e.type === 'sale') {
          p.qty += l.quantity;
          p.sales += l.lineTotal;
          p.discount += l.discountAmount;
        } else if (e.type === 'sales_return') {
          p.returns += l.lineTotal;
        }
        p.netSales = Number((p.sales - p.returns).toFixed(2));
      }

      const areaPerf = new Map<number | null, { areaId: number | null; name: string; sales: number; returns: number; netSales: number; count: number }>();
      for (const a of allAreas) areaPerf.set(a.id, { areaId: a.id, name: a.name, sales: 0, returns: 0, netSales: 0, count: 0 });

      const smPerf = new Map<number | null, { salesmanId: number | null; name: string; sales: number; returns: number; netSales: number; count: number; target: number; targetPct: number; collected: number; outstandingDue: number }>();
      for (const s of allSalesmen) {
        const tgt = targets.find((t) => t.salesmanId === s.id && t.yearMonth === ym)?.amount ?? 0;
        const smDue = bySalesman.get(s.id);
        smPerf.set(s.id, {
          salesmanId: s.id,
          name: s.name,
          sales: 0,
          returns: 0,
          netSales: 0,
          count: 0,
          target: tgt,
          targetPct: 0,
          collected: smDue?.collectedAmount ?? 0,
          outstandingDue: smDue?.outstandingDue ?? 0,
        });
      }

      for (const e of periodEntries) {
        if (e.type === 'sale' || e.type === 'sales_return') {
          const a = areaPerf.get(e.areaIdSnapshot ?? null);
          if (a) {
            if (e.type === 'sale') {
              a.sales += e.totalAmount;
              a.count += 1;
            } else {
              a.returns += e.totalAmount;
            }
            a.netSales = Number((a.sales - a.returns).toFixed(2));
          }
          const sm = smPerf.get(e.salesmanIdSnapshot ?? null);
          if (sm) {
            if (e.type === 'sale') {
              sm.sales += e.totalAmount;
              sm.count += 1;
            } else {
              sm.returns += e.totalAmount;
            }
            sm.netSales = Number((sm.sales - sm.returns).toFixed(2));
            sm.targetPct = sm.target > 0 ? Number(((sm.netSales / sm.target) * 100).toFixed(1)) : 0;
          }
        }
      }

      return res.json({
        byProduct: [...productPerf.values()].sort((a, b) => b.netSales - a.netSales),
        byArea: [...areaPerf.values()].sort((a, b) => b.netSales - a.netSales),
        bySalesman: [...smPerf.values()].sort((a, b) => b.netSales - a.netSales),
      });
    } catch (err) {
      return next(err);
    }
  });

  // 7. Monthly Commission Report
  router.get('/commissions', async (req, res, next) => {
    try {
      if (!requireAdminView(req, res)) return;
      const ym = (req.query.yearMonth as string) || new Date().toISOString().slice(0, 7);
      const from = `${ym}-01`;
      const to = `${ym}-31`;

      const [allSalesmen, allRules, approved, allLines, { paymentAllocations }] = await Promise.all([
        db.select().from(salesmen),
        db.select().from(salesmanCommissionRules).orderBy(desc(salesmanCommissionRules.effectiveDate)),
        db.select().from(entries).where(eq(entries.status, 'approved')),
        db.select().from(entryLines),
        computeAllDues(db),
      ]);

      const linesByEntry = new Map<number, typeof allLines>();
      for (const l of allLines) {
        const arr = linesByEntry.get(l.entryId) ?? [];
        arr.push(l);
        linesByEntry.set(l.entryId, arr);
      }

      const report = allSalesmen.map((sm) => {
        const smRules = allRules.filter((r) => r.salesmanId === sm.id);
        if (smRules.length === 0) return { salesmanId: sm.id, name: sm.name, commission: 0, baseAmount: 0 };

        // Pick latest effective rule on or before `to`
        const defaultRule = smRules.find((r) => r.itemId === null && r.effectiveDate <= to);
        if (!defaultRule) return { salesmanId: sm.id, name: sm.name, commission: 0, baseAmount: 0 };

        let baseAmount = 0;
        let commission = 0;

        if (defaultRule.basis === 'sales') {
          // Returns do NOT reduce sales-based commission (Spec Section 9)
          const smSales = approved.filter(
            (e) => e.type === 'sale' && e.salesmanIdSnapshot === sm.id && e.entryDate >= from && e.entryDate <= to
          );
          for (const sale of smSales) {
            for (const line of linesByEntry.get(sale.id) ?? []) {
              const rule =
                smRules.find((r) => r.itemId === line.itemId && r.effectiveDate <= sale.entryDate) ??
                smRules.find((r) => r.itemId === null && r.effectiveDate <= sale.entryDate);
              if (!rule) continue;
              baseAmount += line.lineTotal;
              commission +=
                rule.method === 'percent' ? (line.lineTotal * rule.rate) / 100 : line.quantity * rule.rate;
            }
          }
        } else {
          // Collections basis via FIFO allocations
          const smAllocs = paymentAllocations.filter(
            (a) => a.salesmanId === sm.id && a.entryDate >= from && a.entryDate <= to
          );
          for (const a of smAllocs) {
            baseAmount += a.amount;
            commission += (a.amount * defaultRule.rate) / 100;
          }
        }

        return {
          salesmanId: sm.id,
          name: sm.name,
          basis: defaultRule.basis,
          baseAmount: Number(baseAmount.toFixed(2)),
          commission: Number(commission.toFixed(2)),
        };
      });

      return res.json({ yearMonth: ym, commissions: report });
    } catch (err) {
      return next(err);
    }
  });

  // 8. Cash Book
  router.get('/cash-book', async (req, res, next) => {
    try {
      if (!requireAdminView(req, res)) return;
      const from = (req.query.from as string) || '0000-01-01';
      const to = (req.query.to as string) || '9999-12-31';

      const [modes, approved, allPay, allCats] = await Promise.all([
        db.select().from(paymentModes).orderBy(asc(paymentModes.id)),
        db.select().from(entries).where(eq(entries.status, 'approved')),
        db.select().from(entryPayments),
        db.select().from(expenseCategories),
      ]);

      const entryMap = new Map(approved.map((e) => [e.id, e]));
      const catMap = new Map(allCats.map((c) => [c.id, c.name]));

      const modeStats = new Map(
        modes.map((m) => [
          m.id,
          { modeId: m.id, name: m.name, openingBalance: m.openingBalance, moneyIn: 0, moneyOut: 0, closingBalance: m.openingBalance },
        ])
      );

      for (const p of allPay) {
        const e = entryMap.get(p.entryId);
        if (!e || e.entryDate > to) continue;
        const stat = modeStats.get(p.paymentModeId);
        if (!stat) continue;
        const isIn = e.type === 'sale' || e.type === 'payment_received';
        const isOut = e.type === 'expense' || e.type === 'refund_to_customer';
        if (e.entryDate < from) {
          if (isIn) stat.openingBalance += p.amount;
          if (isOut) stat.openingBalance -= p.amount;
        } else {
          if (isIn) stat.moneyIn += p.amount;
          if (isOut) stat.moneyOut += p.amount;
        }
      }

      const byMode = [...modeStats.values()].map((s) => ({
        ...s,
        openingBalance: Number(s.openingBalance.toFixed(2)),
        moneyIn: Number(s.moneyIn.toFixed(2)),
        moneyOut: Number(s.moneyOut.toFixed(2)),
        closingBalance: Number((s.openingBalance + s.moneyIn - s.moneyOut).toFixed(2)),
      }));

      const expenses = approved
        .filter((e) => e.type === 'expense' && e.entryDate >= from && e.entryDate <= to)
        .map((e) => ({
          id: e.id,
          entryDate: e.entryDate,
          category: catMap.get(e.expenseCategoryId ?? 0) ?? 'Uncategorized',
          amount: e.totalAmount,
          note: e.note,
        }));

      return res.json({ byMode, expenses });
    } catch (err) {
      return next(err);
    }
  });

  // 9. Stock Priority Report (Spec Section 9: avgMonthlySales / totalStock; 0 when stock <= 0)
  router.get('/stock-priority', async (req, res, next) => {
    try {
      if (!requireAdminView(req, res)) return;
      const [stockRows, approved, allLines] = await Promise.all([
        getStockBalances(db),
        db.select().from(entries).where(eq(entries.status, 'approved')),
        db.select().from(entryLines),
      ]);

      const totalStockByItem = new Map<number, { itemId: number; itemCode: number; name: string; unit: string; totalStock: number }>();
      for (const s of stockRows) {
        const cur = totalStockByItem.get(s.itemId) ?? { itemId: s.itemId, itemCode: s.itemCode, name: s.itemName, unit: s.unit, totalStock: 0 };
        cur.totalStock = Number((cur.totalStock + s.quantity).toFixed(4));
        totalStockByItem.set(s.itemId, cur);
      }

      const saleEntries = approved.filter((e) => e.type === 'sale');
      const saleEntryMap = new Map(saleEntries.map((e) => [e.id, e]));
      const monthsSet = new Set(saleEntries.map((e) => e.entryDate.slice(0, 7)));
      const monthCount = Math.max(1, monthsSet.size);

      const soldQtyByItem = new Map<number, number>();
      for (const l of allLines) {
        if (!saleEntryMap.has(l.entryId)) continue;
        soldQtyByItem.set(l.itemId, (soldQtyByItem.get(l.itemId) ?? 0) + l.quantity);
      }

      const priorityList = [...totalStockByItem.values()]
        .map((it) => {
          const totalSold = soldQtyByItem.get(it.itemId) ?? 0;
          const avgMonthlySales = Number((totalSold / monthCount).toFixed(2));
          const priorityScore = it.totalStock <= 0 ? 0 : Number((avgMonthlySales / it.totalStock).toFixed(4));
          return { ...it, avgMonthlySales, priorityScore };
        })
        .sort((a, b) => b.priorityScore - a.priorityScore);

      return res.json({ stockPriority: priorityList });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
