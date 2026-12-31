// Dev content seed: the guest account, eight learners with their friendships and streaks (seedSocial.ts) and five published cohorts with seasons and
// 60–240 s moments, so home, feed and cohort pages have something real to show.
// Idempotent: every row it owns has an id starting with "dev_" and is upserted.
//   npm run db:seed-dev              create or refresh the dev content
//   npm run db:seed-dev -- --remove  delete every dev_ row (cohort children cascade; the guest user stays)
// Dev learners sign in with their email and the shared test password below.
import { prisma } from '../src/server/infrastructure/db/postgres/client';
import { hashPassword } from '../src/server/infrastructure/auth/password';
import { seedChat } from './seedChat';
import { seedSocial } from './seedSocial';

const PREFIX = 'dev_';
const TEST_PASSWORD = 'Password123!';

type MomentSpec = [title: string, seconds: number, text: string];
type LessonSpec = { key: string; title: string; videoId: string; description: string; moments: MomentSpec[] };
type CohortSpec = {
  key: string; creator: string; title: string; subtitle: string; description: string; coverImage: string;
  difficulty: 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED'; primaryTopic: string; tags: string[]; outcomes: string[];
  seasons: Array<{ title: string; lessons: LessonSpec[] }>;
};

const USERS = [
  { key: 'maya', name: 'Maya Fernandes', email: 'maya@undone.dev', username: 'maya', avatar: 'f', bio: 'Up before the kettle. Collects tide tables and bad puns.' },
  { key: 'arjun', name: 'Arjun Mehta', email: 'arjun@undone.dev', username: 'arjun', avatar: 'g', bio: 'Always one jumper too many. Ask me about bread.' },
  { key: 'lena', name: 'Lena Okafor', email: 'lena@undone.dev', username: 'lena', avatar: 'e', bio: 'Curious about everything, expert in nothing.' },
  { key: 'tom', name: 'Tom Becker', email: 'tom@undone.dev', username: 'tomb', avatar: 'b', bio: 'Rides everywhere, arrives slightly damp.' },
  { key: 'nora', name: 'Nora Lindqvist', email: 'nora@undone.dev', username: 'nora', avatar: 'h', bio: 'Awake when you are not. My dog runs the house.' },
  { key: 'kai', name: 'Kai Watanabe', email: 'kai@undone.dev', username: 'kai', avatar: 'c', bio: 'Has not missed a day since autumn and will tell you so.' },
  { key: 'ines', name: 'Inês Duarte', email: 'ines@undone.dev', username: 'ines', avatar: 'n', bio: 'Two kids, one dog, no quiet corner anywhere.' },
  { key: 'sam', name: 'Sam Osei', email: 'sam@undone.dev', username: 'sam', avatar: 'i', bio: 'Just moved in.' },
];

const yt = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

