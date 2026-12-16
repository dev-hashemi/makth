import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Users,
  Search,
  RefreshCw,
  AlertTriangle,
  ShieldCheck,
  Mail,
  Key,
  Shield,
  BookOpen,
  MessageSquare,
  UserX,
  UserCheck,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/utils/api';
import { useAuth } from '@/contexts/AuthContext';
import { ConfirmModal } from '@components/journal';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { formatCompactDate, formatNumber, type AppCalendar, type AppLanguage } from '@utils/localeFormat';

import type { UserItem, UserListResponse } from '@/types';

export const UsersTab: React.FC = () => {
  const { t, i18n } = useTranslation();
  const theme = useOptionalTheme();
  const language: AppLanguage = theme?.language ?? (i18n.language === 'fa' ? 'fa' : 'en');
  const calendar: AppCalendar = theme?.calendar ?? 'persian';

  const { user: currentUser } = useAuth();
  const [usersData, setUsersData] = useState<UserListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [skip, setSkip] = useState(0);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [userToDelete, setUserToDelete] = useState<UserItem | null>(null);
  const limit = 50;

  const fetchUsers = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const queryParams = new URLSearchParams({
        skip: skip.toString(),
        limit: limit.toString(),
        ...(search.trim() && { search: search.trim() }),
      });
      const data = await api.get<UserListResponse>(`/admin/users?${queryParams}`);
      setUsersData(data);
    } catch (err) {
      console.error('Failed to fetch user directory:', err);
      setError(t('Failed to load user directory from server.'));
    } finally {
      setLoading(false);
    }
  }, [skip, search, t]);

  useEffect(() => {
    const handler = setTimeout(() => {
      void fetchUsers();
    }, 300);
    return () => clearTimeout(handler);
  }, [fetchUsers]);

  const handleToggleStatus = async (targetUser: UserItem) => {
    try {
      setActionLoadingId(targetUser.id);
      const updatedUser = await api.patch<UserItem>(`/admin/users/${targetUser.id}/status`, {
        is_active: !targetUser.is_active,
      });

      setUsersData(prev =>
        prev
          ? {
              ...prev,
              users: prev.users.map(u => (u.id === updatedUser.id ? updatedUser : u)),
            }
          : null
      );
      toast.success(
        t('users.statusUpdated', {
          email: targetUser.email,
          action: t(updatedUser.is_active ? 'reactivated' : 'deactivated'),
        })
      );
    } catch (err: any) {
      console.error('Failed to update user status:', err);
      toast.error(err.message || t('Failed to update user status.'));
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleDeleteUser = async () => {
    if (!userToDelete) return;
    try {
      setActionLoadingId(userToDelete.id);
      await api.delete(`/admin/users/${userToDelete.id}`);
      const deletedEmail = userToDelete.email;
      setUsersData(prev =>
        prev
          ? {
              ...prev,
              total: prev.total - 1,
              users: prev.users.filter(u => u.id !== userToDelete.id),
            }
          : null
      );
      setUserToDelete(null);
      toast.success(t('users.accountDeleted', { email: deletedEmail }));
    } catch (err: any) {
      console.error('Failed to delete user:', err);
      toast.error(err.message || t('Failed to delete user account.'));
    } finally {
      setActionLoadingId(null);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-default pb-4">
        <div>
          <h1 className="text-2xl font-serif font-bold text-primary flex items-center gap-2">
            <Users className="w-6 h-6 text-accent" />
            <span>{t('User Directory & Management')}</span>
          </h1>
          <p className="text-xs text-secondary mt-0.5">
            {t('View registered user accounts, activity statistics, and manage account status.')}
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-muted absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder={t('Search by email...')}
              value={search}
              onChange={e => {
                setSearch(e.target.value);
                setSkip(0);
              }}
              className="w-full ps-9 pe-3 py-1.5 rounded-lg border border-default bg-surface text-primary text-xs focus:outline-none focus:border-accent"
            />
          </div>
        </div>
      </div>

      {loading && !usersData ? (
        <div className="flex items-center justify-center min-h-[400px]">
          <div className="text-center">
            <RefreshCw className="w-8 h-8 animate-spin text-accent mx-auto mb-3" />
            <p className="text-secondary text-sm">{t('Loading users list...')}</p>
          </div>
        </div>
      ) : error || !usersData ? (
        <div className="p-6 rounded-lg bg-red-50/50 dark:bg-red-950/20 border border-red-200 text-red-700 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-5 h-5" />
            <span>{error || t('Failed to load users.')}</span>
          </div>
          <button
            onClick={() => void fetchUsers()}
            className="px-3 py-1.5 bg-surface text-primary border border-default rounded-md text-xs hover:bg-hover"
          >
            {t('Retry')}
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-secondary px-1">
            <span>
              {t('users.showingRange', {
                from: formatNumber(usersData.users.length ? 1 : 0, language),
                to: formatNumber(usersData.users.length, language),
                total: formatNumber(usersData.total, language),
              })}
            </span>
          </div>

          <div className="card overflow-hidden border-default bg-surface">
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="bg-base border-b border-default text-muted uppercase text-[10px] tracking-wider font-semibold">
                  <tr>
                    <th className="p-3 ps-4">{t('User Email')}</th>
                    <th className="p-3">{t('Role')}</th>
                    <th className="p-3">{t('Auth Type')}</th>
                    <th className="p-3">{t('Status')}</th>
                    <th className="p-3">{t('Activity Summary')}</th>
                    <th className="p-3">{t('Signed Up')}</th>
                    <th className="p-3 pe-4 text-end">{t('Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-default/50">
                  {usersData.users.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-muted">
                        {t('users.noMatching', { query: search })}
                      </td>
                    </tr>
                  ) : (
                    usersData.users.map(u => {
                      const isSelf = currentUser?.id === u.id;
                      const isLoadingAction = actionLoadingId === u.id;

                      return (
                        <tr key={u.id} className="hover:bg-hover/50 transition-colors">
                          <td className="p-3 ps-4 font-medium text-primary font-mono flex items-center gap-2">
                            <bdi dir="ltr">{u.email}</bdi>
                            {isSelf && (
                              <span className="px-1.5 py-0.5 text-[9px] font-bold rounded bg-accent/10 text-accent uppercase">
                                {t('You')}
                              </span>
                            )}
                          </td>
                          <td className="p-3">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${
                                u.role === 'admin'
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                                  : 'bg-base text-secondary border border-default'
                              }`}
                            >
                              {u.role === 'admin' && <Shield className="w-3 h-3 text-amber-500" />}
                              <span>{u.role}</span>
                            </span>
                          </td>
                          <td className="p-3">
                            <span className="inline-flex items-center gap-1 text-secondary">
                              {u.auth_provider === 'google' ? (
                                <>
                                  <Mail className="w-3.5 h-3.5 text-sky-500" />
                                  <span>{t('Google OAuth')}</span>
                                </>
                              ) : (
                                <>
                                  <Key className="w-3.5 h-3.5 text-muted" />
                                  <span>{t('Password')}</span>
                                </>
                              )}
                            </span>
                          </td>
                          <td className="p-3">
                            {!u.is_active ? (
                              <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 font-medium">
                                <UserX className="w-3.5 h-3.5" />
                                <span>{t('Deactivated')}</span>
                              </span>
                            ) : u.is_verified ? (
                              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                                <ShieldCheck className="w-3.5 h-3.5" />
                                <span>{t('Active & Verified')}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                <span>{t('Active (Unverified)')}</span>
                              </span>
                            )}
                          </td>
                          <td className="p-3">
                            <div className="flex items-center gap-3 text-secondary font-mono text-[11px]">
                              <span className="flex items-center gap-1" title={t('Journal entries created')}>
                                <BookOpen className="w-3.5 h-3.5 text-accent" />
                                <span>{formatNumber(u.journal_count, language)} {t('entries')}</span>
                              </span>
                              <span className="flex items-center gap-1" title={t('AI chat sessions started')}>
                                <MessageSquare className="w-3.5 h-3.5 text-accent" />
                                <span>{formatNumber(u.chat_count, language)} {t('chats')}</span>
                              </span>
                            </div>
                          </td>
                          <td className="p-3 text-secondary font-mono text-[11px]">
                            {formatCompactDate(u.created_at, language, calendar)}
                          </td>
                          <td className="p-3 pe-4 text-end">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                disabled={isSelf || isLoadingAction}
                                onClick={() => void handleToggleStatus(u)}
                                title={
                                  isSelf
                                    ? t('Cannot deactivate your own admin account')
                                    : u.is_active
                                    ? t('Deactivate account')
                                    : t('Reactivate account')
                                }
                                className={`px-2 py-1 rounded text-[11px] font-semibold flex items-center gap-1 transition-all ${
                                  isSelf
                                    ? 'opacity-30 cursor-not-allowed bg-base text-muted'
                                    : u.is_active
                                    ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400 hover:bg-amber-100'
                                    : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400 hover:bg-emerald-100'
                                }`}
                              >
                                {isLoadingAction ? (
                                  <RefreshCw className="w-3 h-3 animate-spin" />
                                ) : u.is_active ? (
                                  <>
                                    <UserX className="w-3 h-3" />
                                    <span>{t('Deactivate')}</span>
                                  </>
                                ) : (
                                  <>
                                    <UserCheck className="w-3 h-3" />
                                    <span>{t('Reactivate')}</span>
                                  </>
                                )}
                              </button>

                              <button
                                disabled={isSelf || isLoadingAction}
                                onClick={() => setUserToDelete(u)}
                                title={isSelf ? t('Cannot delete your own admin account') : t('Delete user account')}
                                className="p-1 rounded text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-30 transition-all"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {usersData.total > limit && (
            <div className="flex justify-between items-center pt-2">
              <button
                disabled={skip === 0}
                onClick={() => setSkip(Math.max(0, skip - limit))}
                className="px-3 py-1.5 rounded-lg border border-default text-xs text-secondary hover:bg-hover disabled:opacity-30"
              >
                {t('Previous Page')}
              </button>
              <span className="text-xs text-muted">
                {t('users.pageOf', {
                  page: formatNumber(Math.floor(skip / limit) + 1, language),
                  total: formatNumber(Math.ceil(usersData.total / limit), language),
                })}
              </span>
              <button
                disabled={skip + limit >= usersData.total}
                onClick={() => setSkip(skip + limit)}
                className="px-3 py-1.5 rounded-lg border border-default text-xs text-secondary hover:bg-hover disabled:opacity-30"
              >
                {t('Next Page')}
              </button>
            </div>
          )}
        </div>
      )}

      {userToDelete && (
        <ConfirmModal
          isOpen={!!userToDelete}
          onCancel={() => setUserToDelete(null)}
          onConfirm={() => void handleDeleteUser()}
          title={t('Permanently Delete User Account?')}
          message={t('users.confirmDelete', { email: userToDelete.email })}
          confirmLabel={t('Yes, Delete Account')}
          cancelLabel={t('Cancel')}
          variant="danger"
        />
      )}
    </div>
  );
};
