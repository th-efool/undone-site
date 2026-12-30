import { creationSignInUrl } from '@/src/modules/auth-user/shared/auth/returnTo';
import { SOCIAL_PATH } from '@/src/modules/messaging/shared/chat';
import { badgeOf } from '../badges';
import { BEADS } from '../bracelet';
import type { FeedItem, TodayFriend, TodayPerson } from '../cards';
import { moodOf, type Mood } from '../creature/Creature';
import { gradeName, numeral, wearsAt, type Grade } from '../grades';
import { WEAR_NAMES, type Look } from '../look';
import { isMissing } from '../partners';
import { MILESTONES, addDays } from '../rules';
import { listOf } from '../stage';
import { PARTNER_CHIPS, type Chip } from '../today/Chips';
import type { Kind, Scene } from './engine';

const PARTNERS_ENOUGH = 3;
const TO_GREET = 3;
const TO_PARTY = 3;
const THANKED_MS = 2 * 86_400_000;
type Somebody = Pick<TodayPerson | TodayFriend, 'id' | 'look'>;
const one = ({ id, look }: Somebody, mood: Mood) => ({ id, look, mood });
const everyone = ({ data }: Scene) => [...data.people.slice(1), ...data.friends];
const looks = (scene: Scene, id: string, mood: Mood) => everyone(scene).filter((person) => person.id === id).map((person) => one(person, mood));
const mine = ({ data }: Scene, mood: Mood) => one(data.people[0], mood);
const days = (count: number) => `${count} day${count === 1 ? '' : 's'}`;

/** What a friend pulled off, for a title. Null when it is only worth a line in the feed. */
const BIG: Readonly<Record<string, { from: number; says: (name: string, n: number) => readonly (readonly [string])[] }>> = {
  GRADE: { from: 3, says: (name, n) => [[`${name} reached grade ${numeral(n as Grade)}`], [`Grade ${numeral(n as Grade)} for ${name}`]] },
  BRACELET: { from: 0, says: (name) => [[`${name} finished a bracelet`], [`A whole bracelet for ${name}`]] },
  FINISHED: { from: 0, says: (name) => [[`${name} finished a whole course`], [`${name} made it to the end of a course`]] },
  STREAK: { from: 30, says: (name, n) => [[`${name}: ${n} days in a row`], [`${n} days in a row for ${name}`]] },
  WON_BACK: { from: 14, says: (name, n) => [[`${name} won ${n} days back`], [`${name} saved all ${n} days`]] },
};
const bigOf = ({ what, words }: FeedItem) => what.map((what, index) => ({ big: BIG[what.kind], what, n: what.n ?? 0, words: words[index] ?? words[0] })).find(({ big, n }) => big && n >= big.from);

export const gifts = (from: Grade, to: Grade) => Array.from({ length: to - from }, (_, index) => wearsAt((from + index + 1) as Grade)).flat();

