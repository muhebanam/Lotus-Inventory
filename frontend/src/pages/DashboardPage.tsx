import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Download,
  Clock,
  AlertTriangle,
  FilePlus2,
  BarChart3,
  Database,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { apiRequest } from '../api/client';
import { formatDate } from '../utils/format';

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
      {/* Hero Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-slate-900 via-slate-900 to-emerald-950 text-white p-6 sm:p-7 shadow-lg shadow-slate-900/10">
        <div
          className="absolute right-0 top-0 h-full w-1/2 opacity-25 pointer-events-none"
          style={{
            backgroundImage: 'radial-gradient(circle at 80% 30%, #10b981, transparent 60%)',
          }}
        />
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
              {t('app.subtitle')} • {formatDate(new Date())}
            </div>
            <h1 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight">
              {t('dashboard.welcome')}, {user?.name}
            </h1>
            <p className="mt-1 text-sm text-slate-300">
              {lang === 'bn'
                ? 'অপেক্ষমাণ এন্ট্রি ও লো-স্টক আইটেমের তাৎক্ষণিক অবস্থা দেখুন।'
                : 'Monitor pending approvals and low-stock alerts at a glance.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {user?.role !== 'view_only_admin' && (
              <Link
                to="/entries"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold px-4 py-2.5 text-xs shadow-md transition-colors"
              >
                <FilePlus2 className="h-4 w-4" />
                <span>{lang === 'bn' ? 'নতুন এন্ট্রি' : 'New Entry'}</span>
              </Link>
            )}
            {canBackup && (
              <a
                href="/api/v1/backup/download"
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white font-semibold px-4 py-2.5 text-xs backdrop-blur-xs transition-colors"
              >
                <Download className="h-4 w-4 text-emerald-300" />
                <span>{lang === 'bn' ? 'ব্যাকআপ ডাউনলোড' : 'Download Backup'}</span>
              </a>
            )}
          </div>
        </div>
      </div>

      {/* Spec Dashboard Core Cards: Pending Count & Low-Stock Items */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs flex flex-col justify-between hover:shadow-md transition-shadow">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                {lang === 'bn' ? 'অপেক্ষমাণ এন্ট্রি' : 'Pending Approvals'}
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-5xl font-extrabold font-mono tracking-tight text-amber-600">
                  {summary.pendingCount}
                </span>
                <span className="text-xs font-medium text-slate-500">
                  {lang === 'bn' ? 'টি অনুমোদনের অপেক্ষায়' : 'waiting in queue'}
                </span>
              </div>
            </div>
            <div className="h-12 w-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center ring-1 ring-amber-200/70">
              <Clock className="h-6 w-6" />
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between">
            <span className="text-xs text-slate-500">
              {summary.pendingCount === 0
                ? lang === 'bn'
                  ? 'সব এন্ট্রি হালনাগাদ আছে'
                  : 'All entries are up to date'
                : lang === 'bn'
                  ? 'অনুমোদনের জন্য কিউ দেখুন'
                  : 'Review pending queue'}
            </span>
            <Link
              to="/entries"
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800"
            >
              <span>{lang === 'bn' ? 'এন্ট্রি দেখুন' : 'Open Queue'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center ring-1 ring-rose-200/70">
                <AlertTriangle className="h-4.5 w-4.5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  {lang === 'bn' ? 'লো-স্টক আইটেম' : 'Low-Stock Alerts'}
                </h2>
                <p className="text-xs text-slate-500">
                  {lang === 'bn' ? 'মিনিমাম লেভেল বা তার নিচে থাকা স্টক' : 'Items at or below minimum warehouse level'}
                </p>
              </div>
            </div>
            <Link
              to="/reports"
              className="text-xs font-semibold text-emerald-700 hover:underline"
            >
              {lang === 'bn' ? 'স্টক রিপোর্ট' : 'Stock Report'}
            </Link>
          </div>

          {summary.lowStockItems.length === 0 ? (
            <div className="rounded-xl bg-emerald-50/60 border border-emerald-200/60 p-5 flex items-center gap-3 text-emerald-800">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
              <div className="text-sm font-medium">
                {lang === 'bn'
                  ? 'কোনো লো-স্টক আইটেম নেই — সব ওয়্যারহাউসে পর্যাপ্ত স্টক রয়েছে।'
                  : 'No low-stock items — all warehouses are above minimum stock levels.'}
              </div>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto pr-1">
              {summary.lowStockItems.map((item) => (
                <div
                  key={`${item.itemId}-${item.warehouseId}`}
                  className="py-2.5 flex items-center justify-between gap-3 text-sm"
                >
                  <div>
                    <span className="font-semibold text-slate-900">{item.itemName}</span>
                    <span className="ml-2 inline-block rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                      {lang === 'bn' && item.warehouseNameBn ? item.warehouseNameBn : item.warehouseName}
                    </span>
                  </div>
                  <div className="font-mono text-xs font-bold text-rose-600 bg-rose-50 px-2.5 py-1 rounded-lg border border-rose-200/70">
                    {item.quantity} {item.unit}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Quick Access Navigation Tiles */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Link
          to="/entries"
          className="group bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:border-emerald-300 hover:shadow-md transition-all flex items-center gap-4"
        >
          <div className="h-11 w-11 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center group-hover:bg-emerald-600 group-hover:text-white transition-colors">
            <FilePlus2 className="h-5 w-5" />
          </div>
          <div>
            <div className="font-bold text-sm text-slate-900">
              {lang === 'bn' ? 'এন্ট্রি ও অনুমোদন' : 'Entries & Approvals'}
            </div>
            <div className="text-xs text-slate-500">
              {lang === 'bn' ? 'বিক্রয়, পেমেন্ট, প্রোডাকশন' : 'Sales, payments, production'}
            </div>
          </div>
        </Link>

        <Link
          to="/master"
          className="group bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:border-emerald-300 hover:shadow-md transition-all flex items-center gap-4"
        >
          <div className="h-11 w-11 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center group-hover:bg-sky-600 group-hover:text-white transition-colors">
            <Database className="h-5 w-5" />
          </div>
          <div>
            <div className="font-bold text-sm text-slate-900">
              {lang === 'bn' ? 'মাস্টার ডাটা' : 'Master Data'}
            </div>
            <div className="text-xs text-slate-500">
              {lang === 'bn' ? 'আইটেম, কাস্টমার, ওয়্যারহাউস' : 'Items, customers, warehouses'}
            </div>
          </div>
        </Link>

        <Link
          to="/reports"
          className="group bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:border-emerald-300 hover:shadow-md transition-all flex items-center gap-4"
        >
          <div className="h-11 w-11 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center group-hover:bg-amber-600 group-hover:text-white transition-colors">
            <BarChart3 className="h-5 w-5" />
          </div>
          <div>
            <div className="font-bold text-sm text-slate-900">
              {lang === 'bn' ? 'রিপোর্ট ও প্রিন্ট' : 'Reports & Export'}
            </div>
            <div className="text-xs text-slate-500">
              {lang === 'bn' ? 'A4 প্রিন্ট ও এক্সেল ডাউনলোড' : 'A4 print & Excel download'}
            </div>
          </div>
        </Link>
      </div>
    </div>
  );
}
