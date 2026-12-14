import { features } from '@/config/features';
import React, { useState, useEffect, useRef, useCallback, Suspense, lazy } from 'react';
import { ChevronLeft } from 'lucide-react';
import { ViewType, JournalEntry, isValidView } from '@/types';
import { useAuth } from './contexts/AuthContext';
import { useJournalEntries } from '@hooks/useJournalEntries';
import { ThemeProvider, useTheme } from './contexts/ThemeContext';
import { ShellProvider, useShell } from './contexts/ShellContext';
import { LandingPage } from '@components/landing';
import { AuthContainer, AuthView } from '@components/auth';
import { AlphaWarningModal, AppShell } from '@components/layout';
import { JournalView, ConfirmModal } from '@components/journal';
import { DiscoveriesView } from '@components/discoveries';
import { PastConversationsView } from '@components/chat';
import { SettingsView } from '@components/settings';
const AdminView = lazy(() => import('@components/admin/AdminView').then(m => ({ default: m.AdminView })));
import { FullSurvey, ShortSurvey } from '@components/feedback';
import { Toaster, toast } from 'sonner';
import { WaitMark } from '@components/common';
import { useRouter } from '@hooks/useRouter';
import { useBackendHealth } from '@hooks/useBackendHealth';
import { useFeedbackTriggers } from '@hooks/useFeedbackTriggers';
import { useBackgroundSync } from '@hooks/useBackgroundSync';

