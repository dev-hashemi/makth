import { EchoSettings } from '../journal/Echo';
import { features } from '@/config/features';
import React, { useState, useRef, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { toast } from 'sonner';
import { Mode, ContentFontSize } from '@/types';
import { useAuth } from '@/contexts/AuthContext';
import { PrivacyModal, WaitMark } from '@components/common';
import { ConfirmModal } from '@components/journal';
import { ActiveSessionsCard } from './ActiveSessionsCard';
import { ImportModal } from './ImportModal';
import { exportArchive } from '@/services/portabilityService';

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

const FONT_SIZES: { value: ContentFontSize; label: string }[] = [
  { value: 'small', label: 'S' },
  { value: 'medium', label: 'M' },
  { value: 'large', label: 'L' },
  { value: 'x-large', label: 'XL' },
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
  const { logout, user } = useAuth();
  const queryClient = useQueryClient();
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<'markdown' | 'json' | null>(null);
  const [showSaved, setShowSaved] = useState(false);
  const prevSettings = useRef({ mode, fontSize });

  useEffect(() => {
    const current = { mode, fontSize };
    if (JSON.stringify(current) !== JSON.stringify(prevSettings.current)) {
      prevSettings.current = current;
      setShowSaved(true);
      const timer = setTimeout(() => setShowSaved(false), 2000);
      return () => clearTimeout(timer);
    }
  }, [mode, fontSize]);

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
        toast.warning(
          `Downloaded server backup. ${result.unsyncedRemaining} unsynced local ${
            result.unsyncedRemaining === 1 ? 'draft stays' : 'drafts stay'
          } on this device.`
        );
      } else {
        toast.success(`Downloaded ${result.filename}`);
      }
    } catch {
      toast.error('Could not export your data. Please try again.');
    } finally {
      setExportingFormat(null);
    }
  };

  const handleImportCompleted = () => {
    void queryClient.invalidateQueries({ queryKey: ['journals'] });
    void queryClient.invalidateQueries({ queryKey: ['tags'] });
  };

  const showWritingSection = Boolean(onOpenPastConversations) || features.noteImport || features.dataExport;

  return (
    <>
      <div className="max-w-[640px] w-full mx-auto px-6 md:px-10 py-10 md:py-12">
        <header className="flex items-baseline justify-between gap-4 mb-9">
          <h1 className="text-[24px] leading-[1.2] tracking-[-0.015em] font-semibold text-ink m-0">
            Settings
          </h1>
          <span
            role="status"
            aria-live="polite"
            className={`text-[13px] text-brand-text transition-opacity duration-200 ${
              showSaved ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            All changes saved
          </span>
        </header>
        {features.echo && <EchoSettings />}

        <section className="border-t border-line py-7">
          <h2 className="text-[16px] font-medium text-ink mb-4 mt-0">Account</h2>
          {user?.email && (
            <p className="text-[15px] text-ink mb-2 mt-0 truncate">{user.email}</p>
          )}
          <a
            href="mailto:support@innerpages.ir"
            className="w-full flex items-center justify-between min-h-[44px] py-2 text-[15px] text-ink hover:text-brand-text transition-colors"
          >
            <span>Contact support</span>
            <ChevronRight className="w-4 h-4 text-muted-ink shrink-0" aria-hidden="true" />
          </a>
        </section>

        <section className="border-t border-line py-7">
          <h2 className="text-[16px] font-medium text-ink mb-4 mt-0">Appearance</h2>

          <div className="flex flex-wrap items-center justify-between gap-3 py-2">
            <span id="appearance-mode-label" className="text-[15px] text-ink">
              Theme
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
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 py-2">
            <span id="font-size-label" className="text-[15px] text-ink">
              Writing size
            </span>
            <div
              className="flex flex-wrap gap-1.5"
              role="radiogroup"
              aria-labelledby="font-size-label"
            >
              {FONT_SIZES.map(({ value, label }) => {
                const checked = fontSize === value;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={checked}
                    onClick={() => onFontSizeChange(value)}
                    className={`min-h-[36px] min-w-[40px] px-3 rounded-full text-[13px] border transition-colors cursor-pointer ${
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

          <p className="content-typography mt-3 mb-0 text-ink">
            I keep putting off the call.
          </p>
        </section>

        {showWritingSection && (
          <section className="border-t border-line py-7">
            <h2 className="text-[16px] font-medium text-ink mb-3 mt-0">Your writing</h2>
            {onOpenPastConversations && (
              <button
                type="button"
                onClick={onOpenPastConversations}
                className="w-full flex items-center justify-between min-h-[44px] py-2 bg-transparent border-0 text-[15px] text-ink hover:text-brand-text transition-colors cursor-pointer text-start"
              >
                <span>Past conversations</span>
                <ChevronRight className="w-4 h-4 text-muted-ink shrink-0" aria-hidden="true" />
              </button>
            )}

            {features.noteImport && (
              <button
                type="button"
                onClick={() => setShowImportModal(true)}
                className="w-full flex items-center justify-between min-h-[44px] py-2 bg-transparent border-0 text-[15px] text-ink hover:text-brand-text transition-colors cursor-pointer text-start"
              >
                <span>Import notes</span>
                <ChevronRight className="w-4 h-4 text-muted-ink shrink-0" aria-hidden="true" />
              </button>
            )}

            {features.dataExport && (
              <div className="pt-3 mt-2 border-t border-line/60">
                <div className="flex items-center justify-between gap-3 mb-2">
                  <span className="text-[15px] text-ink">Export your data</span>
                  {exportingFormat && <WaitMark size={16} label="Preparing export..." />}
                </div>
                <p className="text-[13px] text-muted-ink mt-0 mb-3 leading-relaxed">
                  Download all entries, tags, and conversations in a readable Markdown archive or lossless JSON backup.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={exportingFormat !== null}
                    onClick={() => void handleExport('markdown')}
                    className="min-h-[44px] px-4 rounded-control bg-transparent border border-control text-[14px] text-ink hover:bg-panel transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Markdown archive (.zip)
                  </button>
                  <button
                    type="button"
                    disabled={exportingFormat !== null}
                    onClick={() => void handleExport('json')}
                    className="min-h-[44px] px-4 rounded-control bg-transparent border border-control text-[14px] text-ink hover:bg-panel transition-colors cursor-pointer disabled:opacity-50"
                  >
                    JSON backup (.json)
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        <ActiveSessionsCard />

        <section className="border-t border-line py-7">
          <h2 className="text-[16px] font-medium text-ink mb-4 mt-0">About</h2>
          <div className="text-[13px] text-muted-ink mb-1.5">
            <strong className="font-semibold text-ink">makth</strong> (<span lang="fa">مکث</span>): Persian for <em>pause</em>.
          </div>
          <p className="text-[13px] text-muted-ink mt-0 mb-4">
            The two bars are a pause: the second one arrives a beat later.
          </p>

          {onOpenFeedback && (
            <button
              type="button"
              onClick={onOpenFeedback}
              className="w-full flex items-center justify-between min-h-[44px] py-2 bg-transparent border-0 text-[15px] text-ink hover:text-brand-text transition-colors cursor-pointer text-start"
            >
              <span>Send feedback</span>
              <ChevronRight className="w-4 h-4 text-muted-ink shrink-0" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowPrivacyModal(true)}
            className="w-full flex items-center justify-between min-h-[44px] py-2 bg-transparent border-0 text-[15px] text-ink hover:text-brand-text transition-colors cursor-pointer text-start"
          >
            <span>Privacy</span>
            <ChevronRight className="w-4 h-4 text-muted-ink shrink-0" aria-hidden="true" />
          </button>

          {user?.role === 'admin' && onOpenAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="w-full flex items-center justify-between min-h-[44px] py-2 bg-transparent border-0 text-[15px] text-ink hover:text-brand-text transition-colors cursor-pointer text-start"
            >
              <span>Admin</span>
              <ChevronRight className="w-4 h-4 text-muted-ink shrink-0" aria-hidden="true" />
            </button>
          )}
        </section>

        <section className="border-t border-line py-7">
          <button
            type="button"
            onClick={() => setShowLogoutModal(true)}
            className="w-full flex items-center justify-between min-h-[44px] py-2 bg-transparent border-0 text-[15px] text-danger hover:underline transition-colors cursor-pointer text-start"
          >
            <span>Logout</span>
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
        title="Logout"
        message="Are you sure you want to logout?"
        confirmLabel="Logout"
        variant="danger"
        onConfirm={confirmLogout}
        onCancel={() => setShowLogoutModal(false)}
      />
    </>
  );
};
