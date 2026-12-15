import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { apiRequest, ApiError } from '../api/client';
import { formatTaka } from '../utils/format';

type Tab = 'items' | 'customers' | 'warehouses' | 'areas' | 'salesmen' | 'modes' | 'settings';

export function MasterDataPage() {
  const { user } = useAuth();
  const { lang } = useLanguage();
  const isAdmin = user?.role === 'admin';
  const canEditItems = isAdmin || user?.isFullView;
  const isViewOnly = user?.role === 'view_only_admin';

  const [tab, setTab] = useState<Tab>('items');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [items, setItems] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [areas, setAreas] = useState<any[]>([]);
  const [salesmen, setSalesmen] = useState<any[]>([]);
  const [modes, setModes] = useState<any[]>([]);
  const [settings, setSettings] = useState<any>({ name: '', nameBn: '', address: '', phones: '', bankDetails: '', bkashDetails: '' });

  // Quick-add forms
  const [itemName, setItemName] = useState('');
  const [itemUnit, setItemUnit] = useState('kg');
  const [itemPrice, setItemPrice] = useState('0');

  const [custName, setCustName] = useState('');
  const [custMobile1, setCustMobile1] = useState('');
  const [custSalesmanId, setCustSalesmanId] = useState('');
  const [custAreaId, setCustAreaId] = useState('');
  const [custCreditLimit, setCustCreditLimit] = useState('');

  const [whName, setWhName] = useState('');
  const [whNameBn, setWhNameBn] = useState('');
  const [areaName, setAreaName] = useState('');
  const [smName, setSmName] = useState('');

  const loadAll = async () => {
    try {
      const [i, c, w, a, s, m, st] = await Promise.all([
        apiRequest<{ items: any[] }>('/master/items'),
        apiRequest<{ customers: any[] }>('/master/customers'),
        apiRequest<{ warehouses: any[] }>('/master/warehouses'),
        apiRequest<{ areas: any[] }>('/master/areas'),
        apiRequest<{ salesmen: any[] }>('/master/salesmen'),
        apiRequest<{ paymentModes: any[] }>('/master/payment-modes'),
        apiRequest<{ settings: any }>('/master/company-settings'),
      ]);
      setItems(i.items);
      setCustomers(c.customers);
      setWarehouses(w.warehouses);
      setAreas(a.areas);
      setSalesmen(s.salesmen);
      setModes(m.paymentModes);
      if (st.settings) setSettings(st.settings);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load master data');
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const addItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/master/items', {
        method: 'POST',
        body: JSON.stringify({
          name: itemName,
          unit: itemUnit,
          standardPrice: isAdmin ? Number(itemPrice) : undefined,
        }),
      });
      setItemName('');
      setItemPrice('0');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed');
    }
  };

  const addCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const res = await apiRequest<{ duplicateWarning: any[] | null }>('/master/customers', {
        method: 'POST',
        body: JSON.stringify({
          name: custName,
          mobile1: custMobile1 || null,
          salesmanId: custSalesmanId ? Number(custSalesmanId) : null,
          areaId: isAdmin && custAreaId ? Number(custAreaId) : null,
          creditLimit: custCreditLimit ? Number(custCreditLimit) : null,
        }),
      });
      if (res.duplicateWarning) {
        setNotice(
          `Warning: similar customer exists (${res.duplicateWarning.map((d) => `${d.code} ${d.name}`).join(', ')})`
        );
      }
      setCustName('');
      setCustMobile1('');
      setCustCreditLimit('');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed');
    }
  };

  const addWarehouse = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/master/warehouses', {
        method: 'POST',
        body: JSON.stringify({ name: whName, nameBn: whNameBn || null }),
      });
      setWhName('');
      setWhNameBn('');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed');
    }
  };

  const toggleWarehouse = async (w: any) => {
    setError('');
    try {
      await apiRequest(`/master/warehouses/${w.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !w.isActive }),
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed');
    }
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiRequest('/master/company-settings', {
        method: 'PUT',
        body: JSON.stringify(settings),
      });
      setNotice(lang === 'bn' ? 'কোম্পানি সেটিংস সংরক্ষিত হয়েছে' : 'Company settings saved');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed');
    }
  };

  const tabs: { id: Tab; label: string; show: boolean }[] = [
    { id: 'items', label: lang === 'bn' ? 'আইটেম' : 'Items', show: true },
    { id: 'customers', label: lang === 'bn' ? 'কাস্টমার' : 'Customers', show: true },
    { id: 'warehouses', label: lang === 'bn' ? 'ওয়্যারহাউস' : 'Warehouses', show: isAdmin || isViewOnly },
    { id: 'areas', label: lang === 'bn' ? 'এরিয়া' : 'Areas', show: isAdmin || isViewOnly },
    { id: 'salesmen', label: lang === 'bn' ? 'সেলসম্যান' : 'Salesmen', show: isAdmin || isViewOnly },
    { id: 'modes', label: lang === 'bn' ? 'পেমেন্ট মোড' : 'Payment Modes', show: isAdmin || isViewOnly },
    { id: 'settings', label: lang === 'bn' ? 'কোম্পানি সেটিংস' : 'Company Settings', show: isAdmin || isViewOnly },
  ];

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-slate-900">
        {lang === 'bn' ? 'মাস্টার ডাটা' : 'Master Data'}
      </h1>

      <div className="flex flex-wrap gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200/80 shadow-xs">
        {tabs.filter((t) => t.show).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer ${
              tab === t.id ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-700">{error}</div>}
      {notice && <div className="rounded-lg bg-amber-50 border border-amber-200 px-4 py-2 text-sm text-amber-800">{notice}</div>}

      {tab === 'items' && (
        <div className="space-y-4">
          {canEditItems && !isViewOnly && (
            <form onSubmit={addItem} className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap gap-3 items-end">
              <div>
                <label className="block text-xs text-slate-600 mb-1">Name</label>
                <input required value={itemName} onChange={(e) => setItemName(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Unit</label>
                <input required value={itemUnit} onChange={(e) => setItemUnit(e.target.value)} className="w-24 rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
              </div>
              {isAdmin && (
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Standard Price</label>
                  <input type="number" min="0" step="0.01" value={itemPrice} onChange={(e) => setItemPrice(e.target.value)} className="w-32 rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
                </div>
              )}
              <button type="submit" className="rounded-lg bg-emerald-600 text-white px-4 py-1.5 text-sm font-medium">Add Item</button>
            </form>
          )}
          <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Code</th>
                  <th className="px-4 py-2.5">Name</th>
                  <th className="px-4 py-2.5">Unit</th>
                  <th className="px-4 py-2.5">Standard Price</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((i) => (
                  <tr key={i.id}>
                    <td className="px-4 py-2 font-mono text-xs">{i.code}</td>
                    <td className="px-4 py-2 font-medium">{i.name}</td>
                    <td className="px-4 py-2">{i.unit}</td>
                    <td className="px-4 py-2 font-mono">{formatTaka(i.standardPrice)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'customers' && (
        <div className="space-y-4">
          {!isViewOnly && (
            <form onSubmit={addCustomer} className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap gap-3 items-end">
              <div>
                <label className="block text-xs text-slate-600 mb-1">Customer Name</label>
                <input required value={custName} onChange={(e) => setCustName(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Mobile 1</label>
                <input value={custMobile1} onChange={(e) => setCustMobile1(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Salesman</label>
                <select value={custSalesmanId} onChange={(e) => setCustSalesmanId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
                  <option value="">—</option>
                  {salesmen.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              {isAdmin && (
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Area</label>
                  <select value={custAreaId} onChange={(e) => setCustAreaId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
                    <option value="">—</option>
                    {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-xs text-slate-600 mb-1">Credit Limit</label>
                <input type="number" min="0" value={custCreditLimit} onChange={(e) => setCustCreditLimit(e.target.value)} className="w-28 rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
              </div>
              <button type="submit" className="rounded-lg bg-emerald-600 text-white px-4 py-1.5 text-sm font-medium">Add Customer</button>
            </form>
          )}
          <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Code</th>
                  <th className="px-4 py-2.5">Name</th>
                  <th className="px-4 py-2.5">Mobile</th>
                  <th className="px-4 py-2.5">Credit Limit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {customers.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-2 font-mono text-xs">{c.code}</td>
                    <td className="px-4 py-2 font-medium">{c.name}</td>
                    <td className="px-4 py-2 text-xs">{c.mobile1 ?? '—'}</td>
                    <td className="px-4 py-2 font-mono">{c.creditLimit != null ? formatTaka(c.creditLimit) : 'No limit'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'warehouses' && (
        <div className="space-y-4">
          {isAdmin && (
            <form onSubmit={addWarehouse} className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap gap-3 items-end">
              <div>
                <label className="block text-xs text-slate-600 mb-1">Warehouse Name</label>
                <input required value={whName} onChange={(e) => setWhName(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Bangla Name</label>
                <input value={whNameBn} onChange={(e) => setWhNameBn(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
              </div>
              <button type="submit" className="rounded-lg bg-emerald-600 text-white px-4 py-1.5 text-sm font-medium">Add Warehouse</button>
            </form>
          )}
          <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Name</th>
                  <th className="px-4 py-2.5">Bangla</th>
                  <th className="px-4 py-2.5">Status</th>
                  {isAdmin && <th className="px-4 py-2.5 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {warehouses.map((w) => (
                  <tr key={w.id}>
                    <td className="px-4 py-2 font-medium">{w.name}</td>
                    <td className="px-4 py-2">{w.nameBn ?? '—'}</td>
                    <td className="px-4 py-2">{w.isActive ? 'Active' : 'Inactive'}</td>
                    {isAdmin && (
                      <td className="px-4 py-2 text-right">
                        <button type="button" onClick={() => toggleWarehouse(w)} className="rounded border border-slate-200 px-2.5 py-1 text-xs">
                          {w.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'areas' && (
        <div className="space-y-4">
          {isAdmin && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiRequest('/master/areas', { method: 'POST', body: JSON.stringify({ name: areaName }) });
                setAreaName('');
                loadAll();
              }}
              className="bg-white rounded-xl border border-slate-200 p-4 flex gap-3 items-end"
            >
              <div>
                <label className="block text-xs text-slate-600 mb-1">Area Name</label>
                <input required value={areaName} onChange={(e) => setAreaName(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
              </div>
              <button type="submit" className="rounded-lg bg-emerald-600 text-white px-4 py-1.5 text-sm font-medium">Add Area</button>
            </form>
          )}
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <ul className="divide-y divide-slate-100 text-sm">
              {areas.map((a) => <li key={a.id} className="py-2">{a.name}</li>)}
            </ul>
          </div>
        </div>
      )}

      {tab === 'salesmen' && (
        <div className="space-y-4">
          {isAdmin && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiRequest('/master/salesmen', { method: 'POST', body: JSON.stringify({ name: smName }) });
                setSmName('');
                loadAll();
              }}
              className="bg-white rounded-xl border border-slate-200 p-4 flex gap-3 items-end"
            >
              <div>
                <label className="block text-xs text-slate-600 mb-1">Salesman Name</label>
                <input required value={smName} onChange={(e) => setSmName(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
              </div>
              <button type="submit" className="rounded-lg bg-emerald-600 text-white px-4 py-1.5 text-sm font-medium">Add Salesman</button>
            </form>
          )}
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <ul className="divide-y divide-slate-100 text-sm">
              {salesmen.map((s) => <li key={s.id} className="py-2">{s.name}</li>)}
            </ul>
          </div>
        </div>
      )}

      {tab === 'modes' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Name</th>
                <th className="px-4 py-2.5">Opening Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {modes.map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-2 font-medium">{lang === 'bn' && m.nameBn ? m.nameBn : m.name}</td>
                  <td className="px-4 py-2 font-mono">{formatTaka(m.openingBalance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'settings' && (
        <form onSubmit={saveSettings} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 max-w-xl">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Company Name (EN)</label>
            <input disabled={!isAdmin} value={settings.name ?? ''} onChange={(e) => setSettings({ ...settings, name: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Company Name (BN)</label>
            <input disabled={!isAdmin} value={settings.nameBn ?? ''} onChange={(e) => setSettings({ ...settings, nameBn: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
            <input disabled={!isAdmin} value={settings.address ?? ''} onChange={(e) => setSettings({ ...settings, address: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Phones</label>
            <input disabled={!isAdmin} value={settings.phones ?? ''} onChange={(e) => setSettings({ ...settings, phones: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Bank & bKash Details</label>
            <input disabled={!isAdmin} value={settings.bankDetails ?? ''} onChange={(e) => setSettings({ ...settings, bankDetails: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          {isAdmin && (
            <button type="submit" className="rounded-lg bg-emerald-600 text-white px-4 py-2 text-sm font-medium">
              Save Company Settings
            </button>
          )}
        </form>
      )}
    </div>
  );
}
