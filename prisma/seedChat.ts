// The messages of the dev people, seen from Maya: a long talk with Lena, a short one with Arjun, two groups, somebody who asks, an invitation, notes to herself. Tom is a friend she has not written to yet.
// Written afresh on every run: only the chats made here, which are the ones with this prefix and the two direct ones.
import { readFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import { prisma } from '../src/server/infrastructure/db/postgres/client';
import type { CardLine } from './seedSocial';

const PREFIX = 'dev_chat_';
/** Pictures the app itself shows, so they stay. */
const PHOTOS = {
  sea: { path: 'public/images/studyrooms/scenes/seaside.webp', width: 2400, height: 1500 }, ruins: { path: 'public/images/studyrooms/scenes/aqueduct.webp', width: 2400, height: 1375 },
  window: { path: 'public/images/studyrooms/scenes/rainy-window.webp', width: 1820, height: 1024 }, moon: { path: 'public/images/studyrooms/scenes/night-sky.webp', width: 2400, height: 1500 },
};
const HOUR = 3_600_000;

type File = { photo: keyof typeof PHOTOS } | { voice: number };
interface Line {
  who: string; ago: number; text?: string; files?: File[]; poll?: object; service?: { what: string; whom?: string[]; text?: string }; card?: CardLine['card'];
  /** How many lines up the one it answers is. */
  answers?: number; likes?: [emoji: string, ...who: string[]][]; votes?: Record<string, number>; edited?: true; pinned?: true;
}
interface Talk {
  key: string; people: string[]; lines: Line[]; title?: string; place?: string; asked?: string; saved?: true;
  /** What each of them has not read, and how they keep it. Whoever is missing has read all of it. */
  kept?: Record<string, { unread?: number; draft?: string; muted?: true; pinned?: true }>;
  invites?: [from: string, to: string][];
}

const say = (who: string, ago: number, text: string, more: Partial<Line> = {}): Line => ({ who, ago, text, ...more });
const TALKS: Talk[] = [
  {
    key: 'lena', people: ['maya', 'lena'], kept: { maya: { unread: 3, pinned: true } }, lines: [
      say('lena', 218, 'you will not believe who is on my balcony'), say('maya', 217.9, 'the pigeon'), say('lena', 217.8, 'THE PIGEON'), say('lena', 217.7, 'he brought a friend', { likes: [['😂', 'maya']] }),
      say('maya', 194, 'Did you name them'), say('lena', 193.5, 'Gary and Also Gary'), say('maya', 193.4, 'strong names', { likes: [['❤️', 'lena']] }),
      say('maya', 146, 'We made it to the sea! Four trains and one very serious sandwich'), { who: 'maya', ago: 145.9, files: [{ photo: 'sea' }, { photo: 'ruins' }], likes: [['😮', 'lena']] },
      say('lena', 145, 'That is not the sea, that is a postcard'), say('lena', 144.9, 'bring me a rock'), say('maya', 144.5, 'what kind of rock'), say('lena', 144.4, 'surprise me'),
      say('maya', 121, 'I have the rock. It looks a bit like your uncle.', { edited: true, likes: [['😂', 'lena']] }), say('lena', 120.8, 'which uncle', { answers: 1 }), say('maya', 120.7, 'you know which uncle'),
      say('lena', 74, 'What do you put in the lentil thing? Mine tastes of warm water'), say('maya', 73.8, '**Lemon.** At the very end. And more salt than feels polite'), say('lena', 73.7, 'I was afraid you would say lemon'), say('lena', 71, 'ok it was the lemon', { likes: [['🔥', 'maya']] }),
      { who: 'maya', ago: 50, files: [{ voice: 7 }] }, say('lena', 49.8, 'I listened to that three times and I still think you are wrong about geese'), say('maya', 49.7, 'Everyone is wrong about geese, that is their power'),
      say('maya', 26, 'Are you coming on Saturday? Arjun is making the bread'), say('lena', 25.8, 'The good bread or the brave bread'), say('maya', 25.7, 'He said ||there is a fig in it||'), say('lena', 25.6, 'I will be there at noon', { likes: [['❤️', 'maya']] }),
      say('maya', 5, 'Is it raining at yours'), say('lena', 4.8, 'Sideways'), say('lena', 1.2, 'Gary is back'), { who: 'lena', ago: 1.1, files: [{ photo: 'window' }] }, say('lena', 0.6, 'and he has eaten the basil'),
    ],
  },
  {
    key: 'arjun', people: ['maya', 'arjun'], kept: { maya: { draft: 'Only if you bring the jumper back' }, arjun: { unread: 1 } }, lines: [
      say('arjun', 98, 'Do you still have my green jumper'), say('maya', 97, 'I have *a* green jumper'), say('arjun', 96.9, 'Maya'), say('maya', 96.8, 'it is very warm, thank you for asking'),
      say('arjun', 30, 'The starter has escaped the jar again'), say('maya', 29.5, 'Name it and it will behave'), say('arjun', 29.4, 'It is called Doughlores', { likes: [['😂', 'maya']] }),
      say('arjun', 7, 'This is the bakery I meant https://www.openstreetmap.org/node/240109189'), say('maya', 6.5, 'See you there at seven'),
    ],
  },
  {
    key: 'owls', title: 'Night owls', place: 'night', people: ['maya', 'lena', 'arjun', 'tom'], kept: { maya: { unread: 2 }, tom: { unread: 4 } }, lines: [
      { who: 'maya', ago: 120, service: { what: 'made', text: 'Night owls' } }, say('maya', 119.9, 'For everybody who is awake when they said they would not be'), say('tom', 119, 'It is ten past nine', { likes: [['😂', 'maya', 'lena']] }),
      say('maya', 100, 'Saturday, noon, my place. Bring a chair if you want to sit on one', { pinned: true, likes: [['👍', 'lena', 'arjun', 'tom']] }), { who: 'maya', ago: 99.9, service: { what: 'pinned', text: 'Saturday, noon, my place. Bring a chair if you want to sit on one' } },
      { who: 'lena', ago: 52, poll: { question: 'What are we watching', options: ['The one with the submarine', 'The one with the dog', 'We talk over it anyway'], hidden: false, many: false, quiz: null, closed: false }, votes: { maya: 1, arjun: 2, tom: 1 } },
      say('arjun', 51, 'The dog had better be fine at the end'), say('lena', 50.9, 'The dog is always fine', { answers: 1 }), { who: 'tom', ago: 28, files: [{ photo: 'moon' }] }, say('tom', 27.9, 'Moon tonight. No reason, it is just there'),
      say('arjun', 3, 'I am bringing two breads'), say('tom', 2.5, '@maya do you own a bread knife or should I cycle with one'),
    ],
  },
  {
    key: 'flat', title: 'Flat 4B', place: 'canal', people: ['kai', 'maya', 'lena', 'ines'], kept: { maya: { unread: 24, muted: true } }, lines: [
      { who: 'kai', ago: 300, service: { what: 'made', text: 'Flat 4B' } }, say('kai', 299, 'Whose bike is in the bath'), say('ines', 298, 'It was dirty'),
      ...['The bins are out', 'Which bins', 'All of the bins', 'It is Tuesday', 'It is Wednesday', 'Then the bins are out for fun', 'Has anyone seen the big pan', 'Define big', 'The one you could bathe a cat in', 'Why would you say it like that', 'The cat is fine', 'WE HAVE A CAT?', 'No', 'It visits',
        'I found the big pan', 'Where', 'Under the cat', 'The heating makes a noise like a whale', 'Leave him, he is singing', 'Someone rang and asked for Bernard', 'We are all Bernard', 'Who ate the olives', 'Bernard', 'New olives on the shelf, hands off'].map((text, index) => say(['kai', 'ines', 'lena'][index % 3], 40 - index * 1.6, text)),
    ],
  },
  { key: 'nora', people: ['nora', 'maya'], asked: 'maya', kept: { maya: { unread: 1 } }, lines: [say('nora', 9, 'Hi! I think we take the same night bus. You laughed at the same sign as me')] },
  { key: 'geese', title: 'Goose watch', place: 'meadow', people: ['kai', 'ines'], invites: [['kai', 'maya']], lines: [{ who: 'kai', ago: 20, service: { what: 'made', text: 'Goose watch' } }, say('kai', 19.9, 'Eleven of them today. One looked at me')] },
  { key: 'notes', people: ['maya'], saved: true, lines: [say('maya', 80, 'Milk, lemons, the good salt'), say('maya', 31, 'Ask Arjun about the oven thing')] },
];

/** A hummed tune, 8 bits at 8000 a second, and what it looks like. */
function hum(seconds: number) {
  const size = seconds * 8000;
  const loud = (second: number) => (0.35 + 0.65 * Math.abs(Math.sin(second * 2.1) * Math.sin(second * 0.7 + 1))) * Math.min(1, second * 4, (seconds - second) * 4);
  const bytes = Buffer.alloc(44 + size);
  bytes.write('RIFF', 0); bytes.writeUInt32LE(36 + size, 4); bytes.write('WAVEfmt ', 8); bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(8000, 24); bytes.writeUInt32LE(8000, 28); bytes.writeUInt16LE(1, 32); bytes.writeUInt16LE(8, 34); bytes.write('data', 36); bytes.writeUInt32LE(size, 40);
  for (let i = 0; i < size; i++) bytes[44 + i] = 128 + Math.round(60 * loud(i / 8000) * Math.sin((i / 8000) * 2 * Math.PI * [262, 294, 330, 294, 349, 330, 262][Math.floor(i / 4000) % 7]));
  return { bytes, wave: Array.from({ length: 48 }, (_, i) => Math.round(100 * loud(((i + 0.5) / 48) * seconds))) };
}

async function clearChat(ids: Record<string, string>, db: mongoose.mongo.Db) {
  const pair = (a: string, b: string) => [ids[a], ids[b]].sort().join(':');
  const mine = { OR: [{ id: { startsWith: PREFIX } }, { directKey: { in: [...['lena', 'arjun', 'nora', 'tom'].map((key) => pair('maya', key)), `saved:${ids.maya}`] } }] };
  const files = await prisma.chatAttachment.findMany({ where: { channel: { conversation: mine } }, select: { storageKey: true } });
  const chats = await prisma.channel.findMany({ where: { conversation: mine }, select: { id: true } });
  await prisma.notification.deleteMany({ where: { scopeType: 'conversation', scopeId: { in: chats.map(({ id }) => id) } } });
  await prisma.conversation.deleteMany({ where: mine });
  if (!files.length) return;
  const gone = files.map(({ storageKey }) => new mongoose.mongo.ObjectId(storageKey.split(':')[0]));
  await db.collection('chat_files.files').deleteMany({ _id: { $in: gone } });
  await db.collection('chat_files.chunks').deleteMany({ files_id: { $in: gone } });
}

/** `cards`: what seedSocial.ts put between Maya and a friend, by the key of their chat. */
export async function seedChat(ids: Record<string, string>, cards: Record<string, CardLine[]>) {
  // First of all: without MongoDB there are no photos, and then the old chats had better stay.
  const db = (await mongoose.connect(process.env.MONGODB_URI!, { serverSelectionTimeoutMS: 5000 })).connection.db!;
  await clearChat(ids, db);
  const now = Date.now();
  const bucket = new mongoose.mongo.GridFSBucket(db, { bucketName: 'chat_files', chunkSizeBytes: 4_000_000 });
  const keep = (bytes: Buffer) => new Promise<string>((resolve, reject) => { const stream = bucket.openUploadStream('dev'); stream.once('finish', () => resolve(stream.id.toHexString())).once('error', reject).end(bytes); });

  for (const { key, people, lines: said, title, place, asked, saved, kept = {}, invites = [] } of TALKS) {
    const at = (ago: number) => new Date(now - ago * HOUR);
    const lines: Line[] = [...said, ...cards[key] ?? []].sort((a, b) => b.ago - a.ago);
    const [channelId, conversationId] = [`${PREFIX}${key}`, `${PREFIX}${key}`];
    const started = at(lines[0].ago + 0.1);
    await prisma.conversation.create({
      data: {
        id: conversationId, kind: title ? 'GROUP' : 'DIRECT', title, place, creatorId: ids[people[0]], askedId: asked && ids[asked], createdAt: started,
        directKey: saved ? `saved:${ids.maya}` : title ? null : people.map((who) => ids[who]).sort().join(':'),
        participants: { create: people.map((who, index) => ({ userId: ids[who], role: title && !index ? 'OWNER' : 'MEMBER', joinedAt: started })) },
        invitations: { create: invites.map(([from, to]) => ({ inviterId: ids[from], inviteeId: ids[to], expiresAt: new Date(now + 168 * HOUR) })) },
        channel: { create: { id: channelId, name: title ?? 'direct', messageCounter: lines.length, createdAt: started } },
      },
    });
    for (const [index, { who, ago, text = '', files = [], poll, service, card, answers, likes = [], votes = {}, edited, pinned }] of lines.entries()) {
      const id = `${channelId}_${index + 1}`;
      const voice = files.some((file) => 'voice' in file);
      const uploads = await Promise.all(files.map(async (file) => {
        const base = { uploaderId: ids[who], channelId, checksum: '', status: 'READY', createdAt: at(ago) };
        if ('photo' in file) {
          const { path, width, height } = PHOTOS[file.photo];
          const bytes = await readFile(path);
          return { ...base, storageKey: await keep(bytes), filename: `${file.photo}.webp`, mediaType: 'image/webp', byteLength: bytes.length, width, height };
        }
        const { bytes, wave } = hum(file.voice);
        return { ...base, storageKey: await keep(bytes), filename: 'voice.wav', mediaType: 'audio/wav', byteLength: bytes.length, seconds: file.voice, wave };
      }));
      await prisma.message.create({
        data: {
          id, channelId, authorId: ids[who], messageSequence: index + 1, createdAt: at(ago), kind: card ? 'CARD' : service ? 'SERVICE' : poll ? 'POLL' : voice ? 'VOICE' : 'TEXT', content: poll ? (poll as { question: string }).question : text,
          ...((poll || service || card) && { data: poll ?? { ...(card ?? service) } }), replyToId: answers ? `${channelId}_${index + 1 - answers}` : null, editedAt: edited ? at(ago - 0.1) : null,
          mentions: people.filter((one) => text.includes(`@${one}`)).map((one) => ids[one]), ...(pinned && { isPinned: true, pinnedAt: at(ago), pinnedById: ids[who] }),
          attachments: { create: uploads as never }, reactions: { create: likes.flatMap(([emoji, ...fans]) => fans.map((fan) => ({ emoji, userId: ids[fan] }))) },
          votes: { create: Object.entries(votes).map(([voter, option]) => ({ userId: ids[voter], option })) },
        },
      });
      if (card?.card === 'together') await prisma.together.update({ where: { id: card.id }, data: { channelId, messageId: id } });
    }
    await prisma.channelUserState.createMany({
      data: people.map((who) => {
        const { unread = 0, draft, muted, pinned = false } = kept[who] ?? {};
        return { channelId, userId: ids[who], lastReadSequence: lines.length - unread, lastDeliveredSequence: lines.length, draft, isPinned: pinned, mutedUntil: muted ? new Date('9999-12-31T00:00:00Z') : null };
      }),
    });
  }
  await mongoose.disconnect();
}
