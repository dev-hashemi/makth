import { EchoSettings } from '../journal/Echo';
import { features } from '@/config/features';
import React, { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { toast } from 'sonner';
import { Mode, ContentFontSize, AppLanguage, AppCalendar } from '@/types';
import { useAuth } from '@/contexts/AuthContext';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { BrandColophon, PrivacyModal, WaitMark } from '@components/common';
import { ConfirmModal } from '@components/journal';
import { ActiveSessionsCard } from './ActiveSessionsCard';
import { ImportModal } from './ImportModal';
import { exportArchive } from '@/services/portabilityService';
import { formatNumber } from '@utils/localeFormat';
import sampleContentEn from '@/locales/sample-content.en.json';
import sampleContentFa from '@/locales/sample-content.fa.json';

interface SettingsViewProps {
  mode: Mode;
  fontSize: ContentFontSize;
  onModeChange: (m: Mode) => void;
  onFontSizeChange: (s: ContentFontSize) => void;
  onOpenPastConversations?: () => void;
  onOpenFeedback?: () => void;
  onOpenAdmin?: () => void;
}

const MODE_LABELS: { value: Mode; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
];

const LANGUAGE_OPTIONS: { value: AppLanguage; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'fa', label: 'فارسی' },
];

const CALENDAR_OPTIONS: { value: AppCalendar; labelKey: string }[] = [
  { value: 'persian', labelKey: 'Jalali' },
  { value: 'gregory', labelKey: 'Gregorian' },
];

