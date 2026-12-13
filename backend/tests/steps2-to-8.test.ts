import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import * as XLSX from 'xlsx';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { createDatabase, type DbContext } from '../src/db/index.js';
import { seedInitialData } from '../src/db/seed.js';
import { createApp } from '../src/app.js';
import { getStockBalances } from '../src/services/stockEngine.js';
import { computeAllDues } from '../src/services/duesEngine.js';

describe('Steps 2-8: Master Data, Entries, Approval, Stock & Dues, Importer, Reports, Backup/Restore', () => {
  let ctx: DbContext;
  let dbFile: string;
  let app: ReturnType<typeof createApp>;

  beforeEach(async () => {
    dbFile = path.join(os.tmpdir(), `lotus-full-test-${crypto.randomUUID()}.db`);
    ctx = createDatabase(dbFile);
    await seedInitialData(ctx);
    app = createApp({ db: ctx.db, client: ctx.client });
  });

  afterEach(() => {
    ctx.close();
    for (const suffix of ['', '-wal', '-shm']) {
      try {
        fs.unlinkSync(`${dbFile}${suffix}`);
      } catch {
        // ignore
      }
    }
  });

  async function loginAs(username: string, password: string) {
    const agent = request.agent(app);
    await agent.post('/api/v1/auth/login').send({ username, password });
    return agent;
  }

  it('enforces Step 2 master data rules (price admin-only, duplicate warning, manager customer edit, warehouse zero-stock deactivate)', async () => {
    const admin1 = await loginAs('admin1', 'Admin1234!');
    await admin1.post('/api/v1/users').send({
      username: 'mgrfull',
      name: 'Full Mgr',
      email: 'mgrfull@lotus.local',
      password: 'Password123!',
      role: 'manager',
      isFullView: true,
    });
    const mgrFull = await loginAs('mgrfull', 'Password123!');

    // Full-view manager cannot set standard price
    const badItem = await mgrFull.post('/api/v1/master/items').send({
      name: 'Black Powder',
      unit: 'kg',
      standardPrice: 500,
    });
    expect(badItem.status).toBe(403);

    // Admin creates item with price
    const itemRes = await admin1.post('/api/v1/master/items').send({
      name: 'Black Powder',
      unit: 'kg',
      standardPrice: 500,
    });
    expect(itemRes.status).toBe(201);
    const itemId = itemRes.body.item.id;

    // Duplicate customer warning
    const c1 = await mgrFull.post('/api/v1/master/customers').send({ name: 'Alpha Metal', mobile1: '01711111111' });
    expect(c1.status).toBe(201);
    expect(c1.body.duplicateWarning).toBeNull();

    const c2 = await admin1.post('/api/v1/master/customers').send({ name: 'Alpha Metal', mobile1: '01711111111' });
    expect(c2.status).toBe(201);
    expect(c2.body.duplicateWarning.length).toBe(1);

    // Manager cannot edit admin's customer
    const editOther = await mgrFull.patch(`/api/v1/master/customers/${c2.body.customer.id}`).send({ name: 'Hacked' });
    expect(editOther.status).toBe(403);

    // Warehouse with stock cannot be deactivated
    const whs = (await admin1.get('/api/v1/master/warehouses')).body.warehouses;
    const tirmohoni = whs.find((w: any) => w.name === 'Tirmohoni');
    const prod = await mgrFull.post('/api/v1/entries').send({
      type: 'production',
      entryDate: '2026-12-01',
      lines: [{ itemId, warehouseId: tirmohoni.id, quantity: 10 }],
    });
    await admin1.post(`/api/v1/entries/${prod.body.entry.id}/approve`);

    const deactFail = await admin1.patch(`/api/v1/master/warehouses/${tirmohoni.id}`).send({ isActive: false });
    expect(deactFail.status).toBe(400);
    expect(deactFail.body.error.code).toBe('WAREHOUSE_HAS_STOCK');

    // Godown has 0 stock -> can be deactivated
    const godown = whs.find((w: any) => w.name === 'Godown');
    const deactOk = await admin1.patch(`/api/v1/master/warehouses/${godown.id}`).send({ isActive: false });
    expect(deactOk.status).toBe(200);
  });

  it('enforces Step 3 & 4: no self-approval, FIFO dues, Sales Return on original invoice, reassignment snapshot, and month lock', async () => {
    const admin1 = await loginAs('admin1', 'Admin1234!');
    const admin2 = await loginAs('admin2', 'Admin1234!');

    const sm1 = (await admin1.post('/api/v1/master/salesmen').send({ name: 'Rajaib' })).body.salesman;
    const sm2 = (await admin1.post('/api/v1/master/salesmen').send({ name: 'Midul' })).body.salesman;
    const item = (await admin1.post('/api/v1/master/items').send({ name: 'White', unit: 'kg', standardPrice: 100 })).body.item;
    const whs = (await admin1.get('/api/v1/master/warehouses')).body.warehouses;
    const wh1 = whs[0];
    const cash = (await admin1.get('/api/v1/master/payment-modes')).body.paymentModes.find((m: any) => m.name === 'Cash');
    const cust = (await admin1.post('/api/v1/master/customers').send({ name: 'Karim Ent', salesmanId: sm1.id })).body.customer;

    // Production 100 kg
    const prod = await admin1.post('/api/v1/entries').send({
      type: 'production',
      entryDate: '2026-12-01',
      lines: [{ itemId: item.id, warehouseId: wh1.id, quantity: 100 }],
    });
    // Self-approval blocked
    expect((await admin1.post(`/api/v1/entries/${prod.body.entry.id}/approve`)).status).toBe(403);
    // Admin2 approves
    expect((await admin2.post(`/api/v1/entries/${prod.body.entry.id}/approve`)).status).toBe(200);

    // Sale #1 under sm1: 10,000
    const s1 = await admin1.post('/api/v1/entries').send({
      type: 'sale',
      entryDate: '2026-12-02',
      customerId: cust.id,
      lines: [{ itemId: item.id, warehouseId: wh1.id, quantity: 100, unitPrice: 100 }],
    });
    await admin2.post(`/api/v1/entries/${s1.body.entry.id}/approve`);

    // Reassign customer to sm2
    await admin1.patch(`/api/v1/master/customers/${cust.id}`).send({ salesmanId: sm2.id });

    // Sale #2 under sm2: 5,000
    const s2 = await admin1.post('/api/v1/entries').send({
      type: 'sale',
      entryDate: '2026-12-03',
      customerId: cust.id,
      lines: [{ itemId: item.id, warehouseId: wh1.id, quantity: 50, unitPrice: 100 }],
    });
    await admin2.post(`/api/v1/entries/${s2.body.entry.id}/approve`);

    // Sales Return pointing to Sale #2 (2,000) -> reduces Sale #2 (sm2) to 3,000, leaving Sale #1 (sm1) at 10,000
    const ret = await admin1.post('/api/v1/entries').send({
      type: 'sales_return',
      entryDate: '2026-12-04',
      customerId: cust.id,
      originalEntryId: s2.body.entry.id,
      lines: [{ itemId: item.id, warehouseId: wh1.id, quantity: 20, unitPrice: 100 }],
    });
    await admin2.post(`/api/v1/entries/${ret.body.entry.id}/approve`);

    let dues = await computeAllDues(ctx.db);
    expect(dues.bySalesman.get(sm1.id)?.outstandingDue).toBe(10000);
    expect(dues.bySalesman.get(sm2.id)?.outstandingDue).toBe(3000);

    // Payment of 15,000: 10,000 pays sm1's Sale #1, 3,000 pays sm2's Sale #2, 2,000 becomes advance under sm2
    const pay = await admin1.post('/api/v1/entries').send({
      type: 'payment_received',
      entryDate: '2026-12-05',
      customerId: cust.id,
      paidAmount: 15000,
      payments: [{ paymentModeId: cash.id, amount: 15000 }],
    });
    await admin2.post(`/api/v1/entries/${pay.body.entry.id}/approve`);

    dues = await computeAllDues(ctx.db);
    expect(dues.byCustomer.get(cust.id)?.totalDue).toBe(-2000);
    expect(dues.byCustomer.get(cust.id)?.advanceAmount).toBe(2000);
    expect(dues.bySalesman.get(sm1.id)?.collectedAmount).toBe(10000);
    expect(dues.bySalesman.get(sm2.id)?.collectedAmount).toBe(5000);

    // Month lock blocks new entries in 2026-12
    expect((await admin1.post('/api/v1/dashboard/month-locks').send({ yearMonth: '2026-12' })).status).toBe(201);
    const blockedSale = await admin1.post('/api/v1/entries').send({
      type: 'sale',
      entryDate: '2026-12-10',
      customerId: cust.id,
      lines: [{ itemId: item.id, warehouseId: wh1.id, quantity: 1, unitPrice: 100 }],
    });
    expect(blockedSale.status).toBe(400);
    expect(blockedSale.body.error.code).toBe('MONTH_LOCKED');
  });

  it('imports Excel idempotently, handles special IDs, and verifies Step 8 backup & restore on a clean copy', async () => {
    const admin1 = await loginAs('admin1', 'Admin1234!');

    // Build a minimal Excel workbook matching Section 11 layout
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet([
        { 'Item Code': 10, 'Item Name': 'Red Powder', Unit: 'kg', Price: 400, Tirmohoni: 40, Mirhazirbagh: 10 },
      ]),
      'ProductList'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet([
        { 'Customer ID': 5001, 'Customer Name': 'Test Buyer', 'Sales Reference': 'Mridul', Dues: 1500 },
      ]),
      'CustomerList'
    );
    // All sheet: header on row 3 -> 2 blank rows first
    const allAoa = [
      [],
      [],
      ['Invoice ID', 'Date', 'Customer ID', 'Customer Name', 'Item Code', 'Item Name', 'Qty Credit', 'Qty Debit', 'Price per Unit', 'Bill', 'Discount', 'Paid', 'Due', 'Stock Reference', 'Sales Reference', 'Note'],
      [1, '2026-01-05', 1, 'Production', 10, 'Red Powder', 50, 0, 0, 0, 0, 0, 0, 1, '', ''],
      [2, '2026-01-06', 3, 'Stock Shift', 10, 'Red Powder', 0, 10, 0, 0, 0, 0, 0, 1, '', ''],
      [3, '2026-01-06', 3, 'Stock Shift', 10, 'Red Powder', 10, 0, 0, 0, 0, 0, 0, 2, '', ''],
      [4, '2026-01-07', 5001, 'Test Buyer', 10, 'Red Powder', 0, 0, 0, 1500, 0, 0, 1500, 1, 'fuad', ''],
      [5, '1900-01-10', 5001, 'Test Buyer', 10, 'Red Powder', 0, 5, 400, 2000, 0, 0, 2000, 1, 'fuad', 'Bad date'],
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(allAoa), 'All');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    const fileBase64 = buf.toString('base64');

    const imp1 = await admin1.post('/api/v1/import/excel').send({ fileBase64 });
    expect(imp1.status).toBe(200);
    expect(imp1.body.report.unreadableRows.length).toBe(1); // 1900-01-10
    expect(imp1.body.report.stockDifferences.length).toBe(0);

    // Running twice creates zero duplicates
    const imp2 = await admin1.post('/api/v1/import/excel').send({ fileBase64 });
    expect(imp2.status).toBe(200);
    expect(imp2.body.report.importedCounts.entries).toBe(0);

    // Step 8: Download backup and restore onto a clean copy, verifying totals match
    const backupRes = await admin1.get('/api/v1/backup/download').buffer(true);
    expect(backupRes.status).toBe(200);

    const restoredFile = path.join(os.tmpdir(), `lotus-restored-${crypto.randomUUID()}.db`);
    fs.writeFileSync(restoredFile, backupRes.body);
    const restoredCtx = createDatabase(restoredFile);

    try {
      const [origStock, restStock] = await Promise.all([
        getStockBalances(ctx.db),
        getStockBalances(restoredCtx.db),
      ]);
      expect(restStock).toEqual(origStock);

      const [origDues, restDues] = await Promise.all([
        computeAllDues(ctx.db),
        computeAllDues(restoredCtx.db),
      ]);
      expect(restDues.byCustomer.get(1)?.totalDue).toBe(origDues.byCustomer.get(1)?.totalDue);
    } finally {
      restoredCtx.close();
      try {
        fs.unlinkSync(restoredFile);
      } catch {
        // ignore
      }
    }
  });
});
