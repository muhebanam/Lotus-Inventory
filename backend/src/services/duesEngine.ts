import { eq, asc } from 'drizzle-orm';
import type { AppDatabase } from '../db/index.js';
import { entries, customers } from '../db/schema.js';

export interface InvoiceAllocationState {
  entryId: number;
  invoiceNo: string | null;
  entryDate: string;
  customerId: number;
  salesmanId: number | null;
  areaId: number | null;
  totalAmount: number;
  paidAtSale: number;
  allocatedAmount: number; // total paid + returned against this invoice
  remainingDue: number;
}

export interface CustomerDueSummary {
  customerId: number;
  totalDue: number; // positive = customer owes, negative = customer advance
  currentSalesmanId: number | null;
  invoices: InvoiceAllocationState[];
  advanceAmount: number;
}

export interface SalesmanDueSummary {
  salesmanId: number | null;
  outstandingDue: number;
  collectedAmount: number;
  advanceAmount: number;
}

/**
 * Computes customer dues, per-invoice unpaid balances, and salesman collection credits
 * from APPROVED entries only (Spec Section 8 + Owner-confirmed Sales Return rule):
 * - Sales Return with originalEntryId first reduces that original invoice's balance.
 *   Any extra credit then goes to oldest unpaid invoices (FIFO) or customer advance.
 * - Payments (and legacy returns without originalEntryId) are applied FIFO to oldest unpaid invoices.
 * - Surplus beyond all unpaid invoices becomes Customer Advance (negative due) under current salesman.
 */
