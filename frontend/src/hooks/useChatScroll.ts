import { useState, useRef, useEffect, useCallback } from 'react';
import { ChatMessage } from '@/types/chat';

export function useChatScroll(
  messages: ChatMessage[],
  scrollContainerRef?: React.RefObject<HTMLElement | null>,
) {
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [showScrollButton, setShowScrollButton] = useState(false);
  const initialRender = useRef(true);
  const userScrolledUp = useRef(false);

  useEffect(() => {
    if (initialRender.current) {
      initialRender.current = false;
      messagesEndRef.current?.scrollIntoView?.({ behavior: 'instant' });
      return;
    }
    if (!userScrolledUp.current) {
      messagesEndRef.current?.scrollIntoView?.({ behavior: 'smooth' });
    }
  }, [messages]);

  useEffect(() => {
    const container = scrollContainerRef?.current;
    const target: HTMLElement | Window = container ?? window;

    const onScroll = () => {
      const isAtBottom = container
        ? container.scrollHeight - container.scrollTop - container.clientHeight < 80
        : document.documentElement.scrollHeight - window.scrollY - window.innerHeight < 80;
      userScrolledUp.current = !isAtBottom;
      setShowScrollButton(!isAtBottom && messages.length > 0);
    };

    target.addEventListener('scroll', onScroll, { passive: true });
    return () => target.removeEventListener('scroll', onScroll);
  }, [messages.length, scrollContainerRef]);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView?.({ behavior: 'smooth' });
    userScrolledUp.current = false;
    setShowScrollButton(false);
  }, []);

  const resetScrollLock = useCallback(() => {
    userScrolledUp.current = false;
  }, []);

  return {
    messagesEndRef,
    showScrollButton,
    scrollToBottom,
    resetScrollLock,
  };
}
