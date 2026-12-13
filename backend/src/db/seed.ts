import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { config } from '../config.js';
import { getDefaultDb, type DbContext } from './index.js';
import { runMigrations } from './migrate.js';
import { users, warehouses, paymentModes, expenseCategories, companySettings } from './schema.js';
import { logAudit } from '../services/audit.js';

export async function seedInitialData(ctx: DbContext): Promise<void> {
  await runMigrations(ctx.client);
  const now = new Date().toISOString();

  // Seed default warehouses per spec Section 4 (Tirmohoni, Mirhazirbagh, Godown)
  const initialWarehouses = [
    { name: 'Tirmohoni', nameBn: 'ত্রিমোহনী' },
    { name: 'Mirhazirbagh', nameBn: 'মীরহাজিরবাগ' },
    { name: 'Godown', nameBn: 'গোডাউন' },
  ];

  for (const wh of initialWarehouses) {
    const existing = await ctx.db
      .select()
      .from(warehouses)
      .where(eq(warehouses.name, wh.name));

    if (existing.length === 0) {
      await ctx.db.insert(warehouses).values({
        name: wh.name,
        nameBn: wh.nameBn,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  // Seed the first two active Admin accounts per spec Section 3 & 12
  const admins = [config.seed.admin1, config.seed.admin2];

  for (const admin of admins) {
    const normalizedUsername = admin.username.trim().toLowerCase();
    const existing = await ctx.db
      .select()
      .from(users)
      .where(eq(users.username, normalizedUsername));

    if (existing.length === 0) {
      const passwordHash = await bcrypt.hash(admin.password, 10);
      const [inserted] = await ctx.db
        .insert(users)
        .values({
          username: normalizedUsername,
          name: admin.name,
          email: admin.email.trim().toLowerCase(),
          passwordHash,
          role: 'admin',
          isFullView: false,
          isActive: true,
          failedLoginAttempts: 0,
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: users.id, username: users.username });

      await logAudit(ctx.db, {
        actorUserId: null,
        actorUsername: 'system',
        action: 'user.seed',
        entityType: 'user',
        entityId: String(inserted.id),
        newValue: { username: inserted.username, role: 'admin' },
      });
    }
  }

  // Seed default payment modes per spec Section 4 & 11
  const defaultModes = [
    { name: 'Cash', nameBn: 'নগদ', requiresReference: false },
    { name: 'Bank transfer', nameBn: 'ব্যাংক ট্রান্সফার', requiresReference: true },
    { name: 'Mobile banking (bKash/Nagad)', nameBn: 'মোবাইল ব্যাংকিং (বিকাশ/নগদ)', requiresReference: true },
    { name: 'Cheque', nameBn: 'চেক', requiresReference: true },
    { name: 'Not recorded', nameBn: 'উল্লেখ নেই', requiresReference: false },
  ];

  for (const pm of defaultModes) {
    const existing = await ctx.db
      .select()
      .from(paymentModes)
      .where(eq(paymentModes.name, pm.name));
    if (existing.length === 0) {
      await ctx.db.insert(paymentModes).values({
        name: pm.name,
        nameBn: pm.nameBn,
        requiresReference: pm.requiresReference,
        openingBalance: 0,
        isActive: true,
        createdAt: now,
      });
    }
  }

  // Seed default expense categories
  const defaultCategories = [
    { name: 'Transport & Delivery', nameBn: 'পরিবহন ও ডেলিভারি' },
    { name: 'Utility & Rent', nameBn: 'বিদ্যুৎ, গ্যাস ও ভাড়া' },
    { name: 'Salary & Allowance', nameBn: 'বেতন ও ভাতা' },
    { name: 'Office & Misc', nameBn: 'অফিস ও অন্যান্য' },
  ];

  for (const cat of defaultCategories) {
    const existing = await ctx.db
      .select()
      .from(expenseCategories)
      .where(eq(expenseCategories.name, cat.name));
    if (existing.length === 0) {
      await ctx.db.insert(expenseCategories).values({
        name: cat.name,
        nameBn: cat.nameBn,
        isActive: true,
        createdAt: now,
      });
    }
  }

  // Seed default company settings (id = 1)
  const existingSettings = await ctx.db
    .select()
    .from(companySettings)
    .where(eq(companySettings.id, 1));
  if (existingSettings.length === 0) {
    await ctx.db.insert(companySettings).values({
      id: 1,
      name: 'Lotus Powder Coat',
      nameBn: 'লোটাস পাউডার কোট',
      address: '',
      addressBn: '',
      phones: '',
      bankDetails: '',
      bkashDetails: '',
      logoDataUrl: '',
      updatedAt: now,
    });
  }
}

const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith('seed.ts') || process.argv[1].endsWith('seed.js'));

if (isDirectRun) {
  const ctx = getDefaultDb();
  seedInitialData(ctx)
    .then(() => {
      console.log('Seed completed: 2 admin accounts and 3 default warehouses ensured.');
      ctx.close();
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      ctx.close();
      process.exit(1);
    });
}
