import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { LandingPage } from '../LandingPage';

vi.mock('@/contexts/ThemeContext', () => ({
  useTheme: () => ({ resolvedMode: 'light', setMode: vi.fn() }),
}));

it('discloses browser storage and third-party processing before signup', () => {
  render(<LandingPage onStartWriting={vi.fn()} onSignIn={vi.fn()} />);
  const main = screen.getByRole('main');
  expect(main).toHaveTextContent(/browser keeps a local copy/i);
  expect(main).toHaveTextContent(/third-party providers/i);
  expect(main).not.toHaveTextContent(/bring (them|your notes)|providers that don.t train/i);

  fireEvent.click(screen.getByRole('button', { name: /read the privacy policy/i }));
  const policy = screen.getByRole('dialog');
  expect(policy).toHaveTextContent(/background processing/i);
  expect(policy).toHaveTextContent(/clearing browser data/i);
  expect(policy).toHaveTextContent(/not end-to-end encrypted/i);
  fireEvent.click(within(policy).getByRole('button', { name: 'Close' }));
  expect(screen.queryByRole('dialog')).toBeNull();
});
