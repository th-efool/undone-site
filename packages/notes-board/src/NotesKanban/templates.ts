import {
  DEFAULT_PRIORITY,
  DEFAULT_TYPE,
  newId,
  toIsoDay,
  type BoardAutomations,
  type BoardLabel,
  type Card,
  type Column,
} from './board';

export interface BoardTemplate {
  id: string;
  name: string;
  summary: string;
  columns: Column[];
  labels: BoardLabel[];
  automations?: BoardAutomations;
  sampleCards: Array<{
    columnId: string;
    title: string;
    labelIds?: string[];
    minutes?: number;
    dueOffsetDays?: number;
    priority?: 'medium' | 'high' | 'urgent';
    steps?: string[];
  }>;
}

export const BOARD_TEMPLATES: BoardTemplate[] = [
  {
    id: 'semester',
    name: 'Semester courses',
    summary: 'Columns for weekly coursework, lab reports and problem sets, with a limit on how many you do at once.',
    columns: [
      { id: 'ideas', label: 'Ideas', hue: 'grey', folded: true },
      { id: 'todo', label: 'To do', hue: 'blue' },
      { id: 'doing', label: 'Doing', hue: 'amber', limit: 3 },
      { id: 'check', label: 'To check', hue: 'plum' },
      { id: 'done', label: 'Done', hue: 'teal', finishes: true },
    ],
    labels: [
      { id: 'lecture', name: 'Lecture', hue: 'blue' },
      { id: 'pset', name: 'Problem set', hue: 'teal' },
      { id: 'lab', name: 'Lab', hue: 'plum' },
      { id: 'exam', name: 'Exam', hue: 'red' },
    ],
    automations: { tickStepsOnDone: true, moveOnTimer: true },
    sampleCards: [
      {
        columnId: 'todo',
        title: 'Problem set 1',
        labelIds: ['pset'],
        minutes: 90,
        dueOffsetDays: 3,
        steps: ['Read notes', 'Solve questions', 'Check units'],
      },
      {
        columnId: 'doing',
        title: 'Lab report draft',
        labelIds: ['lab'],
        minutes: 120,
        dueOffsetDays: 2,
        priority: 'high',
      },
    ],
  },
  {
    id: 'exam-plan',
    name: 'Exam revision (1, 3, 7, 21 days)',
    summary: 'Finished topics automatically come back after 1, 3, 7 and 21 days so nothing fades before exam day.',
    columns: [
      { id: 'topics', label: 'Topics', hue: 'blue' },
      { id: 'practising', label: 'Practising', hue: 'amber', limit: 3 },
      { id: 'shaky', label: 'Needs another look', hue: 'red' },
      { id: 'mastered', label: 'Done', hue: 'teal', finishes: true },
    ],
    labels: [
      { id: 'core', name: 'Core theory', hue: 'blue' },
      { id: 'past-paper', name: 'Past paper', hue: 'amber' },
      { id: 'proofs', name: 'Derivations', hue: 'plum' },
    ],
    automations: { tickStepsOnDone: true, moveOnTimer: true, spacedRevision: true },
    sampleCards: [
      {
        columnId: 'topics',
        title: 'Past paper 2025 — timed run',
        labelIds: ['past-paper'],
        minutes: 90,
        dueOffsetDays: 1,
      },
      {
        columnId: 'practising',
        title: 'Core theorems & proofs',
        labelIds: ['proofs'],
        minutes: 45,
        steps: ['Recall from blank sheet', 'Check missed steps'],
      },
    ],
  },
  {
    id: 'group-project',
    name: 'Group project',
    summary: 'Track research, build, review and presentation milestones cleanly.',
    columns: [
      { id: 'backlog', label: 'Backlog', hue: 'grey' },
      { id: 'todo', label: 'Next up', hue: 'blue' },
      { id: 'doing', label: 'Doing', hue: 'amber', limit: 3 },
      { id: 'review', label: 'Review', hue: 'plum' },
      { id: 'done', label: 'Shipped', hue: 'teal', finishes: true },
    ],
    labels: [
      { id: 'research', name: 'Research', hue: 'blue' },
      { id: 'build', name: 'Build', hue: 'teal' },
      { id: 'slides', name: 'Slides', hue: 'amber' },
      { id: 'report', name: 'Write-up', hue: 'plum' },
    ],
    automations: { tickStepsOnDone: true, moveOnTimer: true },
    sampleCards: [
      { columnId: 'todo', title: 'Agree scope and milestones', labelIds: ['research'], minutes: 45 },
      { columnId: 'todo', title: 'Build prototype demo', labelIds: ['build'], minutes: 120 },
    ],
  },
  {
    id: 'essay',
    name: 'Essay or paper',
    summary: 'Move sections from reading & notes through outline, first draft and citations.',
    columns: [
      { id: 'sources', label: 'Sources', hue: 'grey' },
      { id: 'outline', label: 'Outline', hue: 'blue' },
      { id: 'drafting', label: 'Drafting', hue: 'amber', limit: 2 },
      { id: 'editing', label: 'Editing', hue: 'plum' },
      { id: 'done', label: 'Ready', hue: 'teal', finishes: true },
    ],
    labels: [
      { id: 'reading', name: 'Reading', hue: 'blue' },
      { id: 'argument', name: 'Argument', hue: 'plum' },
      { id: 'citations', name: 'Citations', hue: 'teal' },
    ],
    automations: { tickStepsOnDone: true },
    sampleCards: [
      { columnId: 'sources', title: 'Collect 5 primary papers', labelIds: ['reading'], minutes: 60 },
      { columnId: 'outline', title: 'Thesis & section outline', labelIds: ['argument'], minutes: 45 },
    ],
  },
  {
    id: 'job-hunt',
    name: 'Internship & job hunt',
    summary: 'Keep saved roles, applications, prep and follow-ups in one calm pipeline.',
    columns: [
      { id: 'saved', label: 'Saved', hue: 'grey' },
      { id: 'apply', label: 'To apply', hue: 'blue' },
      { id: 'applied', label: 'Applied', hue: 'amber' },
      { id: 'interview', label: 'Interviewing', hue: 'plum' },
      { id: 'done', label: 'Closed', hue: 'teal', finishes: true },
    ],
    labels: [
      { id: 'cv', name: 'CV & cover', hue: 'blue' },
      { id: 'prep', name: 'Prep', hue: 'amber' },
      { id: 'followup', name: 'Follow up', hue: 'plum' },
    ],
    automations: { moveQuietCards: true, quietDays: 14 },
    sampleCards: [
      { columnId: 'apply', title: 'Tailor CV to research roles', labelIds: ['cv'], minutes: 45 },
    ],
  },
];