const COHORTS: CohortSpec[] = [
  {
    key: 'neural_nets', creator: 'maya', title: 'Neural Networks, Visually',
    subtitle: 'How a network sees digits, learns, and corrects itself',
    description: 'The 3Blue1Brown deep learning series cut into short moments: neurons, layers, gradient descent and backpropagation, one idea at a time.',
    coverImage: '/images/creation/thumbs/brain-garden.webp', difficulty: 'BEGINNER', primaryTopic: 'Deep learning',
    tags: ['machine learning', 'neural networks', 'calculus'],
    outcomes: ['Explain what a neuron and a layer compute', 'Describe gradient descent in plain words', 'Follow backpropagation step by step'],
    seasons: [
      { title: 'Season 1: What a network is', lessons: [
        { key: 'nn_intro', title: 'But what is a neural network?', videoId: 'aircAruvnKk', description: 'Neurons, layers and weights through handwritten digit recognition.', moments: [
          ['Why digits are hard for computers', 150, 'Your brain reads a sloppy 3 instantly; writing a program to do it is surprisingly hard.'],
          ['A neuron holds a number', 180, 'Each neuron holds an activation between 0 and 1; the input layer is 784 pixel brightnesses.'],
          ['Why layers might help', 210, 'Hidden layers could pick up edges, then loops and lines, then whole digits.'],
          ['Weights, biases and the sigmoid', 240, 'A neuron takes a weighted sum of the layer before, adds a bias and squashes it.'],
        ] },
        { key: 'nn_gradient', title: 'Gradient descent, how neural networks learn', videoId: 'IHZwWFHWa-w', description: 'Cost functions and walking downhill in thousands of dimensions.', moments: [
          ['Training data and the cost function', 200, 'The cost adds up how wrong the network is over every training example.'],
          ['Rolling a ball downhill', 180, 'Find a minimum by stepping opposite the slope, step size shrinking near the bottom.'],
          ['The gradient in 13,000 dimensions', 220, 'The negative gradient says which nudges to all weights lower the cost fastest.'],
        ] },
      ] },
      { title: 'Season 2: How it learns', lessons: [
        { key: 'nn_backprop', title: 'What is backpropagation really doing?', videoId: 'Ilg3gGewQ5U', description: 'The intuition behind backprop before any calculus.', moments: [
          ['One example, one wish list', 170, 'A single training example wants some activations up and others down.'],
          ['Three ways to raise an activation', 200, 'Change the bias, change the weights, or change the previous layer.'],
          ['Propagating the wishes backwards', 190, 'Sum every output neuron\'s wishes to know how the layer before should change.'],
          ['Stochastic gradient descent', 150, 'Use mini-batches: a drunk stumble downhill that is far faster than careful steps.'],
        ] },
        { key: 'nn_calculus', title: 'Backpropagation calculus', videoId: 'tIeHLnjs5U8', description: 'The chain rule behind backprop, kept to one neuron per layer.', moments: [
          ['The simplest possible network', 160, 'Start with one neuron per layer so every symbol has a clear meaning.'],
          ['The chain rule as a tree', 220, 'The cost sensitivity to a weight is a product of three small derivatives.'],
          ['Many neurons per layer', 180, 'With more neurons only the indices change; the idea is the same.'],
        ] },
      ] },
    ],
  },
  {
    key: 'linear_algebra', creator: 'arjun', title: 'Linear Algebra Essentials',
    subtitle: 'Vectors, matrices and transformations you can picture',
    description: 'Geometric intuition first: what vectors, spans, matrix products and determinants actually mean.',
    coverImage: '/images/creation/thumbs/chalkboard-math.webp', difficulty: 'INTERMEDIATE', primaryTopic: 'Mathematics',
    tags: ['linear algebra', 'math', 'visual'],
    outcomes: ['Read a matrix as a transformation', 'Explain span and basis', 'Interpret the determinant as area scaling'],
    seasons: [
      { title: 'Season 1: Vectors and span', lessons: [
        { key: 'la_vectors', title: 'Vectors, what even are they?', videoId: 'fNk_zzaMoSs', description: 'Three views of a vector and the two operations that matter.', moments: [
          ['Physics, CS and maths views', 180, 'An arrow in space, a list of numbers, or anything you can add and scale.'],
          ['Vector addition as walking', 150, 'Adding vectors is following one arrow and then the other.'],
          ['Scaling a vector', 120, 'Multiplying by a number stretches, squishes or flips the arrow.'],
        ] },
        { key: 'la_span', title: 'Linear combinations, span and basis', videoId: 'k7RM-ot2NWY', description: 'Basis vectors and everything you can reach with them.', moments: [
          ['i-hat and j-hat', 160, 'Every coordinate pair is a recipe for scaling and adding two basis vectors.'],
          ['What span means', 200, 'The span is every vector you can reach with linear combinations.'],
          ['Linear dependence', 170, 'A vector adds nothing new when it already lies in the span of the others.'],
        ] },
      ] },
      { title: 'Season 2: Matrices as motion', lessons: [
        { key: 'la_transform', title: 'Linear transformations and matrices', videoId: 'kYB8IZa5AuE', description: 'A matrix records where the basis vectors land.', moments: [
          ['Transformations as movement', 150, 'Watch the whole grid move; lines stay lines and the origin stays put.'],
          ['Just follow i-hat and j-hat', 220, 'Where the two basis vectors land tells you where every vector lands.'],
          ['Reading a matrix column by column', 180, 'Each column of a 2x2 matrix is a landed basis vector.'],
        ] },
        { key: 'la_matmul', title: 'Matrix multiplication as composition', videoId: 'XkY2DOUCWMU', description: 'Multiplying matrices means applying one transformation after another.', moments: [
          ['A rotation then a shear', 170, 'Applying two transformations in a row is itself one transformation.'],
          ['Why order matters', 140, 'Shear-then-rotate and rotate-then-shear land in different places.'],
        ] },
        { key: 'la_det', title: 'The determinant', videoId: 'Ip3X9LOh2dk', description: 'How much a transformation stretches or squishes area.', moments: [
          ['Measuring area change', 190, 'The determinant is the factor by which a transformation scales area.'],
          ['Zero and negative determinants', 210, 'Zero squashes space onto a line; a negative value flips orientation.'],
        ] },
      ] },
    ],
  },
  {
    key: 'llm_scratch', creator: 'maya', title: 'Build an LLM From Scratch',
    subtitle: 'From micrograd to a working GPT',
    description: 'Andrej Karpathy\'s hands-on lectures in short moments: autograd, tokens, attention, and what large language models really are.',
    coverImage: '/images/creation/thumbs/ai/circuit-garden.webp', difficulty: 'ADVANCED', primaryTopic: 'Large language models',
    tags: ['llm', 'transformers', 'python'],
    outcomes: ['Build a tiny autograd engine', 'Explain self-attention', 'Describe how LLMs are trained and used'],
    seasons: [
      { title: 'Season 1: Foundations', lessons: [
        { key: 'llm_micrograd', title: 'Building micrograd', videoId: 'VMj-3S1tku0', description: 'Backpropagation built by hand in a hundred lines of Python.', moments: [
          ['What micrograd is', 180, 'A tiny autograd engine is all you need to understand neural network training.'],
          ['Derivatives by nudging', 240, 'Nudge an input a tiny bit and watch how the output responds.'],
          ['The Value object', 220, 'Wrap numbers so every operation remembers its children and its op.'],
          ['Manual backprop through a graph', 240, 'Walk the expression graph backwards applying the chain rule at each node.'],
        ] },
        { key: 'llm_intro', title: 'Intro to large language models', videoId: 'zjkBMFhNj_g', description: 'What an LLM is, how it is trained, and where it is heading.', moments: [
          ['Two files: weights and code', 160, 'An LLM is a big parameter file plus a small program that runs it.'],
          ['Pretraining compresses the internet', 220, 'Next-word prediction over trillions of tokens forces the model to learn the world.'],
          ['From document generator to assistant', 200, 'Fine-tuning on conversations turns a text completer into a helpful assistant.'],
        ] },
      ] },
      { title: 'Season 2: Let\'s build GPT', lessons: [
        { key: 'llm_gpt', title: 'Let\'s build GPT: from scratch, in code', videoId: 'kCc8FmEb1nY', description: 'A character-level transformer trained on Shakespeare.', moments: [
          ['ChatGPT and the transformer', 200, 'Under the hood ChatGPT is a transformer predicting the next token.'],
          ['Tokenising Shakespeare', 180, 'Map characters to integers and split the data for training and validation.'],
          ['The bigram baseline', 230, 'Start with the simplest model: predict the next character from the current one.'],
          ['The maths trick behind self-attention', 240, 'Averaging past tokens with a masked matrix multiply is the seed of attention.'],
        ] },
      ] },
    ],
  },
  {
    key: 'big_ideas', creator: 'lena', title: 'Big Ideas in Science',
    subtitle: 'Mind-bending questions, explained in minutes',
    description: 'Short, beautifully animated moments on the universe, life and maths, from Kurzgesagt, Veritasium and Crash Course.',
    coverImage: '/images/creation/thumbs/saturn-rings.webp', difficulty: 'BEGINNER', primaryTopic: 'Science',
    tags: ['science', 'philosophy', 'history'],
    outcomes: ['Discuss the limits of mathematics', 'Explain how farming changed humanity', 'Think about meaning on a cosmic scale'],
    seasons: [
      { title: 'Season 1: The universe and us', lessons: [
        { key: 'sci_nihilism', title: 'Optimistic nihilism', videoId: 'MBRqu0YOH14', description: 'If nothing matters cosmically, you are free to decide what matters.', moments: [
          ['A universe without a plan', 120, 'On cosmic scales our lives look tiny and our problems irrelevant.'],
          ['Why that is good news', 150, 'If there is one life and no plan, you get to make it count for yourself.'],
        ] },
        { key: 'sci_maths_flaw', title: 'Maths has a fatal flaw', videoId: 'HeQX2HjkcNo', description: 'Gödel, Turing and the things mathematics can never prove.', moments: [
          ['The Game of Life is undecidable', 200, 'Some simple systems have questions no algorithm can ever answer.'],
          ['Hilbert\'s dream', 210, 'Mathematicians hoped to prove maths complete, consistent and decidable.'],
          ['Gödel\'s incompleteness', 240, 'Any rich enough system has true statements it cannot prove.'],
        ] },
      ] },
      { title: 'Season 2: How we got here', lessons: [
        { key: 'sci_agri', title: 'The agricultural revolution', videoId: 'Yocja_N5s1I', description: 'Why humans gave up foraging for farming, and what it cost.', moments: [
          ['Foraging was not so bad', 180, 'Hunter-gatherers often ate well and worked fewer hours than early farmers.'],
          ['Why farm anyway?', 200, 'Farming feeds far more people per acre, and settlements followed.'],
          ['Domesticating plants and animals', 190, 'Wheat, rice and goats changed us as much as we changed them.'],
        ] },
      ] },
    ],
  },
  {
    key: 'ai_podcast', creator: 'tom', title: 'Conversations on AI',
    subtitle: 'Long-form podcasts, cut into the moments that matter',
    description: 'Hours-long podcast interviews with AI researchers, trimmed into short moments you can listen to between tasks.',
    coverImage: yt('cdiD-9MMpb0'), difficulty: 'INTERMEDIATE', primaryTopic: 'AI',
    tags: ['podcast', 'ai', 'interviews'],
    outcomes: ['Follow how leading researchers think about AI progress', 'Know the open questions in the field'],
    seasons: [
      { title: 'Season 1: Andrej Karpathy on the Lex Fridman Podcast', lessons: [
        { key: 'pod_karpathy', title: 'Andrej Karpathy: Tesla AI, self-driving, Optimus and the future', videoId: 'cdiD-9MMpb0', description: 'Lex Fridman Podcast #333.', moments: [
          ['What is a neural network, really?', 240, 'A neural net is a mathematical expression with knobs that are tuned by data.'],
          ['Will AI think like us?', 220, 'Karpathy reflects on emergent abilities as models simply predict the next token.'],
          ['Software 2.0', 200, 'More and more software is written by optimisation rather than by hand.'],
          ['Advice for beginners', 180, 'Put in the hours: progress comes from 10,000 hours of deliberate work.'],
        ] },
      ] },
    ],
  },
];

