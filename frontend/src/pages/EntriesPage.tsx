import React, { useEffect, useState } from 'react';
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

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold text-slate-900">
        {lang === 'bn' ? 'এন্ট্রি ও অনুমোদন' : 'Entries & Approval'}
      </h1>

      {error && <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-700">{error}</div>}
      {warning && <div className="rounded-lg bg-amber-50 border border-amber-200 px-4 py-2 text-sm text-amber-800">{warning}</div>}

      {!isViewOnly && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <form onSubmit={handleSubmit} className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">Entry Type</label>
                <select value={type} onChange={(e) => setType(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                  <option value="sale">Sale</option>
                  <option value="payment_received">Payment Received</option>
                  <option value="production">Production</option>
                  <option value="stock_adjustment">Stock Adjustment</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Date</label>
                <input type="date" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
              {(type === 'sale' || type === 'payment_received') && (
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Customer</label>
                  <select required value={customerId} onChange={(e) => setCustomerId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                    <option value="">Select customer...</option>
                    {customers.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}
                  </select>
                </div>
              )}
            </div>

            {(type === 'sale' || type === 'production' || type === 'stock_adjustment') && (
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Item</label>
                  <select required value={itemId} onChange={(e) => handleItemChange(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                    <option value="">Select item...</option>
                    {items.map((i) => <option key={i.id} value={i.id}>{i.code} — {i.name} ({i.unit})</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Warehouse</label>
                  <select required value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                    {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Quantity</label>
                  <input type="number" step="0.01" required value={quantity} onChange={(e) => setQuantity(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                {type === 'sale' && (
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Unit Price</label>
                    <input type="number" step="0.01" required value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                )}
              </div>
            )}

            {(type === 'sale' || type === 'payment_received') && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Paid Amount</label>
                  <input type="number" min="0" step="0.01" value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Payment Mode</label>
                  <select value={paymentModeId} onChange={(e) => setPaymentModeId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                    {modes.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs text-slate-600 mb-1">Note</label>
              <input value={note} onChange={(e) => setNote(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>

            <button type="submit" className="rounded-lg bg-emerald-600 text-white px-4 py-2 text-sm font-medium">
              Post Entry (Pending)
            </button>
          </form>

          {/* Customer History Panel */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 text-sm space-y-2">
            <h2 className="font-semibold text-slate-900">Customer Panel</h2>
            {!panel ? (
              <p className="text-xs text-slate-500">Select a customer to view details.</p>
            ) : !panel.hasAccess ? (
              <div className="text-xs text-slate-600 space-y-1">
                <div className="font-medium text-slate-800">{panel.customer.code} — {panel.customer.name}</div>
                <div>History access not granted.</div>
              </div>
            ) : (
              <div className="space-y-1.5 text-xs">
                <div className="font-medium text-slate-900">{panel.customer.code} — {panel.customer.name}</div>
                <div className="flex justify-between"><span>Current Due:</span><strong className="font-mono">{formatTaka(panel.currentDue)}</strong></div>
                <div className="flex justify-between"><span>Credit Limit:</span><span className="font-mono">{panel.creditLimit != null ? formatTaka(panel.creditLimit) : 'No limit'}</span></div>
                <div className="flex justify-between"><span>3M Bought:</span><span className="font-mono">{formatTaka(panel.last3Months.boughtAmount)}</span></div>
                <div className="flex justify-between"><span>3M Paid:</span><span className="font-mono">{formatTaka(panel.last3Months.paidAmount)}</span></div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Entries / Pending Queue */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-2.5">Date</th>
              <th className="px-4 py-2.5">Type</th>
              <th className="px-4 py-2.5">Invoice</th>
              <th className="px-4 py-2.5">Total</th>
              <th className="px-4 py-2.5">Paid</th>
              <th className="px-4 py-2.5">Status</th>
              <th className="px-4 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {entries.map((e) => (
              <tr key={e.id}>
                <td className="px-4 py-2 font-mono text-xs">{formatDate(e.entryDate)}</td>
                <td className="px-4 py-2 capitalize">{e.type.replace(/_/g, ' ')}</td>
                <td className="px-4 py-2 font-mono text-xs">{e.invoiceNo ?? '—'}</td>
                <td className="px-4 py-2 font-mono">{formatTaka(e.totalAmount)}</td>
                <td className="px-4 py-2 font-mono">{formatTaka(e.paidAmount)}</td>
                <td className="px-4 py-2">
                  <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${
                    e.status === 'approved' ? 'bg-emerald-50 text-emerald-700' :
                    e.status === 'rejected' ? 'bg-red-50 text-red-700' :
                    e.status === 'cancelled' ? 'bg-slate-100 text-slate-600' :
                    'bg-amber-50 text-amber-700'
                  }`}>
                    {e.status}
                  </span>
                  {e.warnings?.length > 0 && (
                    <div className="text-[11px] text-amber-700 mt-0.5">{e.warnings.join('; ')}</div>
                  )}
                </td>
                <td className="px-4 py-2 text-right space-x-1.5 whitespace-nowrap">
                  {e.status === 'pending' && isAdmin && e.postedBy !== user?.id && (
                    <>
                      <button type="button" onClick={() => actOnEntry(e.id, 'approve')} className="rounded bg-emerald-600 text-white px-2.5 py-1 text-xs">Approve</button>
                      <button type="button" onClick={() => actOnEntry(e.id, 'reject')} className="rounded bg-red-600 text-white px-2.5 py-1 text-xs">Reject</button>
                    </>
                  )}
                  {e.status === 'pending' && e.postedBy === user?.id && !isViewOnly && (
                    <button type="button" onClick={() => actOnEntry(e.id, 'cancel')} className="rounded border border-slate-300 px-2.5 py-1 text-xs">Cancel</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
