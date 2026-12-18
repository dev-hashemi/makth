import { it, expect, vi } from 'vitest';
import { act, renderHook, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { useEcho, EchoCard, EchoSettings, quotedDraft } from '../Echo';
import { api, ApiError } from '@utils/api';

vi.mock('@/config/features', () => ({ features: { echo: true } }));
vi.mock('@utils/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@utils/api')>()),
  api: { get: vi.fn(), put: vi.fn(), post: vi.fn() },
}));
const card = {
  status: 'ready' as const,
  id: 'a',
  entry_id: 'e',
  source: 's',
  date: '2026-02-01T00:00:00Z',
  quote: 'I left early.',
  observation: 'Both mention leaving.',
};

it('keeps the observation outside the marked draft', () => {
  const draft = quotedDraft(card);
  expect(draft.content[0].attrs?.echoSource).toBe('s');
  expect(JSON.stringify(draft)).not.toContain(card.observation);
});
it('renders the exact passage, offers both dismissals, and links to the source entry without dismissing', () => {
  const act = vi.fn();
  const onOpenSource = vi.fn();
  render(<EchoCard card={card} act={act} onOpenSource={onOpenSource} />);
  expect(screen.getByText(card.quote)).toBeTruthy();
  expect(screen.getByText('Not now')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Open entry' }));
  expect(onOpenSource).toHaveBeenCalledWith(card.source);
  expect(act).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Not related'));
  expect(act).toHaveBeenCalledWith('not_related');
});
it('leaves the explanation closed until requested and resets it for a new Echo', () => {
  const onAction = vi.fn();
  const { rerender } = render(<EchoCard card={card} act={onAction} />);
  const toggle = screen.getByText('Why this Echo?');
  const observation = screen.getByText(card.observation);
  expect(observation).not.toBeVisible();
  fireEvent.click(toggle);
  expect(observation).toBeVisible();
  fireEvent.click(toggle);
  expect(observation).not.toBeVisible();
  fireEvent.click(toggle);
  rerender(<EchoCard card={{ ...card, id: 'b' }} act={onAction} />);
  expect(screen.getByText(card.observation)).not.toBeVisible();
  expect(onAction).not.toHaveBeenCalled();
});
it('requires explicit consent before indexing history', async () => {
  vi.mocked(api.get).mockResolvedValue({ preferences: { echo: false } });
  vi.mocked(api.put).mockResolvedValue({ preferences: { echo: true } });
  render(<EchoSettings />);
  const button = await screen.findByRole('switch');
  expect(screen.queryByRole('switch', { name: 'Echo explanations' })).toBeNull();
  expect(screen.getByText(/existing and future/)).toBeTruthy();
  expect(api.put).not.toHaveBeenCalled();
  fireEvent.click(button);
  await waitFor(() => expect(api.put).toHaveBeenCalledWith('/auth/me/preferences', { echo: true }));
});
it('updates explanations independently and keeps the saved choice on a failed update', async () => {
  vi.resetAllMocks();
  vi.mocked(api.get).mockResolvedValue({ preferences: { echo: true, echo_explanations: false } });
  vi.mocked(api.put)
    .mockRejectedValueOnce(new Error('Offline'))
    .mockResolvedValueOnce({ preferences: { echo: true, echo_explanations: true } });
  render(<EchoSettings />);
  const toggle = await screen.findByRole('switch', { name: 'Echo explanations' });
  expect(toggle).not.toBeChecked();
  fireEvent.click(toggle);
  await waitFor(() => expect(toggle).toBeEnabled());
  expect(toggle).not.toBeChecked();
  fireEvent.click(toggle);
  await waitFor(() => expect(toggle).toBeChecked());
  expect(api.put).toHaveBeenLastCalledWith('/auth/me/preferences', { echo_explanations: true });
  expect(screen.getByRole('switch', { name: 'Echo' })).toBeChecked();
});

it('shows indexing progress in Echo settings while preparing history and hides it when ready', async () => {
  vi.resetAllMocks();
  vi.mocked(api.get).mockImplementation(async (url) => {
    if (url === '/auth/me') return { preferences: { echo: true, echo_explanations: true } };
    if (url === '/echoes/status') return { status: 'indexing', indexed: 1, total: 3 };
    return undefined;
  });
  render(<EchoSettings />);
  expect(await screen.findByText('Preparing your past entries (1 of 3)…')).toBeTruthy();
});

it('delays write dismissal until a follow-up entry is actually committed', async () => {
  vi.resetAllMocks();
  vi.mocked(api.get).mockResolvedValue(card);
  vi.mocked(api.post).mockResolvedValue({ ok: true });
  const { result } = renderHook(() => useEcho());
  await waitFor(() => expect(result.current.card).toEqual(card));

  act(() => result.current.beginWrite(card));
  expect(result.current.card).toEqual(card);
  expect(api.post).not.toHaveBeenCalled();

  act(() => result.current.cancelWrite());
  expect(result.current.card).toEqual(card);
  expect(api.post).not.toHaveBeenCalled();

  act(() => result.current.beginWrite(card));
  await act(async () => result.current.commitWrite());
  expect(api.post).toHaveBeenCalledWith('/echoes/a/actions', { action: 'write' });
  expect(result.current.card).toBeUndefined();
});

it.each([true, false])(
  'rechecks the writing after a pause conflict, unchanged=%s',
  async (unchanged) => {
    vi.resetAllMocks();
    const snapshot = { type: 'doc', content: [] };
    vi.mocked(api.get)
      .mockResolvedValueOnce({ status: 'none' })
      .mockResolvedValueOnce({ updated_at: 'before', content_json: snapshot })
      .mockResolvedValueOnce({
        updated_at: 'after',
        content_json: unchanged ? snapshot : { type: 'changed' },
      });
    vi.mocked(api.post)
      .mockResolvedValueOnce({ status: 'pause' })
      .mockRejectedValueOnce(new ApiError('Conflict', 409))
      .mockResolvedValueOnce(card);
    const { result } = renderHook(() => useEcho());
    await act(async () => result.current.evaluate('e', snapshot));
    expect(result.current.pause).toBeDefined();
    await act(async () => result.current.check(result.current.pause, true));
    expect(api.post).toHaveBeenCalledTimes(unchanged ? 3 : 2);
    if (unchanged) {
      expect(api.post).toHaveBeenLastCalledWith('/echoes/evaluate', {
        entry_id: 'e',
        updated_at: 'after',
        resume: true,
      });
    }
    expect(result.current.card).toEqual(unchanged ? card : undefined);
  },
);
