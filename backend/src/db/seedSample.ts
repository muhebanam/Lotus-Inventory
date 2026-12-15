import { eq } from 'drizzle-orm';
import { getDefaultDb } from './index.js';
import { seedInitialData } from './seed.js';
import {
  areas,
  salesmen,
  salesmanCommissionRules,
  salesmanTargets,
  items,
  itemMinLevels,
  customers,
  warehouses,
  entries,
  entryLines,
  entryPayments,
  paymentModes,
  expenseCategories,
  customerNotes,
} from './schema.js';

async function seedSample() {
  const ctx = getDefaultDb();
  await seedInitialData(ctx);
  const now = new Date().toISOString();

  // 1. Areas (5)
  const areaNames = ['Dhaka North (ঢাকা উত্তর)', 'Dhaka South (ঢাকা দক্ষিণ)', 'Gazipur (গাজীপুর)', 'Narayanganj (নারায়ণগঞ্জ)', 'Chattogram (চট্টগ্রাম)'];
  const areaIds: number[] = [];
  for (const name of areaNames) {
    await ctx.db.insert(areas).values({ name, isActive: true, createdAt: now, updatedAt: now }).onConflictDoNothing();
    const [row] = await ctx.db.select().from(areas).where(eq(areas.name, name));
    areaIds.push(row.id);
  }

  // 2. Salesmen (5 — exact names from spec) + targets + commission rules
  const salesmanList = [
    { name: 'Rajaib', phone: '01711-000101', target: 150000, rate: 2.5 },
    { name: 'Midul', phone: '01711-000102', target: 120000, rate: 2.0 },
    { name: 'Rashine', phone: '01711-000103', target: 100000, rate: 2.0 },
    { name: 'Fuad', phone: '01711-000104', target: 90000, rate: 1.5 },
    { name: 'Asiq', phone: '01711-000105', target: 80000, rate: 1.5 },
  ];
  const smIds: number[] = [];
  const currentYm = new Date().toISOString().slice(0, 7);
  for (const sm of salesmanList) {
    await ctx.db.insert(salesmen).values({ name: sm.name, phone: sm.phone, isActive: true, createdAt: now, updatedAt: now }).onConflictDoNothing();
    const [row] = await ctx.db.select().from(salesmen).where(eq(salesmen.name, sm.name));
    smIds.push(row.id);

    const existingRule = await ctx.db.select().from(salesmanCommissionRules).where(eq(salesmanCommissionRules.salesmanId, row.id));
    if (existingRule.length === 0) {
      await ctx.db.insert(salesmanCommissionRules).values({
        salesmanId: row.id,
        basis: 'sales',
        method: 'percent',
        rate: sm.rate,
        itemId: null,
        effectiveDate: '2026-01-01',
        createdAt: now,
      });
    }
    const existingTarget = await ctx.db.select().from(salesmanTargets).where(eq(salesmanTargets.salesmanId, row.id));
    if (existingTarget.length === 0) {
      await ctx.db.insert(salesmanTargets).values({
        salesmanId: row.id,
        yearMonth: currentYm,
        amount: sm.target,
        createdAt: now,
      });
    }
  }

  // 3. Warehouses & Payment Modes
  const whList = await ctx.db.select().from(warehouses);
  const tirmohoni = whList.find((w) => w.name === 'Tirmohoni') ?? whList[0];
  const mirhazirbagh = whList.find((w) => w.name === 'Mirhazirbagh') ?? whList[0];
  const godown = whList.find((w) => w.name === 'Godown') ?? whList[0];

  const modeList = await ctx.db.select().from(paymentModes);
  const cash = modeList.find((m) => m.name === 'Cash') ?? modeList[0];
  const bank = modeList.find((m) => m.name === 'Bank transfer') ?? modeList[0];
  const bkash = modeList.find((m) => m.name.includes('Mobile')) ?? modeList[0];

  // Set opening cash balance for Cash Book demo
  await ctx.db.update(paymentModes).set({ openingBalance: 50000 }).where(eq(paymentModes.id, cash.id));
  await ctx.db.update(paymentModes).set({ openingBalance: 125000 }).where(eq(paymentModes.id, bank.id));

  const catList = await ctx.db.select().from(expenseCategories);
  const transportCat = catList[0];

  // 4. Items (12 powder coating items)
  const itemData = [
    { code: 101, name: 'Gloss White Powder (RAL 9016)', unit: 'kg', price: 460, min: 40 },
    { code: 102, name: 'Matt Black Powder (RAL 9005)', unit: 'kg', price: 440, min: 35 },
    { code: 103, name: 'Ash Grey Smooth (RAL 7035)', unit: 'kg', price: 430, min: 30 },
    { code: 104, name: 'Golden Texture Finish', unit: 'kg', price: 540, min: 25 },
    { code: 105, name: 'Copper Antique Vein', unit: 'kg', price: 580, min: 20 },
    { code: 106, name: 'Royal Blue Glossy (RAL 5002)', unit: 'kg', price: 470, min: 20 },
    { code: 107, name: 'Traffic Red Glossy (RAL 3020)', unit: 'kg', price: 490, min: 20 },
    { code: 108, name: 'Ivory Cream Smooth (RAL 1015)', unit: 'kg', price: 450, min: 25 },
    { code: 109, name: 'Silver Metallic Sparkle', unit: 'kg', price: 620, min: 15 },
    { code: 110, name: 'Dark Bronze Architectural', unit: 'kg', price: 560, min: 20 },
    { code: 111, name: 'সাদা গ্লসি পাউডার (স্পেশাল)', unit: 'kg', price: 480, min: 30 },
    { code: 112, name: 'কালো ম্যাট টেক্সচার পাউডার', unit: 'kg', price: 455, min: 30 },
  ];

  const itemIds: number[] = [];
  for (const it of itemData) {
    await ctx.db
      .insert(items)
      .values({ code: it.code, name: it.name, unit: it.unit, standardPrice: it.price, isActive: true, createdAt: now, updatedAt: now })
      .onConflictDoNothing();
    const [row] = await ctx.db.select().from(items).where(eq(items.code, it.code));
    itemIds.push(row.id);
    await ctx.db.insert(itemMinLevels).values({ itemId: row.id, warehouseId: tirmohoni.id, minLevel: it.min }).onConflictDoNothing();
    await ctx.db.insert(itemMinLevels).values({ itemId: row.id, warehouseId: mirhazirbagh.id, minLevel: Math.round(it.min / 2) }).onConflictDoNothing();
  }

  // 5. 20 Customers (10 English + 10 Bangla)
  const customerData = [
    { code: 5001, name: 'Rahim Metal Industries Ltd', address: 'Plot 22, Tejgaon I/A, Dhaka', mobile1: '01711-223344', creditLimit: 100000 },
    { code: 5002, name: 'Al-Madina Aluminium & Fabrications', address: 'Agrabad, Chattogram', mobile1: '01819-887766', creditLimit: 80000 },
    { code: 5003, name: 'Bengal Steel Furniture Co.', address: 'Tongi BSCIC, Gazipur', mobile1: '01712-445566', creditLimit: 120000 },
    { code: 5004, name: 'Prime Architectural Hardware', address: 'Nawabpur Road, Dhaka', mobile1: '01911-334455', creditLimit: 75000 },
    { code: 5005, name: 'Star Powder Coating Works', address: 'Fatullah, Narayanganj', mobile1: '01611-778899', creditLimit: 60000 },
    { code: 5006, name: 'Delta Switchgear & Panels', address: 'Gazipur Sadar', mobile1: '01715-665544', creditLimit: 150000 },
    { code: 5007, name: 'Metro Aluminium Profile', address: 'Keraniganj, Dhaka', mobile1: '01817-990011', creditLimit: 90000 },
    { code: 5008, name: 'Apex Steel Almirah House', address: 'Mirpur-10, Dhaka', mobile1: '01718-221100', creditLimit: 50000 },
    { code: 5009, name: 'Orient Electrical Enclosures', address: 'Siddhirganj, Narayanganj', mobile1: '01912-556677', creditLimit: 110000 },
    { code: 5010, name: 'Greenline Metal Craft', address: 'Nasirabad I/A, Chattogram', mobile1: '01811-443322', creditLimit: 70000 },
    { code: 5011, name: 'করিম স্টিল অ্যান্ড ফার্নিচার', address: 'যাত্রাবাড়ী, ঢাকা', mobile1: '01713-112233', creditLimit: 85000 },
    { code: 5012, name: 'বিসমিল্লাহ অ্যালুমিনিয়াম হাউস', address: 'নবাবপুর, পুরান ঢাকা', mobile1: '01812-334455', creditLimit: 65000 },
    { code: 5013, name: 'পদ্মা মেটাল ওয়ার্কশপ', address: 'টঙ্গী বিসিক, গাজীপুর', mobile1: '01714-556677', creditLimit: 95000 },
    { code: 5014, name: 'শাহজালাল স্টিল আলমারি মার্ট', address: 'শনির আখড়া, ঢাকা', mobile1: '01913-778899', creditLimit: 55000 },
    { code: 5015, name: 'মদিনা ইঞ্জিনিয়ারিং ওয়ার্কস', address: 'ফতুল্লা, নারায়ণগঞ্জ', mobile1: '01716-998877', creditLimit: 70000 },
    { code: 5016, name: 'সুরমা অ্যালুমিনিয়াম ফেব্রিকেটরস', address: 'উত্তরা সেক্টর-১০, ঢাকা', mobile1: '01814-665544', creditLimit: 80000 },
    { code: 5017, name: 'যমুনা পাউডার কোট সেন্টার', address: 'জয়দেবপুর, গাজীপুর', mobile1: '01719-443322', creditLimit: 100000 },
    { code: 5018, name: 'রহমানিয়া মেটাল ইন্ডাস্ট্রিজ', address: 'চকবাজার, চট্টগ্রাম', mobile1: '01612-223344', creditLimit: 60000 },
    { code: 5019, name: 'নিউ ঢাকা স্টিল কর্পোরেশন', address: 'কামরাঙ্গীরচর, ঢাকা', mobile1: '01720-889900', creditLimit: 90000 },
    { code: 5020, name: 'আল-আমিন হার্ডওয়্যার অ্যান্ড স্টিল', address: 'নারায়ণগঞ্জ সদর', mobile1: '01815-112299', creditLimit: 50000 },
  ];

  const custIds: number[] = [];
  for (let i = 0; i < customerData.length; i++) {
    const c = customerData[i];
    await ctx.db
      .insert(customers)
      .values({
        code: c.code,
        name: c.name,
        address: c.address,
        mobile1: c.mobile1,
        salesmanId: smIds[i % smIds.length],
        areaId: areaIds[i % areaIds.length],
        creditLimit: c.creditLimit,
        createdBy: 1,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing();
    const [row] = await ctx.db.select().from(customers).where(eq(customers.code, c.code));
    custIds.push(row.id);
  }

  // 6. Seed Transactions only if no sample entries exist yet
  const existingSample = await ctx.db.select().from(entries).where(eq(entries.importKey, 'sample-prod-1'));
  if (existingSample.length === 0) {
    // Production for all 12 items (making items 104 & 105 intentionally low-stock for dashboard alerts)
    for (let i = 0; i < itemIds.length; i++) {
      const qtyT = i === 3 || i === 4 ? 12 : 120;
      const qtyM = i === 3 || i === 4 ? 5 : 60;
      const [prodT] = await ctx.db
        .insert(entries)
        .values({
          type: 'production',
          status: 'approved',
          entryDate: `${currentYm}-01`,
          postedBy: 1,
          actedBy: 2,
          actedAt: now,
          batchNo: `B-${201 + i}`,
          importKey: `sample-prod-${i + 1}`,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      await ctx.db.insert(entryLines).values([
        { entryId: prodT.id, itemId: itemIds[i], warehouseId: tirmohoni.id, quantity: qtyT },
        { entryId: prodT.id, itemId: itemIds[i], warehouseId: mirhazirbagh.id, quantity: qtyM },
      ]);
    }

    // 10 Approved Sales across English & Bangla customers
    for (let i = 0; i < 10; i++) {
      const custIdx = i * 2;
      const itemIdx = i % itemIds.length;
      const qty = 15 + (i % 4) * 5;
      const price = itemData[itemIdx].price;
      const total = qty * price;
      const paid = i % 3 === 0 ? total : Math.round(total * 0.45);
      const day = String(2 + i).padStart(2, '0');
      const invNo = `2026-${String(i + 1).padStart(4, '0')}`;
      const payMode = i % 3 === 0 ? bank : i % 2 === 0 ? cash : bkash;

      const [sale] = await ctx.db
        .insert(entries)
        .values({
          type: 'sale',
          status: 'approved',
          entryDate: `${currentYm}-${day}`,
          invoiceNo: invNo,
          postedBy: 1,
          actedBy: 2,
          actedAt: now,
          customerId: custIds[custIdx],
          salesmanIdSnapshot: smIds[custIdx % smIds.length],
          areaIdSnapshot: areaIds[custIdx % areaIds.length],
          totalAmount: total,
          paidAmount: paid,
          note: i % 2 === 0 ? 'Regular order' : 'নিয়মিত অর্ডার',
          importKey: `sample-sale-${i + 1}`,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      await ctx.db.insert(entryLines).values({
        entryId: sale.id,
        itemId: itemIds[itemIdx],
        warehouseId: i % 2 === 0 ? tirmohoni.id : mirhazirbagh.id,
        quantity: qty,
        unitPrice: price,
        lineTotal: total,
      });

      if (paid > 0) {
        await ctx.db.insert(entryPayments).values({
          entryId: sale.id,
          paymentModeId: payMode.id,
          amount: paid,
          reference: payMode.requiresReference ? `TXN-${1000 + i}` : null,
        });
      }
    }

    // 1 Approved Expense
    if (transportCat) {
      const [exp] = await ctx.db
        .insert(entries)
        .values({
          type: 'expense',
          status: 'approved',
          entryDate: `${currentYm}-08`,
          postedBy: 1,
          actedBy: 2,
          actedAt: now,
          expenseCategoryId: transportCat.id,
          totalAmount: 3500,
          paidAmount: 3500,
          note: 'গাড়ি ভাড়া — ত্রিমোহনী থেকে তেজগাঁও',
          importKey: 'sample-exp-1',
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      await ctx.db.insert(entryPayments).values({ entryId: exp.id, paymentModeId: cash.id, amount: 3500 });
    }

    // 3 Pending Entries (so admin2 or admin1 can see & approve them in Pending Queue)
    for (let p = 0; p < 3; p++) {
      const custIdx = 1 + p * 2;
      const itemIdx = (p + 2) % itemIds.length;
      const qty = 10;
      const price = itemData[itemIdx].price;
      const total = qty * price;
      const [pend] = await ctx.db
        .insert(entries)
        .values({
          type: 'sale',
          status: 'pending',
          entryDate: `${currentYm}-14`,
          invoiceNo: `2026-${String(11 + p).padStart(4, '0')}`,
          postedBy: 2, // posted by admin2 so admin1 can approve!
          customerId: custIds[custIdx],
          salesmanIdSnapshot: smIds[custIdx % smIds.length],
          areaIdSnapshot: areaIds[custIdx % areaIds.length],
          totalAmount: total,
          paidAmount: 2000,
          note: p === 0 ? 'Pending approval test (EN)' : 'অনুমোদনের অপেক্ষায় থাকা বিক্রয়',
          importKey: `sample-pending-${p + 1}`,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      await ctx.db.insert(entryLines).values({
        entryId: pend.id,
        itemId: itemIds[itemIdx],
        warehouseId: tirmohoni.id,
        quantity: qty,
        unitPrice: price,
        lineTotal: total,
      });
      await ctx.db.insert(entryPayments).values({ entryId: pend.id, paymentModeId: cash.id, amount: 2000 });
    }

    // Follow-up notes on 2 customers
    await ctx.db.insert(customerNotes).values([
      {
        customerId: custIds[2],
        note: 'Promised to pay remaining balance next week',
        promiseToPayDate: `${currentYm}-22`,
        authorId: 1,
        createdAt: now,
      },
      {
        customerId: custIds[10],
        note: 'আগামী রবিবারে বিকাশে বকেয়া পরিশোধ করবেন',
        promiseToPayDate: `${currentYm}-25`,
        authorId: 1,
        createdAt: now,
      },
    ]);
  }

  console.log('Sample data seeded: 20 bilingual customers, 12 items, 5 areas, 5 salesmen, and transactions.');
  ctx.close();
}

seedSample().catch((err) => {
  console.error(err);
  process.exit(1);
});
