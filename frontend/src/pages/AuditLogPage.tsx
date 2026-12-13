import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { apiRequest, ApiError } from '../api/client';
import { formatDateTime } from '../utils/format';

interface AuditRow {
  id: number;
  actorUserId: number | null;
  actorUsername: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  oldValue: string | null;
  newValue: string | null;
  createdAt: string;
}

export function AuditLogPage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const seesAll =
    user?.role === 'admin' || user?.role === 'view_only_admin' || user?.isFullView;

  useEffect(() => {
    apiRequest<{ logs: AuditRow[] }>('/audit')
      .then((res) => setLogs(res.logs))
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Failed to load audit log'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">{t('audit.title')}</h1>
        <p className="text-sm text-slate-600">
          {seesAll ? t('audit.subtitleAll') : t('audit.subtitleOwn')}
        </p>
      </div>

      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        {loading ? (
          <div className="p-6 text-sm text-slate-500">{t('common.loading')}</div>
        ) : logs.length === 0 ? (
          <div className="p-6 text-sm text-slate-500">{t('audit.empty')}</div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">{t('audit.time')}</th>
                <th className="px-4 py-3">{t('audit.actor')}</th>
                <th className="px-4 py-3">{t('audit.action')}</th>
                <th className="px-4 py-3">{t('audit.entity')}</th>
                <th className="px-4 py-3">{t('audit.details')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-2.5 font-mono text-xs text-slate-600 whitespace-nowrap">
                    {formatDateTime(row.createdAt)}
                  </td>
                  <td className="px-4 py-2.5 font-medium text-slate-800">
                    {row.actorUsername ?? 'system'}
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="inline-block rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
                      {row.action}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-600">
                    {row.entityType}
                    {row.entityId ? ` #${row.entityId}` : ''}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs text-slate-500 max-w-xs truncate">
                    {row.newValue ?? row.oldValue ?? '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
