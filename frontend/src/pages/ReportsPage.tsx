import React, { useEffect, useState } from 'react';
import { Printer, FileSpreadsheet } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { apiRequest, ApiError } from '../api/client';
import { formatTaka } from '../utils/format';
import { exportToExcel } from '../utils/excelExport';

type ReportTab = 'stock' | 'due-list' | 'daily' | 'monthly' | 'performance' | 'commissions' | 'cash-book' | 'stock-priority';

export function ReportsPage() {
  const { user } = useAuth();
  const { lang } = useLanguage();
  const canSeeAll = user?.role === 'admin' || user?.role === 'view_only_admin' || user?.isFullView;

  const [tab, setTab] = useState<ReportTab>('stock');
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');

  const loadReport = async (selected: ReportTab) => {
    setError('');
    setData(null);
    try {
      const res = await apiRequest(`/reports/${selected}`);
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load report');
    }
  };

  useEffect(() => {
    loadReport(tab);
  }, [tab]);

  const handleExport = () => {
    if (!data) return;
    if (tab === 'stock' && data.stock) exportToExcel('stock-report', 'Stock', data.stock);
    if (tab === 'due-list' && data.dueList) exportToExcel('due-list', 'Dues', data.dueList);
    if (tab === 'stock-priority' && data.stockPriority) exportToExcel('stock-priority', 'Priority', data.stockPriority);
    if (tab === 'commissions' && data.commissions) exportToExcel('commissions', 'Commissions', data.commissions);
    if (tab === 'cash-book' && data.byMode) exportToExcel('cash-book', 'CashBook', data.byMode);
  };

  const tabs: { id: ReportTab; label: string; adminOnly?: boolean }[] = [
    { id: 'stock', label: lang === 'bn' ? 'স্টক রিপোর্ট' : 'Stock Report' },
    { id: 'due-list', label: lang === 'bn' ? 'বকেয়া তালিকা' : 'Due List', adminOnly: true },
    { id: 'daily', label: lang === 'bn' ? 'দৈনিক রিপোর্ট' : 'Daily', adminOnly: true },
    { id: 'monthly', label: lang === 'bn' ? 'মাসিক রিপোর্ট' : 'Monthly', adminOnly: true },
    { id: 'performance', label: lang === 'bn' ? 'পারফরম্যান্স' : 'Performance', adminOnly: true },
    { id: 'commissions', label: lang === 'bn' ? 'কমিশন' : 'Commissions', adminOnly: true },
    { id: 'cash-book', label: lang === 'bn' ? 'ক্যাশ বুক' : 'Cash Book', adminOnly: true },
    { id: 'stock-priority', label: lang === 'bn' ? 'স্টক প্রায়োরিটি' : 'Stock Priority', adminOnly: true },
  ];

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-slate-900">
          {lang === 'bn' ? 'রিপোর্ট ও প্রিন্ট' : 'Reports & Printing'}
        </h1>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>A4 Print / PDF</span>
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>Excel</span>
          </button>
        </div>
      </div>

      <div className="no-print flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {tabs.filter((t) => !t.adminOnly || canSeeAll).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
              tab === t.id ? 'bg-emerald-600 text-white' : 'bg-white border border-slate-200 text-slate-700'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-700">{error}</div>}

      <div className="bg-white rounded-xl border border-slate-200 p-4 overflow-x-auto">
        {tab === 'stock' && data?.stock && (
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Item</th>
                <th className="px-3 py-2">Warehouse</th>
                <th className="px-3 py-2">Quantity</th>
                <th className="px-3 py-2">Min Level</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.stock.map((s: any) => (
                <tr key={`${s.itemId}-${s.warehouseId}`}>
                  <td className="px-3 py-2 font-medium">{s.itemCode} — {s.itemName}</td>
                  <td className="px-3 py-2">{s.warehouseName}</td>
                  <td className={`px-3 py-2 font-mono ${s.isLowStock ? 'text-red-600 font-bold' : ''}`}>
                    {s.quantity} {s.unit}
                  </td>
                  <td className="px-3 py-2 font-mono">{s.minLevel} {s.unit}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === 'due-list' && data?.dueList && (
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Customer</th>
                <th className="px-3 py-2">Total Due</th>
                <th className="px-3 py-2">Latest Follow-up Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.dueList.map((d: any) => (
                <tr key={d.customerId}>
                  <td className="px-3 py-2 font-medium">{d.code} — {d.name}</td>
                  <td className="px-3 py-2 font-mono font-semibold">{formatTaka(d.due)}</td>
                  <td className="px-3 py-2 text-xs text-slate-600">
                    {d.latestNote ? `${d.latestNote.note} (Promise: ${d.latestNote.promiseToPayDate ?? '—'})` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {tab !== 'stock' && tab !== 'due-list' && data && (
          <pre className="text-xs font-mono text-slate-700 whitespace-pre-wrap">
            {JSON.stringify(data, null, 2)}
          </pre>
        )}
      </div>
    </div>
  );
}
