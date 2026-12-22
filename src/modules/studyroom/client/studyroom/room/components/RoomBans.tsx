'use client';

import React, { useState } from 'react';
import type { RoomRestrictionDTO } from '@/src/modules/studyroom/shared/studyroom/contracts';
import ui from '../../components/ui.module.css';

export function RoomBans({ slug }: { slug: string }) {
  const [bans, setBans] = useState<RoomRestrictionDTO[] | null>(null);
  const [error, setError] = useState('');
  const base = `/api/studyroom/${encodeURIComponent(slug)}/restrictions`;

  const load = async () => {
    try {
      const res = await fetch(base, { cache: 'no-store' });
      if (!res.ok) throw new Error();
      const data: { restrictions: RoomRestrictionDTO[] } = await res.json();
      setBans(
        data.restrictions.filter((r) => r.action === 'BAN' && (!r.expiresAt || Date.parse(r.expiresAt) > Date.now()))
      );
      setError('');
    } catch {
      setBans([]);
      setError('Unable to read restrictions.');
    }
  };

  const lift = async (userId: string) => {
    try {
      const res = await fetch(`${base}/${encodeURIComponent(userId)}`, { method: 'DELETE' });
      if (!res.ok) throw new Error();
      await load();
    } catch {
      setError('Unable to lift this ban.');
    }
  };

  return (
    <section>
      <button
        type="button"
        className={ui.text}
        aria-expanded={bans !== null}
        onClick={() => (bans === null ? void load() : setBans(null))}
      >
        Banned people
      </button>
      {bans && (
        <>
          <ul className={ui.rows}>
            {bans.map((ban) => (
              <li key={ban.id} className={ui.row}>
                <span className={ui.rowMain}>{ban.userName}</span>
                <button type="button" className={ui.text} onClick={() => void lift(ban.userId)}>
                  Lift ban
                </button>
              </li>
            ))}
          </ul>
          <p className={ui.note} role="status">
            {error || (bans.length === 0 ? 'Nobody is banned.' : '')}
          </p>
        </>
      )}
    </section>
  );
}

export default RoomBans;
