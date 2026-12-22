'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import { Check, ChevronRight } from 'lucide-react';
import { useUnifiedTasks } from '@/src/client/hooks/useUnifiedTasks';
import type { StudyRoomCardDTO } from '@/src/modules/studyroom/shared/studyroom/contracts';
import styles from './HomeExtras.module.css';

async function getRooms(signal: AbortSignal): Promise<StudyRoomCardDTO[]> {
  try {
    const response = await fetch('/api/studyroom?format=v2&tab=discover&limit=4', { signal });
    return response.ok ? (await response.json()).rooms ?? [] : [];
  } catch {
    return [];
  }
}

/** Compact entry: /studyroom has no tab of its own on mobile. The link works even when the preview fails. */
export function StudyRoomsEntry() {
  const { data: rooms = [] } = useQuery({
    queryKey: ['home', 'study-rooms'],
    queryFn: ({ signal }) => getRooms(signal),
    staleTime: 60_000,
  });
  const online = rooms.reduce((total, room) => total + room.onlineCount, 0);

  return (
    <Link href="/studyroom" className={styles.rooms}>
      <span className={styles.roomsTitle}>Study rooms</span>
      <span className={styles.roomsRow}>
        {rooms.some((room) => room.thumbnail) && (
          <span className={styles.stack} aria-hidden="true">
            {rooms.filter((room) => room.thumbnail).map((room) => (
              <Image key={room.id} src={room.thumbnail} alt="" width={36} height={36} />
            ))}
          </span>
        )}
        <span>{online > 0 ? `${online} learning together now` : 'Focus together, live'}</span>
      </span>
      <ChevronRight size={20} aria-hidden="true" className={styles.chevron} />
    </Link>
  );
}

/** The learner's own pending tasks from today on. Nothing is shown when there are none. */
export function ComingUp() {
  const { data: session } = useSession();
  const { tasks, toggleTask } = useUnifiedTasks();
  if (!session?.user) return null;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const upcoming = tasks
    .map((task) => ({ ...task, date: new Date(task.year, task.month, task.day) }))
    .filter((task) => task.status === 'pending' && task.date >= today)
    .sort((a, b) => a.date.getTime() - b.date.getTime())
    .slice(0, 3);
  if (!upcoming.length) return null;

  return (
    <section aria-labelledby="coming-up">
      <h2 id="coming-up" className={styles.heading}>Coming up</h2>
      <ul className={styles.tasks}>
        {upcoming.map((task) => (
          <li key={task.id} className={styles.task}>
            <button type="button" onClick={() => toggleTask(task.id)} aria-label={`Mark ${task.title} done`}>
              <Check size={16} aria-hidden="true" />
            </button>
            <span className={styles.taskTitle}>{task.title}</span>
            <span className={styles.taskDate}>
              {task.date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
              {task.timeStr && `, ${task.timeStr}`}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
