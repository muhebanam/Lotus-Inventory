import React, { useEffect, useMemo, useState } from 'react';
import {
  FilePlus2,
  Plus,
  Trash2,
  Check,
  X,
  Ban,
  AlertCircle,
  Search,
  Printer,
  UserCheck,
  Phone,
  Package,
  Calendar,
  CheckCircle2,
  Receipt,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { apiRequest, ApiError } from '../api/client';
import { formatDate, formatTaka } from '../utils/format';

interface LineDraft {
  id: string;
  itemId: string;
  warehouseId: string;
  quantity: string;
  unitPrice: string;
}

type StatusFilter = 'all' | 'pending' | 'approved' | 'rejected';

export function EntriesPage() {
  const { user } = useAuth();
  const { lang, t } = useLanguage();
  const isAdmin = user?.role === 'admin';
  const canQuickAddItem = isAdmin || user?.isFullView;
  const isViewOnly = user?.role === 'view_only_admin';

  // Master & Queue State
  const [entries, setEntries] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [items, setItems] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [salesmen, setSalesmen] = useState<any[]>([]);
  const [modes, setModes] = useState<any[]>([]);
  const [expenseCategories, setExpenseCategories] = useState<any[]>([]);
  const [stockMap, setStockMap] = useState<Record<string, { qty: number; unit: string }>>({});
  const [panel, setPanel] = useState<any>(null);

  // Form State
  const [type, setType] = useState('sale');
  const [entryDate, setEntryDate] = useState(new Date().toISOString().slice(0, 10));
  const [customerId, setCustomerId] = useState('');
  const [fromWarehouseId, setFromWarehouseId] = useState('');
  const [toWarehouseId, setToWarehouseId] = useState('');
  const [expenseCategoryId, setExpenseCategoryId] = useState('');
  const [singleAmount, setSingleAmount] = useState('');
  const [reason, setReason] = useState('');
  const [batchNo, setBatchNo] = useState('');
  const [lines, setLines] = useState<LineDraft[]>([
    { id: 'row-1', itemId: '', warehouseId: '', quantity: '1', unitPrice: '0' },
  ]);
  const [discountType, setDiscountType] = useState<'amount' | 'percent'>('amount');
  const [discountValue, setDiscountValue] = useState('0');
  const [paidAmount, setPaidAmount] = useState('0');
  const [paymentModeId, setPaymentModeId] = useState('');
  const [paymentRef, setPaymentRef] = useState('');
  const [note, setNote] = useState('');

  // UI Feedback
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [warning, setWarning] = useState('');

  // Queue Filters
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Modals: Quick Add Customer, Quick Add Item, Invoice Print
  const [showQuickCust, setShowQuickCust] = useState(false);
  const [qcName, setQcName] = useState('');
  const [qcMobile, setQcMobile] = useState('');
  const [qcSalesmanId, setQcSalesmanId] = useState('');

  const [showQuickItem, setShowQuickItem] = useState(false);
  const [qiName, setQiName] = useState('');
  const [qiUnit, setQiUnit] = useState('kg');
  const [qiPrice, setQiPrice] = useState('0');
  const [qiTargetRowId, setQiTargetRowId] = useState<string | null>(null);

  const [invoiceModal, setInvoiceModal] = useState<any>(null);

  const loadAll = async () => {
    try {
      const [eRes, cRes, iRes, wRes, sRes, mRes, ecRes, stRes] = await Promise.all([
        apiRequest<{ entries: any[] }>('/entries'),
        apiRequest<{ customers: any[] }>('/master/customers'),
        apiRequest<{ items: any[] }>('/master/items'),
        apiRequest<{ warehouses: any[] }>('/master/warehouses'),
        apiRequest<{ salesmen: any[] }>('/master/salesmen'),
        apiRequest<{ paymentModes: any[] }>('/master/payment-modes'),
        apiRequest<{ expenseCategories: any[] }>('/master/expense-categories'),
        apiRequest<{ stock: any[] }>('/reports/stock').catch(() => ({ stock: [] })),
      ]);

      setEntries(eRes.entries);
      setCustomers(cRes.customers);
      setItems(iRes.items);
      setWarehouses(wRes.warehouses);
      setSalesmen(sRes.salesmen);
      setModes(mRes.paymentModes);
      setExpenseCategories(ecRes.expenseCategories);

      const sMap: Record<string, { qty: number; unit: string }> = {};
      for (const s of stRes.stock) {
        sMap[`${s.itemId}:${s.warehouseId}`] = { qty: s.quantity, unit: s.unit };
      }
      setStockMap(sMap);

      const defaultWh = wRes.warehouses[0]?.id ? String(wRes.warehouses[0].id) : '';
      const secondWh = wRes.warehouses[1]?.id ? String(wRes.warehouses[1].id) : defaultWh;
      if (defaultWh) {
        setLines((prev) =>
          prev.map((l) => (l.warehouseId ? l : { ...l, warehouseId: defaultWh }))
        );
        if (!fromWarehouseId) setFromWarehouseId(defaultWh);
        if (!toWarehouseId) setToWarehouseId(secondWh);
      }
      if (mRes.paymentModes[0] && !paymentModeId) setPaymentModeId(String(mRes.paymentModes[0].id));
      if (ecRes.expenseCategories[0] && !expenseCategoryId) {
        setExpenseCategoryId(String(ecRes.expenseCategories[0].id));
      }
    } catch (err) {
      // Ignore 401 because AuthContext's Session Expired modal handles it cleanly
      if (err instanceof ApiError && err.status === 401) return;
      setError(err instanceof ApiError ? err.message : 'Failed to load entries');
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (!customerId) {
      setPanel(null);
      return;
    }
    apiRequest(`/entries/customer-panel/${customerId}`)
      .then((res) => setPanel(res))
      .catch(() => setPanel(null));
  }, [customerId]);

  const usesLines = ['sale', 'sales_return', 'production', 'stock_adjustment', 'transfer'].includes(type);
  const usesCustomer = ['sale', 'sales_return', 'payment_received', 'due_adjustment', 'refund_to_customer'].includes(type);
  const usesPricing = type === 'sale' || type === 'sales_return';
  const usesPayment = ['sale', 'payment_received', 'refund_to_customer', 'expense'].includes(type);
  const requiresReason = ['stock_adjustment', 'due_adjustment', 'refund_to_customer'].includes(type);

  // Live Calculation Summary (Subtotal, Discount, Grand Total, Paid, Due)
  const calc = useMemo(() => {
    const subtotal = lines.reduce((sum, l) => {
      const q = Number(l.quantity) || 0;
      const p = Number(l.unitPrice) || 0;
      return sum + q * p;
    }, 0);
    const dVal = Number(discountValue) || 0;
    const discountAmt = discountType === 'percent' ? (subtotal * dVal) / 100 : dVal;
    const grandTotal = Math.max(0, Math.round(subtotal - discountAmt));
    const paid = Number(paidAmount) || 0;
    const due = Math.max(0, grandTotal - paid);
    return {
      subtotal: Number(subtotal.toFixed(2)),
      discountAmt: Number(discountAmt.toFixed(2)),
      grandTotal,
      paid,
      due,
    };
  }, [lines, discountType, discountValue, paidAmount]);

  const updateLine = (rowId: string, patch: Partial<LineDraft>) => {
    setLines((prev) =>
      prev.map((row) => {
        if (row.id !== rowId) return row;
        const next = { ...row, ...patch };
        if (patch.itemId !== undefined) {
          const numId = Number(patch.itemId);
          const lastPrice = panel?.lastPrices?.[numId];
          const stdPrice = items.find((i) => i.id === numId)?.standardPrice ?? 0;
          next.unitPrice = String(lastPrice ?? stdPrice);
        }
        return next;
      })
    );
  };

  const addLineRow = () => {
    const defaultWh = warehouses[0]?.id ? String(warehouses[0].id) : '';
    setLines((prev) => [
      ...prev,
      {
        id: `row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        itemId: '',
        warehouseId: defaultWh,
        quantity: '1',
        unitPrice: '0',
      },
    ]);
  };

  const removeLineRow = (rowId: string) => {
    setLines((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== rowId) : prev));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setWarning('');
    setSubmitting(true);

    try {
      const payload: any = {
        type,
        entryDate,
        customerId: usesCustomer && customerId ? Number(customerId) : null,
        reason: requiresReason ? reason : null,
        batchNo: type === 'production' && batchNo ? batchNo : null,
        fromWarehouseId: type === 'transfer' ? Number(fromWarehouseId) : null,
        toWarehouseId: type === 'transfer' ? Number(toWarehouseId) : null,
        expenseCategoryId: type === 'expense' ? Number(expenseCategoryId) : null,
        note: note || null,
      };

      if (usesLines) {
        const dVal = Number(discountValue) || 0;
        payload.lines = lines.map((l, idx) => ({
          itemId: Number(l.itemId),
          warehouseId: type === 'transfer' ? Number(fromWarehouseId) : Number(l.warehouseId),
          quantity: Number(l.quantity),
          unitPrice: usesPricing ? Number(l.unitPrice) : 0,
          // Apply invoice-level discount cleanly on first line (or percent on all lines)
          discountType: usesPricing ? discountType : 'amount',
          discountValue:
            usesPricing && discountType === 'percent'
              ? dVal
              : usesPricing && idx === 0
                ? dVal
                : 0,
        }));
      }

      if (type === 'due_adjustment' || type === 'refund_to_customer' || type === 'expense') {
        payload.totalAmount = Number(singleAmount) || 0;
      }

      if (usesPayment) {
        const paid =
          type === 'expense' || type === 'refund_to_customer'
            ? Number(singleAmount) || 0
            : Number(paidAmount) || 0;
        payload.paidAmount = paid;
        if (paid > 0 && paymentModeId) {
          payload.payments = [
            {
              paymentModeId: Number(paymentModeId),
              amount: paid,
              reference: paymentRef || null,
            },
          ];
        }
      }

      const res = await apiRequest<{ creditLimitExceeded?: boolean }>('/entries', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      setSuccess(t('entries.postedSuccess'));
      if (res.creditLimitExceeded) {
        setWarning(t('entries.creditLimitWarn'));
      }

      // Reset form lines cleanly
      const defaultWh = warehouses[0]?.id ? String(warehouses[0].id) : '';
      setLines([{ id: `row-${Date.now()}`, itemId: '', warehouseId: defaultWh, quantity: '1', unitPrice: '0' }]);
      setDiscountValue('0');
      setPaidAmount('0');
      setSingleAmount('');
      setPaymentRef('');
      setReason('');
      setBatchNo('');
      setNote('');
      await loadAll();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      setError(err instanceof ApiError ? err.message : 'Failed to post entry');
    } finally {
      setSubmitting(false);
    }
  };

  const actOnEntry = async (id: number, action: 'approve' | 'reject' | 'cancel') => {
    setError('');
    setSuccess('');
    try {
      if (action === 'reject') {
        const r = window.prompt(t('entries.rejectPrompt')) ?? '';
        if (!r.trim()) return;
        await apiRequest(`/entries/${id}/reject`, {
          method: 'POST',
          body: JSON.stringify({ reason: r }),
        });
      } else {
        await apiRequest(`/entries/${id}/${action}`, { method: 'POST' });
      }
      await loadAll();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      setError(err instanceof ApiError ? err.message : 'Action failed');
    }
  };

  const openInvoice = async (entryId: number) => {
    try {
      const res = await apiRequest<{ invoice: any }>(`/reports/invoice/${entryId}`);
      setInvoiceModal(res.invoice);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      setError(err instanceof ApiError ? err.message : 'Failed to load invoice');
    }
  };

  const handleQuickAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ customer: any }>('/master/customers', {
        method: 'POST',
        body: JSON.stringify({
          name: qcName,
          mobile1: qcMobile || null,
          salesmanId: qcSalesmanId ? Number(qcSalesmanId) : null,
        }),
      });
      setShowQuickCust(false);
      setQcName('');
      setQcMobile('');
      setQcSalesmanId('');
      await loadAll();
      setCustomerId(String(res.customer.id));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      setError(err instanceof ApiError ? err.message : 'Failed to add customer');
    }
  };

  const handleQuickAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ item: any }>('/master/items', {
        method: 'POST',
        body: JSON.stringify({
          name: qiName,
          unit: qiUnit,
          standardPrice: isAdmin ? Number(qiPrice) : undefined,
        }),
      });
      setShowQuickItem(false);
      setQiName('');
      setQiUnit('kg');
      setQiPrice('0');
      await loadAll();
      if (qiTargetRowId) {
        updateLine(qiTargetRowId, {
          itemId: String(res.item.id),
          unitPrice: String(res.item.standardPrice ?? 0),
        });
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      setError(err instanceof ApiError ? err.message : 'Failed to add item');
    }
  };

  // Status counts & filtered entries
  const statusCounts = useMemo(() => {
    return {
      all: entries.length,
      pending: entries.filter((e) => e.status === 'pending').length,
      approved: entries.filter((e) => e.status === 'approved').length,
      rejected: entries.filter((e) => e.status === 'rejected' || e.status === 'cancelled').length,
    };
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((e) => {
      if (statusFilter === 'pending' && e.status !== 'pending') return false;
      if (statusFilter === 'approved' && e.status !== 'approved') return false;
      if (statusFilter === 'rejected' && e.status !== 'rejected' && e.status !== 'cancelled') return false;
      if (dateFrom && e.entryDate < dateFrom) return false;
      if (dateTo && e.entryDate > dateTo) return false;
      if (q) {
        const hay = `${e.invoiceNo ?? ''} ${e.customerName ?? ''} ${e.customerCode ?? ''} ${e.type}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [entries, statusFilter, searchQuery, dateFrom, dateTo]);

  const inputCls =
    'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-all';
  const labelCls = 'block text-sm font-semibold text-slate-700 mb-1.5 leading-snug';

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-md shadow-emerald-600/20 shrink-0">
            <FilePlus2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              {t('entries.title')}
            </h1>
            <p className="text-sm text-slate-500 leading-relaxed">{t('entries.subtitle')}</p>
          </div>
        </div>
      </div>

      {/* Feedback Banners */}
      {error && (
        <div className="no-print rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700 font-medium flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="no-print rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-800 font-medium flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{success}</span>
        </div>
      )}
      {warning && (
        <div className="no-print rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-800 font-medium flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
          <span>{warning}</span>
        </div>
      )}

      {/* Top Grid: Entry Form (8 cols) + Sleek Light Customer Panel (4 cols) */}
      {!isViewOnly && (
        <div className="no-print grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-8 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 sm:p-6 space-y-5"
          >
            {/* Row 1: Entry Type, Date, Customer (+ Quick Add) */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-4">
                <label className={labelCls}>{t('entries.entryType')}</label>
                <select value={type} onChange={(e) => setType(e.target.value)} className={inputCls}>
                  <option value="sale">{t('entries.type.sale')}</option>
                  <option value="payment_received">{t('entries.type.payment_received')}</option>
                  <option value="sales_return">{t('entries.type.sales_return')}</option>
                  <option value="production">{t('entries.type.production')}</option>
                  <option value="transfer">{t('entries.type.transfer')}</option>
                  <option value="stock_adjustment">{t('entries.type.stock_adjustment')}</option>
                  <option value="due_adjustment">{t('entries.type.due_adjustment')}</option>
                  <option value="refund_to_customer">{t('entries.type.refund_to_customer')}</option>
                  <option value="expense">{t('entries.type.expense')}</option>
                </select>
              </div>

              <div className="sm:col-span-3">
                <label className={labelCls}>{t('entries.date')}</label>
                <input
                  type="date"
                  required
                  value={entryDate}
                  onChange={(e) => setEntryDate(e.target.value)}
                  className={inputCls}
                />
              </div>

              {usesCustomer && (
                <div className="sm:col-span-5">
                  <label className={labelCls}>{t('entries.customer')}</label>
                  <div className="flex gap-2">
                    <select
                      required
                      value={customerId}
                      onChange={(e) => setCustomerId(e.target.value)}
                      className={inputCls}
                    >
                      <option value="">{t('entries.selectCustomer')}</option>
                      {customers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.code} — {c.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setShowQuickCust(true)}
                      title={t('entries.quickAddCustomer')}
                      className="shrink-0 h-[42px] w-[42px] rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}

              {type === 'transfer' && (
                <div className="sm:col-span-5 grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelCls}>{t('entries.fromWarehouse')}</label>
                    <select value={fromWarehouseId} onChange={(e) => setFromWarehouseId(e.target.value)} className={inputCls}>
                      {warehouses.map((w) => (
                        <option key={w.id} value={w.id}>{lang === 'bn' && w.nameBn ? w.nameBn : w.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelCls}>{t('entries.toWarehouse')}</label>
                    <select value={toWarehouseId} onChange={(e) => setToWarehouseId(e.target.value)} className={inputCls}>
                      {warehouses.map((w) => (
                        <option key={w.id} value={w.id}>{lang === 'bn' && w.nameBn ? w.nameBn : w.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {type === 'expense' && (
                <div className="sm:col-span-5">
                  <label className={labelCls}>{t('entries.expenseCategory')}</label>
                  <select value={expenseCategoryId} onChange={(e) => setExpenseCategoryId(e.target.value)} className={inputCls}>
                    {expenseCategories.map((c) => (
                      <option key={c.id} value={c.id}>{lang === 'bn' && c.nameBn ? c.nameBn : c.name}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Multi-Item Line Items Table */}
            {usesLines && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-slate-800">{t('entries.item')}</span>
                  <button
                    type="button"
                    onClick={addLineRow}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3 py-1.5 text-sm font-semibold text-emerald-700 transition-colors cursor-pointer"
                  >
                    <span>{t('entries.addItem')}</span>
                  </button>
                </div>

                <div className="space-y-3">
                  {lines.map((line) => {
                    const whKey = type === 'transfer' ? fromWarehouseId : line.warehouseId;
                    const stockInfo = line.itemId && whKey ? stockMap[`${line.itemId}:${whKey}`] : undefined;
                    const qtyNum = Number(line.quantity) || 0;
                    const priceNum = Number(line.unitPrice) || 0;
                    const lineTotal = qtyNum * priceNum;
                    const overselling =
                      (type === 'sale' || type === 'transfer') &&
                      stockInfo !== undefined &&
                      qtyNum > stockInfo.qty;

                    return (
                      <div
                        key={line.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2.5"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                          <div className={usesPricing ? 'sm:col-span-4' : 'sm:col-span-6'}>
                            <label className="block text-xs font-semibold text-slate-600 mb-1">
                              {t('entries.item')}
                            </label>
                            <div className="flex gap-1.5">
                              <select
                                required
                                value={line.itemId}
                                onChange={(e) => updateLine(line.id, { itemId: e.target.value })}
                                className={inputCls}
                              >
                                <option value="">{t('entries.selectItem')}</option>
                                {items.map((i) => (
                                  <option key={i.id} value={i.id}>
                                    {i.code} — {i.name} ({i.unit})
                                  </option>
                                ))}
                              </select>
                              {canQuickAddItem && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setQiTargetRowId(line.id);
                                    setShowQuickItem(true);
                                  }}
                                  title={t('entries.quickAddItem')}
                                  className="shrink-0 h-[42px] w-[38px] rounded-xl border border-slate-300 bg-white text-slate-600 hover:border-emerald-400 hover:text-emerald-700 flex items-center justify-center cursor-pointer"
                                >
                                  <Plus className="h-4 w-4" />
                                </button>
                              )}
                            </div>
                          </div>

                          {type !== 'transfer' && (
                            <div className="sm:col-span-3">
                              <label className="block text-xs font-semibold text-slate-600 mb-1">
                                {t('entries.warehouse')}
                              </label>
                              <select
                                required
                                value={line.warehouseId}
                                onChange={(e) => updateLine(line.id, { warehouseId: e.target.value })}
                                className={inputCls}
                              >
                                {warehouses.map((w) => (
                                  <option key={w.id} value={w.id}>
                                    {lang === 'bn' && w.nameBn ? w.nameBn : w.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}

                          <div className="sm:col-span-2">
                            <label className="block text-xs font-semibold text-slate-600 mb-1">
                              {t('entries.quantity')}
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              required
                              value={line.quantity}
                              onChange={(e) => updateLine(line.id, { quantity: e.target.value })}
                              className={inputCls}
                            />
                          </div>

                          {usesPricing && (
                            <div className="sm:col-span-2">
                              <label className="block text-xs font-semibold text-slate-600 mb-1">
                                {t('entries.unitPrice')}
                              </label>
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                required
                                value={line.unitPrice}
                                onChange={(e) => updateLine(line.id, { unitPrice: e.target.value })}
                                className={inputCls}
                              />
                            </div>
                          )}

                          <div className="sm:col-span-1 flex items-center justify-end">
                            <button
                              type="button"
                              disabled={lines.length === 1}
                              onClick={() => removeLineRow(line.id)}
                              title={t('entries.removeItem')}
                              className="h-[42px] w-[42px] rounded-xl border border-slate-200 bg-white text-slate-400 hover:text-rose-600 hover:border-rose-200 disabled:opacity-40 flex items-center justify-center transition-colors cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>

                        {/* Stock Indicator + Line Total Bar */}
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
                          <div>
                            {stockInfo !== undefined && (
                              <span
                                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-semibold ${
                                  overselling
                                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                    : 'bg-emerald-50 text-emerald-700 border border-emerald-200/70'
                                }`}
                              >
                                <Package className="h-3.5 w-3.5" />
                                <span>
                                  {t('entries.availableStock')}: <strong className="font-mono">{stockInfo.qty} {stockInfo.unit}</strong>
                                </span>
                                {overselling && <span>• {t('entries.lowStockWarn')}</span>}
                              </span>
                            )}
                          </div>
                          {usesPricing && (
                            <div className="text-slate-600 font-medium">
                              {t('entries.lineTotal')}:{' '}
                              <strong className="font-mono text-sm text-slate-900">
                                {formatTaka(lineTotal)}
                              </strong>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Single Amount for Expense / Refund / Due Adjustment */}
            {(type === 'expense' || type === 'refund_to_customer' || type === 'due_adjustment') && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>{t('entries.amount')} (৳)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={singleAmount}
                    onChange={(e) => setSingleAmount(e.target.value)}
                    className={inputCls}
                  />
                </div>
              </div>
            )}

            {/* Live Calculation Summary Card (for Sale / Sales Return) */}
            {usesPricing && (
              <div className="rounded-2xl bg-slate-50 border border-slate-200/90 p-4 sm:p-5 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2.5 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600">{t('entries.subtotal')}</span>
                      <span className="font-mono font-semibold text-slate-900">{formatTaka(calc.subtotal)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-600">{t('entries.discount')}</span>
                      <div className="flex items-center gap-1.5">
                        <select
                          value={discountType}
                          onChange={(e) => setDiscountType(e.target.value as 'amount' | 'percent')}
                          className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
                        >
                          <option value="amount">৳</option>
                          <option value="percent">%</option>
                        </select>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={discountValue}
                          onChange={(e) => setDiscountValue(e.target.value)}
                          className="w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-sm font-mono text-right"
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-base">
                      <span className="font-bold text-slate-900">{t('entries.grandTotal')}</span>
                      <span className="font-mono font-extrabold text-emerald-700">
                        {formatTaka(calc.grandTotal)}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2.5 sm:border-l sm:border-slate-200 sm:pl-4 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-600">{t('entries.paidAmount')}</span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={paidAmount}
                        onChange={(e) => setPaidAmount(e.target.value)}
                        className="w-32 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-sm font-mono text-right font-semibold"
                      />
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-base">
                      <span className="font-bold text-slate-900">{t('entries.dueAmount')}</span>
                      <span
                        className={`font-mono font-extrabold ${
                          calc.due > 0 ? 'text-rose-600' : 'text-emerald-700'
                        }`}
                      >
                        {formatTaka(calc.due)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Payment Mode & Reference */}
            {usesPayment && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {type === 'payment_received' && (
                  <div>
                    <label className={labelCls}>{t('entries.paidAmount')} (৳)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      value={paidAmount}
                      onChange={(e) => setPaidAmount(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                )}
                <div>
                  <label className={labelCls}>{t('entries.paymentMode')}</label>
                  <select value={paymentModeId} onChange={(e) => setPaymentModeId(e.target.value)} className={inputCls}>
                    {modes.map((m) => (
                      <option key={m.id} value={m.id}>
                        {lang === 'bn' && m.nameBn ? m.nameBn : m.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className={type === 'payment_received' ? '' : 'sm:col-span-2'}>
                  <label className={labelCls}>{t('entries.reference')}</label>
                  <input
                    value={paymentRef}
                    onChange={(e) => setPaymentRef(e.target.value)}
                    placeholder={t('entries.referencePlaceholder')}
                    className={inputCls}
                  />
                </div>
              </div>
            )}

            {/* Optional Batch / Required Reason / Note */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {requiresReason && (
                <div>
                  <label className={labelCls}>{t('entries.reason')}</label>
                  <input
                    required
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder={t('entries.reasonPlaceholder')}
                    className={inputCls}
                  />
                </div>
              )}
              {type === 'production' && (
                <div>
                  <label className={labelCls}>{t('entries.batchNo')}</label>
                  <input
                    value={batchNo}
                    onChange={(e) => setBatchNo(e.target.value)}
                    placeholder={t('entries.batchPlaceholder')}
                    className={inputCls}
                  />
                </div>
              )}
              <div className={!requiresReason && type !== 'production' ? 'sm:col-span-2' : ''}>
                <label className={labelCls}>{t('entries.note')}</label>
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={t('entries.notePlaceholder')}
                  className={inputCls}
                />
              </div>
            </div>

            <div className="pt-1 flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 disabled:opacity-60 text-white px-6 py-2.5 text-sm font-bold shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
              >
                <FilePlus2 className="h-4 w-4" />
                <span>{submitting ? t('entries.posting') : t('entries.postButton')}</span>
              </button>
            </div>
          </form>

          {/* Sleek Light-Themed Customer Panel (Right Sidebar) */}
          <aside className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <div className="h-8 w-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <UserCheck className="h-4 w-4" />
              </div>
              <h2 className="text-sm font-bold text-slate-900">{t('entries.panelTitle')}</h2>
            </div>

            {!panel ? (
              <div className="rounded-xl bg-slate-50 border border-dashed border-slate-200 p-6 text-center space-y-2">
                <div className="mx-auto h-10 w-10 rounded-full bg-white border border-slate-200 text-slate-400 flex items-center justify-center">
                  <UserCheck className="h-5 w-5" />
                </div>
                <div className="text-sm font-semibold text-slate-700">{t('entries.panelEmptyTitle')}</div>
                <p className="text-xs text-slate-500 leading-relaxed">{t('entries.panelEmptyDesc')}</p>
              </div>
            ) : !panel.hasAccess ? (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-1.5 text-sm">
                <div className="font-bold text-slate-900">
                  {panel.customer.code} — {panel.customer.name}
                </div>
                <p className="text-xs text-slate-500">{t('entries.panelNoAccess')}</p>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <div className="text-base font-bold text-slate-900">{panel.customer.name}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                    <span className="font-mono bg-slate-100 px-2 py-0.5 rounded-md text-slate-700 font-semibold">
                      #{panel.customer.code}
                    </span>
                    {panel.customer.mobile1 && (
                      <span className="inline-flex items-center gap-1 text-slate-600">
                        <Phone className="h-3.5 w-3.5 text-emerald-600" />
                        <span className="font-mono">{panel.customer.mobile1}</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* Key Financial Stats */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-rose-50/70 border border-rose-200/70 p-3">
                    <div className="text-xs text-rose-700 font-medium">{t('entries.totalDue')}</div>
                    <div className="mt-1 font-mono text-base font-extrabold text-rose-700">
                      {formatTaka(panel.currentDue)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                    <div className="text-xs text-slate-500 font-medium">{t('entries.creditLimit')}</div>
                    <div className="mt-1 font-mono text-base font-bold text-slate-800">
                      {panel.creditLimit != null ? formatTaka(panel.creditLimit) : t('entries.noLimit')}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50/80 rounded-xl p-3 border border-slate-100">
                  <div>
                    <span className="text-slate-500 block">{t('entries.last3mBought')}</span>
                    <strong className="font-mono text-slate-800">{formatTaka(panel.last3Months.boughtAmount)}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">{t('entries.last3mPaid')}</span>
                    <strong className="font-mono text-emerald-700">{formatTaka(panel.last3Months.paidAmount)}</strong>
                  </div>
                </div>

                {/* Last 5 Transactions */}
                <div className="space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    {t('entries.recentTxns')}
                  </div>
                  {!panel.recentTransactions?.length ? (
                    <p className="text-xs text-slate-500">{t('entries.noRecentTxns')}</p>
                  ) : (
                    <div className="divide-y divide-slate-100 border border-slate-200/70 rounded-xl overflow-hidden">
                      {panel.recentTransactions.map((tx: any) => (
                        <div key={tx.id} className="px-3 py-2 flex items-center justify-between text-xs bg-white hover:bg-slate-50">
                          <div>
                            <div className="font-semibold text-slate-800">
                              {t(`entries.type.${tx.type}`)}{' '}
                              {tx.invoiceNo && <span className="font-mono text-slate-400">({tx.invoiceNo})</span>}
                            </div>
                            <div className="font-mono text-[11px] text-slate-400">{formatDate(tx.entryDate)}</div>
                          </div>
                          <div className="font-mono font-bold text-slate-900">
                            {formatTaka(tx.type === 'payment_received' ? tx.paidAmount : tx.totalAmount)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Entries & Approval Queue Section */}
      <div className="no-print bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        {/* Toolbar: Status Tabs + Search + Date Range */}
        <div className="p-4 sm:p-5 border-b border-slate-200/80 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <h2 className="text-base font-bold text-slate-900">{t('entries.queueTitle')}</h2>

            {/* Status Filter Tabs with Count Badges */}
            <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1 rounded-xl">
              {(
                [
                  { id: 'all', label: t('entries.status.all'), count: statusCounts.all },
                  { id: 'pending', label: t('entries.status.pending'), count: statusCounts.pending },
                  { id: 'approved', label: t('entries.status.approved'), count: statusCounts.approved },
                  { id: 'rejected', label: t('entries.status.rejected'), count: statusCounts.rejected },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[11px] font-mono ${
                      tab.id === 'pending' && tab.count > 0
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-slate-200/70 text-slate-700'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Search & Date Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-6 relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('entries.searchPlaceholder')}
                className="w-full rounded-xl border border-slate-300 bg-slate-50/50 pl-10 pr-3.5 py-2 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>
            <div className="sm:col-span-3 flex items-center gap-2">
              <Calendar className="h-4 w-4 text-slate-400 shrink-0" />
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                aria-label={t('entries.fromDate')}
                className="w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3 py-2 text-sm focus:bg-white"
              />
            </div>
            <div className="sm:col-span-3 flex items-center gap-2">
              <span className="text-xs text-slate-400">→</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                aria-label={t('entries.toDate')}
                className="w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3 py-2 text-sm focus:bg-white"
              />
            </div>
          </div>
        </div>

        {/* Queue Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50/90 border-b border-slate-200 text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">{t('entries.colDate')}</th>
                <th className="px-4 py-3">{t('entries.colType')}</th>
                <th className="px-4 py-3">{t('entries.colInvoice')}</th>
                <th className="px-4 py-3">{t('entries.colCustomer')}</th>
                <th className="px-4 py-3 text-right">{t('entries.colTotal')}</th>
                <th className="px-4 py-3 text-right">{t('entries.colPaid')}</th>
                <th className="px-4 py-3">{t('entries.colStatus')}</th>
                <th className="px-4 py-3 text-right">{t('entries.colActions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredEntries.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-sm text-slate-500">
                    {t('entries.emptyQueue')}
                  </td>
                </tr>
              ) : (
                filteredEntries.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {formatDate(e.entryDate)}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900 whitespace-nowrap">
                      {t(`entries.type.${e.type}`)}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {e.invoiceNo ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {e.customerName ? (
                        <div>
                          <span className="font-medium">{e.customerName}</span>
                          {e.customerCode && (
                            <span className="ml-1.5 font-mono text-xs text-slate-400">#{e.customerCode}</span>
                          )}
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {formatTaka(e.totalAmount)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-emerald-700 font-medium whitespace-nowrap">
                      {formatTaka(e.paidAmount)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          e.status === 'approved'
                            ? 'bg-emerald-50 text-emerald-700'
                            : e.status === 'rejected'
                              ? 'bg-rose-50 text-rose-700'
                              : e.status === 'cancelled'
                                ? 'bg-slate-100 text-slate-600'
                                : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            e.status === 'approved'
                              ? 'bg-emerald-500'
                              : e.status === 'rejected'
                                ? 'bg-rose-500'
                                : e.status === 'cancelled'
                                  ? 'bg-slate-400'
                                  : 'bg-amber-500'
                          }`}
                        />
                        {t(`entries.status.${e.status}`)}
                      </span>
                      {e.warnings?.length > 0 && (
                        <div className="flex items-center gap-1 text-[11px] text-amber-700 mt-1">
                          <AlertCircle className="h-3 w-3 shrink-0" />
                          <span>{e.warnings.join('; ')}</span>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                      {e.status === 'approved' && e.type === 'sale' && (
                        <button
                          type="button"
                          onClick={() => openInvoice(e.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
                        >
                          <Receipt className="h-3.5 w-3.5 text-emerald-600" />
                          <span>{t('entries.viewInvoice')}</span>
                        </button>
                      )}
                      {e.status === 'pending' && isAdmin && e.postedBy !== user?.id && (
                        <>
                          <button
                            type="button"
                            onClick={() => actOnEntry(e.id, 'approve')}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>{t('entries.approve')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => actOnEntry(e.id, 'reject')}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                            <span>{t('entries.reject')}</span>
                          </button>
                        </>
                      )}
                      {e.status === 'pending' && e.postedBy === user?.id && !isViewOnly && (
                        <button
                          type="button"
                          onClick={() => actOnEntry(e.id, 'cancel')}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          <span>{t('entries.cancel')}</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Quick Add Customer Modal */}
      {showQuickCust && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-fade-in">
            <h3 className="text-lg font-bold text-slate-900 mb-4">{t('entries.quickAddCustomer')}</h3>
            <form onSubmit={handleQuickAddCustomer} className="space-y-4">
              <div>
                <label className={labelCls}>{t('entries.customerName')}</label>
                <input required value={qcName} onChange={(e) => setQcName(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>{t('entries.mobile')}</label>
                <input value={qcMobile} onChange={(e) => setQcMobile(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>{t('entries.salesman')}</label>
                <select value={qcSalesmanId} onChange={(e) => setQcSalesmanId(e.target.value)} className={inputCls}>
                  <option value="">—</option>
                  {salesmen.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowQuickCust(false)} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 cursor-pointer">
                  {t('users.cancel')}
                </button>
                <button type="submit" className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2 text-sm font-semibold cursor-pointer">
                  {t('users.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Add Item Modal */}
      {showQuickItem && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-fade-in">
            <h3 className="text-lg font-bold text-slate-900 mb-4">{t('entries.quickAddItem')}</h3>
            <form onSubmit={handleQuickAddItem} className="space-y-4">
              <div>
                <label className={labelCls}>{t('entries.itemName')}</label>
                <input required value={qiName} onChange={(e) => setQiName(e.target.value)} className={inputCls} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>{t('entries.unit')}</label>
                  <input required value={qiUnit} onChange={(e) => setQiUnit(e.target.value)} className={inputCls} />
                </div>
                {isAdmin && (
                  <div>
                    <label className={labelCls}>{t('entries.standardPrice')}</label>
                    <input type="number" min="0" step="0.01" value={qiPrice} onChange={(e) => setQiPrice(e.target.value)} className={inputCls} />
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowQuickItem(false)} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 cursor-pointer">
                  {t('users.cancel')}
                </button>
                <button type="submit" className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2 text-sm font-semibold cursor-pointer">
                  {t('users.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable A4 Invoice Modal */}
      {invoiceModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 sm:p-8 shadow-2xl border border-slate-200 space-y-5">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <h2 className="text-xl font-extrabold text-slate-900">
                  {lang === 'bn' && invoiceModal.settings?.nameBn
                    ? invoiceModal.settings.nameBn
                    : invoiceModal.settings?.name ?? 'Lotus Powder Coat'}
                </h2>
                {invoiceModal.settings?.address && (
                  <p className="text-xs text-slate-600 mt-0.5">{invoiceModal.settings.address}</p>
                )}
                {invoiceModal.settings?.phones && (
                  <p className="text-xs text-slate-600">{invoiceModal.settings.phones}</p>
                )}
              </div>
              <div className="text-right text-sm">
                <div className="font-mono font-bold text-emerald-700 text-base">{invoiceModal.invoiceNo}</div>
                <div className="font-mono text-xs text-slate-500">{formatDate(invoiceModal.entryDate)}</div>
              </div>
            </div>

            {invoiceModal.customer && (
              <div className="text-sm bg-slate-50 rounded-xl p-3 border border-slate-200/70">
                <span className="text-slate-500">{t('entries.customer')}: </span>
                <strong className="text-slate-900">
                  {invoiceModal.customer.code} — {invoiceModal.customer.name}
                </strong>
                {invoiceModal.customer.mobile1 && (
                  <span className="ml-3 font-mono text-xs text-slate-600">{invoiceModal.customer.mobile1}</span>
                )}
              </div>
            )}

            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">{t('entries.item')}</th>
                  <th className="px-3 py-2">{t('entries.warehouse')}</th>
                  <th className="px-3 py-2 text-right">{t('entries.quantity')}</th>
                  <th className="px-3 py-2 text-right">{t('entries.unitPrice')}</th>
                  <th className="px-3 py-2 text-right">{t('entries.lineTotal')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(invoiceModal.lines ?? []).map((l: any) => (
                  <tr key={l.id}>
                    <td className="px-3 py-2 font-medium">{l.itemName}</td>
                    <td className="px-3 py-2 text-slate-600">{l.warehouseName}</td>
                    <td className="px-3 py-2 text-right font-mono">{l.quantity} {l.unit}</td>
                    <td className="px-3 py-2 text-right font-mono">{formatTaka(l.unitPrice)}</td>
                    <td className="px-3 py-2 text-right font-mono font-semibold">{formatTaka(l.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="flex justify-end border-t border-slate-200 pt-3">
              <div className="w-60 space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-600">{t('entries.grandTotal')}</span>
                  <strong className="font-mono">{formatTaka(invoiceModal.totalAmount)}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">{t('entries.paidAmount')}</span>
                  <strong className="font-mono text-emerald-700">{formatTaka(invoiceModal.paidAmount)}</strong>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-1.5 font-bold">
                  <span>{t('entries.dueAmount')}</span>
                  <span className="font-mono text-rose-600">
                    {formatTaka(Math.max(0, invoiceModal.totalAmount - invoiceModal.paidAmount))}
                  </span>
                </div>
              </div>
            </div>

            <div className="no-print flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setInvoiceModal(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 cursor-pointer"
              >
                {t('entries.close')}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-sm font-semibold cursor-pointer"
              >
                <Printer className="h-4 w-4" />
                <span>{t('entries.printInvoice')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
