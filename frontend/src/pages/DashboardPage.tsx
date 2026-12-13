import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { apiRequest } from '../api/client';

export function DashboardPage() {
  const { user } = useAuth();
  const { lang, t } = useLanguage();
  const [summary, setSummary] = useState<{ pendingCount: number; lowStockItems: any[] }>({
    pendingCount: 0,
    lowStockItems: [],
  });

  const canBackup = user?.role === 'admin' || user?.role === 'view_only_admin';

  useEffect(() => {
    apiRequest<{ pendingCount: number; lowStockItems: any[] }>('/dashboard/summary')
      .then(setSummary)
      .catch(() => {});
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            {t('dashboard.welcome')}, {user?.name}
          </h1>
        </div>
        {canBackup && (
          <a
            href="/api/v1/backup/download"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4" />
            <span>{lang === 'bn' ? 'ব্যাকআপ ডাউনলোড' : 'Download Backup'}</span>
          </a>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="text-xs uppercase text-slate-500 font-semibold">
            {lang === 'bn' ? 'অপেক্ষমাণ এন্ট্রি' : 'Pending Entries'}
          </div>
          <div className="mt-2 text-3xl font-bold text-amber-600">{summary.pendingCount}</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="text-xs uppercase text-slate-500 font-semibold mb-2">
            {lang === 'bn' ? 'লো-স্টক আইটেম' : 'Low-Stock Items'}
          </div>
          {summary.lowStockItems.length === 0 ? (
            <div className="text-sm text-slate-500">
              {lang === 'bn' ? 'কোনো লো-স্টক আইটেম নেই' : 'No low-stock items'}
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {summary.lowStockItems.map((item) => (
                <li key={`${item.itemId}-${item.warehouseId}`} className="py-1.5 flex justify-between">
                  <span>{item.itemName} ({item.warehouseName})</span>
                  <span className="font-mono text-red-600 font-semibold">
                    {item.quantity} {item.unit}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
