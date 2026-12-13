import React, { useEffect, useState } from 'react';
import { Plus, KeyRound, SlidersHorizontal, Ban, CheckCircle2 } from 'lucide-react';
import { useAuth, type UserRole } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { apiRequest, ApiError } from '../api/client';

interface UserItem {
  id: number;
  username: string;
  name: string;
  email: string;
  role: UserRole;
  isFullView: boolean;
  isActive: boolean;
  warehouseIds: number[];
  customerIds: number[];
}

interface WarehouseOption {
  id: number;
  name: string;
  nameBn: string | null;
}

interface CustomerOption {
  id: number;
  code: number;
  name: string;
}

export function UsersPage() {
  const { user: currentUser } = useAuth();
  const { lang, t } = useLanguage();
  const isAdmin = currentUser?.role === 'admin';
  const isViewOnly = currentUser?.role === 'view_only_admin';

  const [users, setUsers] = useState<UserItem[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Create modal state
  const [showCreate, setShowCreate] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('manager');
  const [newFullView, setNewFullView] = useState(false);

  // Permissions modal state
  const [permTarget, setPermTarget] = useState<UserItem | null>(null);
  const [permFullView, setPermFullView] = useState(false);
  const [permWarehouses, setPermWarehouses] = useState<number[]>([]);
  const [permCustomers, setPermCustomers] = useState<number[]>([]);

  // Reset password modal state
  const [resetTarget, setResetTarget] = useState<UserItem | null>(null);
  const [resetPassword, setResetPassword] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [uRes, optRes] = await Promise.all([
        apiRequest<{ users: UserItem[] }>('/users'),
        apiRequest<{ warehouses: WarehouseOption[]; customers: CustomerOption[] }>(
          '/users/permission-options'
        ),
      ]);
      setUsers(uRes.users);
      setWarehouses(optRes.warehouses);
      setCustomers(optRes.customers);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load users');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  if (!isAdmin && !isViewOnly) {
    return (
      <div className="bg-white rounded-xl border border-red-200 p-6 text-center">
        <h1 className="text-lg font-bold text-red-700">{t('common.accessDenied')}</h1>
        <p className="text-sm text-slate-600 mt-1">{t('common.accessDeniedDesc')}</p>
      </div>
    );
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/users', {
        method: 'POST',
        body: JSON.stringify({
          username: newUsername,
          name: newName,
          email: newEmail,
          password: newPassword,
          role: newRole,
          isFullView: newRole === 'manager' ? newFullView : false,
        }),
      });
      setShowCreate(false);
      setNewUsername('');
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      setNewRole('manager');
      setNewFullView(false);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create user');
    }
  };

  const handleToggleActive = async (target: UserItem) => {
    setError('');
    try {
      await apiRequest(`/users/${target.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !target.isActive }),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Action failed');
    }
  };

  const openPermissions = (target: UserItem) => {
    setPermTarget(target);
    setPermFullView(target.isFullView);
    setPermWarehouses(target.warehouseIds);
    setPermCustomers(target.customerIds);
  };

  const savePermissions = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!permTarget) return;
    setError('');
    try {
      await apiRequest(`/users/${permTarget.id}/permissions`, {
        method: 'PUT',
        body: JSON.stringify({
          isFullView: permFullView,
          warehouseIds: permWarehouses,
          customerIds: permCustomers,
        }),
      });
      setPermTarget(null);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update permissions');
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setError('');
    try {
      await apiRequest(`/users/${resetTarget.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword: resetPassword }),
      });
      setResetTarget(null);
      setResetPassword('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to reset password');
    }
  };

  const toggleId = (list: number[], id: number) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  const roleBadge = (u: UserItem) => {
    if (u.role === 'admin') return t('role.admin');
    if (u.role === 'view_only_admin') return t('role.view_only_admin');
    return u.isFullView ? t('role.manager_full') : t('role.manager');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{t('users.title')}</h1>
          <p className="text-sm text-slate-600">{t('users.subtitle')}</p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-sm font-medium"
          >
            <Plus className="h-4 w-4" />
            <span>{t('users.addUser')}</span>
          </button>
        )}
      </div>

      {isViewOnly && (
        <div className="rounded-lg bg-amber-50 border border-amber-200 px-4 py-2.5 text-sm text-amber-800">
          {t('users.readOnlyBanner')}
        </div>
      )}

      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        {loading ? (
          <div className="p-6 text-sm text-slate-500">{t('common.loading')}</div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">{t('users.name')}</th>
                <th className="px-4 py-3">{t('users.username')}</th>
                <th className="px-4 py-3">{t('users.role')}</th>
                <th className="px-4 py-3">{t('users.status')}</th>
                {isAdmin && <th className="px-4 py-3 text-right">{t('users.actions')}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{u.name}</div>
                    <div className="text-xs text-slate-500">{u.email}</div>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-700">{u.username}</td>
                  <td className="px-4 py-3">
                    <span className="inline-block rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                      {roleBadge(u)}
                    </span>
                    {u.role === 'manager' && !u.isFullView && (
                      <div className="text-xs text-slate-500 mt-0.5">
                        WH: {u.warehouseIds.length} · Cust: {u.customerIds.length}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        u.isActive
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-red-50 text-red-700'
                      }`}
                    >
                      {u.isActive ? t('users.active') : t('users.inactive')}
                    </span>
                  </td>
                  {isAdmin && (
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                      {u.role === 'manager' && (
                        <button
                          type="button"
                          onClick={() => openPermissions(u)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5" />
                          <span>{t('users.permissions')}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setResetTarget(u)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        <span>{t('users.resetPassword')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleActive(u)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        {u.isActive ? (
                          <>
                            <Ban className="h-3.5 w-3.5 text-red-600" />
                            <span>{t('users.disable')}</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                            <span>{t('users.enable')}</span>
                          </>
                        )}
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Create User Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900 mb-4">{t('users.createTitle')}</h2>
            <form onSubmit={handleCreate} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('users.name')}
                </label>
                <input
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t('users.username')}
                  </label>
                  <input
                    required
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t('users.role')}
                  </label>
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as UserRole)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="manager">{t('role.manager')}</option>
                    <option value="admin">{t('role.admin')}</option>
                    <option value="view_only_admin">{t('role.view_only_admin')}</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('users.email')}
                </label>
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('users.initialPassword')}
                </label>
                <input
                  type="password"
                  minLength={8}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              {newRole === 'manager' && (
                <label className="flex items-start gap-2 text-xs text-slate-700 pt-1">
                  <input
                    type="checkbox"
                    checked={newFullView}
                    onChange={(e) => setNewFullView(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>{t('users.fullViewLabel')}</span>
                </label>
              )}
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700"
                >
                  {t('users.cancel')}
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-600 text-white px-4 py-2 text-sm font-medium"
                >
                  {t('users.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manager Permissions Modal */}
      {permTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-lg w-full p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <h2 className="text-lg font-bold text-slate-900 mb-1">
              {t('users.permModalTitle')} — {permTarget.name}
            </h2>
            <form onSubmit={savePermissions} className="space-y-4 mt-4">
              <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 p-3 bg-slate-50 text-sm text-slate-800">
                <input
                  type="checkbox"
                  checked={permFullView}
                  onChange={(e) => setPermFullView(e.target.checked)}
                  className="mt-1"
                />
                <span>{t('users.fullViewLabel')}</span>
              </label>

              <div>
                <h3 className="text-xs font-semibold uppercase text-slate-500 mb-2">
                  {t('users.stockViewWarehouses')}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {warehouses.map((wh) => (
                    <label
                      key={wh.id}
                      className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    >
                      <input
                        type="checkbox"
                        checked={permWarehouses.includes(wh.id)}
                        onChange={() => setPermWarehouses((prev) => toggleId(prev, wh.id))}
                      />
                      <span>{lang === 'bn' && wh.nameBn ? wh.nameBn : wh.name}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase text-slate-500 mb-2">
                  {t('users.customerHistoryAccess')}
                </h3>
                {customers.length === 0 ? (
                  <p className="text-xs text-slate-500">{t('users.noCustomersYet')}</p>
                ) : (
                  <div className="max-h-48 overflow-y-auto space-y-1.5 border border-slate-200 rounded-lg p-2">
                    {customers.map((c) => (
                      <label key={c.id} className="flex items-center gap-2 text-sm px-2 py-1">
                        <input
                          type="checkbox"
                          checked={permCustomers.includes(c.id)}
                          onChange={() => setPermCustomers((prev) => toggleId(prev, c.id))}
                        />
                        <span>
                          {c.code} — {c.name}
                        </span>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPermTarget(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700"
                >
                  {t('users.cancel')}
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-600 text-white px-4 py-2 text-sm font-medium"
                >
                  {t('users.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin Reset Password Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-sm w-full p-6 shadow-xl">
            <h2 className="text-base font-bold text-slate-900 mb-3">
              {t('users.resetPassword')} — {resetTarget.name}
            </h2>
            <form onSubmit={handleResetPassword} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('auth.newPassword')}
                </label>
                <input
                  type="password"
                  minLength={8}
                  required
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700"
                >
                  {t('users.cancel')}
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-600 text-white px-4 py-2 text-sm font-medium"
                >
                  {t('users.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
