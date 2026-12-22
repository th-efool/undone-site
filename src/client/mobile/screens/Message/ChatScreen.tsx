import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft } from 'lucide-react';
import { ChatPane } from '@/src/modules/messaging/client/message/components/ChatPane/ChatPane';
import type { UseMessageResult } from '@/src/modules/messaging/client/message/hooks/useMessage';
import styles from './MessageMobile.module.css';

interface Props {
  message: UseMessageResult;
  onBack(): void;
}

/** Full-screen chat over the inbox. It follows the visual viewport, so the composer stays above the keyboard. */
export function ChatScreen({ message, onBack }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const isLoading = message.view === 'community' ? message.isLoadingCommunities : message.isLoadingConversations;
  const isReady = message.hasActiveChat;

  useEffect(() => {
    document.body.dataset.mobileNav = 'hidden';
    return () => {
      delete document.body.dataset.mobileNav;
    };
  }, []);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const fit = () => {
      const style = ref.current?.style;
      style?.setProperty('--chat-height', `${viewport.height}px`);
      style?.setProperty('--chat-top', `${viewport.offsetTop}px`);
    };
    fit();
    viewport.addEventListener('resize', fit);
    viewport.addEventListener('scroll', fit);
    return () => {
      viewport.removeEventListener('resize', fit);
      viewport.removeEventListener('scroll', fit);
    };
  }, []);

  // Keep the newest message in view when the keyboard or a growing draft shrinks the timeline.
  useEffect(() => {
    const timeline = isReady ? ref.current?.querySelector('section') : null;
    if (!timeline) return;
    let height = timeline.clientHeight;
    const observer = new ResizeObserver(() => {
      if (timeline.scrollHeight - timeline.scrollTop - height < 80) timeline.scrollTop = timeline.scrollHeight;
      height = timeline.clientHeight;
    });
    observer.observe(timeline);
    return () => observer.disconnect();
  }, [isReady]);

  return createPortal(
    <div ref={ref} className={`${styles.theme} ${styles.chat}`} data-loading={message.isLoadingMessages}>
      {isReady ? (
        <ChatPane message={message} onBack={onBack} />
      ) : (
        <>
          <button type="button" className={styles.back} aria-label="Back to messages" onClick={onBack}>
            <ChevronLeft size={28} />
          </button>
          <p className={styles.empty} role="status">
            {isLoading ? 'Opening chat...' : 'This chat is not in your messages.'}
          </p>
        </>
      )}
    </div>,
    document.body,
  );
}
