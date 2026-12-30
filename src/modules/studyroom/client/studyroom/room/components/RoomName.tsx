'use client';

import React, { useState } from 'react';
import { Pencil } from 'lucide-react';
import { STUDY_ROOM_LIMITS } from '@/src/modules/studyroom/shared/studyroom/contracts';

/** The name of the room. Whoever may change it writes on it right there. */
export function RoomName({ title, onRename }: { title: string; onRename?: (title: string) => void }) {
  const [text, setText] = useState<string | null>(null);
  if (!onRename) return <h1>{title}</h1>;
  if (text === null) return <h1><button type="button" title="Rename it" onClick={() => setText(title)}><span>{title}</span><Pencil size={13} strokeWidth={2} aria-hidden="true" /></button></h1>;
  const keep = () => { const next = text.trim(); setText(null); if (next && next !== title) onRename(next); };
  return (
    <form onSubmit={(event) => { event.preventDefault(); keep(); }}>
      <input
        data-bare-input aria-label="Name of the room" autoFocus autoComplete="off" enterKeyHint="done" value={text} maxLength={STUDY_ROOM_LIMITS.TITLE_MAX_LENGTH} size={Math.max(8, Math.min(32, text.length + 1))}
        onChange={(event) => setText(event.target.value)} onFocus={(event) => event.currentTarget.select()} onBlur={keep}
        onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); setText(null); } }}
      />
    </form>
  );
}
