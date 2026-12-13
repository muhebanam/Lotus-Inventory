import {
  sqliteTable,
  integer,
  real,
  text,
  primaryKey,
  index,
} from 'drizzle-orm/sqlite-core';

export const USER_ROLES = ['admin', 'manager', 'view_only_admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const ENTRY_TYPES = [
  'sale',
  'sales_return',
  'production',
  'transfer',
  'payment_received',
  'stock_adjustment',
  'due_adjustment',
  'refund_to_customer',
  'expense',
] as const;
export type EntryType = (typeof ENTRY_TYPES)[number];

export const ENTRY_STATUSES = ['pending', 'approved', 'rejected', 'cancelled'] as const;
export type EntryStatus = (typeof ENTRY_STATUSES)[number];

export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  username: text('username').notNull().unique(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: text('role').$type<UserRole>().notNull(),
  isFullView: integer('is_full_view', { mode: 'boolean' }).notNull().default(false),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  failedLoginAttempts: integer('failed_login_attempts').notNull().default(0),
  lockedUntil: text('locked_until'),
  lastLoginAt: text('last_login_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: text('created_at').notNull(),
    lastActivityAt: text('last_activity_at').notNull(),
    expiresAt: text('expires_at').notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
  },
  (table) => [index('sessions_user_idx').on(table.userId)]
);

export const passwordResetTokens = sqliteTable(
  'password_reset_tokens',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: text('expires_at').notNull(),
    usedAt: text('used_at'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('prt_user_idx').on(table.userId)]
);

export const warehouses = sqliteTable('warehouses', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
  nameBn: text('name_bn'),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const areas = sqliteTable('areas', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const salesmen = sqliteTable('salesmen', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
  phone: text('phone'),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const salesmanCommissionRules = sqliteTable(
  'salesman_commission_rules',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    salesmanId: integer('salesman_id')
      .notNull()
      .references(() => salesmen.id, { onDelete: 'cascade' }),
    basis: text('basis').$type<'sales' | 'collections'>().notNull(),
    method: text('method').$type<'percent' | 'per_unit'>().notNull(),
    rate: real('rate').notNull(),
    itemId: integer('item_id').references(() => items.id, { onDelete: 'cascade' }),
    effectiveDate: text('effective_date').notNull(), // YYYY-MM-DD
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('scr_salesman_idx').on(table.salesmanId, table.effectiveDate)]
);

export const salesmanTargets = sqliteTable(
  'salesman_targets',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    salesmanId: integer('salesman_id')
      .notNull()
      .references(() => salesmen.id, { onDelete: 'cascade' }),
    yearMonth: text('year_month').notNull(), // YYYY-MM
    amount: real('amount').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('st_salesman_month_idx').on(table.salesmanId, table.yearMonth)]
);

export const items = sqliteTable('items', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  code: integer('code').notNull().unique(),
  name: text('name').notNull(),
  unit: text('unit').notNull().default('kg'),
  standardPrice: real('standard_price').notNull().default(0),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const itemMinLevels = sqliteTable(
  'item_min_levels',
  {
    itemId: integer('item_id')
      .notNull()
      .references(() => items.id, { onDelete: 'cascade' }),
    warehouseId: integer('warehouse_id')
      .notNull()
      .references(() => warehouses.id, { onDelete: 'cascade' }),
    minLevel: real('min_level').notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.itemId, table.warehouseId] })]
);

export const customers = sqliteTable('customers', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  code: integer('code').notNull().unique(),
  name: text('name').notNull(),
  address: text('address'),
  mobile1: text('mobile1'),
  mobile2: text('mobile2'),
  mobile3: text('mobile3'),
  salesmanId: integer('salesman_id').references(() => salesmen.id),
  areaId: integer('area_id').references(() => areas.id),
  creditLimit: real('credit_limit'), // null = no limit
  createdBy: integer('created_by').references(() => users.id),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const paymentModes = sqliteTable('payment_modes', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
  nameBn: text('name_bn'),
  requiresReference: integer('requires_reference', { mode: 'boolean' }).notNull().default(false),
  openingBalance: real('opening_balance').notNull().default(0),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull(),
});

export const expenseCategories = sqliteTable('expense_categories', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
  nameBn: text('name_bn'),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull(),
});

export const companySettings = sqliteTable('company_settings', {
  id: integer('id').primaryKey(),
  name: text('name').notNull().default('Lotus Powder Coat'),
  nameBn: text('name_bn').default('লোটাস পাউডার কোট'),
  address: text('address').default(''),
  addressBn: text('address_bn').default(''),
  phones: text('phones').default(''),
  bankDetails: text('bank_details').default(''),
  bkashDetails: text('bkash_details').default(''),
  logoDataUrl: text('logo_data_url').default(''),
  updatedAt: text('updated_at').notNull(),
});