/** Everything this page could bring up, the most pressing first. A new idea is one more entry here; how often and how loudly is not its business. */
export const KINDS: readonly Kind[] = [
  {
    id: 'guest-sign-up', family: 'setup', slot: 'banner', base: 100, again: 1, asks: true,
    find: (scene) => [{ say: [['Keep this creature?'], ['Friends can’t find you yet']], main: { label: 'Make an account', deed: { do: 'go', href: creationSignInUrl(SOCIAL_PATH) } }, who: [mine(scene, 'awake')] }],
  },
  {
    id: 'partner-ask', family: 'friends', slot: 'full', small: true, base: 95, again: 'once',
    find: (scene) => scene.data.friends.filter(({ state }) => state === 'asking').map((friend) => ({
      key: friend.id, rush: 5, who: [mine(scene, 'awake'), one(friend, 'happy')],
      say: [[`${friend.name} wants to be partners`], [`Partners with ${friend.name}?`]], chips: PARTNER_CHIPS,
      main: { label: 'Yes, be partners', deed: { do: 'act', actions: [{ action: 'partner', userId: friend.id, on: true }], say: `You and ${friend.name} are partners now.` } },
      other: { label: 'Not now', deed: { do: 'act', actions: [{ action: 'partner', userId: friend.id, on: false }] } },
    })),
  },
  {
    id: 'grade-up', family: 'party', slot: 'full', small: true, base: 92, again: 'once',
    find: (scene) => {
      const { memory, data: { me, people: [self] } } = scene;
      const grade = self.rank!.grade;
      if (!memory.grade || grade <= memory.grade) return [];
      const [wear] = gifts(memory.grade, grade).slice(-1);
      const look: Look = wear ? { ...self.look, wear } : self.look;
      const chips: Chip[] = [...(wear ? [{ icon: 'wear' as const, text: WEAR_NAMES[wear] }] : []), { icon: 'frame', text: 'New frame' }];
      return [{
        key: String(grade), grade, prop: { grade }, confetti: true, who: [{ id: me.id, look, mood: 'happy' }],
        say: [[`Grade ${numeral(grade)}: ${gradeName(grade)}`], [`You’re at grade ${numeral(grade)} now`]], chips,
        main: wear ? { label: 'Wear it', deed: { do: 'act', actions: [{ action: 'look', look }] } } : { label: 'See my grade', deed: { do: 'open', sheet: 'grades' } },
        other: { label: wear ? 'Later' : 'Nice' },
      }];
    },
  },
  {
    id: 'bracelet-closed', family: 'party', slot: 'full', small: true, base: 90, again: 'once',
    find: (scene) => scene.data.people.filter(({ bracelet }) => bracelet && bracelet.beads.length >= BEADS && bracelet.beads.at(-1)!.day === scene.today).map((person) => ({
      key: `${person.id}:${person.bracelet!.finished + 1}`, prop: { bracelet: person.id }, confetti: true, who: [mine(scene, 'happy'), one(person, 'happy')],
      say: [[`You and ${person.name} finished a bracelet`], [`The last bead with ${person.name}`]], chips: [{ icon: 'day', figure: String(BEADS), text: 'days together' }],
      main: person.cheered ? { label: 'Look at it', deed: { do: 'open', sheet: 'bracelet', id: person.id } } : { label: `High five ${person.name}`, deed: { do: 'act', actions: [{ action: 'cheer', userId: person.id }], say: `${person.name} has your high five.` } },
    })),
  },
  {
    id: 'streak-waiting', family: 'study', slot: 'full', base: 88, again: 1,
    find: (scene) => {
      const { lost, done } = scene.data.me;
      if (!lost || done) return [];
      return [{
        rush: scene.hour >= 18 ? 10 : 0, who: [mine(scene, 'peek')],
        say: [[`Save your ${lost.streak} days`], [`${lost.streak} days, still yours`]], chips: [{ icon: 'play', figure: String(lost.piecesLeft), text: `piece${lost.piecesLeft === 1 ? '' : 's'} today` }],
        main: { label: 'Start learning', deed: { do: 'go', href: '/play' } }, other: lost.covered ? { label: 'Bring them back', deed: { do: 'act', actions: [{ action: 'rescue' }] } } : undefined,
      }];
    },
  },
  {
    id: 'friend-party', family: 'party', slot: 'full', small: true, base: 84, again: 'once',
    find: (scene) => {
      const items = scene.feed.flatMap((item) => { const big = item.cheer === 'yes' && !scene.memory.said[`friend-party:${item.id}`] ? bigOf(item) : undefined; return big ? [{ item, ...big }] : []; }).slice(0, TO_PARTY);
      if (!items.length) return [];
      const [{ item, big, n }] = items;
      const names = items.map(({ item: { person } }) => person.name);
      return [{
        key: item.id, covers: items.slice(1).map((one) => one.item.id), confetti: true, who: items.map(({ item: { person: { id }, look } }) => ({ id, look, mood: 'happy' as const })),
        say: items.length === 1 ? big.says(item.person.name, n) : [['Good news'], [`${names.length} friends to be proud of`]],
        ...(items.length > 1 && { list: items.map(({ item: { person, look }, words, what }) => ({ id: person.id, name: person.name, look, words, what })) }),
        main: { label: items.length === 1 ? `High five ${names[0]}` : 'High five all', deed: { do: 'act', actions: items.map(({ item: { person } }) => ({ action: 'cheer', userId: person.id })), say: `${listOf(names)} ${names.length > 1 ? 'have' : 'has'} your high five.` } },
      }];
    },
  },
  {
    id: 'promise-ask', family: 'friends', slot: 'full', small: true, base: 82, again: 'once',
    find: (scene) => scene.data.promises.filter(({ state }) => state === 'asked').map(({ id, with: { id: friend, name }, title }) => ({
      key: id, who: [mine(scene, 'awake'), ...looks(scene, friend, 'happy')],
      say: [[`${name} wants to promise something`], [`Are you in with ${name}?`]], chips: [{ icon: 'promise', text: title }, { icon: 'heart', text: 'A heart on your bracelet' }],
      main: { label: 'I’m in', deed: { do: 'act', actions: [{ action: 'answer-pledge', pledgeId: id, accept: true }] } }, other: { label: 'Not this time', deed: { do: 'act', actions: [{ action: 'answer-pledge', pledgeId: id, accept: false }] } },
    })),
  },
  {
    id: 'promise-kept', family: 'party', slot: 'full', small: true, base: 80, again: 'once',
    find: (scene) => scene.data.promises.filter(({ state }) => state === 'kept').map(({ id, with: { id: friend, name } }) => ({
      key: id, confetti: true, who: [mine(scene, 'happy'), ...looks(scene, friend, 'happy')],
      say: [[`You and ${name} kept it`], [`Promise kept with ${name}`]], chips: [{ icon: 'heart', text: 'A heart on your bracelet' }], main: { label: 'Promise again', deed: { do: 'chat', userId: friend } },
    })),
  },
  {
    id: 'present', family: 'friends', slot: 'full', small: true, base: 78, again: 'once',
    find: (scene) => scene.data.presents.map(({ id, from }) => ({
      key: id, who: [mine(scene, 'happy'), ...looks(scene, from.id, 'happy')],
      say: [[`${from.name} left you something`], [`Something from ${from.name}`]], main: { label: 'Open it', deed: { do: 'chat', userId: from.id } },
    })),
  },
  {
    id: 'nudged', family: 'friends', slot: 'banner', base: 76, again: 'once',
    find: (scene) => (scene.data.me.done ? [] : scene.data.toMe.filter(({ kind, answered, at }) => kind === 'NUDGE' && !answered && scene.now - Date.parse(at) < 86_400_000)).map(({ id, from, line }) => ({
      key: id, who: looks(scene, from.id, 'peek'), say: [[`${from.name} nudged you`, `“${line}”`]], main: { label: 'Answer', deed: { do: 'chat', userId: from.id } },
    })),
  },
  {
    id: 'grade-start', family: 'party', slot: 'full', small: true, base: 74, again: 'once',
    find: (scene) => {
      const { grade } = scene.data.people[0].rank!;
      if (scene.memory.grade || grade < 2) return [];
      return [{
        key: 'once', grade, prop: { grade }, who: [mine(scene, 'happy')], say: [[`You’re at grade ${numeral(grade)} already`]], chips: [{ icon: 'wear', text: 'Things to wear' }, { icon: 'frame', text: 'A frame' }],
        main: { label: 'See what I got', deed: { do: 'open', sheet: 'creature' } },
      }];
    },
  },
  {
    id: 'they-high-fived', family: 'party', slot: 'banner', base: 70, again: 'once',
    find: (scene) => {
      const cheers = scene.data.toMe.filter(({ kind, at }) => kind === 'CHEER' && scene.now - Date.parse(at) < THANKED_MS);
      if (!cheers.length) return [];
      const names = [...new Set(cheers.map(({ from }) => from.name))];
      const all = names.length > 3 ? `${names[0]}, ${names[1]} and ${names.length - 2} more` : listOf(names);
      return [{ key: cheers[0].id, who: cheers.slice(0, 3).flatMap(({ from }) => looks(scene, from.id, 'happy')), say: [[`${all} high fived you`, `“${cheers[0].line}”`], [`High five from ${all}`, `“${cheers[0].line}”`]], main: { label: names.length === 1 ? 'Reply' : 'Nice', deed: names.length === 1 ? { do: 'chat', userId: cheers[0].from.id } : { do: 'act', actions: [] } } }];
    },
  },
  {
    id: 'promise-tight', family: 'study', slot: 'banner', base: 66, again: 1,
    find: (scene) => scene.data.promises.filter(({ state, mineToday, toGo, daysLeft }) => state === 'active' && !mineToday && toGo > 0 && daysLeft <= toGo + 1).map(({ id, with: { name, id: friend }, toGo, daysLeft }) => ({
      key: id, rush: scene.hour >= 18 ? 10 : 0, who: looks(scene, friend, 'awake'), say: [[`Today counts for you and ${name}`, `${toGo} to do, ${days(daysLeft)} left`]], main: { label: 'Start learning', deed: { do: 'go', href: '/play' } },
    })),
  },
  {
    id: 'last-beads', family: 'study', slot: 'banner', base: 60, again: 1, asks: true,
    find: (scene) => scene.data.people.slice(1).flatMap((person) => {
      const left = BEADS - person.bracelet!.beads.length;
      const { me } = scene.data;
      if (left < 1 || left > 2 || (me.done && !person.lines.length)) return [];
      return [{
        key: person.id, who: [one(person, moodOf(person))], say: [[left === 1 ? `Last bead with ${person.name}` : `2 beads to go with ${person.name}`]] as const,
        main: me.done ? { label: `Nudge ${person.name}`, deed: { do: 'act' as const, actions: [{ action: 'nudge' as const, userId: person.id, line: person.lines[0] }], say: `${person.name} has your nudge.` } } : { label: 'Start learning', deed: { do: 'go' as const, href: '/play' } },
      }];
    }),
  },
  {
    id: 'missing', family: 'friends', slot: 'full', small: true, base: 58, again: 7, asks: true,
    find: (scene) => {
      const gone = everyone(scene).filter((friend) => isMissing(friend.away) && friend.lines.length > 0).slice(0, TO_GREET);
      if (!gone.length) return [];
      const [{ name, away }] = gone;
      return [{
        rush: Math.min(10, away! - 5), who: gone.map((friend) => one(friend, 'sleep')),
        say: gone.length === 1 ? [[`${name} hasn’t been here lately`], [`It’s been quiet without ${name}`]] : [[`${listOf(gone.map((friend) => friend.name))} are missing`], ['A few friends are missing']],
        chips: gone.length === 1 ? [{ icon: 'day', figure: String(away), text: `day${away === 1 ? '' : 's'} away` }] : undefined,
        main: { label: 'Say hello', deed: { do: 'open', sheet: 'hello', ids: gone.map(({ id }) => id) } },
      }];
    },
  },
  {
    id: 'my-streak', family: 'party', slot: 'banner', base: 57, again: 'once',
    find: (scene) => {
      const { me } = scene.data;
      return me.done && MILESTONES[me.streak] ? [{ key: `${me.streak}:${scene.today}`, who: [mine(scene, 'happy')], say: [[`${me.streak} days in a row`]], main: { label: 'Share a picture', deed: { do: 'share' } } }] : [];
    },
  },
  {
    id: 'find-partner', family: 'friends', slot: 'full', small: true, base: 56, again: 14, asks: true,
    find: (scene) => {
      const { people, friends } = scene.data;
      const free = friends.filter((friend) => friend.state === 'none' && !friend.private);
      if (!free.length || people.length > PARTNERS_ENOUGH || friends.some(({ state }) => state !== 'none')) return [];
      return [{
        // Nobody at all matters more than one more.
        rush: people.length === 1 ? 10 : 0, who: free.slice(0, 3).map((friend) => one(friend, moodOf(friend))),
        say: [['Who do you want next to you?'], ['There’s room next to you']], chips: PARTNER_CHIPS, main: { label: 'Pick a partner', deed: { do: 'open', sheet: 'partner' } },
      }];
    },
  },
  {
    id: 'bring-friend', family: 'setup', slot: 'full', small: true, base: 54, again: 7, asks: true,
    find: (scene) => (scene.data.people.length === 1 && !scene.data.friends.length ? [{
      who: [mine(scene, 'awake')], say: [['It’s more fun with a friend'], ['Somebody comes to mind?']], main: { label: 'Send my link', deed: { do: 'invite' } },
    }] : []),
  },
  {
    id: 'new-badge', family: 'party', slot: 'banner', base: 52, again: 'once',
    find: (scene) => scene.data.badges.flatMap(({ key, tier }) => { const badge = badgeOf(key); return badge ? [{ key: `${key}:${tier}`, who: [mine(scene, 'happy')], say: [[`New badge: ${badge.name}`]] as const, main: { label: 'Look', deed: { do: 'go' as const, href: '/u' } } }] : []; }),
  },
  {
    id: 'our-week', family: 'party', slot: 'banner', base: 46, again: 7,
    find: (scene) => (scene.monday ? scene.data.people.slice(1) : []).flatMap((person) => {
      const count = person.bracelet!.beads.filter(({ day }) => day >= addDays(scene.today, -7) && day < scene.today).length;
      return count < 4 ? [] : [{ key: person.id, rush: count - 4, who: [mine(scene, 'happy'), one(person, moodOf(person))], say: [[`You and ${person.name}: ${count} days last week`]] as const, main: { label: 'Look at it', deed: { do: 'open' as const, sheet: 'bracelet' as const, id: person.id } } }];
    }),
  },
  {
    id: 'push', family: 'setup', slot: 'banner', base: 44, again: 30, asks: true,
    find: (scene) => (scene.canPush && scene.data.toMe.length ? [{ who: looks(scene, scene.data.toMe[0].from.id, 'awake'), say: [['Hear it when a friend nudges you?']], main: { label: 'Yes', deed: { do: 'push' } } }] : []),
  },
  {
    id: 'our-word', family: 'friends', slot: 'banner', base: 40, again: 30, asks: true,
    find: (scene) => scene.data.people.slice(1).filter(({ bracelet }) => bracelet!.beads.length >= 5 && !bracelet!.word).slice(0, 1).map((person) => ({
      who: [one(person, moodOf(person))], say: [[`Name your bracelet with ${person.name}`]], main: { label: 'Pick a word', deed: { do: 'open', sheet: 'bracelet', id: person.id } },
    })),
  },
];