// Who belongs where, and how far through each cohort they are (fraction of moments' lessons completed).
const MEMBERSHIPS: Array<{ user: string; cohort: string; progress: number }> = [
  { user: 'guest', cohort: 'neural_nets', progress: 0.5 },
  { user: 'guest', cohort: 'linear_algebra', progress: 0.2 },
  { user: 'guest', cohort: 'big_ideas', progress: 0 },
  { user: 'guest', cohort: 'ai_podcast', progress: 0 },
  { user: 'arjun', cohort: 'neural_nets', progress: 1 },
  { user: 'lena', cohort: 'neural_nets', progress: 0.25 },
  { user: 'tom', cohort: 'neural_nets', progress: 0.75 },
  { user: 'tom', cohort: 'llm_scratch', progress: 0.34 },
  { user: 'maya', cohort: 'linear_algebra', progress: 0.6 },
  { user: 'lena', cohort: 'linear_algebra', progress: 0.4 },
  { user: 'arjun', cohort: 'big_ideas', progress: 0.5 },
  { user: 'maya', cohort: 'ai_podcast', progress: 1 },
];

async function removeDevContent() {
  const cohorts = await prisma.cohort.deleteMany({ where: { id: { startsWith: PREFIX } } });
  const users = await prisma.user.deleteMany({ where: { id: { startsWith: PREFIX } } });
  console.log(`Removed ${cohorts.count} dev cohorts (with their seasons, moments, members, progress) and ${users.count} dev users.`);
}

