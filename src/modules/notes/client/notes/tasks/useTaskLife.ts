import { useEffect } from 'react';
import { carryAlong } from './carry';
import { keepReminding } from './reminders';

/** What the task list does by itself while Notes is open: follow the other devices, and remind. */
export function useTaskLife(userId: string | null) {
  useEffect(() => (userId ? carryAlong(userId) : undefined), [userId]);
  useEffect(keepReminding, []);
}