const FONT_SIZES: { value: ContentFontSize; previewPx: number; labelKey: string }[] = [
  { value: 'small', previewPx: 12, labelKey: 'small' },
  { value: 'medium', previewPx: 14, labelKey: 'medium' },
  { value: 'large', previewPx: 16, labelKey: 'large' },
  { value: 'x-large', previewPx: 18, labelKey: 'x-large' },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  mode,
  fontSize,
  onModeChange,
  onFontSizeChange,
  onOpenPastConversations,
  onOpenFeedback,
  onOpenAdmin,
}) => {
  const { t, i18n } = useTranslation();
  const theme = useOptionalTheme();
  const language: AppLanguage = theme?.language ?? (i18n.language === 'fa' ? 'fa' : 'en');
  const calendar: AppCalendar = theme?.calendar ?? 'persian';
  const { logout, user } = useAuth();
  const queryClient = useQueryClient();
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<'markdown' | 'json' | null>(null);
  const [showSaved, setShowSaved] = useState(false);
  const prevSettings = useRef({ mode, fontSize, language, calendar });

  useEffect(() => {
    const current = { mode, fontSize, language, calendar };
    if (JSON.stringify(current) !== JSON.stringify(prevSettings.current)) {
      prevSettings.current = current;
      setShowSaved(true);
      const timer = setTimeout(() => setShowSaved(false), 2000);
      return () => clearTimeout(timer);
    }
  }, [mode, fontSize, language, calendar]);

  const confirmLogout = async () => {
    setShowLogoutModal(false);
    await logout();
  };

  const handleExport = async (format: 'markdown' | 'json') => {
    if (exportingFormat) return;
    setExportingFormat(format);
    try {
      const result = await exportArchive(format);
      if (result.unsyncedRemaining > 0) {
        const key = result.unsyncedRemaining === 1
          ? 'settings.unsyncedWarningSingle'
          : 'settings.unsyncedWarningPlural';
        toast.warning(t(key, { count: formatNumber(result.unsyncedRemaining, language) }));
      } else {
        toast.success(t('settings.downloaded', { filename: result.filename }));
      }
    } catch {
      toast.error(t('Could not export your data. Please try again.'));
    } finally {
      setExportingFormat(null);
    }
  };

  const handleImportCompleted = () => {
    void queryClient.invalidateQueries({ queryKey: ['journals'] });
    void queryClient.invalidateQueries({ queryKey: ['tags'] });
  };

  const handleLanguageChange = (nextLang: AppLanguage) => {
    if (theme) {
      theme.setLanguage(nextLang);
    } else {
      void i18n.changeLanguage(nextLang);
    }
  };

  const handleCalendarChange = (nextCal: AppCalendar) => {
    theme?.setCalendar(nextCal);
  };

  const showWritingSection = Boolean(onOpenPastConversations) || features.noteImport || features.dataExport;
  const sampleQuote = language === 'fa' ? sampleContentFa.quotes.call : sampleContentEn.quotes.call;

  return (
    <>
      <div className="max-w-[640px] w-full mx-auto px-6 md:px-10 py-10 md:py-12">
        <header className="flex items-baseline justify-between gap-4 mb-9">
          <h1 className="text-[24px] leading-[1.2] tracking-[-0.015em] font-semibold text-ink m-0">
            {t('Settings')}
          </h1>
          <span
            role="status"
            aria-live="polite"
            className={`text-[13px] text-brand-text transition-opacity duration-200 ${
              showSaved ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            {t('All changes saved')}
          </span>
        </header>
        {features.echo && <EchoSettings />}

        <section className="border-t border-line py-7">
          <h2 className="text-[16px] font-medium text-ink mb-4 mt-0">{t('Account')}</h2>
          {user?.email && (
            <p className="text-[15px] text-ink mb-2 mt-0 truncate">
              <bdi dir="ltr">{user.email}</bdi>
            </p>
          )}
          {/* Placeholder support email until the final domain is configured */}
          <a
            href="mailto:support@makth.example.com"
            className="w-full flex items-center justify-between min-h-[44px] py-2 text-[15px] text-ink hover:text-brand-text transition-colors"
          >
            <span>{t('Contact support')}</span>
            <ChevronRight className="w-4 h-4 text-muted-ink shrink-0 rtl:rotate-180" aria-hidden="true" />
          </a>
        </section>

        <section className="border-t border-line py-7">
          <h2 className="text-[16px] font-medium text-ink mb-4 mt-0">{t('Appearance')}</h2>

          <div className="flex flex-wrap items-center justify-between gap-3 py-2">
            <span id="appearance-language-label" className="text-[15px] text-ink">
              {t('Language')}
            </span>
            <div
              className="flex flex-wrap gap-1.5"
              role="radiogroup"
              aria-labelledby="appearance-language-label"
            >
              {LANGUAGE_OPTIONS.map(({ value, label }) => {
                const checked = language === value;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={checked}
                    lang={value}
                    onClick={() => handleLanguageChange(value)}
                    className={`min-h-[36px] px-3.5 rounded-full text-[13px] border transition-colors cursor-pointer ${
                      checked
                        ? 'bg-ink text-paper border-ink font-medium'
                        : 'bg-transparent text-muted-ink border-line hover:text-ink'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {language === 'fa' && (
            <div className="flex flex-wrap items-center justify-between gap-3 py-2">
              <span id="appearance-calendar-label" className="text-[15px] text-ink">
                {t('Calendar')}
              </span>
              <div
                className="flex flex-wrap gap-1.5"
                role="radiogroup"
                aria-labelledby="appearance-calendar-label"
              >
                {CALENDAR_OPTIONS.map(({ value, labelKey }) => {
                  const checked = calendar === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      onClick={() => handleCalendarChange(value)}
                      className={`min-h-[36px] px-3.5 rounded-full text-[13px] border transition-colors cursor-pointer ${
                        checked
                          ? 'bg-ink text-paper border-ink font-medium'
                          : 'bg-transparent text-muted-ink border-line hover:text-ink'
                      }`}
                    >
                      {t(labelKey)}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 py-2">
            <span id="appearance-mode-label" className="text-[15px] text-ink">
              {t('Theme')}
            </span>
            <div
              className="flex flex-wrap gap-1.5"
              role="radiogroup"
              aria-labelledby="appearance-mode-label"
            >
              {MODE_LABELS.map(({ value, label }) => {
                const checked = mode === value;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={checked}
                    onClick={() => onModeChange(value)}
                    className={`min-h-[36px] px-3.5 rounded-full text-[13px] border transition-colors cursor-pointer ${
                      checked
                        ? 'bg-ink text-paper border-ink font-medium'
                        : 'bg-transparent text-muted-ink border-line hover:text-ink'
                    }`}
                  >
                    {t(label)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 py-2">
            <span id="font-size-label" className="text-[15px] text-ink">
              {t('Writing size')}
            </span>
            <div
              className="flex flex-wrap gap-1.5"
              role="radiogroup"
              aria-labelledby="font-size-label"
            >
              {FONT_SIZES.map(({ value, previewPx, labelKey }) => {
                const checked = fontSize === value;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={checked}
                    aria-label={`${t('Writing size')}: ${labelKey}`}
                    onClick={() => onFontSizeChange(value)}
                    className={`min-h-[36px] min-w-[40px] px-3 rounded-full border transition-colors cursor-pointer inline-flex items-center justify-center ${
                      checked
                        ? 'bg-ink text-paper border-ink font-medium'
                        : 'bg-transparent text-muted-ink border-line hover:text-ink'
                    }`}
                  >
                    <span style={{ fontSize: `${previewPx}px`, lineHeight: 1 }}>{t('Aa')}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <p className="content-typography mt-3 mb-0 text-ink bidi-plaintext">
            {sampleQuote}
          </p>
        </section>

        {showWritingSection && (
          <section className="border-t border-line py-7">
            <h2 className="text-[16px] font-medium text-ink mb-3 mt-0">{t('Your writing')}</h2>
            {onOpenPastConversations && (
              <button
                type="button"
                onClick={onOpenPastConversations}
                className="w-full flex items-center justify-between min-h-[44px] py-2 bg-transparent border-0 text-[15px] text-ink hover:text-brand-text transition-colors cursor-pointer text-start"
              >
                <span>{t('Past conversations')}</span>
                <ChevronRight className="w-4 h-4 text-muted-ink shrink-0 rtl:rotate-180" aria-hidden="true" />
              </button>
            )}

            {features.noteImport && (
              <button
                type="button"
                onClick={() => setShowImportModal(true)}
                className="w-full flex items-center justify-between min-h-[44px] py-2 bg-transparent border-0 text-[15px] text-ink hover:text-brand-text transition-colors cursor-pointer text-start"
              >
                <span>{t('Import notes')}</span>
                <ChevronRight className="w-4 h-4 text-muted-ink shrink-0 rtl:rotate-180" aria-hidden="true" />
              </button>
            )}

            {features.dataExport && (
              <div className="pt-3 mt-2 border-t border-line/60">
                <div className="flex items-center justify-between gap-3 mb-2">
                  <span className="text-[15px] text-ink">{t('Export your data')}</span>
                  {exportingFormat && <WaitMark size={16} label={t('Preparing export...')} />}
                </div>
                <p className="text-[13px] text-muted-ink mt-0 mb-3 leading-[var(--lh-ui,1.6)]">
                  {t('Download all entries, tags, and conversations in a readable Markdown archive or lossless JSON backup.')}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={exportingFormat !== null}
                    onClick={() => void handleExport('markdown')}
                    className="min-h-[44px] px-4 rounded-control bg-transparent border border-control text-[14px] text-ink hover:bg-panel transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {t('Markdown archive (.zip)')}
                  </button>
                  <button
                    type="button"
                    disabled={exportingFormat !== null}
                    onClick={() => void handleExport('json')}
                    className="min-h-[44px] px-4 rounded-control bg-transparent border border-control text-[14px] text-ink hover:bg-panel transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {t('JSON backup (.json)')}
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        <ActiveSessionsCard />

        <section className="border-t border-line py-7">
          <h2 className="text-[16px] font-medium text-ink mb-4 mt-0">{t('About')}</h2>
          <div className="mb-1.5">
            <BrandColophon />
          </div>
          <p className="text-[13px] text-muted-ink mt-0 mb-4 leading-[var(--lh-ui,1.6)]">
            {t('The two bars are a pause: the second one arrives a beat later.')}
          </p>

          {onOpenFeedback && (
            <button
              type="button"
              onClick={onOpenFeedback}
              className="w-full flex items-center justify-between min-h-[44px] py-2 bg-transparent border-0 text-[15px] text-ink hover:text-brand-text transition-colors cursor-pointer text-start"
            >
              <span>{t('Send feedback')}</span>
              <ChevronRight className="w-4 h-4 text-muted-ink shrink-0 rtl:rotate-180" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowPrivacyModal(true)}
            className="w-full flex items-center justify-between min-h-[44px] py-2 bg-transparent border-0 text-[15px] text-ink hover:text-brand-text transition-colors cursor-pointer text-start"
          >
            <span>{t('Privacy')}</span>
            <ChevronRight className="w-4 h-4 text-muted-ink shrink-0 rtl:rotate-180" aria-hidden="true" />
          </button>

          {user?.role === 'admin' && onOpenAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="w-full flex items-center justify-between min-h-[44px] py-2 bg-transparent border-0 text-[15px] text-ink hover:text-brand-text transition-colors cursor-pointer text-start"
            >
              <span>{t('Admin')}</span>
              <ChevronRight className="w-4 h-4 text-muted-ink shrink-0 rtl:rotate-180" aria-hidden="true" />
            </button>
          )}
        </section>

        <section className="border-t border-line py-7">
          <button
            type="button"
            onClick={() => setShowLogoutModal(true)}
            className="w-full flex items-center justify-between min-h-[44px] py-2 bg-transparent border-0 text-[15px] text-danger hover:underline transition-colors cursor-pointer text-start"
          >
            <span>{t('Logout')}</span>
          </button>
        </section>
      </div>

      <PrivacyModal
        isOpen={showPrivacyModal}
        onClose={() => setShowPrivacyModal(false)}
      />

      <ImportModal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        onImported={handleImportCompleted}
      />

      <ConfirmModal
        isOpen={showLogoutModal}
        title={t('Logout')}
        message={t('Are you sure you want to logout?')}
        confirmLabel={t('Logout')}
        variant="danger"
        onConfirm={confirmLogout}
        onCancel={() => setShowLogoutModal(false)}
      />
    </>
  );
};
