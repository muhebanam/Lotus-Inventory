import React, { useEffect, useState } from 'react';
import { FilePlus2, Check, X, Ban, AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { apiRequest, ApiError } from '../api/client';
import { formatDate, formatTaka } from '../utils/format';

export function EntriesPage() {
  const { user } = useAuth();
  const { lang } = useLanguage();
  const isAdmin = user?.role === 'admin';
  const isViewOnly = user?.role === 'view_only_admin';

  const [entries, setEntries] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [items, setItems] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [modes, setModes] = useState<any[]>([]);
  const [panel, setPanel] = useState<any>(null);

  const [type, setType] = useState('sale');
  const [entryDate, setEntryDate] = useState(new Date().toISOString().slice(0, 10));
  const [customerId, setCustomerId] = useState('');
  const [itemId, setItemId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unitPrice, setUnitPrice] = useState('0');
  const [paidAmount, setPaidAmount] = useState('0');
  const [paymentModeId, setPaymentModeId] = useState('');
  const [note, setNote] = useState('');

  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');

  const loadAll = async () => {
    try {
      const [eRes, cRes, iRes, wRes, mRes] = await Promise.all([
        apiRequest<{ entries: any[] }>('/entries'),
        apiRequest<{ customers: any[] }>('/master/customers'),
        apiRequest<{ items: any[] }>('/master/items'),
        apiRequest<{ warehouses: any[] }>('/master/warehouses'),
        apiRequest<{ paymentModes: any[] }>('/master/payment-modes'),
      ]);
      setEntries(eRes.entries);
      setCustomers(cRes.customers);
      setItems(iRes.items);
      setWarehouses(wRes.warehouses);
      setModes(mRes.paymentModes);
      if (wRes.warehouses[0] && !warehouseId) setWarehouseId(String(wRes.warehouses[0].id));
      if (mRes.paymentModes[0] && !paymentModeId) setPaymentModeId(String(mRes.paymentModes[0].id));
    } catch (err) {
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

  const handleItemChange = (newItemId: string) => {
    setItemId(newItemId);
    const numId = Number(newItemId);
    const lastPrice = panel?.lastPrices?.[numId];
    const stdPrice = items.find((i) => i.id === numId)?.standardPrice ?? 0;
    setUnitPrice(String(lastPrice ?? stdPrice));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setWarning('');
    try {
      const payload: any = {
        type,
        entryDate,
        customerId: customerId ? Number(customerId) : null,
        note: note || null,
      };
      if (type === 'sale' || type === 'production' || type === 'stock_adjustment') {
        payload.lines = [
          {
            itemId: Number(itemId),
            warehouseId: Number(warehouseId),
            quantity: Number(quantity),
            unitPrice: Number(unitPrice),
          },
        ];
      }
      if (type === 'sale' || type === 'payment_received') {
        const paid = Number(paidAmount) || 0;
        payload.paidAmount = paid;
        if (paid > 0 && paymentModeId) {
          payload.payments = [{ paymentModeId: Number(paymentModeId), amount: paid }];
        }
      }
      const res = await apiRequest<{ creditLimitExceeded?: boolean }>('/entries', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (res.creditLimitExceeded) {
        setWarning(
          lang === 'bn'
            ? 'সতর্কতা: এই বিক্রয় কাস্টমারের ক্রেডিট লিমিট অতিক্রম করেছে।'
            : 'Warning: this sale exceeds the customer credit limit.'
        );
      }
      setNote('');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to post entry');
    }
  };

  const actOnEntry = async (id: number, action: 'approve' | 'reject' | 'cancel') => {
    setError('');
    try {
      if (action === 'reject') {
        const reason = window.prompt('Rejection reason:') ?? '';
        if (!reason.trim()) return;
        await apiRequest(`/entries/${id}/reject`, {
          method: 'POST',
          body: JSON.stringify({ reason }),
        });
      } else {
        await apiRequest(`/entries/${id}/${action}`, { method: 'POST' });
      }
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Action failed');
    }
  };

  const inputCls =
    'w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3 py-2 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-all';

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="h-10 w-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
          <FilePlus2 className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">
            {lang === 'bn' ? 'এন্ট্রি ও অনুমোদন কিউ' : 'Entries & Approval Queue'}
          </h1>
          <p className="text-xs text-slate-500">
            {lang === 'bn' ? 'প্রতিটি নতুন এন্ট্রি পেন্ডিং হিসেবে জমা হয় এবং অন্য অ্যাডমিন অনুমোদন করেন' : 'Every entry starts Pending and requires another admin to approve'}
          </p>
        </div>
      </div>

      {error && <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700 font-medium">{error}</div>}
      {warning && <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-800 font-medium">{warning}</div>}

      {!isViewOnly && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form onSubmit={handleSubmit} className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Entry Type</label>
                <select value={type} onChange={(e) => setType(e.target.value)} className={inputCls}>
                  <option value="sale">Sale</option>
                  <option value="payment_received">Payment Received</option>
                  <option value="production">Production</option>
                  <option value="stock_adjustment">Stock Adjustment</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Date</label>
                <input type="date" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} className={inputCls} />
              </div>
              {(type === 'sale' || type === 'payment_received') && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Customer</label>
                  <select required value={customerId} onChange={(e) => setCustomerId(e.target.value)} className={inputCls}>
                    <option value="">Select customer...</option>
                    {customers.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}
                  </select>
                </div>
              )}
            </div>

            {(type === 'sale' || type === 'production' || type === 'stock_adjustment') && (
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Item</label>
                  <select required value={itemId} onChange={(e) => handleItemChange(e.target.value)} className={inputCls}>
                    <option value="">Select item...</option>
                    {items.map((i) => <option key={i.id} value={i.id}>{i.code} — {i.name} ({i.unit})</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Warehouse</label>
                  <select required value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} className={inputCls}>
                    {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Quantity</label>
                  <input type="number" step="0.01" required value={quantity} onChange={(e) => setQuantity(e.target.value)} className={inputCls} />
                </div>
                {type === 'sale' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Unit Price</label>
                    <input type="number" step="0.01" required value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} className={inputCls} />
                  </div>
                )}
              </div>
            )}

            {(type === 'sale' || type === 'payment_received') && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Paid Amount</label>
                  <input type="number" min="0" step="0.01" value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)} className={inputCls} />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Payment Mode</label>
                  <select value={paymentModeId} onChange={(e) => setPaymentModeId(e.target.value)} className={inputCls}>
                    {modes.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Note</label>
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional note..." className={inputCls} />
            </div>

            <button
              type="submit"
              className="rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white px-5 py-2.5 text-sm font-semibold shadow-sm cursor-pointer"
            >
              {lang === 'bn' ? 'এন্ট্রি পোস্ট করুন (পেন্ডিং)' : 'Post Entry (Pending)'}
            </button>
          </form>

          {/* Customer History Panel */}
          <div className="bg-slate-900 text-slate-100 rounded-2xl p-5 shadow-md space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-emerald-400">
              {lang === 'bn' ? 'কাস্টমার প্যানেল' : 'Customer Snapshot'}
            </h2>
            {!panel ? (
              <p className="text-xs text-slate-400">
                {lang === 'bn' ? 'বকেয়া ও ৩ মাসের হিস্ট্রি দেখতে কাস্টমার সিলেক্ট করুন।' : 'Select a customer to view live due & 3-month history.'}
              </p>
            ) : !panel.hasAccess ? (
              <div className="text-xs text-slate-300 space-y-1">
                <div className="font-bold text-white text-sm">{panel.customer.code} — {panel.customer.name}</div>
                <div className="text-slate-400">History access not granted.</div>
              </div>
            ) : (
              <div className="space-y-2.5 text-xs">
                <div className="font-bold text-white text-base">{panel.customer.code} — {panel.customer.name}</div>
                <div className="rounded-xl bg-white/8 p-3 flex justify-between items-center">
                  <span className="text-slate-300">Current Due</span>
                  <strong className="font-mono text-base text-amber-300">{formatTaka(panel.currentDue)}</strong>
                </div>
                <div className="flex justify-between pt-1">
                  <span className="text-slate-400">Credit Limit</span>
                  <span className="font-mono text-slate-200">{panel.creditLimit != null ? formatTaka(panel.creditLimit) : 'No limit'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Last 3M Bought</span>
                  <span className="font-mono text-slate-200">{formatTaka(panel.last3Months.boughtAmount)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Last 3M Paid</span>
                  <span className="font-mono text-emerald-300">{formatTaka(panel.last3Months.paidAmount)}</span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Entries / Pending Queue Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50/90 border-b border-slate-200 text-xs font-semibold uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Invoice</th>
              <th className="px-4 py-3 text-right">Total</th>
              <th className="px-4 py-3 text-right">Paid</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {entries.length === 0 ? (
              <tr><td colSpan={7} className="px-4 py-10 text-center text-slate-500">No entries posted yet.</td></tr>
            ) : (
              entries.map((e) => (
                <tr key={e.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-mono text-xs text-slate-600">{formatDate(e.entryDate)}</td>
                  <td className="px-4 py-3 capitalize font-medium text-slate-900">{e.type.replace(/_/g, ' ')}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-600">{e.invoiceNo ?? '—'}</td>
                  <td className="px-4 py-3 text-right font-mono font-semibold">{formatTaka(e.totalAmount)}</td>
                  <td className="px-4 py-3 text-right font-mono text-emerald-700">{formatTaka(e.paidAmount)}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      e.status === 'approved' ? 'bg-emerald-50 text-emerald-700' :
                      e.status === 'rejected' ? 'bg-rose-50 text-rose-700' :
                      e.status === 'cancelled' ? 'bg-slate-100 text-slate-600' :
                      'bg-amber-50 text-amber-700'
                    }`}>
                      {e.status}
                    </span>
                    {e.warnings?.length > 0 && (
                      <div className="flex items-center gap-1 text-[11px] text-amber-700 mt-1">
                        <AlertCircle className="h-3 w-3 shrink-0" />
                        <span>{e.warnings.join('; ')}</span>
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                    {e.status === 'pending' && isAdmin && e.postedBy !== user?.id && (
                      <>
                        <button type="button" onClick={() => actOnEntry(e.id, 'approve')} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 text-xs font-semibold cursor-pointer">
                          <Check className="h-3.5 w-3.5" /> Approve
                        </button>
                        <button type="button" onClick={() => actOnEntry(e.id, 'reject')} className="inline-flex items-center gap-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white px-2.5 py-1 text-xs font-semibold cursor-pointer">
                          <X className="h-3.5 w-3.5" /> Reject
                        </button>
                      </>
                    )}
                    {e.status === 'pending' && e.postedBy === user?.id && !isViewOnly && (
                      <button type="button" onClick={() => actOnEntry(e.id, 'cancel')} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer">
                        <Ban className="h-3.5 w-3.5" /> Cancel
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
  );
}