async function seed() {
  const guest = await prisma.user.upsert({
    where: { email: 'guest@undone.com' }, update: {},
    create: { email: 'guest@undone.com', name: 'Guest Explorer', username: 'guest-undone' },
  });
  const userIds: Record<string, string> = { guest: guest.id };
  const passwordHash = hashPassword(TEST_PASSWORD);
  for (const u of USERS) {
    const profile = { name: u.name, username: u.username, bio: u.bio, image: `/mock/avatars/${u.avatar}.webp`, passwordHash };
    const row = await prisma.user.upsert({
      where: { email: u.email }, update: profile,
      create: { id: `${PREFIX}user_${u.key}`, email: u.email, role: 'CREATOR', ...profile },
    });
    userIds[u.key] = row.id;
  }

  const lessonIdsByCohort: Record<string, string[]> = {};
  let moments = 0;
  for (const [index, c] of COHORTS.entries()) {
    const cohortId = `${PREFIX}cohort_${c.key}`;
    const publishedAt = new Date(Date.now() - (COHORTS.length - index) * 86_400_000 * 3);
    const cohort = {
      creatorId: userIds[c.creator], title: c.title, subtitle: c.subtitle, description: c.description, coverImage: c.coverImage,
      difficulty: c.difficulty, visibility: 'PUBLIC' as const, isPublished: true, publishedAt, qualityScore: 80 + index,
      primaryTopic: c.primaryTopic, tags: c.tags, categories: [c.primaryTopic], learningOutcomes: c.outcomes, language: 'en',
    };
    await prisma.cohort.upsert({ where: { id: cohortId }, update: cohort, create: { id: cohortId, ...cohort } });
    await prisma.cohortMember.upsert({
      where: { cohortId_userId: { cohortId, userId: userIds[c.creator] } }, update: { role: 'CREATOR' },
      create: { cohortId, userId: userIds[c.creator], role: 'CREATOR' },
    });
    lessonIdsByCohort[c.key] = [];
    for (const [s, season] of c.seasons.entries()) {
      const seasonId = `${cohortId}_s${s + 1}`;
      await prisma.season.upsert({
        where: { id: seasonId }, update: { title: season.title, order: s + 1 },
        create: { id: seasonId, cohortId, title: season.title, order: s + 1 },
      });
      for (const [l, lesson] of season.lessons.entries()) {
        const lessonId = `${PREFIX}lesson_${lesson.key}`;
        let start = 0;
        const chunks = lesson.moments.map(([title, seconds, text], m) => {
          const chunk = { id: `${lessonId}_m${m + 1}`, title, order: m + 1, startSeconds: start, endSeconds: start + seconds,
            durationSeconds: seconds, duration: `${Math.floor(seconds / 60)}m ${seconds % 60}s`, text };
          start += seconds;
          return chunk;
        });
        moments += chunks.length;
        const data = {
          seasonId, title: lesson.title, description: lesson.description, videoId: lesson.videoId,
          videoUrl: `https://www.youtube.com/watch?v=${lesson.videoId}`, sourceUrl: `https://www.youtube.com/watch?v=${lesson.videoId}`,
          thumbnailUrl: yt(lesson.videoId), duration: start, order: l + 1, lessonType: 'VIDEO' as const, isPublished: true, chunks,
        };
        await prisma.lesson.upsert({ where: { id: lessonId }, update: data, create: { id: lessonId, ...data } });
        lessonIdsByCohort[c.key].push(lessonId);
      }
    }
    // The group chat, as publishing a cohort makes it.
    await prisma.community.upsert({ where: { cohortId }, update: {}, create: { cohortId, channels: { create: [{ name: 'general' }] } } });
    await prisma.cohortSource.deleteMany({ where: { cohortId } });
    await prisma.cohortSource.createMany({
      data: c.seasons.flatMap(season => season.lessons).map(lesson => ({
        id: `${PREFIX}source_${lesson.key}`, cohortId, type: 'YOUTUBE_VIDEO' as const, title: lesson.title,
        url: `https://www.youtube.com/watch?v=${lesson.videoId}`, thumbnailUrl: yt(lesson.videoId), domain: 'youtube.com',
      })),
    });
  }

  for (const m of MEMBERSHIPS) {
    const cohortId = `${PREFIX}cohort_${m.cohort}`;
    const userId = userIds[m.user];
    await prisma.cohortMember.upsert({ where: { cohortId_userId: { cohortId, userId } }, update: {}, create: { cohortId, userId } });
    const lessons = lessonIdsByCohort[m.cohort];
    const done = Math.round(lessons.length * m.progress);
    for (const [i, lessonId] of lessons.entries()) {
      if (i > done) break;
      if (i === done && m.progress === 0) break;
      const status = i < done ? 'COMPLETED' as const : 'IN_PROGRESS' as const;
      await prisma.lessonProgress.upsert({
        where: { userId_lessonId: { userId, lessonId } }, update: { status }, create: { userId, lessonId, status },
      });
    }
  }

  const cards = await seedSocial(userIds, `${PREFIX}cohort_neural_nets`);
  await seedChat(userIds, cards);

  console.log(`Dev content ready: ${USERS.length + 1} users, ${COHORTS.length} cohorts, ${Object.values(lessonIdsByCohort).flat().length} lessons, ${moments} moments.`);
}

function assertSafeSeedTarget() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to run dev seed in production.');
  }
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) return;
  try {
    const host = new URL(rawUrl).hostname;
    const isLocal = ['localhost', '127.0.0.1', '::1', 'host.docker.internal'].includes(host);
    if (!isLocal && process.env.ALLOW_SEED_REMOTE !== '1') {
      throw new Error(`Refusing to seed non-local database host "${host}" without ALLOW_SEED_REMOTE=1.`);
    }
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Refusing to seed')) throw err;
  }
}

assertSafeSeedTarget();
(process.argv.includes('--remove') ? removeDevContent() : seed())
  .catch(error => { console.error(error); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
