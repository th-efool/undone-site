import Image from 'next/image';
/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Bell, Check, ChevronLeft, Info, MoreHorizontal, Phone, UsersRound, Video } from 'lucide-react';
import { CommunityChatModel } from '../../../../models';
import { ChatAvatar } from '../../../shared';
import { Tooltip } from '@/src/client/components/ui';
import styles from './CommunityHeader.module.css';

interface Props {
  community: CommunityChatModel;
  aboutOpen: boolean;
  onBack(): void;
  onToggleAbout(): void;
}

const settings = [
  'All Messages',
  'Mentions Only',
  'Mute 1 Hour',
  'Mute Today',
  'Mute Until I Turn It Back On',
];

export function CommunityHeader({ community, aboutOpen, onBack, onToggleAbout }: Props) {
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [selected, setSelected] = useState(settings[0]);
  const ref = useRef<HTMLDivElement>(null);
  const subtitle = community.members.length
    ? `${community.members.length} members${community.onlineCount ? ` · ${community.onlineCount} online` : ''}`
    : community.channels.length > 1
      ? `${community.channels.length} channels`
      : community.channels[0]?.label ?? community.description;

  useEffect(() => {
    if (!notificationsOpen) return;
    const close = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setNotificationsOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [notificationsOpen]);

  return (
    <header className={styles.header}>
      <Tooltip content="Back to messages" placement="right">
        <button
          type="button"
          className={styles.back}
          onClick={onBack}
          aria-label="Back to messages"
        >
          <ArrowLeft size={20} className={styles.desktopIcon} />
          <ChevronLeft size={26} strokeWidth={1.75} className={styles.mobileIcon} />
        </button>
      </Tooltip>
      <Image width={44} height={44} className={styles.avatar} src={community.avatar} alt="" />
      <ChatAvatar src={community.avatar} name={community.name} square />
      <div className={styles.info}>
        <h1>{community.name}</h1>
        {community.description && <p className={styles.description}>{community.description}</p>}
        <p className={styles.subtitle}>{subtitle}</p>
      </div>
      <div
        className={styles.actions}
        ref={ref}
      >
        {community.members.length > 0 && (
          <div className={styles.members} title={`${community.onlineCount} members`}>
            {community.members.slice(0, 4).map((member) => (
              <Image key={member.id} width={24} height={24} src={member.avatar} alt={member.name} />
            ))}
          </div>
        )}
        <button
          type="button"
          aria-label="Start video"
        >
          <Video size={18} />
        </button>
        <button
          type="button"
          aria-label="Start call"
        >
          <Phone size={18} />
        </button>
        <button
          type="button"
          aria-label="Notification settings"
          onClick={() => setNotificationsOpen((open) => !open)}
        >
          <Bell size={18} />
        </button>
        <button
          type="button"
          aria-label="Members"
        >
          <UsersRound size={18} />
        </button>
        <button
          type="button"
          aria-label="Toggle about panel"
          data-about-toggle
          aria-pressed={aboutOpen}
          onClick={onToggleAbout}
        >
          <MoreHorizontal size={18} className={styles.desktopIcon} />
          <Info size={21} strokeWidth={1.6} className={styles.mobileIcon} />
        </button>
        {notificationsOpen && (
          <div className={styles.popover}>
            {settings.map((setting) => (
              <button
                type="button"
                key={setting}
                onClick={() => {
                  setSelected(setting);
                  setNotificationsOpen(false);
                }}
              >
                <span>{setting}</span>
                {selected === setting && <Check size={16} />}
              </button>
            ))}
          </div>
        )}
      </div>
    </header>
  );
}
