'use client';

import { useRef, type CSSProperties } from 'react';
import { Check, Flame, Hand, Pointer, UserMinus } from 'lucide-react';
import { OPEN_ROOMS } from '@/src/modules/studyroom/shared/studyroom/openRooms';
import type { Today, TodayFriend, TodayPerson } from '../cards';
import { Creature, moodOf } from '../creature/Creature';
import { Confetti } from '../picture/Confetti';
import { lift, personUnder } from './lift';
import { callMe, studyingNow, touchOf, touchWords } from './who';
import styles from './Stage.module.css';

const PLUS = { shape: 'round', color: 'blue' } as const;
const still = (event: React.MouseEvent) => event.preventDefault();

/**
 * Me and my partners. Whoever is done for today is awake, whoever is not sleeps, whoever studies sits in their room. Touching somebody does the one
 * thing that makes sense now, their name opens our bracelet, and carrying myself over to somebody does the same as touching them.
 */
export function Stage({ data, waiting, picked, arrived, everybody, onTouch, onName, onOff, onMenu, onWaiting, onAdd }: {
  data: Today; /** Asked, or asking me. */ waiting: TodayFriend[]; /** About to be nudged. */ picked: readonly string[]; arrived: ReadonlySet<string>; everybody: boolean;
  onTouch: (person: TodayPerson) => void; onName: (person: TodayPerson) => void; onOff: (person: TodayPerson) => void; /** Right-click. */ onMenu: (person: TodayPerson, at: HTMLElement) => void; onWaiting: (friend: TodayFriend, at: HTMLElement) => void; onAdd: () => void;
}) {
  const { people, me } = data;
  const count = people.length + waiting.length;
  /** A finger that holds is about to carry somebody, so no menu then. */
  const finger = useRef(false);
  const pick = (event: React.PointerEvent<HTMLElement>, person: TodayPerson) => {
    finger.current = event.pointerType === 'touch';
    const mine = person.id === me.id;
    lift(event, {
      zones: mine || me.guest ? [] : [{ key: 'off', label: 'Off the stage', icon: UserMinus, danger: true, run: () => onOff(person) }],
      goal: (under) => {
        const el = personUnder(under);
        const other = people.find(({ id }) => id === el?.dataset.person);
        // Me on somebody, or somebody on me.
        if (!el || !other || other.id === person.id || (!mine && other.id !== me.id)) return null;
        const about = mine ? other : person;
        return { el, says: touchWords(touchOf(about, data), about.name), run: () => onTouch(about) };
      },
    });
  };
  const figure = (person: TodayPerson) => {
    const mine = person.id === me.id;
    const name = callMe(person, me.id);
    const nudging = picked.includes(person.id);
    const about = touchOf(person, data);
    const can = about.kind === 'nudge' || about.kind === 'cheer' || about.kind === 'join';
    const mood = nudging ? 'peek' : arrived.has(person.id) ? 'happy' : moodOf(person);
    return (
      <li key={person.id} className={styles.guy}>
        <button
          type="button" className={styles.figure} data-person={person.id} data-can={can || undefined} data-me={mine || undefined} data-arrived={arrived.has(person.id) || undefined} aria-pressed={nudging || undefined}
          aria-label={`${name}, ${person.line}. ${mine ? 'Change your creature' : touchWords(touchOf(person, data), person.name)}`}
          onClick={() => onTouch(person)} onPointerDown={(event) => pick(event, person)}
          onContextMenu={(event) => { event.preventDefault(); if (!mine && !document.documentElement.hasAttribute('data-carrying') && !finger.current) onMenu(person, event.currentTarget); }}
        >
          <Creature look={person.look} mood={mood} />
          {mood === 'sleep' && <i className={styles.zzz} aria-hidden="true">z<b>z</b></i>}
          {!mine && !me.guest && !nudging && (about.kind === 'nudge' || about.kind === 'cheer') && <i className={styles.hand} data-kind={about.kind} aria-hidden="true">{about.kind === 'nudge' ? <Pointer /> : <Hand />}</i>}
          {!mine && <span className={styles.does} aria-hidden="true">{can ? touchWords(about, person.name) : person.in && person.cheered ? 'High fived' : person.nudged ? 'Nudged' : null}</span>}
          {mine && !me.dressed && <span className={styles.bubble}>Pick your look</span>}
        </button>
        <button type="button" className={styles.name} onClick={() => onName(person)} aria-label={mine ? 'Your streak and goal' : `${name}. Your bracelet`}>
          <b>{name}{person.streak > 1 && <i aria-label={`${person.streak} days in a row`}><Flame aria-hidden="true" />{person.streak}</i>}</b>
          {mine || person.room ? null : person.excuse && !person.in ? <small>{person.line}</small>
              : person.in && person.inAt ? <small><Check aria-hidden="true" />{person.line.replace('done at ', '')}</small>
                : person.nudged && !person.in ? <small><Pointer aria-hidden="true" />nudged</small>
                  : person.away && !person.in ? <small>{person.away} days away</small> : null}
        </button>
      </li>
    );
  };
  return (
    <section className={styles.stage} data-stage data-size={count < 5 ? 'few' : count > 8 ? 'many' : undefined} aria-label="You and your partners">
      <ul className={styles.people}>
        {studyingNow(people).map(({ room, people: group }) => (room ? (
          <li key={room.slug} className={styles.room} style={{ '--room': `url(${sceneOf(room.slug)})` } as CSSProperties}>
            <span className={styles.tag}>{room.title}</span>
            <ul>{group.map(figure)}</ul>
          </li>
        ) : figure(group[0])))}
        {waiting.map((friend) => {
          const asking = friend.state === 'asking';
          return (
            <li key={friend.id} className={styles.guy}>
              <button type="button" className={styles.figure} aria-haspopup="menu" aria-label={asking ? `${friend.name} wants to be partners. Answer` : `${friend.name} has not answered yet`} onClick={(event) => onWaiting(friend, event.currentTarget)} onContextMenu={still}>
                <Creature look={friend.look} outline={!asking} />
                {asking && <span className={styles.bubble}>Partners?</span>}
              </button>
              <span className={styles.name}><b>{friend.name}</b>{!asking && <small>asked</small>}</span>
            </li>
          );
        })}
        {!me.guest && (
          <li className={styles.guy} data-add>
            <button type="button" className={styles.figure} onClick={onAdd} aria-label="Add a partner" onContextMenu={still}><Creature look={PLUS} outline plus /></button>
            <span className={styles.name} data-plus><b>Add</b></span>
          </li>
        )}
      </ul>
      {everybody && <Confetti />}
    </section>
  );
}

/** An always-open room has a picture of its own; one that somebody made borrows the lake. */
const sceneOf = (slug: string) => `/images/studyrooms/scenes/${(OPEN_ROOMS.find((room) => room.slug === slug) ?? OPEN_ROOMS[0]).sceneId}.webp`;
