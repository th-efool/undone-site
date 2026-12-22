import type { CalendarSyncAction, CohortEvents, EventItem } from '../../../../models';

export function calendarActions(events: CohortEvents): CalendarSyncAction[] {
  return events.calendarSync?.length > 0
    ? events.calendarSync
    : [
        { id: 'google', label: 'Google Calendar', icon: '📅' },
        { id: 'apple', label: 'Apple / iCal', icon: '🍏' },
        { id: 'outlook', label: 'Outlook', icon: '📆' },
      ];
}

export function syncCalendar(actionId: string, event?: EventItem) {
  const description = event?.description || 'Cohort live session on Undone';

  if (actionId === 'google') {
    const text = encodeURIComponent(event?.title || 'Undone Cohort Session');
    const details = encodeURIComponent(description);
    window.open(
      `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${text}&details=${details}`,
      '_blank',
    );
    return;
  }

  const title = event?.title || 'Cohort Session';
  const ics = `BEGIN:VCALENDAR\nVERSION:2.0\nPRODID:-//Undone//Cohort Events//EN\nBEGIN:VEVENT\nSUMMARY:${title}\nDESCRIPTION:${description}\nEND:VEVENT\nEND:VCALENDAR`;
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'cohort-events.ics';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
