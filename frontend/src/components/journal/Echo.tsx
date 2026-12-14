import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '@utils/api';
import { features } from '@/config/features';
import { useChatStream } from '@/hooks/useChatStream';
import { AnchoredChatPanel } from '@components/chat';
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
const dateLabel = (card: Offer) => new Date(card.date).toLocaleDateString(undefined, { dateStyle: 'long' });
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
  const [preferences, setPreferences] = useState<UserResponse['preferences']>();
  const active = preferences?.echo ?? false;
  const explanations = preferences?.echo_explanations ?? true;
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.get<UserResponse>('/auth/me')
      .then(user => setPreferences(user.preferences))
      .catch(() => toast.error('Could not load Echo settings.'));
  }, []);
  const toggle = async (key: 'echo' | 'echo_explanations', value: boolean) => {
    setBusy(true);
    try {
      const user = await api.put<UserResponse>('/auth/me/preferences', { [key]: value });
      setPreferences(user.preferences);
    } catch {
      toast.error('Could not update Echo. Please try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="border-t border-line py-7">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-medium">Echo</h2>
        <button type="button" role="switch" aria-label="Echo" aria-describedby="echo-notice"
          aria-checked={active} disabled={!preferences || busy} onClick={() => toggle('echo', !active)}
          className="min-h-11 text-brand-text disabled:opacity-50">
          {active ? 'Turn off' : 'Turn on'}
        </button>
      </div>
      <p id="echo-notice" className="text-sm leading-relaxed text-muted-ink">
        After you write, Echo may show a related passage from your past.
        Turning it on sends your existing and future entries to our embedding provider.
        This may be Voyage AI, Perplexity or a provider reached through OpenRouter.
        Groq or a provider reached through OpenRouter receives selected passages to check the connection.
        Turning it off stops Echo and deletes its search index and suggestions.
      </p>
      {active && (
        <div className="mt-4">
          <div className="flex items-center justify-between gap-4">
            <h3 id="echo-explanations-label" className="text-[15px]">Echo explanations</h3>
            <button type="button" role="switch" aria-labelledby="echo-explanations-label"
              aria-describedby="echo-explanations-notice" aria-checked={explanations}
              disabled={busy} onClick={() => toggle('echo_explanations', !explanations)}
              className="min-h-11 shrink-0 text-brand-text disabled:opacity-50">
              {explanations ? 'Turn off' : 'Turn on'}
            </button>
          </div>
          <p id="echo-explanations-notice" className="text-sm leading-relaxed text-muted-ink">
            Open “Why this Echo?” to read a short AI explanation.
            Turn this off to hide the link and stop generating explanations. Echo will still look for related passages.
          </p>
        </div>
      )}
    </section>
  );
}

export function EchoCard({card, act}: {card: Offer; act: (action: Action) => void}) {
  return (
    <section aria-label="Echo" className="my-7 border-t border-line pt-6">
      <time dateTime={card.date} className="text-[13px] text-muted-ink">{dateLabel(card)}</time>
      <blockquote dir="auto" className="my-3 border-s-2 border-line ps-4 text-ink whitespace-pre-wrap break-words">{card.quote}</blockquote>
      {card.observation && (
        <details key={card.id} className="group text-sm text-muted-ink">
          <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1 hover:text-ink [&::-webkit-details-marker]:hidden">
            Why this Echo?
            <ChevronDown aria-hidden="true" className="h-4 w-4 group-open:rotate-180" />
          </summary>
          <p dir="auto" className="break-words leading-relaxed">{card.observation}</p>
        </details>
      )}
      <div className="mt-2 flex flex-wrap gap-x-5 text-sm">
        <button className="min-h-11 text-brand-text" onClick={() => act('write')}>Write about this</button>
        <button className="min-h-11" onClick={() => act('chat')}>Explore in chat</button>
        <button className="min-h-11 text-muted-ink" onClick={() => act('not_now')}>Not now</button>
        <button className="min-h-11 text-muted-ink" onClick={() => act('not_related')}>Not related</button>
      </div>
    </section>
  );
}

export function useEcho() {
  const [card, setCard] = useState<Offer>();
  const [pause, setPause] = useState<Evaluation>();
  const ticket = useRef(0);
  const disabled = useRef(false);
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
  return {card, setCard, pause, setPause, check, evaluate};
}

export function EchoSlot({echo, entryId, write, save, dark}: {
  echo: ReturnType<typeof useEcho>;
  entryId?: string;
  write: (doc: ReturnType<typeof quotedDraft>) => void;
  save: (text: string) => Promise<void>;
  dark: boolean;
}) {
  const {card, pause} = echo;
  const chat = useChatStream();
  const [open, setOpen] = useState(false);
  const [resting, setResting] = useState(false);
  const visible = card && (!entryId || entryId === card.entry_id);
  useEffect(() => {
    if (visible && card) void record(card, 'shown').catch(() => {});
  }, [card, visible]);
  if (pause && (!entryId || entryId === pause.entry_id)) {
    return <section className="my-6 text-sm text-muted-ink">
      {resting ? 'Take a moment to notice something around you.' : 'Want to pause for a moment?'}
      <div className="flex gap-5">
        {!resting && <button className="min-h-11" onClick={() => setResting(true)}>Pause</button>}
        <button className="min-h-11" onClick={() => echo.check(pause, true)}>Continue</button>
        <button className="min-h-11" onClick={() => echo.setPause(undefined)}>Not now</button>
      </div>
    </section>;
  }
  if (open) return <AnchoredChatPanel isOpen isDark={dark} anchor={chat.anchor}
    messages={chat.messages} isStreaming={chat.isStreaming} connectionState={chat.connectionState}
    error={chat.error} onClose={() => { chat.disconnect(); setOpen(false); }}
    onSendEdit={chat.sendEdit} onRetry={chat.retry} failedContent={chat.failedContent}
    onSendMessage={chat.sendMessage} onStopStreaming={chat.stopStreaming} onSaveTakeaway={save}/>;
  if (!card || !visible) return null;
  const act = async (action: Action) => {
    echo.setCard(undefined);
    try {
      await record(card,action);
      if (action === 'write') write(quotedDraft(card));
      if (action === 'chat') {
        setOpen(true);
        chat.openAnchoredChat({context_type:'echo',linked_entry_id:card.entry_id,
          source_date:dateLabel(card),source_quote:card.quote,source_title:'Echo'});
      }
    } catch { void echo.check(); }
  };
  return <EchoCard card={card} act={act}/>;
}