export const entries = sqliteTable(
  'entries',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    type: text('type').$type<EntryType>().notNull(),
    status: text('status').$type<EntryStatus>().notNull().default('pending'),
    entryDate: text('entry_date').notNull(), // YYYY-MM-DD
    invoiceNo: text('invoice_no').unique(),
    postedBy: integer('posted_by')
      .notNull()
      .references(() => users.id),
    actedBy: integer('acted_by').references(() => users.id),
    actedAt: text('acted_at'),
    rejectReason: text('reject_reason'),
    customerId: integer('customer_id').references(() => customers.id),
    salesmanIdSnapshot: integer('salesman_id_snapshot').references(() => salesmen.id),
    areaIdSnapshot: integer('area_id_snapshot').references(() => areas.id),
    originalEntryId: integer('original_entry_id'),
    reversesEntryId: integer('reverses_entry_id'),
    fromWarehouseId: integer('from_warehouse_id').references(() => warehouses.id),
    toWarehouseId: integer('to_warehouse_id').references(() => warehouses.id),
    reason: text('reason'),
    batchNo: text('batch_no'),
    expenseCategoryId: integer('expense_category_id').references(() => expenseCategories.id),
    totalAmount: real('total_amount').notNull().default(0),
    paidAmount: real('paid_amount').notNull().default(0),
    note: text('note'),
    isImported: integer('is_imported', { mode: 'boolean' }).notNull().default(false),
    importKey: text('import_key').unique(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('entries_status_date_idx').on(table.status, table.entryDate),
    index('entries_customer_idx').on(table.customerId, table.entryDate),
    index('entries_type_idx').on(table.type, table.entryDate),
  ]
);

export const entryLines = sqliteTable(
  'entry_lines',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    entryId: integer('entry_id')
      .notNull()
      .references(() => entries.id, { onDelete: 'cascade' }),
    itemId: integer('item_id')
      .notNull()
      .references(() => items.id),
    warehouseId: integer('warehouse_id')
      .notNull()
      .references(() => warehouses.id),
    quantity: real('quantity').notNull(),
    unitPrice: real('unit_price').notNull().default(0),
    discountType: text('discount_type').$type<'amount' | 'percent'>().notNull().default('amount'),
    discountValue: real('discount_value').notNull().default(0),
    discountAmount: real('discount_amount').notNull().default(0),
    lineTotal: real('line_total').notNull().default(0),
    originalLineId: integer('original_line_id'),
  },
  (table) => [index('el_entry_idx').on(table.entryId), index('el_item_wh_idx').on(table.itemId, table.warehouseId)]
);

export const entryPayments = sqliteTable(
  'entry_payments',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    entryId: integer('entry_id')
      .notNull()
      .references(() => entries.id, { onDelete: 'cascade' }),
    paymentModeId: integer('payment_mode_id')
      .notNull()
      .references(() => paymentModes.id),
    amount: real('amount').notNull(),
    reference: text('reference'),
  },
  (table) => [index('ep_entry_idx').on(table.entryId)]
);

export const customerNotes = sqliteTable(
  'customer_notes',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    customerId: integer('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    note: text('note').notNull(),
    promiseToPayDate: text('promise_to_pay_date'), // YYYY-MM-DD
    authorId: integer('author_id')
      .notNull()
      .references(() => users.id),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('cn_customer_idx').on(table.customerId, table.createdAt)]
);

export const monthLocks = sqliteTable('month_locks', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  yearMonth: text('year_month').notNull().unique(), // YYYY-MM
  lockedBy: integer('locked_by')
    .notNull()
    .references(() => users.id),
  lockedAt: text('locked_at').notNull(),
});

export const reversalRequests = sqliteTable(
  'reversal_requests',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    entryId: integer('entry_id')
      .notNull()
      .references(() => entries.id),
    reason: text('reason').notNull(),
    status: text('status').$type<'pending' | 'approved' | 'rejected'>().notNull().default('pending'),
    requestedBy: integer('requested_by')
      .notNull()
      .references(() => users.id),
    actedBy: integer('acted_by').references(() => users.id),
    actedAt: text('acted_at'),
    rejectReason: text('reject_reason'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('rr_entry_idx').on(table.entryId)]
);

export const userWarehouseAccess = sqliteTable(
  'user_warehouse_access',
  {
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    warehouseId: integer('warehouse_id')
      .notNull()
      .references(() => warehouses.id, { onDelete: 'cascade' }),
  },
  (table) => [primaryKey({ columns: [table.userId, table.warehouseId] })]
);

export const userCustomerAccess = sqliteTable(
  'user_customer_access',
  {
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    customerId: integer('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
  },
  (table) => [primaryKey({ columns: [table.userId, table.customerId] })]
);

export const auditLog = sqliteTable(
  'audit_log',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    actorUserId: integer('actor_user_id').references(() => users.id),
    actorUsername: text('actor_username'),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id'),
    oldValue: text('old_value'),
    newValue: text('new_value'),
    metadata: text('metadata'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('audit_log_actor_idx').on(table.actorUserId),
    index('audit_log_entity_idx').on(table.entityType, table.entityId),
    index('audit_log_created_idx').on(table.createdAt),
  ]
);
