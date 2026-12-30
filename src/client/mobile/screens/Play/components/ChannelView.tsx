'use client';

import React from 'react';
import { Circle } from 'lucide-react';
import { triggerHaptic } from '@/src/client/utils/haptics';
import type { ChannelId } from '@/src/modules/cohort-builder/shared/curriculum/pedagogicalVector.types';
import { CHANNELS, DEFAULT_CHANNEL_ICON_MAP } from '@/src/modules/cohort/client/play/components/ChannelSelector';
import { SidePanel } from './SidePanel';
import styles from './ChannelView.module.css';

export const channelOf = (id: ChannelId) => ({
  label: CHANNELS.find((channel) => channel.id === id)?.label ?? 'Default',
  Icon: DEFAULT_CHANNEL_ICON_MAP[id] ?? Circle,
});

/** What kind of piece should come next. */
export function ChannelView({ active, onPick, onClose }: { active: ChannelId; onPick: (id: ChannelId) => void; onClose: () => void }) {
  return (
    <SidePanel title="Channel" label="Channels" onClose={onClose}>
      <div className={styles.channels}>
        {CHANNELS.map(({ id, label, desc }) => {
          const { Icon } = channelOf(id);
          return (
            <button key={id} type="button" aria-pressed={id === active} onClick={() => { triggerHaptic('medium'); onPick(id); onClose(); }}>
              <span><Icon size={19} strokeWidth={1.9} /></span>
              <strong>{label}<small>{desc}</small></strong>
            </button>
          );
        })}
      </div>
    </SidePanel>
  );
}
