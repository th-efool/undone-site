'use client';

import type { CohortEvents } from '../../../../models';
import { Card } from '../Card/Card';
import { calendarActions, syncCalendar } from './calendar';

import styles from '../../Events.module.css';

interface CalendarSyncProps {
  events: CohortEvents;
  onClose?: () => void;
}

export function CalendarSync({ events, onClose }: CalendarSyncProps) {
  const content = (
    <Card
      title="Sync Your Calendar"
      desc="Add events to your personal calendar and get reminders."
    >
      <div className={styles.sync}>
        {calendarActions(events).map((a) => (
          <button key={a.id} type="button" onClick={() => syncCalendar(a.id, events.upcomingEvents?.[0])}>
            <span>{a.icon}</span>
            {a.label}
          </button>
        ))}
      </div>
    </Card>
  );

  if (onClose) {
    return (
      <div className={styles.modalOverlay} onClick={onClose} role="dialog" aria-modal="true">
        <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
          <div className={styles.modalHeader}>
            <h3>Full Cohort Calendar</h3>
            <button
              type="button"
              className={styles.closeButton}
              onClick={onClose}
              aria-label="Close"
            >
              &times;
            </button>
          </div>
          <div className={styles.modalBody}>
            {content}
          </div>
        </div>
      </div>
    );
  }

  return content;
}
