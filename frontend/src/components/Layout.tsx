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
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

export function Layout() {
  const { user, logout } = useAuth();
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
    { to: '/entries', label: lang === 'bn' ? 'এন্ট্রি ও অনুমোদন' : 'Entries', icon: FilePlus2, show: true },
    { to: '/master', label: lang === 'bn' ? 'মাস্টার ডাটা' : 'Master Data', icon: Database, show: true },
    { to: '/reports', label: lang === 'bn' ? 'রিপোর্ট' : 'Reports', icon: BarChart3, show: true },
    { to: '/import', label: lang === 'bn' ? 'এক্সেল ইমপোর্ট' : 'Excel Import', icon: Upload, show: user?.role === 'admin' },
    { to: '/users', label: t('nav.users'), icon: Users, show: canViewUsers },
    { to: '/audit', label: t('nav.audit'), icon: ShieldCheck, show: true },
  ].filter((item) => item.show);

  const navLinks = (
    <nav className="flex-1 space-y-1 px-3 py-4">
      {navItems.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100'
              }`
            }
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span>{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden md:flex md:w-64 md:flex-col bg-white border-r border-slate-200">
        <div className="flex items-center gap-3 px-5 py-4 border-b border-slate-200">
          <div className="h-9 w-9 rounded-lg bg-emerald-600 text-white font-bold flex items-center justify-center text-lg">
            L
          </div>
          <div>
            <div className="font-bold text-slate-900 leading-tight">{t('app.title')}</div>
            <div className="text-xs text-slate-500">{t('app.subtitle')}</div>
          </div>
        </div>
        {navLinks}
        <div className="p-4 border-t border-slate-200 text-xs text-slate-500">
          <div className="font-medium text-slate-800 truncate">{user?.name}</div>
          <div className="mt-0.5 inline-block rounded bg-slate-100 px-2 py-0.5 text-slate-700">
            {roleLabel}
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-40 md:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-50 w-64 max-w-[80vw] bg-white flex flex-col shadow-xl">
            <div className="flex items-center justify-between px-4 py-4 border-b border-slate-200">
              <div className="font-bold text-slate-900">{t('app.title')}</div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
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
        <header className="no-print sticky top-0 z-20 bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="md:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="md:hidden font-bold text-slate-900">{t('app.title')}</span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={toggleLang}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Globe className="h-3.5 w-3.5" />
              <span>{lang === 'en' ? 'বাংলা' : 'English'}</span>
            </button>

            <span className="hidden sm:inline-block text-xs text-slate-600">
              {user?.name} ({roleLabel})
            </span>

            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-200"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t('nav.logout')}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
