import React, { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  ShieldCheck,
  LogOut,
  Menu,
  X,
  Globe,
  Database,
  FilePlus2,
  BarChart3,
  Upload,
  LockKeyhole,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { formatDate } from '../utils/format';

function LotusMark() {
  return (
    <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 text-white font-extrabold flex items-center justify-center shadow-lg shadow-emerald-950/40 ring-1 ring-white/20 shrink-0">
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2">
        <path d="M12 3C9.5 7 8 10.5 8 13.5a4 4 0 0 0 8 0C16 10.5 14.5 7 12 3Z" />
        <path d="M8 14.5C5 13.8 3 11.8 3 9c2.8 0 5 1.2 6 3" />
        <path d="M16 14.5c3-.7 5-2.7 5-5.5-2.8 0-5 1.2-6 3" />
        <path d="M5 19h14" strokeLinecap="round" />
      </svg>
    </div>
  );
}

export function Layout() {
  const { user, logout, sessionExpired, handleRelogin } = useAuth();
  const { lang, toggleLang, t } = useLanguage();
  const [mobileOpen, setMobileOpen] = useState(false);

  const canViewUsers = user?.role === 'admin' || user?.role === 'view_only_admin';

  const roleLabel =
    user?.role === 'admin'
      ? t('role.admin')
      : user?.role === 'view_only_admin'
        ? t('role.view_only_admin')
        : user?.isFullView
          ? t('role.manager_full')
          : t('role.manager');

  const navItems = [
    { to: '/', label: t('nav.dashboard'), icon: LayoutDashboard, show: true },
    { to: '/entries', label: lang === 'bn' ? 'এন্ট্রি ও অনুমোদন' : 'Entries & Queue', icon: FilePlus2, show: true },
    { to: '/master', label: lang === 'bn' ? 'মাস্টার ডাটা' : 'Master Data', icon: Database, show: true },
    { to: '/reports', label: lang === 'bn' ? 'রিপোর্ট ও প্রিন্ট' : 'Reports', icon: BarChart3, show: true },
    { to: '/import', label: lang === 'bn' ? 'এক্সেল ইমপোর্ট' : 'Excel Import', icon: Upload, show: user?.role === 'admin' },
    { to: '/users', label: t('nav.users'), icon: Users, show: canViewUsers },
    { to: '/audit', label: t('nav.audit'), icon: ShieldCheck, show: true },
  ].filter((item) => item.show);

  const initials = (user?.name ?? 'U')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const navLinks = (
    <nav className="flex-1 space-y-1 px-3 py-5 overflow-y-auto">
      <div className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400/80">
        {lang === 'bn' ? 'মেনু' : 'Navigation'}
      </div>
      {navItems.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              `group flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all duration-150 ${
                isActive
                  ? 'bg-gradient-to-r from-emerald-500 to-teal-600 text-white shadow-md shadow-emerald-950/30'
                  : 'text-slate-300 hover:bg-white/8 hover:text-white'
              }`
            }
          >
            <Icon className="h-4 w-4 shrink-0 opacity-90" />
            <span className="truncate">{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      {/* Desktop Dark Architectural Sidebar */}
      <aside className="no-print hidden md:flex md:w-68 md:flex-col bg-slate-950 text-slate-100 border-r border-slate-800/80 shadow-xl">
        <div className="flex items-center gap-3 px-5 py-5 border-b border-slate-800/80">
          <LotusMark />
          <div className="min-w-0">
            <div className="font-bold text-white tracking-tight text-base leading-tight truncate">
              {t('app.title')}
            </div>
            <div className="text-xs text-emerald-400/90 font-medium truncate">
              {t('app.subtitle')}
            </div>
          </div>
        </div>

        {navLinks}

        <div className="p-3.5 m-3 rounded-xl bg-slate-900/90 border border-slate-800 flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-emerald-500/20 text-emerald-300 font-bold text-xs flex items-center justify-center ring-1 ring-emerald-500/30 shrink-0">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-xs text-white truncate">{user?.name}</div>
            <div className="text-[11px] text-slate-400 truncate">{roleLabel}</div>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-50 w-72 max-w-[82vw] bg-slate-950 text-white flex flex-col shadow-2xl">
            <div className="flex items-center justify-between px-4 py-4 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <LotusMark />
                <div className="font-bold text-white">{t('app.title')}</div>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {navLinks}
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="no-print sticky top-0 z-30 bg-white/80 backdrop-blur-md border-b border-slate-200/80 px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="md:hidden p-2 rounded-xl text-slate-700 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden md:flex items-center gap-2 text-xs font-medium text-slate-500">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>{t('app.subtitle')}</span>
              <span className="text-slate-300">•</span>
              <span className="font-mono text-slate-600">{formatDate(new Date())}</span>
            </div>
            <span className="md:hidden font-bold text-slate-900">{t('app.title')}</span>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <button
              type="button"
              onClick={toggleLang}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs hover:border-emerald-300 hover:text-emerald-700 transition-colors cursor-pointer"
            >
              <Globe className="h-3.5 w-3.5 text-emerald-600" />
              <span>{lang === 'en' ? 'বাংলা' : 'English'}</span>
            </button>

            <div className="hidden sm:flex items-center gap-2 rounded-xl bg-slate-100/90 px-3 py-1.5 text-xs text-slate-700">
              <span className="font-semibold text-slate-900">{user?.name}</span>
              <span className="rounded-md bg-white px-1.5 py-0.5 text-[11px] font-medium text-emerald-700 border border-slate-200/80">
                {roleLabel}
              </span>
            </div>

            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 transition-colors cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t('nav.logout')}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto animate-fade-in">
          <Outlet />
        </main>
      </div>

      {/* Session Expired Modal (prevents dead "Authentication required" red banners) */}
      {sessionExpired && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 text-center space-y-4 animate-fade-in">
            <div className="mx-auto h-12 w-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center ring-1 ring-amber-200">
              <LockKeyhole className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                {lang === 'bn' ? 'সেশনের মেয়াদ শেষ হয়েছে' : 'Session Expired'}
              </h2>
              <p className="mt-1 text-sm text-slate-600 leading-relaxed">
                {lang === 'bn'
                  ? 'নিরাপত্তার কারণে আপনার লগইন সেশন শেষ হয়ে গেছে। কাজ চালিয়ে যেতে অনুগ্রহ করে পুনরায় লগইন করুন।'
                  : 'For your security, your session has expired. Please sign in again to continue.'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleRelogin}
              className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2.5 text-sm shadow-sm transition-colors cursor-pointer"
            >
              {lang === 'bn' ? 'পুনরায় লগইন করুন' : 'Re-login'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
