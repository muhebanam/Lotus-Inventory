import * as XLSX from 'xlsx';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import type { AppDatabase } from '../db/index.js';
import {
  users,
  warehouses,
  salesmen,
  items,
  customers,
  paymentModes,
  entries,
  entryLines,
  entryPayments,
} from '../db/schema.js';
import { getStockBalances } from './stockEngine.js';
import { computeAllDues } from './duesEngine.js';

export interface ImportReport {
  compareOnly: boolean;
  importedCounts: {
    items: number;
    customers: number;
    entries: number;
    skippedBlankRows: number;
    skippedDuplicates: number;
  };
  unreadableRows: Array<{ rowNumber: number; invoiceId: unknown; reason: string }>;
  unpairedTransfers: Array<{ rowNumber: number; invoiceId: unknown; date: string; itemCode: number }>;
  stockDifferences: Array<{ itemCode: number; warehouseName: string; excelStock: number; systemStock: number; diff: number }>;
  dueDifferences: Array<{ customerCode: number; customerName: string; excelDue: number; systemDue: number; diff: number }>;
}

const VALID_SALESMEN = ['Rajaib', 'Midul', 'Rashine', 'Fuad', 'Asiq'] as const;

export function normalizeSalesman(raw: unknown): string | null {
  if (raw == null) return null;
  const s = String(raw).trim().toLowerCase();
  if (!s || s === '0' || s === '#n/a') return null;
  if (s === 'mridul' || s === 'midul') return 'Midul';
  for (const valid of VALID_SALESMEN) {
    if (s === valid.toLowerCase()) return valid;
  }
  return null;
}

export function parseExcelDate(raw: unknown): string | null {
  if (raw == null || raw === '') return null;
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime()) || raw.getFullYear() < 2000) return null;
    return raw.toISOString().slice(0, 10);
  }
  if (typeof raw === 'number') {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (!parsed || parsed.y < 2000) return null;
    return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
  }
  const str = String(raw).trim();
  const d = new Date(str);
  if (Number.isNaN(d.getTime()) || d.getFullYear() < 2000) return null;
  return d.toISOString().slice(0, 10);
}