/** Applies a template without ever losing existing cards on the board. */
export function applyBoardTemplate(
  template: BoardTemplate,
  existingCards: readonly Card[],
  existingLabels: readonly BoardLabel[],
  includeSamples: boolean,
  now = new Date(),
): {
  columns: Column[];
  cards: Card[];
  labels: BoardLabel[];
  automations?: BoardAutomations;
} {
  const columns = template.columns.map((c) => ({ ...c }));
  const validColIds = new Set(columns.map((c) => c.id));
  const fallbackColId = columns.find((c) => !c.folded && !c.finishes)?.id ?? columns[0]!.id;

  const mergedLabels = [...existingLabels];
  for (const lab of template.labels) {
    if (!mergedLabels.some((e) => e.id === lab.id || e.name.toLowerCase() === lab.name.toLowerCase())) {
      mergedLabels.push({ ...lab });
    }
  }

  const preservedCards = existingCards.map((c) =>
    validColIds.has(c.column) ? c : { ...c, column: fallbackColId },
  );

  const isoNow = now.toISOString();
  const samples: Card[] = includeSamples
    ? template.sampleCards.map((s) => ({
        id: newId('card'),
        column: validColIds.has(s.columnId) ? s.columnId : fallbackColId,
        label: s.title,
        description: '',
        type: DEFAULT_TYPE,
        priority: s.priority ?? DEFAULT_PRIORITY,
        ...(s.labelIds ? { labelIds: s.labelIds } : {}),
        ...(s.minutes ? { minutes: s.minutes } : {}),
        ...(s.dueOffsetDays !== undefined
          ? {
              dueDate: toIsoDay(
                new Date(now.getFullYear(), now.getMonth(), now.getDate() + s.dueOffsetDays),
              ),
            }
          : {}),
        ...(s.steps
          ? {
              checklists: s.steps.map((text) => ({ id: newId('step'), text, completed: false })),
            }
          : {}),
        createdAt: isoNow,
        updatedAt: isoNow,
        history: [{ text: `From ${template.name} template`, at: isoNow }],
      }))
    : [];

  return {
    columns,
    cards: [...preservedCards, ...samples],
    labels: mergedLabels,
    automations: template.automations ? { ...template.automations } : undefined,
  };
}
