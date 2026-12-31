'use client';

import React, { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { ChevronDown } from 'lucide-react';
import { SCENE_BACKGROUNDS, getBackground } from '../data/backgroundCatalog';
import { LANGUAGES } from '../data/languages';
import type { BackgroundId } from '../types';
import { createRoom } from '../utils/createRoom';
import { parseTags } from '../utils/parseTags';
import { STUDY_ROOM_LIMITS, type RoomListing } from '@/src/modules/studyroom/shared/studyroom/contracts';
import { openUpgradePrompt } from '@/src/client/components/global/UpgradePromptModal/UpgradePromptModal';
import { play } from '@undone/notes-board/feel';
import { useSideSwipe } from '@/src/client/feel/useSideSwipe';
import { Sheet } from './Sheet';
import ui from './ui.module.css';
import styles from './CreateRoomModal.module.css';

export interface CreateRoomModalProps {
  onClose: () => void;
  onRoomCreated?: (room: { id: string; slug: string; title: string }) => void;
}

const LISTINGS: readonly { id: RoomListing; label: string; note: string }[] = [
  { id: 'LISTED', label: 'Everyone', note: 'Anyone can find it and drop in.' },
  { id: 'UNLISTED', label: 'With the link', note: 'Hidden from the list. The link lets people in.' },
  { id: 'PRIVATE', label: 'Invited', note: 'Only people you give the invite link to.' },
];

export function CreateRoomModal({ onClose, onRoomCreated }: CreateRoomModalProps) {
  const router = useRouter();
  const request = useRef<{ intent: string; id: string } | null>(null);

  const [title, setTitle] = useState('');
  const [sceneId, setSceneId] = useState<BackgroundId>('lake-lodge');
  const [listing, setListing] = useState<RoomListing>('LISTED');
  const [showMore, setShowMore] = useState(false);
  const [cohortId, setCohortId] = useState('');
  const [description, setDescription] = useState('');
  const [mostSeats, setMostSeats] = useState<number>(STUDY_ROOM_LIMITS.CAPACITY_MAX);
  /** Null until somebody picks a number: then the room gets what the plan has. */
  const [chosenSeats, setCapacity] = useState<string | null>(null);
  const capacity = chosenSeats ?? String(Math.min(STUDY_ROOM_LIMITS.CAPACITY_DEFAULT, mostSeats));
  const [language, setLanguage] = useState('en');
  const [tagsInput, setTagsInput] = useState('');

  const [cohorts, setCohorts] = useState<Array<{ id: string; title: string }>>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const scene = getBackground(sceneId);

  // With a finger the picture is pushed aside for the next one.
  const picture = useRef<HTMLSpanElement>(null);
  const thumbs = useRef<HTMLDivElement>(null);
  const at = SCENE_BACKGROUNDS.findIndex(({ id }) => id === sceneId);
  const step = (by: number) => {
    setSceneId(SCENE_BACKGROUNDS[(at + by + SCENE_BACKGROUNDS.length) % SCENE_BACKGROUNDS.length].id);
    play(picture.current, [{ translate: `${by * 60}% 0` }, { translate: '0 0' }], 280);
  };
  const swipe = useSideSwipe({ left: { run: () => step(1) }, right: { run: () => step(-1) } });
  useEffect(() => {
    const [row, thumb] = [thumbs.current, thumbs.current?.children[at] as HTMLElement | undefined];
    row?.scrollTo?.({ left: thumb!.offsetLeft - (row.clientWidth - thumb!.offsetWidth) / 2, behavior: 'smooth' });
  }, [at]);

  useEffect(() => {
    let ignore = false;
    fetch('/api/studyroom/cohorts')
      .then((res) => (res.ok ? res.json() : { cohorts: [] }))
      .then((data) => {
        if (ignore) return;
        setCohorts(data.cohorts || []);
        if (data.seats) setMostSeats(data.seats);
      })
      .catch(() => {});
    return () => {
      ignore = true;
    };
  }, []);

  const handleSubmit = async (publishImmediately: boolean) => {
    setErrorMessage(null);

    const seats = Number(capacity);
    if (!Number.isInteger(seats) || seats < STUDY_ROOM_LIMITS.CAPACITY_MIN || seats > mostSeats) {
      setShowMore(true);
      setErrorMessage(`Seats must be between ${STUDY_ROOM_LIMITS.CAPACITY_MIN} and ${mostSeats}.`);
      return;
    }

    const input = {
      title: title.trim() || scene.label,
      description: description.trim() || undefined,
      scopeKind: cohortId ? ('COHORT' as const) : ('STANDALONE' as const),
      cohortId: cohortId || undefined,
      listing,
      capacity: chosenSeats === null ? undefined : seats,
      tags: parseTags(tagsInput),
      language,
      visualPresetId: sceneId,
      publishImmediately,
    };
    // A retry of the same room reuses its request id, so a lost response cannot create it twice.
    const intent = JSON.stringify(input);
    if (request.current?.intent !== intent) request.current = { intent, id: crypto.randomUUID() };

    setIsSubmitting(true);
    try {
      const room = await createRoom({ ...input, requestId: request.current.id });
      request.current = null;
      onClose();
      onRoomCreated?.(room);
      if (publishImmediately && room.slug) router.push(`/studyroom/${room.slug}`);
    } catch (err: unknown) {
      const e = err as { code?: string; status?: number; message?: string };
      if (e?.status === 403 || e?.status === 429) {
        openUpgradePrompt({
          code: e.code,
          message: e.message || 'Upgrade your Undone plan to create more study rooms.',
        });
      }
      setErrorMessage(err instanceof Error ? err.message : 'Could not create the room.');
      setIsSubmitting(false);
    }
  };

  return (
    <Sheet
      title="Create a room"
      variant="dialog"
      onClose={onClose}
      footer={
        <button type="submit" form="create-room-form" className={ui.primary} disabled={isSubmitting}>
          {isSubmitting ? 'Opening' : 'Open room'}
        </button>
      }
    >
      <form
        id="create-room-form"
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmit(true);
        }}
      >
        {/* The name is written straight onto the room it belongs to. */}
        <label className={styles.preview} {...swipe}>
          <span ref={picture} className={styles.picture} data-slide>{scene.image && <Image key={scene.id} src={scene.image} alt="" fill unoptimized sizes="480px" />}</span>
          <span className={ui.srOnly}>Room name</span>
          <input
            type="text"
            placeholder={scene.label}
            maxLength={STUDY_ROOM_LIMITS.TITLE_MAX_LENGTH}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={isSubmitting}
            autoComplete="off"
          />
          <span className={styles.previewHint}>Name it, or keep this one</span>
        </label>

        <div ref={thumbs} className={styles.scenes} role="radiogroup" aria-label="Scene">
          {SCENE_BACKGROUNDS.map((bg) => (
            <button
              key={bg.id}
              type="button"
              role="radio"
              aria-checked={sceneId === bg.id}
              aria-label={bg.label}
              title={bg.label}
              onClick={() => setSceneId(bg.id)}
              disabled={isSubmitting}
            >
              <Image src={bg.image!} alt="" fill unoptimized sizes="96px" style={{ objectPosition: bg.focalNarrow }} />
            </button>
          ))}
        </div>

        <div className={ui.section}>
          <h3 className={ui.heading}>Who can join</h3>
          <div className={ui.segments} role="radiogroup" aria-label="Who can join">
            {LISTINGS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={listing === id}
                onClick={() => setListing(id)}
                disabled={isSubmitting}
              >
                {label}
              </button>
            ))}
          </div>
          <p className={ui.note}>{LISTINGS.find((option) => option.id === listing)?.note}</p>
        </div>

        <button type="button" className={styles.more} aria-expanded={showMore} onClick={() => setShowMore(!showMore)}>
          <span>More options</span>
          <ChevronDown size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>

        {showMore && (
          <div className={styles.moreFields}>
            {cohorts.length > 0 && (
              <label className={ui.field}>
                Cohort
                <select className={ui.input} value={cohortId} onChange={(e) => setCohortId(e.target.value)} disabled={isSubmitting}>
                  <option value="">Not tied to a cohort</option>
                  {cohorts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className={ui.field}>
              What is it for?
              <textarea
                className={ui.input}
                placeholder="Quiet reading, cameras off"
                maxLength={STUDY_ROOM_LIMITS.DESCRIPTION_MAX_LENGTH}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={isSubmitting}
              />
            </label>
            <div className={ui.inline}>
              <label className={ui.field}>
                Seats
                <input
                  type="number"
                  inputMode="numeric"
                  min={STUDY_ROOM_LIMITS.CAPACITY_MIN}
                  max={mostSeats}
                  className={ui.input}
                  value={capacity}
                  onChange={(e) => setCapacity(e.target.value)}
                  disabled={isSubmitting}
                />
              </label>
              <label className={ui.field}>
                Language
                <select className={ui.input} value={language} onChange={(e) => setLanguage(e.target.value)} disabled={isSubmitting}>
                  {LANGUAGES.map(({ id, label }) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className={ui.field}>
              Tags, separated by commas
              <input
                type="text"
                className={ui.input}
                placeholder="maths, reading"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                disabled={isSubmitting}
              />
            </label>
            <button type="button" className={ui.text} onClick={() => void handleSubmit(false)} disabled={isSubmitting}>
              Save as a draft instead
            </button>
          </div>
        )}

        {errorMessage && (
          <p className={ui.error} role="alert">
            {errorMessage}
          </p>
        )}
      </form>
    </Sheet>
  );
}

export default CreateRoomModal;
