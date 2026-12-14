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
it('renders the exact passage and offers both dismissals', () => {
  const act = vi.fn();
  render(<EchoCard card={card} act={act} />);
  expect(screen.getByText(card.quote)).toBeTruthy();
  expect(screen.getByText('Not now')).toBeTruthy();
  fireEvent.click(screen.getByText('Not related'));
  expect(act).toHaveBeenCalledWith('not_related');
});
it('requires explicit consent before indexing history', async () => {
  vi.mocked(api.get).mockResolvedValue({ preferences: { echo: false } });
  vi.mocked(api.put).mockResolvedValue({ preferences: { echo: true } });
  render(<EchoSettings />);
  const button = await screen.findByRole('switch');
  expect(screen.getByText(/existing and future/)).toBeTruthy();
  expect(api.put).not.toHaveBeenCalled();
  fireEvent.click(button);
  await waitFor(() => expect(api.put).toHaveBeenCalledWith('/auth/me/preferences', { echo: true }));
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