export async function runExcelImport(
  db: AppDatabase,
  buffer: Buffer,
  options: { compareOnly?: boolean; cutOffDate?: string } = {}
): Promise<ImportReport> {
  const compareOnly = Boolean(options.compareOnly);
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });

  const report: ImportReport = {
    compareOnly,
    importedCounts: {
      items: 0,
      customers: 0,
      entries: 0,
      skippedBlankRows: 0,
      skippedDuplicates: 0,
    },
    unreadableRows: [],
    unpairedTransfers: [],
    stockDifferences: [],
    dueDifferences: [],
  };

  const productSheet = workbook.Sheets['ProductList'];
  const customerSheet = workbook.Sheets['CustomerList'];
  const allSheet = workbook.Sheets['All'];

  const productRows: any[] = productSheet ? XLSX.utils.sheet_to_json(productSheet, { defval: null }) : [];
  const customerRows: any[] = customerSheet ? XLSX.utils.sheet_to_json(customerSheet, { defval: null }) : [];
  // All sheet: header on row 3 (range: 2 in 0-indexed)
  const allRows: any[] = allSheet ? XLSX.utils.sheet_to_json(allSheet, { range: 2, defval: null }) : [];

  if (!compareOnly) {
    const now = new Date().toISOString();

    // Ensure system "Import" user exists
    let [importUser] = await db.select().from(users).where(eq(users.username, 'import'));
    if (!importUser) {
      const hash = await bcrypt.hash('DisabledImportUser123!', 10);
      [importUser] = await db
        .insert(users)
        .values({
          username: 'import',
          name: 'Import',
          email: 'import@lotus.local',
          passwordHash: hash,
          role: 'admin',
          isFullView: false,
          isActive: false,
          failedLoginAttempts: 0,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
    }

    // Ensure salesmen exist
    const salesmanIdByName = new Map<string, number>();
    for (const name of VALID_SALESMEN) {
      let [sm] = await db.select().from(salesmen).where(eq(salesmen.name, name));
      if (!sm) {
        [sm] = await db
          .insert(salesmen)
          .values({ name, isActive: true, createdAt: now, updatedAt: now })
          .returning();
      }
      salesmanIdByName.set(name, sm.id);
    }

    // Warehouses: 1 = Tirmohoni, 2 = Mirhazirbagh, 3 = Godown
    const allWh = await db.select().from(warehouses);
    const whByRef = new Map<number, number>();
    for (const w of allWh) {
      if (w.name.toLowerCase() === 'tirmohoni') whByRef.set(1, w.id);
      if (w.name.toLowerCase() === 'mirhazirbagh') whByRef.set(2, w.id);
      if (w.name.toLowerCase() === 'godown') whByRef.set(3, w.id);
    }

    // Payment mode "Not recorded"
    let [notRecordedMode] = await db
      .select()
      .from(paymentModes)
      .where(eq(paymentModes.name, 'Not recorded'));
    if (!notRecordedMode) {
      [notRecordedMode] = await db
        .insert(paymentModes)
        .values({ name: 'Not recorded', nameBn: 'উল্লেখ নেই', requiresReference: false, openingBalance: 0, isActive: true, createdAt: now })
        .returning();
    }

    // Import items (skip codes 0, 1, 2)
    const itemIdByCode = new Map<number, number>();
    for (const row of productRows) {
      const code = Number(row['Item Code'] ?? row['Code']);
      const name = String(row['Item Name'] ?? row['Name'] ?? '').trim();
      if (!Number.isInteger(code) || code <= 2 || !name) continue;
      const unit = String(row['Unit'] ?? 'kg').trim() || 'kg';
      const price = Number(row['Price'] ?? 0) || 0;

      let [existing] = await db.select().from(items).where(eq(items.code, code));
      if (!existing) {
        [existing] = await db
          .insert(items)
          .values({ code, name, unit, standardPrice: price, isActive: true, createdAt: now, updatedAt: now })
          .returning();
        report.importedCounts.items += 1;
      }
      itemIdByCode.set(code, existing.id);
    }

    // Import customers
    const custIdByCode = new Map<number, { id: number; salesmanId: number | null }>();
    for (const row of customerRows) {
      const code = Number(row['Customer ID'] ?? row['Code']);
      const name = String(row['Customer Name'] ?? row['Name'] ?? '').trim();
      if (!Number.isInteger(code) || code <= 10 || !name) continue;
      const smName = normalizeSalesman(row['Sales Reference']);
      const smId = smName ? (salesmanIdByName.get(smName) ?? null) : null;

      let [existing] = await db.select().from(customers).where(eq(customers.code, code));
      if (!existing) {
        [existing] = await db
          .insert(customers)
          .values({
            code,
            name,
            salesmanId: smId,
            isActive: true,
            createdAt: now,
            updatedAt: now,
          })
          .returning();
        report.importedCounts.customers += 1;
      }
      custIdByCode.set(code, { id: existing.id, salesmanId: existing.salesmanId });
    }

    // Import All sheet rows
    for (let idx = 0; idx < allRows.length; idx++) {
      const row = allRows[idx];
      const rowNumber = idx + 4;
      const invoiceId = row['Invoice ID'];
      const itemCodeRaw = row['Item Code'];
      const qtyCredit = Number(row['Qty Credit'] ?? 0) || 0;
      const qtyDebit = Number(row['Qty Debit'] ?? 0) || 0;
      const bill = Number(row['Bill'] ?? 0) || 0;
      const paid = Number(row['Paid'] ?? 0) || 0;
      const due = Number(row['Due'] ?? 0) || 0;

      // Skip silently if blank item code and zero amounts
      if ((itemCodeRaw == null || itemCodeRaw === '') && qtyCredit === 0 && qtyDebit === 0 && bill === 0 && paid === 0) {
        report.importedCounts.skippedBlankRows += 1;
        continue;
      }

      const entryDate = parseExcelDate(row['Date']);
      if (!entryDate) {
        report.unreadableRows.push({ rowNumber, invoiceId, reason: 'Missing or impossible date' });
        continue;
      }

      if (options.cutOffDate && entryDate > options.cutOffDate) {
        continue;
      }

      const importKey = `excel-${invoiceId}`;
      const existingEntry = await db.select({ id: entries.id }).from(entries).where(eq(entries.importKey, importKey));
      if (existingEntry.length > 0) {
        report.importedCounts.skippedDuplicates += 1;
        continue;
      }

      const custCode = Number(row['Customer ID']);
      const itemCode = Number(itemCodeRaw);
      const stockRef = Number(row['Stock Reference'] ?? 1);
      const warehouseId = whByRef.get(stockRef) ?? whByRef.get(1)!;
      const note = row['Note'] ? String(row['Note']).trim() : null;
      const smName = normalizeSalesman(row['Sales Reference']);
      const salesmanId = smName ? (salesmanIdByName.get(smName) ?? null) : null;

      // Special Customer IDs: 1 = Production, 3 = Stock Shift, 4 = Stock Adjustment, 5 = Re-Production
      if (custCode === 1 || custCode === 4 || custCode === 5) {
        const itemId = itemIdByCode.get(itemCode);
        if (!itemId) {
          report.unreadableRows.push({ rowNumber, invoiceId, reason: `Unknown item code ${itemCode}` });
          continue;
        }
        const type = custCode === 1 ? 'production' : 'stock_adjustment';
        const reason = custCode === 4 ? 'Imported' : custCode === 5 ? 'Re-production' : null;
        const [created] = await db
          .insert(entries)
          .values({
            type,
            status: 'approved',
            entryDate,
            invoiceNo: `OLD-${invoiceId}`,
            postedBy: importUser.id,
            actedBy: importUser.id,
            actedAt: now,
            reason,
            note,
            isImported: true,
            importKey,
            createdAt: now,
            updatedAt: now,
          })
          .returning();
        await db.insert(entryLines).values({
          entryId: created.id,
          itemId,
          warehouseId,
          quantity: qtyCredit,
        });
        report.importedCounts.entries += 1;
        continue;
      }

      if (custCode === 3) {
        // Pair with next row if same date, item, consecutive invoiceId
        const nextRow = allRows[idx + 1];
        const nextDate = nextRow ? parseExcelDate(nextRow['Date']) : null;
        if (
          nextRow &&
          Number(nextRow['Customer ID']) === 3 &&
          nextDate === entryDate &&
          Number(nextRow['Item Code']) === itemCode &&
          Number(nextRow['Invoice ID']) === Number(invoiceId) + 1
        ) {
          const itemId = itemIdByCode.get(itemCode);
          if (!itemId) {
            report.unreadableRows.push({ rowNumber, invoiceId, reason: `Unknown item code ${itemCode}` });
            continue;
          }
          const wh1 = whByRef.get(Number(row['Stock Reference'] ?? 1)) ?? whByRef.get(1)!;
          const wh2 = whByRef.get(Number(nextRow['Stock Reference'] ?? 2)) ?? whByRef.get(2)!;
          const fromWh = qtyDebit > 0 ? wh1 : wh2;
          const toWh = qtyDebit > 0 ? wh2 : wh1;
          const qty = Math.max(qtyDebit, qtyCredit, Number(nextRow['Qty Debit'] ?? 0), Number(nextRow['Qty Credit'] ?? 0));

          const [created] = await db
            .insert(entries)
            .values({
              type: 'transfer',
              status: 'approved',
              entryDate,
              invoiceNo: `OLD-${invoiceId}`,
              postedBy: importUser.id,
              actedBy: importUser.id,
              actedAt: now,
              fromWarehouseId: fromWh,
              toWarehouseId: toWh,
              note,
              isImported: true,
              importKey,
              createdAt: now,
              updatedAt: now,
            })
            .returning();
          await db.insert(entryLines).values({
            entryId: created.id,
            itemId,
            warehouseId: fromWh,
            quantity: qty,
          });
          report.importedCounts.entries += 1;
          idx += 1; // skip paired row
          continue;
        } else {
          report.unpairedTransfers.push({ rowNumber, invoiceId, date: entryDate, itemCode });
          continue;
        }
      }

      const cust = custIdByCode.get(custCode);
      if (!cust) {
        report.unreadableRows.push({ rowNumber, invoiceId, reason: `Unknown customer ID ${custCode}` });
        continue;
      }

      // Item code 0: Previous Due
      if (itemCode === 0) {
        await db.insert(entries).values({
          type: 'due_adjustment',
          status: 'approved',
          entryDate,
          invoiceNo: `OLD-${invoiceId}`,
          postedBy: importUser.id,
          actedBy: importUser.id,
          actedAt: now,
          customerId: cust.id,
          salesmanIdSnapshot: salesmanId ?? cust.salesmanId,
          reason: 'Previous due (imported)',
          totalAmount: bill,
          note,
          isImported: true,
          importKey,
          createdAt: now,
          updatedAt: now,
        });
        report.importedCounts.entries += 1;
        continue;
      }

      // Item code 1: Due Collection
      if (itemCode === 1) {
        const [created] = await db
          .insert(entries)
          .values({
            type: 'payment_received',
            status: 'approved',
            entryDate,
            invoiceNo: `OLD-${invoiceId}`,
            postedBy: importUser.id,
            actedBy: importUser.id,
            actedAt: now,
            customerId: cust.id,
            salesmanIdSnapshot: salesmanId ?? cust.salesmanId,
            paidAmount: paid,
            note,
            isImported: true,
            importKey,
            createdAt: now,
            updatedAt: now,
          })
          .returning();
        await db.insert(entryPayments).values({
          entryId: created.id,
          paymentModeId: notRecordedMode.id,
          amount: paid,
        });
        report.importedCounts.entries += 1;
        continue;
      }

      // Item code 2: Due Adjustment
      if (itemCode === 2) {
        await db.insert(entries).values({
          type: 'due_adjustment',
          status: 'approved',
          entryDate,
          invoiceNo: `OLD-${invoiceId}`,
          postedBy: importUser.id,
          actedBy: importUser.id,
          actedAt: now,
          customerId: cust.id,
          salesmanIdSnapshot: salesmanId ?? cust.salesmanId,
          reason: 'Due adjustment (imported)',
          totalAmount: due,
          note,
          isImported: true,
          importKey,
          createdAt: now,
          updatedAt: now,
        });
        report.importedCounts.entries += 1;
        continue;
      }

      // Sale or Legacy Sales Return
      const itemId = itemIdByCode.get(itemCode);
      if (!itemId) {
        report.unreadableRows.push({ rowNumber, invoiceId, reason: `Unknown item code ${itemCode}` });
        continue;
      }

      const unitPrice = Number(row['Price per Unit'] ?? 0) || 0;
      if (qtyDebit < 0 || bill < 0) {
        const [created] = await db
          .insert(entries)
          .values({
            type: 'sales_return',
            status: 'approved',
            entryDate,
            invoiceNo: `OLD-${invoiceId}`,
            postedBy: importUser.id,
            actedBy: importUser.id,
            actedAt: now,
            customerId: cust.id,
            salesmanIdSnapshot: salesmanId,
            totalAmount: Math.abs(bill),
            note,
            isImported: true,
            importKey,
            createdAt: now,
            updatedAt: now,
          })
          .returning();
        await db.insert(entryLines).values({
          entryId: created.id,
          itemId,
          warehouseId,
          quantity: Math.abs(qtyDebit),
          unitPrice,
          lineTotal: Math.abs(bill),
        });
        report.importedCounts.entries += 1;
        continue;
      }

      // Regular Sale (if Paid > Bill, split extra into Payment Received)
      const salePaid = Math.min(paid, bill);
      const extraPaid = Math.max(0, paid - bill);
      const [saleEntry] = await db
        .insert(entries)
        .values({
          type: 'sale',
          status: 'approved',
          entryDate,
          invoiceNo: `OLD-${invoiceId}`,
          postedBy: importUser.id,
          actedBy: importUser.id,
          actedAt: now,
          customerId: cust.id,
          salesmanIdSnapshot: salesmanId,
          totalAmount: bill,
          paidAmount: salePaid,
          note,
          isImported: true,
          importKey,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      await db.insert(entryLines).values({
        entryId: saleEntry.id,
        itemId,
        warehouseId,
        quantity: qtyDebit,
        unitPrice,
        lineTotal: bill,
      });
      if (salePaid > 0) {
        await db.insert(entryPayments).values({
          entryId: saleEntry.id,
          paymentModeId: notRecordedMode.id,
          amount: salePaid,
        });
      }
      report.importedCounts.entries += 1;

      if (extraPaid > 0) {
        const [extraPay] = await db
          .insert(entries)
          .values({
            type: 'payment_received',
            status: 'approved',
            entryDate,
            postedBy: importUser.id,
            actedBy: importUser.id,
            actedAt: now,
            customerId: cust.id,
            salesmanIdSnapshot: salesmanId,
            paidAmount: extraPaid,
            note: `Extra paid from OLD-${invoiceId}`,
            isImported: true,
            importKey: `${importKey}-extra`,
            createdAt: now,
            updatedAt: now,
          })
          .returning();
        await db.insert(entryPayments).values({
          entryId: extraPay.id,
          paymentModeId: notRecordedMode.id,
          amount: extraPaid,
        });
        report.importedCounts.entries += 1;
      }
    }
  }

  // Reconciliation: compare system stock & dues against Excel ProductList & CustomerList
  const [sysStock, sysDues] = await Promise.all([
    getStockBalances(db),
    computeAllDues(db),
  ]);

  for (const row of productRows) {
    const code = Number(row['Item Code'] ?? row['Code']);
    if (!Number.isInteger(code) || code <= 2) continue;
    for (const whName of ['Tirmohoni', 'Mirhazirbagh']) {
      if (row[whName] == null) continue;
      const excelStock = Number(row[whName]) || 0;
      const sysRow = sysStock.find((s) => s.itemCode === code && s.warehouseName === whName);
      const systemStock = sysRow?.quantity ?? 0;
      if (Math.abs(excelStock - systemStock) > 0.001) {
        report.stockDifferences.push({
          itemCode: code,
          warehouseName: whName,
          excelStock,
          systemStock,
          diff: Number((systemStock - excelStock).toFixed(4)),
        });
      }
    }
  }

  const allCusts = await db.select().from(customers);
  const custByCode = new Map(allCusts.map((c) => [c.code, c]));
  for (const row of customerRows) {
    const code = Number(row['Customer ID'] ?? row['Code']);
    if (!Number.isInteger(code) || code <= 10 || row['Dues'] == null) continue;
    const excelDue = Number(row['Dues']) || 0;
    const cust = custByCode.get(code);
    const systemDue = cust ? (sysDues.byCustomer.get(cust.id)?.totalDue ?? 0) : 0;
    if (Math.abs(excelDue - systemDue) > 0.01) {
      report.dueDifferences.push({
        customerCode: code,
        customerName: String(row['Customer Name'] ?? ''),
        excelDue,
        systemDue,
        diff: Number((systemDue - excelDue).toFixed(2)),
      });
    }
  }

  return report;
}
