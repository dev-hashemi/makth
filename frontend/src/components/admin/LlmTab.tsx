import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  Plus,
  Trash2,
  Save,
  ArrowUp,
  ArrowDown,
  Activity,
  AlertTriangle,
  CheckCircle,
  ShieldAlert,
  Globe,
  Key,
  Zap,
  Cpu,
} from 'lucide-react';
import { ConfirmModal } from '@components/journal';
import { useLlmProviders, PRESETS } from '@hooks/useLlmProviders';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { formatNumber, type AppLanguage } from '@utils/localeFormat';

export const LlmTab: React.FC = () => {
  const { t, i18n } = useTranslation();
  const theme = useOptionalTheme();
  const language: AppLanguage = theme?.language ?? (i18n.language === 'fa' ? 'fa' : 'en');

  const {
    providers,
    testResults,
    testing,
    statusMessage,
    showAddForm,
    setShowAddForm,
    newModel,
    setNewModel,
    newApiBase,
    setNewApiBase,
    newApiKey,
    setNewApiKey,
    newRpm,
    setNewRpm,
    removeIndex,
    setRemoveIndex,
    handleRunDiagnostics,
    handleSaveConfig,
    handleAddProvider,
    handleApplyPreset,
    handleRemoveProvider,
    confirmRemoveProvider,
    handleMoveProvider,
    handleToggleActive,
    handleEditField,
  } = useLlmProviders();

  return (
    <>
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-serif font-bold text-primary flex items-center gap-2">
            <Cpu className="w-8 h-8 text-accent animate-pulse" />
            <span>{t('LLM Provider Management')}</span>
          </h1>
          <p className="text-sm text-secondary mt-1">
            {t('Configure, order, and monitor API router deployments.')}
          </p>
        </div>

        <div className="flex gap-2 w-full sm:w-auto">
          <button
            onClick={handleRunDiagnostics}
            disabled={testing || providers.length === 0}
            className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border text-sm font-medium transition-all ${
              testing
                ? 'bg-accent-tint text-accent border-accent-tint'
                : 'bg-surface text-primary border-default hover:border-hover hover:bg-hover'
            }`}
          >
            <Activity className={`w-4 h-4 ${testing ? 'animate-pulse' : ''}`} />
            <span>{testing ? t('Testing...') : t('Test Providers')}</span>
          </button>

          <button
            onClick={() => setShowAddForm(!showAddForm)}
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg btn-primary text-sm font-medium transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>{t('Add Provider')}</span>
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className={`p-4 rounded-lg flex items-start gap-3 border transition-all duration-300 ${
          statusMessage.type === 'success'
            ? 'bg-green-50/50 border-green-200 text-green-800 dark:bg-green-950/20 dark:border-green-900/50 dark:text-green-200'
            : 'bg-red-50/50 border-red-200 text-red-800 dark:bg-red-950/20 dark:border-red-900/50 dark:text-red-200'
        }`}>
          {statusMessage.type === 'success' ? (
            <CheckCircle className="w-5 h-5 text-green-600 dark:text-green-400 shrink-0 mt-0.5" />
          ) : (
            <ShieldAlert className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          )}
          <span className="text-sm font-medium">{statusMessage.text}</span>
        </div>
      )}

      {showAddForm && (
        <div className="card p-6 border-accent bg-accent-tint/5 space-y-4 animate-in fade-in slide-in-from-top-4 duration-300">
          <h2 className="text-lg font-semibold text-primary">{t('New Provider Deployment')}</h2>

          <div className="space-y-1.5">
            <span className="text-xs font-semibold uppercase text-secondary">{t('Presets:')}</span>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((p, idx) => (
                <button
                  key={idx}
                  onClick={() => handleApplyPreset(p)}
                  className="px-3 py-1.5 rounded bg-surface border border-default text-xs font-medium text-secondary hover:border-hover hover:text-primary transition-all"
                >
                  {p.name}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            <div>
              <label className="text-xs font-semibold text-secondary block mb-1">{t('LiteLLM Model ID')}</label>
              <input
                type="text"
                dir="ltr"
                placeholder={t('e.g. openrouter/google/gemini-flash-1.5:free')}
                value={newModel}
                onChange={e => setNewModel(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-default bg-surface text-primary text-sm focus:border-accent"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-secondary block mb-1">{t('API Base (Optional)')}</label>
              <input
                type="text"
                dir="ltr"
                placeholder={t('e.g. https://openrouter.ai/api/v1')}
                value={newApiBase}
                onChange={e => setNewApiBase(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-default bg-surface text-primary text-sm focus:border-accent"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-secondary block mb-1">{t('API Key / Env Var Reference')}</label>
              <input
                type="text"
                dir="ltr"
                placeholder={t('e.g. ${OPENROUTER_API_KEY}')}
                value={newApiKey}
                onChange={e => setNewApiKey(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-default bg-surface text-primary text-sm focus:border-accent"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-secondary block mb-1">{t('RPM Limit (Optional)')}</label>
              <input
                type="number"
                dir="ltr"
                placeholder="20"
                value={newRpm}
                onChange={e => setNewRpm(parseInt(e.target.value) || 0)}
                className="w-full px-3 py-2 rounded-lg border border-default bg-surface text-primary text-sm focus:border-accent"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              onClick={() => setShowAddForm(false)}
              className="px-4 py-2 rounded-lg border border-default hover:bg-hover text-sm font-medium text-secondary"
            >
              {t('Cancel')}
            </button>
            <button
              onClick={handleAddProvider}
              className="px-4 py-2 rounded-lg btn-primary text-sm font-medium"
            >
              {t('Add Deployment')}
            </button>
          </div>
        </div>
      )}

      <div className="space-y-4">
        {providers.length === 0 ? (
          <div className="card p-12 text-center border-dashed">
            <Cpu className="w-12 h-12 mx-auto text-muted mb-4 opacity-40" />
            <p className="text-secondary text-lg">{t('No LLM providers configured yet.')}</p>
            <button
              onClick={() => setShowAddForm(true)}
              className="mt-4 px-4 py-2 btn-primary rounded-lg text-sm font-medium"
            >
              {t('Add Your First Provider')}
            </button>
          </div>
        ) : (
          providers.map((p, idx) => {
            const params = p.litellm_params;
            const testResult = testResults[params.model];

            return (
              <div
                key={`${p.litellm_params.model}-${p.order ?? idx}`}
                className={`card p-5 hover:border-hover transition-all flex flex-col md:flex-row justify-between items-start md:items-center gap-4 group ${
                  p.is_active === false ? 'opacity-50 bg-base/20' : ''
                }`}
              >
                <div className="space-y-2 flex-grow w-full md:w-auto">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-accent-tint text-accent text-xs font-semibold">
                      {t('admin.priority', { n: formatNumber(idx + 1, language) })}
                    </span>

                    <label className="flex items-center gap-1.5 cursor-pointer bg-base px-2 py-0.5 rounded border border-default">
                      <input
                        type="checkbox"
                        checked={p.is_active !== false}
                        onChange={e => handleToggleActive(idx, e.target.checked)}
                        className="w-3.5 h-3.5 rounded text-accent focus:ring-accent accent-accent"
                      />
                      <span className="text-[10px] font-semibold text-secondary uppercase">{t('Active')}</span>
                    </label>

                    <h3 className="font-semibold text-primary truncate max-w-xs md:max-w-md">
                      <bdi dir="ltr">{params.model}</bdi>
                    </h3>

                    {testResult && (
                      <span className={`px-2 py-0.5 rounded text-xs font-medium flex items-center gap-1 ${
                        testResult.status === 'WORKING'
                          ? 'bg-green-50 text-green-700 dark:bg-green-950/20 dark:text-green-400'
                          : 'bg-red-50 text-red-700 dark:bg-red-950/20 dark:text-red-400'
                      }`}>
                        {testResult.status === 'WORKING' ? (
                          <>
                            <CheckCircle className="w-3 h-3" />
                            <span>{t('admin.latencySeconds', { s: testResult.latency.toFixed(2) })}</span>
                          </>
                        ) : (
                          <>
                            <AlertTriangle className="w-3 h-3" />
                            <span>{t('Failed')}</span>
                          </>
                        )}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1.5">
                    <div className="flex items-center gap-1.5 bg-base/50 p-2 rounded border border-default">
                      <Globe className="w-3.5 h-3.5 text-muted shrink-0" />
                      <input
                        type="text"
                        dir="ltr"
                        title={t('API Base URL')}
                        placeholder={t('Default API Base')}
                        value={params.api_base || ''}
                        onChange={e => handleEditField(idx, 'api_base', e.target.value)}
                        className="bg-transparent border-none p-0 text-xs text-primary focus:outline-none w-full"
                      />
                    </div>

                    <div className="flex items-center gap-1.5 bg-base/50 p-2 rounded border border-default">
                      <Key className="w-3.5 h-3.5 text-muted shrink-0" />
                      <input
                        type="text"
                        dir="ltr"
                        title={t('API Key (Obfuscated or Env Reference)')}
                        placeholder={t('No API Key')}
                        value={params.api_key || ''}
                        onChange={e => handleEditField(idx, 'api_key', e.target.value)}
                        className="bg-transparent border-none p-0 text-xs text-primary focus:outline-none w-full"
                      />
                    </div>

                    <div className="flex items-center gap-1.5 bg-base/50 p-2 rounded border border-default">
                      <Zap className="w-3.5 h-3.5 text-muted shrink-0" />
                      <span className="text-[10px] text-muted shrink-0">{t('RPM:')}</span>
                      <input
                        type="number"
                        dir="ltr"
                        title={t('Requests Per Minute')}
                        value={params.rpm || ''}
                        onChange={e => handleEditField(idx, 'rpm', parseInt(e.target.value) || undefined)}
                        className="bg-transparent border-none p-0 text-xs text-primary focus:outline-none w-full"
                      />
                    </div>
                  </div>

                  {testResult && testResult.status === 'FAILED' && (
                    <div className="p-2 rounded bg-red-50/50 dark:bg-red-950/20 border border-red-100 dark:border-red-900/30 text-xs text-red-800 dark:text-red-300 font-mono mt-2 break-all">
                      {testResult.details}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1 border-t md:border-t-0 pt-3 md:pt-0 border-default w-full md:w-auto justify-end">
                  <button
                    onClick={() => handleSaveConfig()}
                    className="p-2 text-muted hover:text-accent hover:bg-accent-tint rounded-lg transition-all"
                    title={t('Save Changes')}
                  >
                    <Save className="w-4 h-4" />
                  </button>

                  <div className="flex border-e border-default pe-1.5 me-1.5">
                    <button
                      onClick={() => handleMoveProvider(idx, 'up')}
                      disabled={idx === 0}
                      className="p-2 text-muted hover:text-primary hover:bg-hover rounded-lg transition-all disabled:opacity-30"
                      title={t('Move Priority Up')}
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>

                    <button
                      onClick={() => handleMoveProvider(idx, 'down')}
                      disabled={idx === providers.length - 1}
                      className="p-2 text-muted hover:text-primary hover:bg-hover rounded-lg transition-all disabled:opacity-30"
                      title={t('Move Priority Down')}
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>
                  </div>

                  <button
                    onClick={() => handleRemoveProvider(idx)}
                    className="p-2 text-muted hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition-all"
                    title={t('Remove Deployment')}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      <ConfirmModal
        isOpen={removeIndex !== null}
        title={t('Remove Provider')}
        message={removeIndex !== null ? t('admin.removeProviderPrompt', { model: providers[removeIndex]?.litellm_params.model ?? '' }) : ''}
        confirmLabel={t('Remove')}
        variant="danger"
        onConfirm={confirmRemoveProvider}
        onCancel={() => setRemoveIndex(null)}
      />
    </>
  );
};
