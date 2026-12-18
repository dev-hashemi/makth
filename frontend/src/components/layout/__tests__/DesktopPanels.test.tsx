import React, { useState } from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ShellProvider } from '@/contexts/ShellContext';
import { AppShell } from '../AppShell';
import { AnchoredChatPanel } from '@components/chat/AnchoredChatPanel';
import { JournalHeader } from '@components/journal/JournalHeader';

function setViewportWidth(width: number) {
  Object.defineProperty(window, 'innerWidth', {
    writable: true,
    configurable: true,
    value: width,
  });
  act(() => {
    window.dispatchEvent(new Event('resize'));
  });
}

describe('Desktop sidebar & resizable anchored chat panel', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.dir = 'ltr';
    setViewportWidth(1280);
  });

  afterEach(() => {
    document.documentElement.dir = 'ltr';
  });

  it('toggles desktop sidebar via button and Cmd/Ctrl+\\, persists preference, and coordinates JournalHeader padding', () => {
    render(
      <ShellProvider>
        <AppShell
          activeView="journal"
          isEntryOpen={true}
          isDark={false}
          onNavigate={vi.fn()}
          onWrite={vi.fn()}
          onToggleTheme={vi.fn()}
        >
          <JournalHeader
            isNew={false}
            onBack={vi.fn()}
            onCopy={vi.fn()}
            onChat={vi.fn()}
            onDeleteClick={vi.fn()}
          />
        </AppShell>
      </ShellProvider>,
    );

    const nav = screen.getByRole('navigation', { name: 'Main' });
    const header = screen.getByRole('button', { name: 'Back to journal' }).closest('header')!;
    expect(nav.parentElement).not.toHaveClass('is-collapsed');
    expect(header).toHaveClass('min-[900px]:px-6');

    const hideBtn = screen.getByRole('button', { name: 'Hide sidebar' });
    expect(hideBtn.getAttribute('title')).toMatch(/Hide sidebar \((?:⌘|Ctrl\+)\\\)/);
    fireEvent.click(hideBtn);

    expect(screen.queryByRole('navigation', { name: 'Main' })).toBeNull();
    expect(window.localStorage.getItem('makth.desktopSidebarCollapsed')).toBe('true');
    expect(header).toHaveClass('min-[900px]:ps-16');

    const showBtn = screen.getByRole('button', { name: 'Show sidebar' });
    expect(showBtn).toHaveClass('makth-chrome');
    expect(showBtn.getAttribute('title')).toMatch(/Show sidebar \((?:⌘|Ctrl\+)\\\)/);

    // Keyboard shortcut restores sidebar
    fireEvent.keyDown(document, { key: '\\', code: 'Backslash', ctrlKey: true });
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
    expect(window.localStorage.getItem('makth.desktopSidebarCollapsed')).toBe('false');
  });

  it('ignores Cmd/Ctrl+\\ when a modal dialog is open', () => {
    render(
      <ShellProvider>
        <AppShell
          activeView="journal"
          isEntryOpen={false}
          isDark={false}
          onNavigate={vi.fn()}
          onWrite={vi.fn()}
          onToggleTheme={vi.fn()}
        >
          <div role="dialog" aria-label="Confirm">Modal</div>
        </AppShell>
      </ShellProvider>,
    );

    fireEvent.keyDown(document, { key: '\\', code: 'Backslash', metaKey: true });
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
  });

  it('auto-hides sidebar on narrow desktop (900-1119px) while anchored chat is open, allows manual override, and restores on close', () => {
    setViewportWidth(1024);

    const Harness: React.FC = () => {
      const [chatOpen, setChatOpen] = useState(false);
      return (
        <ShellProvider>
          <AppShell
            activeView="journal"
            isEntryOpen={true}
            isDark={false}
            onNavigate={vi.fn()}
            onWrite={vi.fn()}
            onToggleTheme={vi.fn()}
          >
            <button type="button" onClick={() => setChatOpen((o) => !o)}>
              Toggle chat
            </button>
            <AnchoredChatPanel
              isDark={false}
              isOpen={chatOpen}
              anchor={null}
              messages={[]}
              isStreaming={false}
              connectionState="connected"
              error={null}
              onClose={() => setChatOpen(false)}
              onSendMessage={vi.fn()}
              onStopStreaming={vi.fn()}
            />
          </AppShell>
        </ShellProvider>
      );
    };

    render(<Harness />);

    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();

    // Opening chat at 1024px auto-hides the sidebar without overwriting user preference
    fireEvent.click(screen.getByRole('button', { name: 'Toggle chat' }));
    expect(screen.queryByRole('navigation', { name: 'Main' })).toBeNull();
    expect(window.localStorage.getItem('makth.desktopSidebarCollapsed')).toBeNull();

    // User can manually reveal sidebar even while chat stays open
    fireEvent.click(screen.getByRole('button', { name: 'Show sidebar' }));
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();

    // Re-hide manually, then close chat: sidebar restores because wide-desktop preference is still open
    fireEvent.click(screen.getByRole('button', { name: 'Hide sidebar' }));
    expect(screen.queryByRole('navigation', { name: 'Main' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Close conversation' }));
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
  });

  it('resizes AnchoredChatPanel by pointer drag, keyboard arrows, double-click reset, and RTL direction', () => {
    setViewportWidth(1400);

    render(
      <ShellProvider>
        <AnchoredChatPanel
          isDark={false}
          isOpen={true}
          anchor={null}
          messages={[]}
          isStreaming={false}
          connectionState="connected"
          error={null}
          onClose={vi.fn()}
          onSendMessage={vi.fn()}
          onStopStreaming={vi.fn()}
        />
      </ShellProvider>,
    );

    const panel = screen.getByRole('complementary', { name: 'Conversation about this passage' });
    const separator = screen.getByRole('separator', { name: 'Resize conversation panel' });

    expect(panel).toHaveStyle({ width: '380px' });
    expect(separator).toHaveAttribute('aria-valuenow', '380');

    // Drag start-edge left in LTR -> widens panel
    fireEvent.pointerDown(separator, { button: 0, clientX: 1000 });
    fireEvent.pointerMove(window, { clientX: 900 });
    fireEvent.pointerUp(window);

    expect(panel).toHaveStyle({ width: '480px' });
    expect(window.localStorage.getItem('makth.chatPanelWidth')).toBe('480');

    // Clamp at max (580px)
    fireEvent.pointerDown(separator, { button: 0, clientX: 900 });
    fireEvent.pointerMove(window, { clientX: 400 });
    fireEvent.pointerUp(window);
    expect(panel).toHaveStyle({ width: '580px' });

    // Double-click resets to 380px
    fireEvent.doubleClick(separator);
    expect(panel).toHaveStyle({ width: '380px' });
    expect(window.localStorage.getItem('makth.chatPanelWidth')).toBe('380');

    // Keyboard resize in LTR: ArrowLeft widens, Shift+ArrowRight narrows
    fireEvent.keyDown(separator, { key: 'ArrowLeft' });
    expect(panel).toHaveStyle({ width: '396px' });

    fireEvent.keyDown(separator, { key: 'ArrowRight', shiftKey: true });
    expect(panel).toHaveStyle({ width: '348px' });

    // RTL flips horizontal drag & arrow directions
    document.documentElement.dir = 'rtl';
    fireEvent.pointerDown(separator, { button: 0, clientX: 348 });
    fireEvent.pointerMove(window, { clientX: 428 });
    fireEvent.pointerUp(window);
    expect(panel).toHaveStyle({ width: '428px' });

    fireEvent.keyDown(separator, { key: 'ArrowRight' });
    expect(panel).toHaveStyle({ width: '444px' });
  });
});
