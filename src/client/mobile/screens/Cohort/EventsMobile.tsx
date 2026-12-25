'use client';

import Image from 'next/image';
import Link from 'next/link';
import { CalendarPlus, ChevronRight } from 'lucide-react';

import { EventStatus, type Cohort } from '@/src/modules/cohort/client/cohort/models';
import { calendarActions, syncCalendar } from '@/src/modules/cohort/client/cohort/tabs/events/components/CalendarSync/calendar';
import { cohortChatPath } from '@/src/modules/messaging/shared/chat';

import { CommunityLink } from './CommunityLink';
import { EmptyTab } from './EmptyTab';
import { titleCase } from './format';
import styles from './sections.module.css';

export function EventsMobile({ cohort }: { cohort: Cohort }) {
  const { events } = cohort;
  const items = events.upcomingEvents;
  const hasEvents = items.length > 0;
  // With an empty calendar, proposing an event is the only useful thing to do, so it moves up.
  const host = (
    <section>
      <h2>{events.suggestEvent.title}</h2>
      <p className={styles.lead}>{events.suggestEvent.description} Tell the community what you have in mind.</p>
      <CommunityLink cohortId={cohort.id}>{events.suggestEvent.buttonLabel}</CommunityLink>
    </section>
  );

  return (
    <div className={styles.sections}>
      {!hasEvents ? (
        <EmptyTab art="telescope" title="Nothing scheduled yet">
          Live sessions, AMAs and study groups will appear here as soon as someone plans one.
        </EmptyTab>
      ) : (
        <section>
          <h2>{events.title}</h2>
          <p className={styles.lead}>{events.description}</p>
          <ul className={styles.cards}>
            {items.map((item) => {
              const isOpen = item.status === EventStatus.Upcoming || item.status === EventStatus.Live;
              return (
                <li key={item.id} className={styles.event}>
                  <p className={styles.date}>
                    <span>{item.date.month}</span>
                    <strong>{item.date.day}</strong>
                    <span>{item.date.weekday}</span>
                  </p>
                  <div>
                    <h3>{item.title}</h3>
                    <p className={styles.meta}>
                      {item.time} {item.timezone} · {item.platform}
                    </p>
                    {item.status !== EventStatus.Upcoming && (
                      <span className={styles.tag} data-status={item.status}>
                        {titleCase(item.status)}
                      </span>
                    )}
                    <p>{item.description}</p>
                    <p className={styles.people}>
                      {item.avatars.slice(0, 4).map((avatar) => (
                        <Image key={avatar.id} src={avatar.avatarUrl} alt="" width={24} height={24} unoptimized />
                      ))}
                      <span>{item.attendeeCount}</span>
                    </p>
                  </div>
                  {isOpen && (
                    <div className={styles.eventActions}>
                      {/* There is no RSVP record yet, so the reply goes to the cohort chat where the host sees it. */}
                      <Link href={cohortChatPath(cohort.id)} className={styles.rsvp} aria-label={`RSVP to ${item.title} in the community`}>
                        RSVP
                      </Link>
                      <button
                        type="button"
                        className={styles.calendarButton}
                        aria-label={`Add ${item.title} to Google Calendar`}
                        onClick={() => syncCalendar('google', item)}
                      >
                        <CalendarPlus size={20} strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {events.weeklySchedule.length > 0 && (
        <section>
          <h2>This week</h2>
          <ul className={styles.rows}>
            {events.weeklySchedule.map((event) => (
              <li key={event.id}>
                <strong>{event.title}</strong>
                <span>
                  {event.date} · {event.time}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!hasEvents && host}

      <section>
        <h2>Sync your calendar</h2>
        <p className={styles.lead}>
          {hasEvents ? 'Add the next event and get reminders.' : 'Ready to use once the first event is scheduled.'}
        </p>
        <ul className={styles.rows}>
          {calendarActions(events).map((action) => (
            <li key={action.id}>
              <button type="button" disabled={!hasEvents} onClick={() => syncCalendar(action.id, items[0])}>
                {action.label}
                <ChevronRight size={20} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      </section>

      {hasEvents && host}
    </div>
  );
}
