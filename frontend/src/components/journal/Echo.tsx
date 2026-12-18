import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '@utils/api';
import { features } from '@/config/features';
import { useChatStream } from '@/hooks/useChatStream';
import { AnchoredChatPanel } from '@components/chat';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { formatDate, formatNumber, type AppCalendar, type AppLanguage } from '@utils/localeFormat';
import type { UserResponse } from '@/types';

type Offer = {
  status: 'ready';
  id: string;
  entry_id: string;
  source: string;
  quote: string;
  observation?: string;
  date: string;
};
type Action = 'write' | 'chat' | 'not_now' | 'not_related';
type Evaluation = { entry_id: string; updated_at: string; snapshot: string };
type SavedEntry = { updated_at: string; content_json: unknown };
type Result = Offer | { status: 'none' | 'pending' | 'disabled' | 'pause' };
const record = (card: Offer, action: Action | 'shown') =>
  api.post('/echoes/' + card.id + '/actions', { action });

export function quotedDraft(card: Offer) {
  return {
    type: 'doc',
    content: [
      {
        type: 'blockquote', attrs: { echoSource: card.source },
        content: card.quote.split('\n').map(text => ({
          type: 'paragraph', content: text ? [{ type: 'text', text }] : [],
        })),
      },
      { type: 'paragraph' },
    ],
  };
}

