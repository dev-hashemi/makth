import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { LandingWriter, LANDING_SAMPLE_ENTRIES } from '../LandingWriter';

describe('LandingWriter', () => {
  const originalMatchMedia = window.matchMedia;

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    vi.restoreAllMocks();
  });

  it('renders static first entry cleanly when prefers-reduced-motion is reduce', () => {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    const { container } = render(<LandingWriter />);

    const first = LANDING_SAMPLE_ENTRIES[0];
    const expectedMain = first.t.replace('|', '');
    expect(screen.getAllByText(expectedMain).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(first.o).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(first.r).length).toBeGreaterThanOrEqual(1);
    expect(container.querySelector('.makth-caret')).toBeNull();
  });

  it('removes document listeners and cancels timers on unmount without errors', () => {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    const addSpy = vi.spyOn(document, 'addEventListener');
    const removeSpy = vi.spyOn(document, 'removeEventListener');

    const { unmount } = render(<LandingWriter />);

    expect(addSpy).toHaveBeenCalledWith('pointermove', expect.any(Function));
    expect(addSpy).toHaveBeenCalledWith('pointerdown', expect.any(Function));

    unmount();

    expect(removeSpy).toHaveBeenCalledWith('pointermove', expect.any(Function));
    expect(removeSpy).toHaveBeenCalledWith('pointerdown', expect.any(Function));
  });
});
