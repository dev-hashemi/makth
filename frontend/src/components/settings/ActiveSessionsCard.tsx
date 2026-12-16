import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { authService, SessionResponse } from '@/services/authService';
import { ConfirmModal } from '@components/journal';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { formatCompactDate, type AppCalendar, type AppLanguage } from '@utils/localeFormat';

export const ActiveSessionsCard: React.FC = () => {
  const { t, i18n } = useTranslation();
  const theme = useOptionalTheme();
  const language: AppLanguage = theme?.language ?? (i18n.language === 'fa' ? 'fa' : 'en');
  const calendar: AppCalendar = theme?.calendar ?? 'persian';

  const [sessions, setSessions] = useState<SessionResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [revokingFamilyId, setRevokingFamilyId] = useState<string | null>(null);
  const [showRevokeOthersModal, setShowRevokeOthersModal] = useState(false);
  const [revokingOthers, setRevokingOthers] = useState(false);

  const fetchSessions = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await authService.getSessions();
      // Sort sessions so current device is ALWAYS pinned to top
      const sorted = [...res.sessions].sort((a, b) => (b.is_current ? 1 : 0) - (a.is_current ? 1 : 0));
      setSessions(sorted);
    } catch (err: any) {
      setError(err?.message || t('Failed to load active sessions'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    fetchSessions();
  }, [fetchSessions]);

  const handleRevokeSingle = async (familyId: string) => {
    try {
      setRevokingFamilyId(familyId);
      await authService.revokeSession(familyId);
      setSessions((prev) => prev.filter((s) => s.family_id !== familyId));
    } catch (err: any) {
      setError(err?.message || t('Failed to revoke session'));
    } finally {
      setRevokingFamilyId(null);
    }
  };

  const handleConfirmRevokeOthers = async () => {
    try {
      setRevokingOthers(true);
      setShowRevokeOthersModal(false);
      await authService.revokeOtherSessions();
      setSessions((prev) => prev.filter((s) => s.is_current));
    } catch (err: any) {
      setError(err?.message || t('Failed to revoke other sessions'));
    } finally {
      setRevokingOthers(false);
    }
  };

  const hasOtherSessions = sessions.some((s) => !s.is_current);

  return (
    <>
      <section className="border-t border-line py-7">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h2 className="text-[16px] font-medium text-ink m-0">{t('Active Devices & Sessions')}</h2>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={fetchSessions}
              disabled={loading}
              title={t('Refresh session list')}
              className="bg-transparent border-0 p-1 min-h-[36px] text-[13px] text-muted-ink hover:text-ink transition-colors cursor-pointer disabled:opacity-50"
            >
              {loading ? t('Refreshing…') : t('Refresh')}
            </button>

            {hasOtherSessions && (
              <button
                type="button"
                onClick={() => setShowRevokeOthersModal(true)}
                disabled={revokingOthers}
                className="bg-transparent border-0 p-1 min-h-[36px] text-[13px] text-danger hover:underline transition-colors cursor-pointer disabled:opacity-50"
              >
                {t('Log out other devices')}
              </button>
            )}
          </div>
        </div>

        {error && (
          <p role="alert" className="text-[13px] text-danger mb-3">
            {error}
          </p>
        )}

        {loading && sessions.length === 0 ? (
          <p className="text-[13px] text-muted-ink py-2 m-0">
            {t('Loading active sessions...')}
          </p>
        ) : (
          <div className="space-y-3">
            {sessions.map((session) => (
              <div
                key={session.family_id}
                className="flex items-center justify-between gap-4 py-1.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[15px] text-ink truncate">
                      <bdi dir="ltr">{session.device_name}</bdi>
                    </span>
                    {session.is_current && (
                      <span className="text-[13px] text-brand-text font-medium">
                        {t('This Device')}
                      </span>
                    )}
                  </div>
                  <p className="text-[12px] text-muted-ink mt-0.5 mb-0 truncate">
                    {session.ip_address ? (
                      <>
                        <bdi dir="ltr">{session.ip_address}</bdi>
                        {' • '}
                      </>
                    ) : null}
                    {session.is_current
                      ? t('Active Now')
                      : t('sessions.lastActive', {
                          date: formatCompactDate(session.last_used_at, language, calendar, true),
                        })}
                  </p>
                </div>

                {!session.is_current && (
                  <button
                    type="button"
                    onClick={() => handleRevokeSingle(session.family_id)}
                    disabled={revokingFamilyId === session.family_id}
                    title={t('Revoke remote session')}
                    className="bg-transparent border-0 p-1 min-h-[36px] text-[13px] text-muted-ink hover:text-danger transition-colors shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {t('Revoke')}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <ConfirmModal
        isOpen={showRevokeOthersModal}
        title={t('Log out of all other devices')}
        message={t('This will immediately revoke access for all other active browser sessions and devices except this one. Do you want to proceed?')}
        confirmLabel={t('Log out other devices')}
        variant="danger"
        onConfirm={handleConfirmRevokeOthers}
        onCancel={() => setShowRevokeOthersModal(false)}
      />
    </>
  );
};
