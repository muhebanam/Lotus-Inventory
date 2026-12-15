import React, { useEffect, useState } from 'react';
import { Printer, FileSpreadsheet, BarChart3 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { apiRequest, ApiError } from '../api/client';
import { formatDate, formatTaka } from '../utils/format';
import { exportToExcel } from '../utils/excelExport';

type ReportTab = 'stock' | 'due-list' | 'daily' | 'monthly' | 'performance' | 'commissions' | 'cash-book' | 'stock-priority';

export function ReportsPage() {
  const { user } = useAuth();
  const { lang } = useLanguage();
  const canSeeAll = user?.role === 'admin' || user?.role === 'view_only_admin' || user?.isFullView;

  const [tab, setTab] = useState<ReportTab>('stock');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadReport = async (selected: ReportTab) => {
    setError('');
    setData(null);
    setLoading(true);
    try {
      const res = await apiRequest(`/reports/${selected}`);
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load report');
    } finally {
      setLoading(false);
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
    if (tab === 'performance' && data.bySalesman) exportToExcel('performance-salesman', 'Salesman', data.bySalesman);
    if (tab === 'daily') exportToExcel('daily-report', 'Daily', [data]);
    if (tab === 'monthly' && data.current) exportToExcel('monthly-report', 'Monthly', [{ period: data.yearMonth, ...data.current }, { period: data.previousYearMonth, ...data.previous }]);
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
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
            <BarChart3 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">
              {lang === 'bn' ? 'রিপোর্ট ও প্রিন্ট' : 'Reports & Printing'}
            </h1>
            <p className="text-xs text-slate-500">
              {lang === 'bn' ? 'শুধুমাত্র অনুমোদিত এন্ট্রি থেকে হিসাবকৃত • A4 প্রিন্ট ও এক্সেল এক্সপোর্ট' : 'Calculated from approved entries only • A4 Print & Excel export'}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5 text-slate-600" />
            <span>A4 Print / PDF</span>
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white shadow-xs cursor-pointer"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>Excel (.xlsx)</span>
          </button>
        </div>
      </div>

      <div className="no-print flex flex-wrap gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200/80 shadow-xs">
        {tabs.filter((t) => !t.adminOnly || canSeeAll).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer ${
              tab === t.id
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700 font-medium">
          {error}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 overflow-x-auto">
        {loading ? (
          <div className="py-10 text-center text-sm text-slate-500">
            {lang === 'bn' ? 'রিপোর্ট লোড হচ্ছে...' : 'Loading report...'}
          </div>
        ) : (
          <>
            {tab === 'stock' && data?.stock && (
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50/90 border-b border-slate-200 text-xs font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Item</th>
                    <th className="px-4 py-3">Warehouse</th>
                    <th className="px-4 py-3 text-right">Stock</th>
                    <th className="px-4 py-3 text-right">Min Level</th>
                    <th className="px-4 py-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.stock.length === 0 ? (
                    <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">No items found.</td></tr>
                  ) : (
                    data.stock.map((s: any) => (
                      <tr key={`${s.itemId}-${s.warehouseId}`} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          <span className="font-mono text-xs text-slate-400 mr-2">#{s.itemCode}</span>
                          {s.itemName}
                        </td>
                        <td className="px-4 py-3 text-slate-600">{lang === 'bn' && s.warehouseNameBn ? s.warehouseNameBn : s.warehouseName}</td>
                        <td className={`px-4 py-3 text-right font-mono font-bold ${s.isLowStock ? 'text-rose-600' : 'text-slate-900'}`}>
                          {s.quantity} {s.unit}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-500">{s.minLevel} {s.unit}</td>
                        <td className="px-4 py-3 text-center">
                          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.isLowStock ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'}`}>
                            <span className={`h-1.5 w-1.5 rounded-full ${s.isLowStock ? 'bg-rose-500' : 'bg-emerald-500'}`} />
                            {s.isLowStock ? 'Low Stock' : 'OK'}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {tab === 'due-list' && data?.dueList && (
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50/90 border-b border-slate-200 text-xs font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3 text-right">Total Due</th>
                    <th className="px-4 py-3">Latest Follow-up Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.dueList.length === 0 ? (
                    <tr><td colSpan={3} className="px-4 py-8 text-center text-slate-500">No outstanding dues.</td></tr>
                  ) : (
                    data.dueList.map((d: any) => (
                      <tr key={d.customerId} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          <span className="font-mono text-xs text-slate-400 mr-2">{d.code}</span>
                          {d.name}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-rose-600">{formatTaka(d.due)}</td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          {d.latestNote ? `${d.latestNote.note} (Promise: ${formatDate(d.latestNote.promiseToPayDate)})` : '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {tab === 'daily' && data && (
              <div className="space-y-4">
                <div className="text-sm font-bold text-slate-700">Date: <span className="font-mono">{formatDate(data.date)}</span></div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-4">
                    <div className="text-xs text-slate-500">Sales</div>
                    <div className="mt-1 text-xl font-bold font-mono text-slate-900">{formatTaka(data.sales)}</div>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-4">
                    <div className="text-xs text-slate-500">Returns</div>
                    <div className="mt-1 text-xl font-bold font-mono text-rose-600">{formatTaka(data.returns)}</div>
                  </div>
                  <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/70 p-4">
                    <div className="text-xs text-emerald-700">Net Sales</div>
                    <div className="mt-1 text-xl font-bold font-mono text-emerald-900">{formatTaka(data.netSales)}</div>
                  </div>
                  <div className="rounded-xl bg-sky-50/70 border border-sky-200/70 p-4">
                    <div className="text-xs text-sky-700">Collections</div>
                    <div className="mt-1 text-xl font-bold font-mono text-sky-900">{formatTaka(data.collections)}</div>
                  </div>
                </div>
              </div>
            )}

            {tab === 'monthly' && data?.current && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[
                  { title: `Current (${data.yearMonth})`, s: data.current, accent: 'border-emerald-200 bg-emerald-50/40' },
                  { title: `Previous (${data.previousYearMonth})`, s: data.previous, accent: 'border-slate-200 bg-slate-50/60' },
                ].map((block) => (
                  <div key={block.title} className={`rounded-xl border p-5 space-y-2 ${block.accent}`}>
                    <h3 className="font-bold text-slate-900">{block.title}</h3>
                    <div className="flex justify-between text-sm"><span>Sales:</span><strong className="font-mono">{formatTaka(block.s.sales)}</strong></div>
                    <div className="flex justify-between text-sm"><span>Returns:</span><strong className="font-mono text-rose-600">{formatTaka(block.s.returns)}</strong></div>
                    <div className="flex justify-between text-sm"><span>Net Sales:</span><strong className="font-mono text-emerald-700">{formatTaka(block.s.netSales)}</strong></div>
                    <div className="flex justify-between text-sm"><span>Collections:</span><strong className="font-mono">{formatTaka(block.s.collections)}</strong></div>
                  </div>
                ))}
              </div>
            )}

            {tab === 'performance' && data && (
              <div className="space-y-6">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 mb-2">Salesman Performance</h3>
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Salesman</th>
                        <th className="px-3 py-2 text-right">Net Sales</th>
                        <th className="px-3 py-2 text-right">Target</th>
                        <th className="px-3 py-2 text-right">Achieved</th>
                        <th className="px-3 py-2 text-right">Collected</th>
                        <th className="px-3 py-2 text-right">Outstanding Due</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(data.bySalesman ?? []).map((s: any) => (
                        <tr key={s.salesmanId ?? 'none'}>
                          <td className="px-3 py-2 font-semibold">{s.name}</td>
                          <td className="px-3 py-2 text-right font-mono">{formatTaka(s.netSales)}</td>
                          <td className="px-3 py-2 text-right font-mono">{formatTaka(s.target)}</td>
                          <td className="px-3 py-2 text-right font-mono font-semibold text-emerald-700">{s.targetPct}%</td>
                          <td className="px-3 py-2 text-right font-mono">{formatTaka(s.collected)}</td>
                          <td className="px-3 py-2 text-right font-mono text-rose-600">{formatTaka(s.outstandingDue)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {tab === 'commissions' && data?.commissions && (
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Salesman</th>
                    <th className="px-4 py-3">Basis</th>
                    <th className="px-4 py-3 text-right">Base Amount</th>
                    <th className="px-4 py-3 text-right">Commission</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.commissions.map((c: any) => (
                    <tr key={c.salesmanId}>
                      <td className="px-4 py-3 font-semibold">{c.name}</td>
                      <td className="px-4 py-3 capitalize text-slate-600">{c.basis ?? '—'}</td>
                      <td className="px-4 py-3 text-right font-mono">{formatTaka(c.baseAmount)}</td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-emerald-700">{formatTaka(c.commission)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {tab === 'cash-book' && data?.byMode && (
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Payment Mode</th>
                    <th className="px-4 py-3 text-right">Opening</th>
                    <th className="px-4 py-3 text-right">Money In</th>
                    <th className="px-4 py-3 text-right">Money Out</th>
                    <th className="px-4 py-3 text-right">Closing</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.byMode.map((m: any) => (
                    <tr key={m.modeId}>
                      <td className="px-4 py-3 font-semibold">{m.name}</td>
                      <td className="px-4 py-3 text-right font-mono">{formatTaka(m.openingBalance)}</td>
                      <td className="px-4 py-3 text-right font-mono text-emerald-700">{formatTaka(m.moneyIn)}</td>
                      <td className="px-4 py-3 text-right font-mono text-rose-600">{formatTaka(m.moneyOut)}</td>
                      <td className="px-4 py-3 text-right font-mono font-bold">{formatTaka(m.closingBalance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {tab === 'stock-priority' && data?.stockPriority && (
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Item</th>
                    <th className="px-4 py-3 text-right">Total Stock</th>
                    <th className="px-4 py-3 text-right">Avg Monthly Sales</th>
                    <th className="px-4 py-3 text-right">Priority Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.stockPriority.map((p: any) => (
                    <tr key={p.itemId}>
                      <td className="px-4 py-3 font-semibold">{p.itemCode} — {p.name}</td>
                      <td className="px-4 py-3 text-right font-mono">{p.totalStock} {p.unit}</td>
                      <td className="px-4 py-3 text-right font-mono">{p.avgMonthlySales} {p.unit}</td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-amber-700">{p.priorityScore}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </>
        )}
      </div>
    </div>
  );
}
