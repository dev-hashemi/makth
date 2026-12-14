import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DiscoveriesView } from '../DiscoveriesView';
import { api } from '@/utils/api';
import { DiscoveriesPayload } from '@/types/discoveries';

vi.mock('@/utils/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/api')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      get: vi.fn(),
      stream: vi.fn().mockResolvedValue({
        ok: true,
        body: null,
      }),
    },
  };
});

describe('DiscoveriesView Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders loading state initially and then empty journey state', async () => {
    const mockEmptyPayload: DiscoveriesPayload = {
      status: 'ok',
      journey: {
        status: 'empty',
        firstEntryDate: '2026-08-01',
        lastEntryDate: '2026-08-05',
      },
      patterns: [],
    };

    (api.get as any).mockResolvedValueOnce(mockEmptyPayload);

    render(<DiscoveriesView />);

    expect(
      screen.getByText("Looking for threads in what you've written.")
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(
        screen.getByText(/As you write, the picture will start to form/i)
      ).toBeInTheDocument();
    });

    expect(
      screen.getByText('As you write, patterns will begin to appear here.')
    ).toBeInTheDocument();
    expect(screen.queryByText(/You began your journal/i)).not.toBeInTheDocument();
  });

  it('renders active state with pattern cards and opens the conversation beside the pattern', async () => {
    const mockActivePayload: DiscoveriesPayload = {
      status: 'ok',
      journey: {
        status: 'active',
        firstEntryDate: '2026-07-01',
        lastEntryDate: '2026-08-30',
      },
      patterns: [
        {
          id: 'p1',
          description: 'In your writing, you often explore quiet sensory moments.',
          evidence: 'Observations across recent entries',
          excerpts: [
            {
              entryId: 'e123',
              quote: 'I felt peaceful walking in the morning sun.',
              entryDate: '2026-08-25',
            },
          ],
        },
      ],
    };

    (api.get as any).mockResolvedValueOnce(mockActivePayload);

    render(<DiscoveriesView />);

    await waitFor(() => {
      expect(
        screen.getByText(/Here is what your writing has shown so far/i)
      ).toBeInTheDocument();
    });

    expect(
      screen.getByText('In your writing, you often explore quiet sensory moments.')
    ).toBeInTheDocument();
    expect(
      screen.getByText('You wrote, 2026-08-25')
    ).toBeInTheDocument();
    expect(
      screen.getByText('I felt peaceful walking in the morning sun.')
    ).toBeInTheDocument();
    expect(screen.queryByText('mindfulness')).not.toBeInTheDocument();

    const exploreButton = screen.getByRole('button', { name: /Explore in chat/i });
    fireEvent.click(exploreButton);
    expect(await screen.findByRole('complementary', { name: 'Conversation about this passage' })).toBeVisible();
    expect(screen.getByText('About this pattern')).toBeVisible();
  });
});