export function EchoSettings() {
  const { t, i18n } = useTranslation();
  const theme = useOptionalTheme();
  const language: AppLanguage = theme?.language ?? (i18n.language === 'fa' ? 'fa' : 'en');
  const [preferences, setPreferences] = useState<UserResponse['preferences']>();
  const active = preferences?.echo ?? false;
  const explanations = preferences?.echo_explanations ?? true;
  const [busy, setBusy] = useState(false);
  const [indexing, setIndexing] = useState<{ status: string; indexed: number; total: number }>();
  useEffect(() => {
    api.get<UserResponse>('/auth/me')
      .then(user => setPreferences(user.preferences))
      .catch(() => toast.error(t('Could not load Echo settings.')));
  }, [t]);
  useEffect(() => {
    if (!active) {
      setIndexing(undefined);
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const res = await api.get<{ status: string; indexed: number; total: number }>('/echoes/status');
        if (cancelled || !res || typeof res.status !== 'string') return;
        setIndexing(res);
        if (res.status === 'indexing') {
          timer = setTimeout(() => { void poll(); }, 2500);
        }
      } catch { /* Never interrupt settings with a status polling error. */ }
    };
    void poll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [active]);
  const toggle = async (key: 'echo' | 'echo_explanations', value: boolean) => {
    setBusy(true);
    try {
      const user = await api.put<UserResponse>('/auth/me/preferences', { [key]: value });
      setPreferences(user.preferences);
    } catch {
      toast.error(t('Could not update Echo. Please try again.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="border-t border-line py-7">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-medium">{t('Echo')}</h2>
        <button type="button" role="switch" aria-label={t('Echo')} aria-describedby="echo-notice"
          aria-checked={active} disabled={!preferences || busy} onClick={() => toggle('echo', !active)}
          className="min-h-11 text-brand-text disabled:opacity-50">
          {active ? t('Turn off') : t('Turn on')}
        </button>
      </div>
      <p id="echo-notice" className="text-sm leading-[var(--lh-ui,1.65)] text-muted-ink">
        {t('After you write, Echo may show a related passage from your past. Turning it on sends your existing and future entries to our embedding provider. This may be Voyage AI, Perplexity or a provider reached through OpenRouter. Groq or a provider reached through OpenRouter receives selected passages to check the connection. Turning it off stops Echo and deletes its search index and suggestions.')}
      </p>
      {active && indexing?.status === 'indexing' && indexing.total > 0 && (
        <p role="status" className="mt-2 text-sm leading-[var(--lh-ui,1.65)] text-muted-ink">
          {t('echo.indexingProgress', {
            indexed: formatNumber(indexing.indexed, language),
            total: formatNumber(indexing.total, language),
          })}
        </p>
      )}
      {active && (
        <div className="mt-4">
          <div className="flex items-center justify-between gap-4">
            <h3 id="echo-explanations-label" className="text-[15px]">{t('Echo explanations')}</h3>
            <button type="button" role="switch" aria-labelledby="echo-explanations-label"
              aria-describedby="echo-explanations-notice" aria-checked={explanations}
              disabled={busy} onClick={() => toggle('echo_explanations', !explanations)}
              className="min-h-11 shrink-0 text-brand-text disabled:opacity-50">
              {explanations ? t('Turn off') : t('Turn on')}
            </button>
          </div>
          <p id="echo-explanations-notice" className="text-sm leading-[var(--lh-ui,1.65)] text-muted-ink">
            {t('Open “Why this Echo?” to read a short AI explanation. Turn this off to hide the link and stop generating explanations. Echo will still look for related passages.')}
          </p>
        </div>
      )}
    </section>
  );
}

export function EchoCard({card, act, onOpenSource}: {
  card: Offer;
  act: (action: Action) => void;
  onOpenSource?: (entryId: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const theme = useOptionalTheme();
  const language: AppLanguage = theme?.language ?? (i18n.language === 'fa' ? 'fa' : 'en');
  const calendar: AppCalendar = theme?.calendar ?? 'persian';
  const dateLabel = formatDate(card.date, language, calendar, 'full');

  return (
    <section aria-label={t('Echo')} className="my-7 border-t border-line pt-6">
      <div className="flex items-center justify-between gap-2">
        <time dateTime={card.date} className="text-[13px] text-muted-ink">{dateLabel}</time>
        {onOpenSource && (
          <button
            type="button"
            onClick={() => onOpenSource(card.source)}
            className="bg-transparent border-0 p-0 min-h-[44px] -my-2 text-[13px] text-muted-ink hover:text-ink underline decoration-line underline-offset-4 hover:decoration-control cursor-pointer transition-colors"
          >
            {t('Open entry')}
          </button>
        )}
      </div>
      <blockquote dir="auto" className="my-3 border-s-2 border-line ps-4 text-ink whitespace-pre-wrap break-words bidi-plaintext">{card.quote}</blockquote>
      {card.observation && (
        <details key={card.id} className="group text-sm text-muted-ink">
          <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1 hover:text-ink [&::-webkit-details-marker]:hidden">
            <span>{t('Why this Echo?')}</span>
            <ChevronDown aria-hidden="true" className="h-4 w-4 group-open:rotate-180" />
          </summary>
          <p dir="auto" className="break-words leading-[var(--lh-ui,1.65)] bidi-plaintext">{card.observation}</p>
        </details>
      )}
      <div className="mt-2 flex flex-wrap gap-x-5 text-sm">
        <button className="min-h-11 text-brand-text" onClick={() => act('write')}>{t('Write about this')}</button>
        <button className="min-h-11" onClick={() => act('chat')}>{t('Explore in chat')}</button>
        <button className="min-h-11 text-muted-ink" onClick={() => act('not_now')}>{t('Not now')}</button>
        <button className="min-h-11 text-muted-ink" onClick={() => act('not_related')}>{t('Not related')}</button>
      </div>
    </section>
  );
}

export function useEcho() {
  const [card, setCard] = useState<Offer>();
  const [pause, setPause] = useState<Evaluation>();
  const ticket = useRef(0);
  const disabled = useRef(false);
  const pendingWriteRef = useRef<Offer | undefined>(undefined);
  const check = useCallback(async (request?: Evaluation, resume = false) => {
    if (!features.echo) return;
    const sequence = ++ticket.current;
    setCard(undefined);
    setPause(undefined);
    try {
      let result: Result;
      if (request) {
        const { entry_id, updated_at, snapshot } = request;
        try {
          result = await api.post<Result>('/echoes/evaluate', { entry_id, updated_at, resume });
        } catch (error) {
          // A navigation flush can save the same text again during the pause.
          // Never carry the writer's decision over to changed writing.
          if (!(error instanceof ApiError) || error.status !== 409 || ticket.current !== sequence) return;
          const saved = await api.get<SavedEntry>('/journals/' + entry_id);
          if (ticket.current !== sequence || JSON.stringify(saved.content_json) !== snapshot) return;
          request = { ...request, updated_at: saved.updated_at };
          result = await api.post<Result>('/echoes/evaluate', { entry_id, updated_at: saved.updated_at, resume });
        }
      } else {
        result = await api.get<Result>('/echoes/current');
      }
      for (let n = 0; n < 30 && result.status === 'pending'; n++) {
        await new Promise(resolve => setTimeout(resolve, 2000));
        if (ticket.current !== sequence) return;
        result = await api.get<Result>('/echoes/current');
      }
      if (ticket.current !== sequence) return;
      disabled.current = result.status === 'disabled';
      if (result.status === 'ready') setCard(result);
      if (result.status === 'pause') setPause(request);
    } catch { /* Echo never interrupts saving or navigation. */ }
  }, []);
  useEffect(() => {
    void check();
    const cancel = () => { ticket.current += 1; };
    return cancel;
  }, [check]);
  const evaluate = useCallback(async (id: string, content: unknown) => {
    if (disabled.current) return;
    const sequence = ++ticket.current;
    setCard(undefined);
    try {
      const saved = await api.get<SavedEntry>('/journals/' + id);
      const snapshot = JSON.stringify(saved.content_json);
      if (sequence === ticket.current && snapshot === JSON.stringify(content)) {
        await check({entry_id:id, updated_at:saved.updated_at, snapshot});
      }
    } catch { /* Offline drafts are ineligible. */ }
  }, [check]);
  const beginWrite = useCallback((target: Offer) => {
    pendingWriteRef.current = target;
  }, []);
  const cancelWrite = useCallback(() => {
    pendingWriteRef.current = undefined;
  }, []);
  const commitWrite = useCallback(async () => {
    const target = pendingWriteRef.current;
    if (!target) return;
    pendingWriteRef.current = undefined;
    setCard(curr => (curr?.id === target.id ? undefined : curr));
    try {
      await record(target, 'write');
    } catch {
      void check();
    }
  }, [check]);
  return {card, setCard, pause, setPause, check, evaluate, beginWrite, cancelWrite, commitWrite};
}

export function EchoSlot({echo, entryId, write, save, dark, onOpenSource}: {
  echo: ReturnType<typeof useEcho>;
  entryId?: string;
  write: (card: Offer) => void;
  save: (text: string) => Promise<void>;
  dark: boolean;
  onOpenSource?: (entryId: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const theme = useOptionalTheme();
  const language: AppLanguage = theme?.language ?? (i18n.language === 'fa' ? 'fa' : 'en');
  const calendar: AppCalendar = theme?.calendar ?? 'persian';
  const {card, pause} = echo;
  const chat = useChatStream();
  const [open, setOpen] = useState(false);
  const [activeChatCard, setActiveChatCard] = useState<Offer>();
  const chatCommittedRef = useRef(false);
  const [resting, setResting] = useState(false);
  const visible = card && (!entryId || entryId === card.entry_id);
  useEffect(() => {
    if (visible && card) void record(card, 'shown').catch(() => {});
  }, [card, visible]);
  const commitChat = () => {
    if (!activeChatCard || chatCommittedRef.current) return;
    chatCommittedRef.current = true;
    const target = activeChatCard;
    echo.setCard(curr => (curr?.id === target.id ? undefined : curr));
    void record(target, 'chat').catch(() => {
      void echo.check();
    });
  };
  if (pause && (!entryId || entryId === pause.entry_id)) {
    return <section className="my-6 text-sm text-muted-ink">
      {resting ? t('Take a moment to notice something around you.') : t('Want to pause for a moment?')}
      <div className="flex gap-5">
        {!resting && <button className="min-h-11" onClick={() => setResting(true)}>{t('Pause')}</button>}
        <button className="min-h-11" onClick={() => echo.check(pause, true)}>{t('Continue')}</button>
        <button className="min-h-11" onClick={() => echo.setPause(undefined)}>{t('Not now')}</button>
      </div>
    </section>;
  }
  if (open) return <AnchoredChatPanel isOpen isDark={dark} anchor={chat.anchor}
    messages={chat.messages} isStreaming={chat.isStreaming} connectionState={chat.connectionState}
    error={chat.error} onClose={() => {
      chat.disconnect();
      setOpen(false);
      setActiveChatCard(undefined);
      chatCommittedRef.current = false;
    }}
    onRequestOpening={chat.anchor ? () => { commitChat(); chat.requestOpening(); } : undefined}
    onSendEdit={chat.sendEdit} onRetry={chat.retry} failedContent={chat.failedContent}
    onSendMessage={(text) => { commitChat(); chat.sendMessage(text); }}
    onStopStreaming={chat.stopStreaming} onSaveTakeaway={save}
    onOpenSourceEntry={onOpenSource}/>;
  if (!card || !visible) return null;
  const act = async (action: Action) => {
    if (action === 'write') {
      write(card);
      return;
    }
    if (action === 'chat') {
      chatCommittedRef.current = false;
      setActiveChatCard(card);
      setOpen(true);
      chat.openAnchoredChat({
        context_type:'echo',
        linked_entry_id:card.entry_id,
        source_date:formatDate(card.date, language, calendar, 'full'),
        source_quote:card.quote,
        source_title:t('Echo'),
      });
      return;
    }
    echo.setCard(undefined);
    try {
      await record(card, action);
    } catch { void echo.check(); }
  };
  return <EchoCard card={card} act={act} onOpenSource={onOpenSource}/>;
}