const AppInner: React.FC = () => {
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  useBackendHealth();
  const { mode, fontStyle, fontSize, resolvedMode,
    setMode, setFontSize, syncFromRemote } = useTheme();
  const { runBeforeLeave } = useShell();
  
  const beforeHistoryLeave = useCallback(() => runBeforeLeave('history'), [runBeforeLeave]);
  const router = useRouter(beforeHistoryLeave);
  const { showAuth, activeView, selectedEntryId, selectedChatId, navigate: updateNavigationState } = router;

  const [pendingVerification] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('verify');
  });
  const [authInitialView, setAuthInitialView] = useState<AuthView>('login');

  // Clean verify param from URL on mount so refresh doesn't re-trigger verification
  useEffect(() => {
    if (pendingVerification) {
      const params = new URLSearchParams(window.location.search);
      params.delete('verify');
      params.set('auth', 'true');
      const searchStr = params.toString();
      window.history.replaceState(
        { isApp: true, showAuth: true, index: window.history.state?.index ?? 0 },
        '',
        window.location.pathname + (searchStr ? `?${searchStr}` : '')
      );
    }
  }, [pendingVerification]);

  const [deleteError, setDeleteError] = useState<string | null>(null);
  const { shortSurveyTrigger, setShortSurveyTrigger } = useFeedbackTriggers();
  const sessionEntryCount = useRef(0);
  const isDark = resolvedMode === 'dark';
  const wasAuthenticated = useRef(isAuthenticated);
  const hasEditedEntry = useRef(false);
  const [showAlphaWarning, setShowAlphaWarning] = useState(false);

  // Intercept back button at index 0 to prevent exiting the app
  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      const state = event.state;
      if (!state || !state.isApp || state.index === 0) {
        window.history.forward();
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Sync and reset history states when authentication state changes
  const { setParams } = router;
  useEffect(() => {
    if (authLoading) return;
    if (isAuthenticated && !wasAuthenticated.current) {
      syncFromRemote();
      setShowAlphaWarning(true);
    }
    wasAuthenticated.current = isAuthenticated;

    // Load initial states from URL parameters
    const params = new URLSearchParams(window.location.search);
    const hasAuthParam = params.get('auth') === 'true';
    const viewParam = params.get('view') ?? '';
    const activeViewParam: ViewType =
      isValidView(viewParam) ? viewParam : 'journal';
    const entryParam = params.get('entry');
    const chatParam = params.get('chat');

    const payload = {
      isApp: true,
      showAuth: hasAuthParam,
      activeView: activeViewParam,
      selectedEntryId: entryParam,
      selectedChatId: chatParam,
    };

    const nextParams = new URLSearchParams();
    if (hasAuthParam) nextParams.set('auth', 'true');
    if (activeViewParam !== 'journal') nextParams.set('view', activeViewParam);
    if (activeViewParam === 'journal' && entryParam !== null) nextParams.set('entry', entryParam);
    if (activeViewParam === 'chat' && chatParam !== null) nextParams.set('chat', chatParam);
    
    const searchStr = nextParams.toString();
    const currentURL = searchStr ? `?${searchStr}` : '/';

    window.history.replaceState({ ...payload, index: 0 }, '', currentURL);
    window.history.pushState({ ...payload, index: 1 }, '', currentURL);

    // Sync hook state manually to trigger re-render
    setParams(nextParams);
  }, [isAuthenticated, authLoading, syncFromRemote, setParams]);

  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [tagMode, setTagMode] = useState<'or' | 'and'>('or');
  const [sortBy, setSortBy] = useState<'date-desc' | 'date-asc'>('date-desc');

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearchQuery(searchQuery), 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const { entries, loading, isLoadingMore, hasMore, loadMore, addEntry, updateEntry, deleteEntry, syncUnsyncedEntries } = useJournalEntries({
    tags: selectedTags,
    tagMode,
    search: debouncedSearchQuery,
    sortBy,
  });
  const [unfilteredEntries, setUnfilteredEntries] = useState<JournalEntry[]>([]);

  useEffect(() => {
    if (!debouncedSearchQuery.trim() && selectedTags.length === 0 && !loading) {
      setUnfilteredEntries(prev => {
        if (
          prev.length === entries.length &&
          prev.every((p, i) =>
            p.id === entries[i].id &&
            p.title === entries[i].title &&
            p.content === entries[i].content &&
            p.updated_at === entries[i].updated_at &&
            p.created_at === entries[i].created_at
          )
        ) {
          return prev;
        }
        return entries;
      });
    }
  }, [entries, debouncedSearchQuery, selectedTags.length, loading]);

  useBackgroundSync({
    isAuthenticated,
    syncUnsyncedEntries,
    navigate: router.navigate,
  });



  const handleSaveNewEntry = async (title: string, content: string, tags: string[], created_at?: string, content_json?: any) => {
    hasEditedEntry.current = true;
    sessionEntryCount.current += 1;
    const created = await addEntry({
      date: created_at
        ? new Date(created_at).toLocaleString('en-US', { month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
        : new Date().toLocaleString('en-US', { month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }),
      title,
      tags,
      content,
      content_json,
      created_at,
    });
    return created.id;
  };

  const handleSaveTakeawayEntry = useCallback(
    async (text: string, sourceTitle: string) => {
      const firstLine = text.split('\n')[0].trim().slice(0, 80);
      const takeawayTitle = firstLine || `Follow-up: ${sourceTitle}`;
      await addEntry({
        date: new Date().toLocaleString('en-US', {
          month: 'long',
          day: 'numeric',
          year: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        }),
        title: takeawayTitle,
        tags: [],
        content: text,
      });
      hasEditedEntry.current = true;
      sessionEntryCount.current += 1;
      toast.success('Saved as a new entry');
    },
    [addEntry],
  );

  const handleDeleteEntry = async (id: number | string) => {
    try {
      await deleteEntry(id);
      setUnfilteredEntries(prev => prev.filter(e => e.id !== id));
    } catch (error) {
      console.error('Failed to delete entry:', error);
      setDeleteError('Failed to delete journal entry. Please try again.');
    }
  };

  const handleSelectChat = useCallback((id: string | null, action?: 'push' | 'replace') => {
    updateNavigationState({ selectedChatId: id }, action);
  }, [updateNavigationState]);

  const handleShellNavigate = useCallback(async (view: ViewType) => {
    await runBeforeLeave();
    updateNavigationState({ activeView: view, selectedEntryId: null, selectedChatId: null });
  }, [runBeforeLeave, updateNavigationState]);

  const handleShellWrite = useCallback(async () => {
    await runBeforeLeave();
    updateNavigationState({ activeView: 'journal', selectedEntryId: 'new', selectedChatId: null });
  }, [runBeforeLeave, updateNavigationState]);

  const handleToggleTheme = useCallback(() => {
    setMode(isDark ? 'light' : 'dark');
  }, [isDark, setMode]);

  if (authLoading) {
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        style={{ background: 'var(--paper, #F5F0E6)' }}
      >
        <WaitMark size={24} label="Loading..." />
      </div>
    );
  }

  if (!isAuthenticated) {
    if (!showAuth && !pendingVerification) {
      return (
        <LandingPage
          onStartWriting={() => {
            setAuthInitialView('register');
            updateNavigationState({ showAuth: true });
          }}
          onSignIn={() => {
            setAuthInitialView('login');
            updateNavigationState({ showAuth: true });
          }}
        />
      );
    }
    return (
      <AuthContainer
        onAuthSuccess={() => {}}
        onBack={() => updateNavigationState({ showAuth: false })}
        initialView={authInitialView}
        verificationToken={pendingVerification || undefined}
      />
    );
  }

  const screenKey = features.echo ? activeView : `${activeView}:${activeView === 'journal' && selectedEntryId !== null ? 'entry' : 'list'}`;

  return (
    <>
      <AppShell
        activeView={activeView}
        isEntryOpen={activeView === 'journal' && selectedEntryId !== null}
        isDark={isDark}
        onNavigate={handleShellNavigate}
        onWrite={handleShellWrite}
        onToggleTheme={handleToggleTheme}
      >
        <main
          className={`flex-1 min-h-0 flex flex-col scrollbar-theme ${
            activeView === 'chat' ? 'overflow-hidden' : 'overflow-y-auto'
          }`}
        >
          {activeView !== 'chat' && (
            <div key={screenKey} className="flex-1 min-h-0 flex flex-col makth-fade-in">
              {activeView === 'journal' && loading && entries.length === 0 && !searchQuery && selectedTags.length === 0 ? (
                <div className="flex-1 flex items-center justify-center min-h-[400px]">
                  <WaitMark size={24} label="Loading journals..." />
                </div>
              ) : activeView === 'journal' ? (
                <JournalView
                  entries={entries}
                  cachedEntries={unfilteredEntries}
                  font={fontStyle}
                  fontSize={fontSize}
                  isDark={isDark}
                  isLoadingMore={isLoadingMore}
                  hasMore={hasMore}
                  onLoadMore={loadMore}
                  onUpdateEntry={(...args) => { hasEditedEntry.current = true; sessionEntryCount.current += 1; return updateEntry(...args); }}
                  onDeleteEntry={handleDeleteEntry}
                  onSaveNewEntry={handleSaveNewEntry}
                  onStartChat={() => {}}
                  selectedEntryId={selectedEntryId}
                  selectedChatId={activeView === 'journal' ? selectedChatId : null}
                  onSelectEntry={(id, action) => {
                    // A late create response must not overwrite the destination of browser Back.
                    if (action === 'replace' && new URLSearchParams(window.location.search).get('entry') !== 'new') return;
                    updateNavigationState({ selectedEntryId: id, selectedChatId: null }, action);
                  }}
                  searchQuery={searchQuery}
                  selectedTags={selectedTags}
                  tagMode={tagMode}
                  sortBy={sortBy}
                  onSearchChange={setSearchQuery}
                  onSelectedTagsChange={setSelectedTags}
                  onTagModeChange={setTagMode}
                  onSortByChange={setSortBy}
                />
              ) : null}

              {activeView === 'discoveries' && (
                <DiscoveriesView
                  isDark={isDark}
                  onSaveTakeawayEntry={handleSaveTakeawayEntry}
                  onOpenEntry={(entryId) =>
                    updateNavigationState({ activeView: 'journal', selectedEntryId: entryId, selectedChatId: null })
                  }
                />
              )}

              {activeView === 'settings' && (
                <SettingsView
                  mode={mode}
                  fontSize={fontSize}
                  onModeChange={setMode}
                  onFontSizeChange={setFontSize}
                  onOpenPastConversations={() => {
                    updateNavigationState({ activeView: 'chat', selectedEntryId: null, selectedChatId: null });
                  }}
                  onOpenFeedback={() => updateNavigationState({ activeView: 'feedback', selectedEntryId: null })}
                  onOpenAdmin={() => updateNavigationState({ activeView: 'admin', selectedEntryId: null })}
                />
              )}

              {activeView === 'admin' && (
                <div className="flex-1 flex flex-col">
                  <header className="flex items-center gap-2 px-2 md:px-6 pt-3 min-h-[56px] max-w-4xl mx-auto w-full">
                    <button
                      type="button"
                      onClick={() => updateNavigationState({ activeView: 'settings' })}
                      className="w-[44px] h-[44px] inline-flex items-center justify-center rounded-control text-ink hover:bg-panel transition-colors"
                      aria-label="Back to settings"
                    >
                      <ChevronLeft className="w-5 h-5" strokeWidth={1.75} />
                    </button>
                    <h1 className="text-[20px] font-medium text-ink">Admin</h1>
                  </header>
                  {user?.role === 'admin' ? (
                    <Suspense fallback={
                      <div className="flex items-center justify-center min-h-[400px]">
                        <WaitMark size={24} label="Loading admin panel..." />
                      </div>
                    }>
                      <AdminView />
                    </Suspense>
                  ) : (
                    <div className="flex flex-col items-center justify-center min-h-[400px] gap-4">
                      <p className="text-danger font-bold text-xl">Access Denied</p>
                      <p className="text-muted-ink">Administrator privileges required to view this page.</p>
                    </div>
                  )}
                </div>
              )}

              {activeView === 'feedback' && (
                <div className="flex-1 flex flex-col">
                  <header className="flex items-center gap-2 px-2 md:px-6 pt-3 min-h-[56px] max-w-lg mx-auto w-full">
                    <button
                      type="button"
                      onClick={() => updateNavigationState({ activeView: 'settings' })}
                      className="w-[44px] h-[44px] inline-flex items-center justify-center rounded-control text-ink hover:bg-panel transition-colors"
                      aria-label="Back to settings"
                    >
                      <ChevronLeft className="w-5 h-5" strokeWidth={1.75} />
                    </button>
                  </header>
                  <FullSurvey onClose={() => updateNavigationState({ activeView: 'journal' })} sessionEntryCount={sessionEntryCount.current} />
                </div>
              )}
            </div>
          )}

          <div
            className={
              activeView === 'chat'
                ? 'h-full flex-1 min-h-0 flex flex-col makth-fade-in'
                : 'hidden'
            }
          >
            <PastConversationsView
              isDark={isDark}
              isActive={activeView === 'chat'}
              selectedChatId={activeView === 'chat' ? selectedChatId : null}
              onSelectChat={handleSelectChat}
              onBack={() => updateNavigationState({ activeView: 'settings', selectedChatId: null })}
              onGoToJournal={() => updateNavigationState({ activeView: 'journal', selectedEntryId: null, selectedChatId: null })}
              onOpenEntry={(entryId, chatId) =>
                updateNavigationState({
                  activeView: 'journal',
                  selectedEntryId: entryId,
                  selectedChatId: chatId ?? null,
                })
              }
              onSaveTakeawayEntry={handleSaveTakeawayEntry}
            />
          </div>
        </main>
      </AppShell>

      {shortSurveyTrigger && activeView !== 'feedback' && (
        <ShortSurvey
          trigger={shortSurveyTrigger}
          onClose={() => setShortSurveyTrigger(null)}
          sessionEntryCount={sessionEntryCount.current}
        />
      )}

      <AlphaWarningModal
        isOpen={showAlphaWarning}
        onDismiss={() => setShowAlphaWarning(false)}
      />

      <ConfirmModal
        isOpen={deleteError !== null}
        title="Error"
        message={deleteError || ''}
        confirmLabel="OK"
        onConfirm={() => setDeleteError(null)}
      />
    </>
  );
};

const App: React.FC = () => {
  return (
    <ThemeProvider>
      <ShellProvider>
        <AppInner />
        <Toaster
          position="top-center"
          toastOptions={{
            style: { background: 'var(--panel)', color: 'var(--ink)', border: '1px solid var(--line)' },
          }}
        />
      </ShellProvider>
    </ThemeProvider>
  );
};

export default App;
