import { eq, and } from 'drizzle-orm';
import type { AppDatabase } from '../db/index.js';
import { entries, entryLines, items, itemMinLevels, warehouses } from '../db/schema.js';

export interface StockBalanceRow {
  itemId: number;
  itemCode: number;
  itemName: string;
  unit: string;
  warehouseId: number;
  warehouseName: string;
  warehouseNameBn: string | null;
  quantity: number;
  minLevel: number;
  isLowStock: boolean;
}

/**
 * Computes stock per item and per warehouse from APPROVED entries only (Spec Section 7).
 * - production: +qty
 * - sale: -qty
 * - sales_return: +qty
 * - transfer: -qty from fromWarehouseId, +qty to toWarehouseId
 * - stock_adjustment: +qty (quantity can be positive or negative)
 */
export async function getStockBalances(
  db: AppDatabase,
  options?: { warehouseId?: number; itemId?: number; upToDate?: string }
): Promise<StockBalanceRow[]> {
  const [allItems, allWarehouses, minLevels, approvedEntries, allLines] = await Promise.all([
    db.select().from(items),
    db.select().from(warehouses),
    db.select().from(itemMinLevels),
    db.select().from(entries).where(eq(entries.status, 'approved')),
    db.select().from(entryLines),
  ]);

  const entryMap = new Map(
    approvedEntries
      .filter((e) => !options?.upToDate || e.entryDate <= options.upToDate)
      .map((e) => [e.id, e])
  );

  const stockMap = new Map<string, number>(); // `${itemId}:${warehouseId}` -> qty
  const addStock = (itemId: number, warehouseId: number, delta: number) => {
    const key = `${itemId}:${warehouseId}`;
    stockMap.set(key, (stockMap.get(key) ?? 0) + delta);
  };

  for (const line of allLines) {
    const entry = entryMap.get(line.entryId);
    if (!entry) continue;

    switch (entry.type) {
      case 'production':
      case 'sales_return':
      case 'stock_adjustment':
        addStock(line.itemId, line.warehouseId, line.quantity);
        break;
      case 'sale':
        addStock(line.itemId, line.warehouseId, -line.quantity);
        break;
      case 'transfer':
        if (entry.fromWarehouseId && entry.toWarehouseId) {
          addStock(line.itemId, entry.fromWarehouseId, -line.quantity);
          addStock(line.itemId, entry.toWarehouseId, line.quantity);
        }
        break;
      default:
        break;
    }
  }

  const minMap = new Map<string, number>();
  for (const ml of minLevels) {
    minMap.set(`${ml.itemId}:${ml.warehouseId}`, ml.minLevel);
  }

  const targetItems = options?.itemId ? allItems.filter((i) => i.id === options.itemId) : allItems;
  const targetWarehouses = options?.warehouseId
    ? allWarehouses.filter((w) => w.id === options.warehouseId)
    : allWarehouses;

  const result: StockBalanceRow[] = [];
  for (const item of targetItems) {
    if (!item.isActive) continue;
    for (const wh of targetWarehouses) {
      if (!wh.isActive) continue;
      const qty = Number((stockMap.get(`${item.id}:${wh.id}`) ?? 0).toFixed(4));
      const minLevel = minMap.get(`${item.id}:${wh.id}`) ?? 0;
      result.push({
        itemId: item.id,
        itemCode: item.code,
        itemName: item.name,
        unit: item.unit,
        warehouseId: wh.id,
        warehouseName: wh.name,
        warehouseNameBn: wh.nameBn,
        quantity: qty,
        minLevel,
        isLowStock: qty <= minLevel,
      });
    }
  }

  return result;
}

export async function getWarehouseTotalStock(db: AppDatabase, warehouseId: number): Promise<number> {
  const balances = await getStockBalances(db, { warehouseId });
  return balances.reduce((sum, b) => sum + Math.abs(b.quantity), 0);
}

export async function getItemWarehouseStock(
  db: AppDatabase,
  itemId: number,
  warehouseId: number
): Promise<number> {
  const balances = await getStockBalances(db, { itemId, warehouseId });
  return balances[0]?.quantity ?? 0;
}
