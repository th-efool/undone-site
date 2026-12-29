// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  kanbanNoteDataSchema,
  type KanbanNoteData,
  type KanbanNoteRecord,
} from '@/src/modules/notes/shared/personal-workspace/contracts';
import {
  canonicalJsonStringify,
  collectReferencedAssetIds,
  validateKanbanNoteData,
  validateNoteRecord,
} from '@/src/modules/notes/shared/personal-workspace/serialization';
import { extractAssetsFromKanbanCards } from '@/src/modules/notes/shared/personal-workspace/media';
import { sharedBodySchema } from '@/src/modules/notes/shared/sharing';
import { prepare } from '@/src/modules/notes/client/sharing/content';
import { toBoard, toKanbanNoteData } from '../adapters/kanban.adapter';
import { LocalWorkspace } from '../../personal-workspace/local/facade';
import { notesRepository } from '../repositories/notes.repository';

describe('Kanban contract, adapter, sync and sharing data safety', () => {
  it('opens and saves an old board with zero extra fields or canonical hash drift', () => {
    const legacy: KanbanNoteData = {
      columns: [
        { id: 'todo', title: 'To Do', order: 0 },
        { id: 'done', title: 'Done', order: 1 },
      ],
      cards: [
        { id: 'c1', columnId: 'todo', title: 'First task', order: 0 },
        { id: 'c2', columnId: 'done', title: 'Done task', description: 'Notes', priority: 'high', order: 1 },
      ],
    };

    const validated = validateKanbanNoteData(legacy);
    expect(canonicalJsonStringify(validated)).toBe(canonicalJsonStringify(legacy));

    const editor = toBoard(validated);
    expect(editor.board).toEqual({});
    const roundTripped = toKanbanNoteData(editor.columns, editor.cards, editor.board, validated);
    expect(canonicalJsonStringify(roundTripped)).toBe(canonicalJsonStringify(legacy));
  });

  it('preserves all Phase 1-5 fields and unknown forward-compatible fields across validation and adapter round-trips', () => {
    const history60 = Array.from({ length: 60 }, (_, i) => ({
      text: `Step ${i + 1}`,
      at: `2026-12-29T10:${String(i).padStart(2, '0')}:00.000Z`,
    }));

    const rich = {
      columns: [
        { id: 'ideas', title: 'Ideas', order: 0, hue: 'grey', folded: true, futureColFlag: 'keep-col' },
        { id: 'doing', title: 'Doing', order: 1, hue: 'amber', limit: 3 },
        { id: 'done', title: 'Done', order: 2, hue: 'teal', finishes: true },
      ],
      cards: [
        {
          id: 'c1',
          columnId: 'doing',
          title: 'Lab report: vortex shedding',
          description: 'Use Tuesday runs',
          order: 0,
          priority: 'urgent',
          dueDate: '2026-12-31',
          labelIds: ['lab', 'fluids'],
          minutes: 120,
          spentMinutes: 75,
          plannedAt: '2026-12-30T14:30',
          doneAt: '2026-12-29T11:00:00.000Z',
          repeat: 'revision',
          revisionStep: 2,
          returnAt: '2027-01-05',
          history: history60,
          noteIds: ['note-123'],
          fields: { effort: 5, course: 'ME301', graded: true },
          checklists: [{ id: 's1', text: 'Plot frequency', completed: true }],
          futureCardKey: { nested: 42 },
        },
        {
          id: 'c2',
          columnId: 'done',
          title: 'Old archived card',
          order: 1,
          archivedAt: '2026-12-20T00:00:00.000Z',
        },
      ],
      labels: [
        { id: 'lab', name: 'Lab', hue: 'plum' },
        { id: 'fluids', name: 'Fluids', hue: 'blue' },
      ],
      background: '#efe6da',
      automations: {
        tickStepsOnDone: true,
        moveOnTimer: true,
        doingColumnId: 'doing',
        moveQuietCards: true,
        quietDays: 14,
        quietColumnId: 'ideas',
        spacedRevision: true,
      },
      dayLimitMinutes: 240,
      customFields: [
        { id: 'effort', name: 'Effort', kind: 'number', showOnCard: true },
        { id: 'course', name: 'Course', kind: 'select', options: ['ME301', 'MA202'], showOnCard: true },
        { id: 'graded', name: 'Graded', kind: 'checkbox' },
      ],
      futureBoardSetting: 'keep-board',
    } as unknown as KanbanNoteData;

    const parsed = kanbanNoteDataSchema.parse(rich);
    expect((parsed as unknown as Record<string, unknown>).futureBoardSetting).toBe('keep-board');
    expect((parsed.columns[0] as unknown as Record<string, unknown>).futureColFlag).toBe('keep-col');
    expect((parsed.cards[0] as unknown as Record<string, unknown>).futureCardKey).toEqual({ nested: 42 });

    const editor = toBoard(parsed);
    const saved = toKanbanNoteData(editor.columns, editor.cards, editor.board);

    expect(saved.labels).toEqual(rich.labels);
    expect(saved.background).toBe('#efe6da');
    expect(saved.automations).toEqual(rich.automations);
    expect(saved.dayLimitMinutes).toBe(240);
    expect(saved.customFields).toEqual(rich.customFields);
    expect((saved as unknown as Record<string, unknown>).futureBoardSetting).toBe('keep-board');
    expect(saved.columns[0]).toMatchObject({ id: 'ideas', hue: 'grey', folded: true, futureColFlag: 'keep-col' });
    expect(saved.columns[1]).toMatchObject({ id: 'doing', hue: 'amber', limit: 3 });
    expect(saved.columns[2]).toMatchObject({ id: 'done', hue: 'teal', finishes: true });
    expect(saved.cards[0].history).toHaveLength(50);
    expect(saved.cards[0].history?.[0].text).toBe('Step 11');
    expect(saved.cards[0].fields).toEqual({ effort: 5, course: 'ME301', graded: true });
    expect(saved.cards[1].archivedAt).toBe('2026-12-20T00:00:00.000Z');
  });

  it('prevents silent data loss when an older caller saves columns/cards without kanbanBoard or rich fields', async () => {
    const userId = `safety-user-${Date.now()}`;
    LocalWorkspace.resetAllInstances();
    const now = new Date().toISOString();

    await notesRepository.save(
      {
        notebooks: [
          {
            id: 'nb1',
            title: 'Semester 5',
            description: '',
            color: '#4f46e5',
            favorite: false,
            archived: false,
            collapsed: false,
            order: 0,
            createdAt: now,
            updatedAt: now,
          },
        ],
        notes: [
          {
            id: 'board-1',
            notebookId: 'nb1',
            title: 'Physics Board',
            ownerId: null,
            tags: [],
            favorite: false,
            archived: false,
            order: 0,
            createdAt: now,
            updatedAt: now,
            contentType: 'kanban',
            linkedConceptIds: [],
            linkedResourceIds: [],
            learningPathId: null,
            revision: 1,
            kanbanColumns: [
              { id: 'todo', label: 'To do', hue: 'blue', limit: 5 },
              { id: 'done', label: 'Done', hue: 'teal', finishes: true },
            ],
            kanbanCards: [
              {
                id: 'c1',
                column: 'todo',
                label: 'Problem set',
                labelIds: ['thermo'],
                minutes: 90,
                spentMinutes: 30,
                plannedAt: '2026-12-30T09:00',
              },
            ],
            kanbanBoard: {
              labels: [{ id: 'thermo', name: 'Thermo', hue: 'red' }],
              background: '#dcd6e6',
              dayLimitMinutes: 180,
            },
          },
        ],
        selectedNotebookId: 'nb1',
        selectedNoteId: 'board-1',
        notebookSort: 'manual',
        noteSort: 'manual',
        filter: 'all',
      },
      userId,
    );

    // Simulate an older caller saving the note with bare `{ id, label }` columns and no `kanbanBoard`.
    const loaded = await notesRepository.load(userId);
    const bareState = {
      ...loaded,
      notes: loaded.notes.map((n) => ({
        ...n,
        title: 'Renamed from old client',
        kanbanColumns: [
          { id: 'todo', label: 'To do' },
          { id: 'done', label: 'Done' },
        ],
        kanbanCards: [{ id: 'c1', column: 'todo', label: 'Problem set updated' }],
        kanbanBoard: undefined,
      })),
    };
    await notesRepository.save(bareState, userId);

    const reloaded = await notesRepository.load(userId);
    const note = reloaded.notes[0];
    expect(note.title).toBe('Renamed from old client');
    expect(note.kanbanBoard).toEqual({
      labels: [{ id: 'thermo', name: 'Thermo', hue: 'red' }],
      background: '#dcd6e6',
      dayLimitMinutes: 180,
    });
    expect(note.kanbanColumns?.[0]).toMatchObject({ id: 'todo', hue: 'blue', limit: 5 });
    expect(note.kanbanColumns?.[1]).toMatchObject({ id: 'done', hue: 'teal', finishes: true });
    expect(note.kanbanCards?.[0]).toMatchObject({
      id: 'c1',
      label: 'Problem set updated',
      labelIds: ['thermo'],
      minutes: 90,
      spentMinutes: 30,
      plannedAt: '2026-12-30T09:00',
    });
  });

  it('extracts inline attachment and cover data URLs into content-addressed assets tracked by collectReferencedAssetIds', () => {
    const pngDataUrl =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const txtDataUrl = `data:text/plain;base64,${Buffer.from('lab data').toString('base64')}`;

    const { cleanCards, extractedAssets } = extractAssetsFromKanbanCards([
      {
        id: 'c1',
        columnId: 'todo',
        title: 'With files',
        order: 0,
        cover: pngDataUrl,
        attachments: [
          {
            id: 'att1',
            name: 'data.txt',
            size: 8,
            hash: '',
            mimeType: 'text/plain',
            dataUrl: txtDataUrl,
          },
        ],
      },
    ]);

    expect(extractedAssets).toHaveLength(2);
    expect(cleanCards[0].cover).toMatch(/^asset:\/\/[0-9a-f]{64}$/);
    expect(cleanCards[0].attachments?.[0].hash).toMatch(/^[0-9a-f]{64}$/);
    expect((cleanCards[0].attachments?.[0] as unknown as Record<string, unknown>).dataUrl).toBeUndefined();

    const record: KanbanNoteRecord = validateNoteRecord({
      id: 'n1',
      notebookId: 'nb1',
      title: 'Board',
      order: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      contentType: 'kanban',
      kanbanData: {
        columns: [{ id: 'todo', title: 'To do', order: 0 }],
        cards: cleanCards,
      },
    }) as KanbanNoteRecord;

    const refs = collectReferencedAssetIds(record);
    for (const asset of extractedAssets) {
      expect(refs.has(asset.hash)).toBe(true);
    }
  });

  it('shares visual board metadata while omitting archived cards, private note links, history, and unknown keys', async () => {
    const repo = LocalWorkspace.getLocalWorkspace(`share-safety-${Date.now()}`).getRepository();
    await repo.initialize();

    const note = {
      id: 'n-share',
      notebookId: 'nb1',
      title: 'Shared Board',
      order: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      contentType: 'kanban',
      kanbanData: {
        columns: [{ id: 'todo', title: 'To do', order: 0, hue: 'blue', limit: 3, secretCol: 'no' }],
        cards: [
          {
            id: 'live',
            columnId: 'todo',
            title: 'Visible card',
            order: 0,
            labelIds: ['l1'],
            minutes: 45,
            noteIds: ['private-note-1'],
            history: [{ text: 'Edited', at: '2026-12-29T00:00:00.000Z' }],
            secretCard: 'no',
          },
          {
            id: 'arch',
            columnId: 'todo',
            title: 'Archived card',
            order: 1,
            archivedAt: '2026-12-28T00:00:00.000Z',
          },
        ],
        labels: [{ id: 'l1', name: 'Maths', hue: 'teal' }],
        background: '#efe6da',
        automations: { tickStepsOnDone: true },
      },
    } as unknown as KanbanNoteRecord;

    const prepared = await prepare(repo, note, new Set());
    const parsed = sharedBodySchema.parse(prepared.body);
    if (parsed.kind !== 'kanban') throw new Error('Expected kanban body');

    expect(parsed.cards).toHaveLength(1);
    expect(parsed.cards[0].id).toBe('live');
    expect(parsed.cards[0].labelIds).toEqual(['l1']);
    expect(parsed.cards[0].minutes).toBe(45);
    expect((parsed.cards[0] as unknown as Record<string, unknown>).noteIds).toBeUndefined();
    expect((parsed.cards[0] as unknown as Record<string, unknown>).history).toBeUndefined();
    expect((parsed.cards[0] as unknown as Record<string, unknown>).secretCard).toBeUndefined();
    expect((parsed.columns[0] as unknown as Record<string, unknown>).secretCol).toBeUndefined();
    expect(parsed.columns[0]).toMatchObject({ id: 'todo', hue: 'blue', limit: 3 });
    expect(parsed.labels).toEqual([{ id: 'l1', name: 'Maths', hue: 'teal' }]);
    expect(parsed.background).toBe('#efe6da');
  });
});
