import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Globe, Lock, User, ShieldCheck, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { ApiError } from '../api/client';

export function LoginPage() {
  const { login } = useAuth();
  const { lang, toggleLang, t } = useLanguage();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(username, password);
      navigate('/', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to sign in');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-slate-50">
      {/* Left Brand Showcase Panel */}
      <div className="hidden lg:flex lg:col-span-6 xl:col-span-7 relative overflow-hidden bg-slate-950 text-white p-12 flex-col justify-between">
        <div
          className="absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              'radial-gradient(circle at 20% 20%, #10b981 0%, transparent 45%), radial-gradient(circle at 80% 80%, #0d9488 0%, transparent 45%)',
          }}
        />
        <div className="relative z-10 flex items-center gap-3">
          <div className="h-11 w-11 rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 flex items-center justify-center shadow-lg shadow-emerald-950/50">
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="M12 3C9.5 7 8 10.5 8 13.5a4 4 0 0 0 8 0C16 10.5 14.5 7 12 3Z" />
              <path d="M8 14.5C5 13.8 3 11.8 3 9c2.8 0 5 1.2 6 3" />
              <path d="M16 14.5c3-.7 5-2.7 5-5.5-2.8 0-5 1.2-6 3" />
              <path d="M5 19h14" strokeLinecap="round" />
            </svg>
          </div>
          <div>
            <div className="text-lg font-extrabold tracking-tight">{t('app.title')}</div>
            <div className="text-xs text-emerald-400 font-medium">{t('app.subtitle')}</div>
          </div>
        </div>

        <div className="relative z-10 max-w-lg space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/15 border border-emerald-400/30 px-3.5 py-1 text-xs font-semibold text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>{lang === 'bn' ? 'অ্যাপ্রুভাল-ভিত্তিক ইনভেন্টরি ও বকেয়া সিস্টেম' : 'Approval-Driven Inventory & Dues System'}</span>
          </div>
          <h1 className="text-4xl font-extrabold tracking-tight leading-tight">
            {lang === 'bn'
              ? 'নির্ভুল স্টক, বিক্রয় ও কাস্টমার বকেয়া পরিচালনা—একই জায়গায়।'
              : 'Precision stock, sales, and customer dues—under one roof.'}
          </h1>
          <p className="text-slate-300 text-sm leading-relaxed">
            {lang === 'bn'
              ? 'ওয়্যারহাউস-ভিত্তিক স্টক ট্র্যাকিং, ডুয়াল-অ্যাডমিন অনুমোদন, FIFO বকেয়া সমন্বয় এবং বাংলা ও ইংরেজিতে A4 প্রিন্ট ও এক্সেল রিপোর্ট।'
              : 'Multi-warehouse stock control, dual-admin approval workflow, FIFO due allocation, and bilingual A4 print & Excel reporting.'}
          </p>
        </div>

        <div className="relative z-10 text-xs text-slate-400 flex items-center justify-between border-t border-white/10 pt-5">
          <span>© {new Date().getFullYear()} Lotus Powder Coat</span>
          <span>EN / বাংলা • A4 & Excel</span>
        </div>
      </div>

      {/* Right Login Card */}
      <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-center items-center p-6 sm:p-10">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-xl shadow-slate-200/70 border border-slate-200/80 p-7 sm:p-9 animate-fade-in">
          <div className="flex items-center justify-between mb-7">
            <div>
              <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight">
                {lang === 'bn' ? 'স্বাগতম' : 'Welcome back'}
              </h2>
              <p className="text-xs text-slate-500 mt-1">{t('auth.loginTitle')}</p>
            </div>
            <button
              type="button"
              onClick={toggleLang}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-emerald-300 hover:text-emerald-700 transition-colors cursor-pointer"
            >
              <Globe className="h-3.5 w-3.5 text-emerald-600" />
              <span>{lang === 'en' ? 'বাংলা' : 'EN'}</span>
            </button>
          </div>

          {error && (
            <div className="mb-5 rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700 font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t('auth.username')}
              </label>
              <div className="relative">
                <User className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                  required
                  placeholder={lang === 'bn' ? 'ইউজারনেম লিখুন' : 'Enter username'}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/50 pl-10 pr-3.5 py-2.5 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-all"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  {t('auth.password')}
                </label>
                <Link to="/forgot-password" className="text-xs font-medium text-emerald-700 hover:underline">
                  {t('auth.forgotPassword')}
                </Link>
              </div>
              <div className="relative">
                <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/50 pl-10 pr-3.5 py-2.5 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-all"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full mt-2 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 disabled:opacity-60 text-white font-semibold py-2.5 text-sm shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
            >
              <span>{submitting ? t('auth.signingIn') : t('auth.signIn')}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
