import { getDefaultDb } from './index.js';
import { seedInitialData } from './seed.js';
import {
  areas,
  salesmen,
  items,
  itemMinLevels,
  customers,
  warehouses,
  entries,
  entryLines,
  entryPayments,
  paymentModes,
} from './schema.js';
import { eq } from 'drizzle-orm';

/**
 * Populates a test database with realistic sample data (areas, salesmen, items,
 * customers, and approved/pending entries) so the owner can test the app before
 * loading real Excel data.
 */
async function seedSample() {
  const ctx = getDefaultDb();
  await seedInitialData(ctx);
  const now = new Date().toISOString();

  const [dhaka] = await ctx.db.insert(areas).values({ name: 'Dhaka North', isActive: true, createdAt: now, updatedAt: now }).onConflictDoNothing().returning();
  const [rajaib] = await ctx.db.insert(salesmen).values({ name: 'Rajaib', phone: '01700000001', isActive: true, createdAt: now, updatedAt: now }).onConflictDoNothing().returning();
  const [cash] = await ctx.db.select().from(paymentModes).where(eq(paymentModes.name, 'Cash'));
  const whList = await ctx.db.select().from(warehouses);
  const tirmohoni = whList.find((w) => w.name === 'Tirmohoni') ?? whList[0];

  const [item1] = await ctx.db
    .insert(items)
    .values({ code: 101, name: 'Gloss White Powder', unit: 'kg', standardPrice: 450, isActive: true, createdAt: now, updatedAt: now })
    .onConflictDoNothing()
    .returning();

  if (item1 && tirmohoni) {
    await ctx.db.insert(itemMinLevels).values({ itemId: item1.id, warehouseId: tirmohoni.id, minLevel: 50 }).onConflictDoNothing();
  }

  const [cust1] = await ctx.db
    .insert(customers)
    .values({
      code: 5001,
      name: 'Rahim Metal Industries',
      address: 'Tejgaon I/A, Dhaka',
      mobile1: '01711223344',
      salesmanId: rajaib?.id ?? null,
      areaId: dhaka?.id ?? null,
      creditLimit: 50000,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()
    .returning();

  if (item1 && tirmohoni && cust1 && cash) {
    const [prod] = await ctx.db
      .insert(entries)
      .values({
        type: 'production',
        status: 'approved',
        entryDate: '2026-12-01',
        postedBy: 1,
        actedBy: 2,
        actedAt: now,
        batchNo: 'B-101',
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    await ctx.db.insert(entryLines).values({ entryId: prod.id, itemId: item1.id, warehouseId: tirmohoni.id, quantity: 200 });

    const [sale] = await ctx.db
      .insert(entries)
      .values({
        type: 'sale',
        status: 'approved',
        entryDate: '2026-12-05',
        invoiceNo: '2026-0001',
        postedBy: 1,
        actedBy: 2,
        actedAt: now,
        customerId: cust1.id,
        salesmanIdSnapshot: rajaib?.id ?? null,
        areaIdSnapshot: dhaka?.id ?? null,
        totalAmount: 9000,
        paidAmount: 4000,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    await ctx.db.insert(entryLines).values({
      entryId: sale.id,
      itemId: item1.id,
      warehouseId: tirmohoni.id,
      quantity: 20,
      unitPrice: 450,
      lineTotal: 9000,
    });
    await ctx.db.insert(entryPayments).values({ entryId: sale.id, paymentModeId: cash.id, amount: 4000 });
  }

  console.log('Sample data seeded.');
  ctx.close();
}

seedSample().catch((err) => {
  console.error(err);
  process.exit(1);
});
