import { parseCanvasDoc } from '@undone/canvas/core';
import { docToMarkdown } from '@undone/canvas/blocks';
import { toKanbanNoteData } from './adapters/kanban.adapter';
import type { NoteDocument } from './models/notes.models';
import { canvasRepository } from './repositories/canvas.repository';

type SceneItem = { type?: string; text?: string; originalText?: string; link?: string | null; isDeleted?: boolean; x: number; y: number };

/** The words of a drawing, top to bottom. Shapes and pictures cannot go into text, so the copy says they are missing. */
async function drawingToMarkdown(noteId: string, userId: string | null): Promise<string[]> {
  canvasRepository.setActiveUserId(userId ?? 'local-user');
  const doc = await canvasRepository.load(noteId);
  if (!doc) return [];
  const parsed = JSON.parse(doc.scene) as { doc?: unknown; elements?: SceneItem[] };
  if (parsed.doc) {
    const v2 = parseCanvasDoc(parsed.doc);
    if (v2.ok) {
      const md = docToMarkdown(v2.doc, { includeMissingMediaNote: true });
      return md ? [md] : [];
    }
  }
  const items = ((parsed.elements ?? []) as SceneItem[]).filter((item) => !item.isDeleted);
  const words = [...items]
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .flatMap((item) => [item.originalText ?? item.text, item.link?.startsWith('http') ? item.link : null])
    .filter((text): text is string => Boolean(text?.trim()));
  return items.some((item) => item.type !== 'text')
    ? [...words, '_This note also has drawings or pictures that are not in this copy._']
    : words;
}

function boardToMarkdown(note: NoteDocument): string[] {
  const { columns, cards, labels } = toKanbanNoteData(note.kanbanColumns ?? [], note.kanbanCards, note.kanbanBoard);
  const labelMap = new Map((labels ?? []).map((l) => [l.id, l.name]));
  return columns.map((column) => {
    const done = Boolean(column.finishes || column.title.toLowerCase().includes('done'));
    const lines = cards
      .filter((card) => card.columnId === column.id && !card.archivedAt)
      .flatMap((card) => {
        const due = card.dueDate || card.deadline;
        const cardLabels = (card.labelIds ?? []).map((id) => labelMap.get(id)).filter(Boolean);
        const tagSuffix = cardLabels.length ? ` [${cardLabels.join(', ')}]` : '';
        const lenSuffix = card.minutes ? ` (${card.minutes}m)` : '';
        return [
          `- [${done ? 'x' : ' '}] ${card.title || 'Untitled card'}${tagSuffix}${lenSuffix}${due ? ` (due ${due.slice(0, 10)})` : ''}`,
          ...(card.description?.trim() ? card.description.trim().split('\n').map((line) => `  ${line}`) : []),
          ...(card.checklists ?? []).map((item) => `  - [${item.completed ? 'x' : ' '}] ${item.text}`),
        ];
      });
    return [`## ${column.title}`, ...(lines.length ? [lines.join('\n')] : [])].join('\n\n');
  });
}

export async function noteToMarkdown(note: NoteDocument, userId: string | null): Promise<string> {
  const body = note.contentType === 'kanban' ? boardToMarkdown(note) : await drawingToMarkdown(note.id, userId);
  return `${[`# ${note.title.trim() || 'Untitled Note'}`, ...body].join('\n\n')}\n`;
}

const fileName = (note: NoteDocument) =>
  `${note.title.replace(/[\\/:*?"<>|\s]+/g, ' ').trim().slice(0, 80) || 'Untitled Note'}.md`;

/** Opens the device's share sheet with the note as a file, or downloads that file. Returns what to tell the user. */
export async function sendNoteCopy(note: NoteDocument, userId: string | null): Promise<string> {
  try {
    const file = new File([await noteToMarkdown(note, userId)], fileName(note), { type: 'text/markdown' });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: note.title });
        return '';
      } catch (error) {
        if ((error as Error).name === 'AbortError') return ''; // The user closed the share sheet.
        // Some browsers say yes to canShare, then refuse this file type: download it instead.
      }
    }
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return 'Copy downloaded.';
  } catch {
    return 'Couldn’t make a copy. Try again.';
  }
}

/** Safari only allows a copy that starts inside the tap, so the clipboard gets the text as a promise. */
export async function copyNoteText(note: NoteDocument, userId: string | null): Promise<string> {
  try {
    const text = noteToMarkdown(note, userId).then((markdown) => new Blob([markdown], { type: 'text/plain' }));
    await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text })]);
    return 'Copied as text.';
  } catch {
    return 'Couldn’t copy the text. Try again.';
  }
}