export async function computeAllDues(
  db: AppDatabase,
  options?: { customerId?: number; upToDate?: string }
): Promise<{
  byCustomer: Map<number, CustomerDueSummary>;
  bySalesman: Map<number | null, SalesmanDueSummary>;
  paymentAllocations: Array<{
    paymentEntryId: number;
    entryDate: string;
    invoiceEntryId: number | null; // null = advance
    salesmanId: number | null;
    amount: number;
  }>;
}> {
  const [allCustomers, approvedEntries] = await Promise.all([
    db.select().from(customers),
    db
      .select()
      .from(entries)
      .where(eq(entries.status, 'approved'))
      .orderBy(asc(entries.entryDate), asc(entries.id)),
  ]);

  const customerMap = new Map(allCustomers.map((c) => [c.id, c]));
  const filteredEntries = approvedEntries.filter(
    (e) =>
      (!options?.customerId || e.customerId === options.customerId) &&
      (!options?.upToDate || e.entryDate <= options.upToDate)
  );

  const byCustomer = new Map<number, CustomerDueSummary>();
  const paymentAllocations: Array<{
    paymentEntryId: number;
    entryDate: string;
    invoiceEntryId: number | null;
    salesmanId: number | null;
    amount: number;
  }> = [];

  const getOrInitCustomer = (customerId: number): CustomerDueSummary => {
    let summary = byCustomer.get(customerId);
    if (!summary) {
      const cust = customerMap.get(customerId);
      summary = {
        customerId,
        totalDue: 0,
        currentSalesmanId: cust?.salesmanId ?? null,
        invoices: [],
        advanceAmount: 0,
      };
      byCustomer.set(customerId, summary);
    }
    return summary;
  };

  // Group entries by customer
  const entriesByCustomer = new Map<number, typeof filteredEntries>();
  for (const e of filteredEntries) {
    if (!e.customerId) continue;
    const list = entriesByCustomer.get(e.customerId) ?? [];
    list.push(e);
    entriesByCustomer.set(e.customerId, list);
  }

  for (const [customerId, custEntries] of entriesByCustomer.entries()) {
    const summary = getOrInitCustomer(customerId);
    const invoiceById = new Map<number, InvoiceAllocationState>();
    let totalDue = 0;
    let unallocatedCredit = 0;

    const applyCreditFIFO = (
      creditAmount: number,
      sourceEntryId: number,
      entryDate: string,
      recordAsCollection: boolean
    ) => {
      let remaining = creditAmount;
      for (const inv of summary.invoices) {
        if (remaining <= 0) break;
        if (inv.remainingDue <= 0) continue;
        const applied = Math.min(remaining, inv.remainingDue);
        inv.allocatedAmount += applied;
        inv.remainingDue = Number((inv.remainingDue - applied).toFixed(2));
        remaining = Number((remaining - applied).toFixed(2));
        if (recordAsCollection && applied > 0) {
          paymentAllocations.push({
            paymentEntryId: sourceEntryId,
            entryDate,
            invoiceEntryId: inv.entryId,
            salesmanId: inv.salesmanId,
            amount: applied,
          });
        }
      }
      if (remaining > 0) {
        unallocatedCredit = Number((unallocatedCredit + remaining).toFixed(2));
        if (recordAsCollection) {
          paymentAllocations.push({
            paymentEntryId: sourceEntryId,
            entryDate,
            invoiceEntryId: null,
            salesmanId: summary.currentSalesmanId,
            amount: remaining,
          });
        }
      }
    };

    for (const e of custEntries) {
      if (e.type === 'sale') {
        const netAfterPaidAtSale = Math.max(0, e.totalAmount - e.paidAmount);
        const inv: InvoiceAllocationState = {
          entryId: e.id,
          invoiceNo: e.invoiceNo,
          entryDate: e.entryDate,
          customerId,
          salesmanId: e.salesmanIdSnapshot ?? null,
          areaId: e.areaIdSnapshot ?? null,
          totalAmount: e.totalAmount,
          paidAtSale: e.paidAmount,
          allocatedAmount: e.paidAmount,
          remainingDue: netAfterPaidAtSale,
        };

        if (e.paidAmount > 0) {
          paymentAllocations.push({
            paymentEntryId: e.id,
            entryDate: e.entryDate,
            invoiceEntryId: e.id,
            salesmanId: inv.salesmanId,
            amount: e.paidAmount,
          });
        }

        // Apply any prior customer advance to this new invoice
        if (unallocatedCredit > 0 && inv.remainingDue > 0) {
          const applied = Math.min(unallocatedCredit, inv.remainingDue);
          inv.allocatedAmount += applied;
          inv.remainingDue = Number((inv.remainingDue - applied).toFixed(2));
          unallocatedCredit = Number((unallocatedCredit - applied).toFixed(2));
        }

        summary.invoices.push(inv);
        invoiceById.set(e.id, inv);
        totalDue = Number((totalDue + e.totalAmount - e.paidAmount).toFixed(2));
      } else if (e.type === 'sales_return') {
        totalDue = Number((totalDue - e.totalAmount).toFixed(2));
        let credit = e.totalAmount;

        // Owner-confirmed rule: if pointing to an original invoice, reduce that invoice first
        if (e.originalEntryId && invoiceById.has(e.originalEntryId)) {
          const orig = invoiceById.get(e.originalEntryId)!;
          if (orig.remainingDue > 0) {
            const applied = Math.min(credit, orig.remainingDue);
            orig.allocatedAmount += applied;
            orig.remainingDue = Number((orig.remainingDue - applied).toFixed(2));
            credit = Number((credit - applied).toFixed(2));
          }
        }
        if (credit > 0) {
          applyCreditFIFO(credit, e.id, e.entryDate, false);
        }
      } else if (e.type === 'payment_received') {
        totalDue = Number((totalDue - e.paidAmount).toFixed(2));
        applyCreditFIFO(e.paidAmount, e.id, e.entryDate, true);
      } else if (e.type === 'refund_to_customer') {
        totalDue = Number((totalDue + e.totalAmount).toFixed(2));
        if (unallocatedCredit >= e.totalAmount) {
          unallocatedCredit = Number((unallocatedCredit - e.totalAmount).toFixed(2));
        } else {
          const extra = Number((e.totalAmount - unallocatedCredit).toFixed(2));
          unallocatedCredit = 0;
          const synthetic: InvoiceAllocationState = {
            entryId: e.id,
            invoiceNo: e.invoiceNo,
            entryDate: e.entryDate,
            customerId,
            salesmanId: summary.currentSalesmanId,
            areaId: null,
            totalAmount: extra,
            paidAtSale: 0,
            allocatedAmount: 0,
            remainingDue: extra,
          };
          summary.invoices.push(synthetic);
        }
      } else if (e.type === 'due_adjustment') {
        // totalAmount can be positive (adds due) or negative (reduces due)
        totalDue = Number((totalDue + e.totalAmount).toFixed(2));
        if (e.totalAmount < 0) {
          applyCreditFIFO(Math.abs(e.totalAmount), e.id, e.entryDate, false);
        } else if (e.totalAmount > 0) {
          let amt = e.totalAmount;
          if (unallocatedCredit > 0) {
            const applied = Math.min(unallocatedCredit, amt);
            amt = Number((amt - applied).toFixed(2));
            unallocatedCredit = Number((unallocatedCredit - applied).toFixed(2));
          }
          if (amt > 0) {
            summary.invoices.push({
              entryId: e.id,
              invoiceNo: e.invoiceNo,
              entryDate: e.entryDate,
              customerId,
              salesmanId: e.salesmanIdSnapshot ?? summary.currentSalesmanId,
              areaId: e.areaIdSnapshot ?? null,
              totalAmount: amt,
              paidAtSale: 0,
              allocatedAmount: 0,
              remainingDue: amt,
            });
          }
        }
      }
    }

    summary.totalDue = totalDue;
    summary.advanceAmount = unallocatedCredit;
  }

  // Aggregate by salesman
  const bySalesman = new Map<number | null, SalesmanDueSummary>();
  const getOrInitSalesman = (salesmanId: number | null): SalesmanDueSummary => {
    let s = bySalesman.get(salesmanId);
    if (!s) {
      s = { salesmanId, outstandingDue: 0, collectedAmount: 0, advanceAmount: 0 };
      bySalesman.set(salesmanId, s);
    }
    return s;
  };

  for (const custSummary of byCustomer.values()) {
    for (const inv of custSummary.invoices) {
      if (inv.remainingDue > 0) {
        const s = getOrInitSalesman(inv.salesmanId);
        s.outstandingDue = Number((s.outstandingDue + inv.remainingDue).toFixed(2));
      }
    }
    if (custSummary.advanceAmount > 0) {
      const s = getOrInitSalesman(custSummary.currentSalesmanId);
      s.advanceAmount = Number((s.advanceAmount + custSummary.advanceAmount).toFixed(2));
    }
  }

  for (const alloc of paymentAllocations) {
    const s = getOrInitSalesman(alloc.salesmanId);
    s.collectedAmount = Number((s.collectedAmount + alloc.amount).toFixed(2));
  }

  return { byCustomer, bySalesman, paymentAllocations };
}

export async function getCustomerDue(db: AppDatabase, customerId: number): Promise<number> {
  const { byCustomer } = await computeAllDues(db, { customerId });
  return byCustomer.get(customerId)?.totalDue ?? 0;
}
