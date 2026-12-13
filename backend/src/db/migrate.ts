import type { Client } from '@libsql/client';
import { getDefaultDb } from './index.js';

const MIGRATION_STATEMENTS: string[] = [
  `PRAGMA foreign_keys = ON`,
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'manager', 'view_only_admin')),
    is_full_view INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    failed_login_attempts INTEGER NOT NULL DEFAULT 0,
    locked_until TEXT,
    last_login_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    last_activity_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    ip_address TEXT,
    user_agent TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions (user_id)`,
  `CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    used_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS prt_user_idx ON password_reset_tokens (user_id)`,
  `CREATE TABLE IF NOT EXISTS warehouses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    name_bn TEXT,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS areas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS salesmen (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    phone TEXT,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code INTEGER NOT NULL UNIQUE,
    name TEXT NOT NULL,
    unit TEXT NOT NULL DEFAULT 'kg',
    standard_price REAL NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS item_min_levels (
    item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    warehouse_id INTEGER NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
    min_level REAL NOT NULL DEFAULT 0,
    PRIMARY KEY (item_id, warehouse_id)
  )`,
  `CREATE TABLE IF NOT EXISTS salesman_commission_rules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    salesman_id INTEGER NOT NULL REFERENCES salesmen(id) ON DELETE CASCADE,
    basis TEXT NOT NULL CHECK (basis IN ('sales', 'collections')),
    method TEXT NOT NULL CHECK (method IN ('percent', 'per_unit')),
    rate REAL NOT NULL,
    item_id INTEGER REFERENCES items(id) ON DELETE CASCADE,
    effective_date TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS scr_salesman_idx ON salesman_commission_rules (salesman_id, effective_date)`,
  `CREATE TABLE IF NOT EXISTS salesman_targets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    salesman_id INTEGER NOT NULL REFERENCES salesmen(id) ON DELETE CASCADE,
    year_month TEXT NOT NULL,
    amount REAL NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS st_salesman_month_idx ON salesman_targets (salesman_id, year_month)`,
  `CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code INTEGER NOT NULL UNIQUE,
    name TEXT NOT NULL,
    address TEXT,
    mobile1 TEXT,
    mobile2 TEXT,
    mobile3 TEXT,
    salesman_id INTEGER REFERENCES salesmen(id),
    area_id INTEGER REFERENCES areas(id),
    credit_limit REAL,
    created_by INTEGER REFERENCES users(id),
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS payment_modes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    name_bn TEXT,
    requires_reference INTEGER NOT NULL DEFAULT 0,
    opening_balance REAL NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS expense_categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    name_bn TEXT,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS company_settings (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL DEFAULT 'Lotus Powder Coat',
    name_bn TEXT DEFAULT 'লোটাস পাউডার কোট',
    address TEXT DEFAULT '',
    address_bn TEXT DEFAULT '',
    phones TEXT DEFAULT '',
    bank_details TEXT DEFAULT '',
    bkash_details TEXT DEFAULT '',
    logo_data_url TEXT DEFAULT '',
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL CHECK (type IN ('sale','sales_return','production','transfer','payment_received','stock_adjustment','due_adjustment','refund_to_customer','expense')),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled')),
    entry_date TEXT NOT NULL,
    invoice_no TEXT UNIQUE,
    posted_by INTEGER NOT NULL REFERENCES users(id),
    acted_by INTEGER REFERENCES users(id),
    acted_at TEXT,
    reject_reason TEXT,
    customer_id INTEGER REFERENCES customers(id),
    salesman_id_snapshot INTEGER REFERENCES salesmen(id),
    area_id_snapshot INTEGER REFERENCES areas(id),
    original_entry_id INTEGER,
    reverses_entry_id INTEGER,
    from_warehouse_id INTEGER REFERENCES warehouses(id),
    to_warehouse_id INTEGER REFERENCES warehouses(id),
    reason TEXT,
    batch_no TEXT,
    expense_category_id INTEGER REFERENCES expense_categories(id),
    total_amount REAL NOT NULL DEFAULT 0,
    paid_amount REAL NOT NULL DEFAULT 0,
    note TEXT,
    is_imported INTEGER NOT NULL DEFAULT 0,
    import_key TEXT UNIQUE,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS entries_status_date_idx ON entries (status, entry_date)`,
  `CREATE INDEX IF NOT EXISTS entries_customer_idx ON entries (customer_id, entry_date)`,
  `CREATE INDEX IF NOT EXISTS entries_type_idx ON entries (type, entry_date)`,
  `CREATE TABLE IF NOT EXISTS entry_lines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entry_id INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    item_id INTEGER NOT NULL REFERENCES items(id),
    warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
    quantity REAL NOT NULL,
    unit_price REAL NOT NULL DEFAULT 0,
    discount_type TEXT NOT NULL DEFAULT 'amount' CHECK (discount_type IN ('amount', 'percent')),
    discount_value REAL NOT NULL DEFAULT 0,
    discount_amount REAL NOT NULL DEFAULT 0,
    line_total REAL NOT NULL DEFAULT 0,
    original_line_id INTEGER
  )`,
  `CREATE INDEX IF NOT EXISTS el_entry_idx ON entry_lines (entry_id)`,
  `CREATE INDEX IF NOT EXISTS el_item_wh_idx ON entry_lines (item_id, warehouse_id)`,
  `CREATE TABLE IF NOT EXISTS entry_payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entry_id INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    payment_mode_id INTEGER NOT NULL REFERENCES payment_modes(id),
    amount REAL NOT NULL,
    reference TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS ep_entry_idx ON entry_payments (entry_id)`,
  `CREATE TABLE IF NOT EXISTS customer_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    note TEXT NOT NULL,
    promise_to_pay_date TEXT,
    author_id INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS cn_customer_idx ON customer_notes (customer_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS month_locks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    year_month TEXT NOT NULL UNIQUE,
    locked_by INTEGER NOT NULL REFERENCES users(id),
    locked_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS reversal_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entry_id INTEGER NOT NULL REFERENCES entries(id),
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
    requested_by INTEGER NOT NULL REFERENCES users(id),
    acted_by INTEGER REFERENCES users(id),
    acted_at TEXT,
    reject_reason TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS rr_entry_idx ON reversal_requests (entry_id)`,
  `CREATE TABLE IF NOT EXISTS user_warehouse_access (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    warehouse_id INTEGER NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, warehouse_id)
  )`,
  `CREATE TABLE IF NOT EXISTS user_customer_access (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, customer_id)
  )`,
  `CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_user_id INTEGER REFERENCES users(id),
    actor_username TEXT,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    old_value TEXT,
    new_value TEXT,
    metadata TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS audit_log_actor_idx ON audit_log (actor_user_id)`,
  `CREATE INDEX IF NOT EXISTS audit_log_entity_idx ON audit_log (entity_type, entity_id)`,
  `CREATE INDEX IF NOT EXISTS audit_log_created_idx ON audit_log (created_at)`,
  `CREATE TRIGGER IF NOT EXISTS audit_log_no_update
   BEFORE UPDATE ON audit_log
   BEGIN
     SELECT RAISE(ABORT, 'audit_log is append-only and cannot be updated');
   END`,
  `CREATE TRIGGER IF NOT EXISTS audit_log_no_delete
   BEFORE DELETE ON audit_log
   BEGIN
     SELECT RAISE(ABORT, 'audit_log is append-only and cannot be deleted');
   END`,
];

export async function runMigrations(client: Client): Promise<void> {
  for (const sql of MIGRATION_STATEMENTS) {
    await client.execute(sql);
  }
}

const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith('migrate.ts') || process.argv[1].endsWith('migrate.js'));

if (isDirectRun) {
  const ctx = getDefaultDb();
  runMigrations(ctx.client)
    .then(() => {
      console.log('Migrations applied successfully.');
      ctx.close();
    })
    .catch((err) => {
      console.error('Migration failed:', err);
      ctx.close();
      process.exit(1);
    });
}
