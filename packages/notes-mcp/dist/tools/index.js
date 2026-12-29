import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { docToMarkdown } from '@undone/canvas/blocks';
import { applyOps, emptyDoc, parseCanvasDoc } from '@undone/canvas/core';
import { compileSpatialLayout } from '../canvas/spatialComposer.js';
export const MCP_TOOLS = [
    {
        name: 'list_workspace_overview',
        description: 'List notebooks, note metadata, tags, and pending schedule tasks.',
        inputSchema: {
            type: 'object',
            properties: {
                includeArchived: { type: 'boolean', default: false },
            },
        },
    },
    {
        name: 'search_notes',
        description: 'Search across note titles, tags, markdown text, kanban cards, and canvas blocks/shapes.',
        inputSchema: {
            type: 'object',
            required: ['query'],
            properties: {
                query: { type: 'string' },
                notebookId: { type: 'string' },
                limit: { type: 'number', default: 20 },
            },
        },
    },
    {
        name: 'read_note',
        description: 'Read a note in full: Markdown projection plus structured canvas objects or kanban columns/cards.',
        inputSchema: {
            type: 'object',
            required: ['noteId'],
            properties: { noteId: { type: 'string' } },
        },
    },
    {
        name: 'manage_notebooks',
        description: 'Create, rename, recolor, favorite, archive, or restore notebooks.',
        inputSchema: {
            type: 'object',
            required: ['action'],
            properties: {
                action: { type: 'string', enum: ['create', 'update', 'archive', 'restore'] },
                notebookId: { type: 'string' },
                title: { type: 'string' },
                description: { type: 'string' },
                color: { type: 'string' },
                favorite: { type: 'boolean' },
            },
        },
    },
    {
        name: 'organize_notes',
        description: 'Create, rename, move between notebooks, tag, favorite, archive, restore, or duplicate notes.',
        inputSchema: {
            type: 'object',
            required: ['action'],
            properties: {
                action: { type: 'string', enum: ['create', 'update', 'move', 'archive', 'restore', 'duplicate'] },
                noteId: { type: 'string' },
                notebookId: { type: 'string' },
                title: { type: 'string' },
                contentType: { type: 'string', enum: ['canvas', 'kanban', 'markdown'] },
                tags: { type: 'array', items: { type: 'string' } },
                favorite: { type: 'boolean' },
            },
        },
    },
    {
        name: 'write_markdown_note',
        description: 'Create, replace, or append sections on markdown notes or undone:markdown canvas blocks.',
        inputSchema: {
            type: 'object',
            required: ['markdown'],
            properties: {
                noteId: { type: 'string' },
                notebookId: { type: 'string' },
                title: { type: 'string' },
                markdown: { type: 'string' },
                mode: { type: 'string', enum: ['replace', 'append'], default: 'replace' },
            },
        },
    },
    {
        name: 'edit_canvas_ops',
        description: 'Apply validated @undone/canvas Op[] mutations to a canvas note.',
        inputSchema: {
            type: 'object',
            required: ['noteId', 'ops'],
            properties: {
                noteId: { type: 'string' },
                ops: { type: 'array', items: { type: 'object' } },
            },
        },
    },
    {
        name: 'compose_canvas_layout',
        description: 'Compile mindmap, flowchart, flashcard_deck, study_board, or auto_tidy_grid into clean spatial canvas objects.',
        inputSchema: {
            type: 'object',
            required: ['noteId', 'spec'],
            properties: {
                noteId: { type: 'string' },
                spec: { type: 'object' },
            },
        },
    },
    {
        name: 'manage_kanban_board',
        description: 'Add/rename/delete columns and add/update/move/delete cards on a kanban note.',
        inputSchema: {
            type: 'object',
            required: ['noteId', 'action'],
            properties: {
                noteId: { type: 'string' },
                action: { type: 'string', enum: ['add_column', 'rename_column', 'delete_column', 'add_card', 'update_card', 'move_card', 'delete_card'] },
                columnId: { type: 'string' },
                targetColumnId: { type: 'string' },
                cardId: { type: 'string' },
                title: { type: 'string' },
                description: { type: 'string' },
                priority: { type: 'string', enum: ['low', 'medium', 'high', 'urgent'] },
                dueDate: { type: 'string' },
                minutes: { type: 'number' },
                labelIds: { type: 'array', items: { type: 'string' } },
                tags: { type: 'array', items: { type: 'string' } },
            },
        },
    },
    {
        name: 'manage_schedule_tasks',
        description: 'List, create, complete, reopen, reschedule, or delete study schedule tasks.',
        inputSchema: {
            type: 'object',
            required: ['action'],
            properties: {
                action: { type: 'string', enum: ['list', 'create', 'complete', 'reopen', 'delete'] },
                taskId: { type: 'string' },
                title: { type: 'string' },
                date: { type: 'string' },
                noteId: { type: 'string' },
                notebookId: { type: 'string' },
                priority: { type: 'string', enum: ['low', 'medium', 'high', 'urgent'] },
            },
        },
    },
];
function extractNoteText(note) {
    if (note.contentType === 'markdown')
        return note.markdownData?.markdown ?? '';
    if (note.contentType === 'kanban') {
        const cols = note.kanbanData?.columns ?? [];
        const cards = (note.kanbanData?.cards ?? []).filter((k) => !k.archivedAt);
        return cols
            .map((c) => `## ${c.title}\n${cards.filter((k) => k.columnId === c.id).map((k) => `- ${k.title}: ${k.description ?? ''}`).join('\n')}`)
            .join('\n\n');
    }
    if (note.canvasData?.doc) {
        const parsed = parseCanvasDoc(note.canvasData.doc);
        if (parsed.ok) {
            const md = docToMarkdown(parsed.doc);
            const blockTexts = Object.values(parsed.doc.objects)
                .filter((o) => o.type === 'block')
                .flatMap((o) => Object.values(o.props ?? {}).filter((v) => typeof v === 'string' && v.trim().length > 0));
            return [md, ...blockTexts].filter(Boolean).join('\n');
        }
    }
    return '';
}
function getCanvasDocFromNote(note) {
    if (note.canvasData?.doc) {
        const parsed = parseCanvasDoc(note.canvasData.doc);
        if (parsed.ok)
            return parsed.doc;
    }
    return emptyDoc();
}
export async function executeMcpTool(storage, name, rawArgs) {
    const args = (rawArgs && typeof rawArgs === 'object' ? rawArgs : {});
    const now = new Date().toISOString();
    if (name === 'list_workspace_overview') {
        const snap = await storage.loadSnapshot();
        const includeArchived = Boolean(args.includeArchived);
        const notebooks = snap.notebooks.filter((n) => includeArchived || !n.archived);
        const notes = snap.notes
            .filter((n) => includeArchived || !n.archived)
            .map((n) => ({
            id: n.id,
            notebookId: n.notebookId,
            title: n.title,
            contentType: n.contentType,
            tags: n.tags ?? [],
            favorite: Boolean(n.favorite),
            archived: Boolean(n.archived),
            updatedAt: n.updatedAt,
        }));
        return {
            workspaceId: snap.workspaceId,
            notebooks,
            notes,
            pendingTasks: snap.schedules.filter((s) => s.status === 'pending'),
        };
    }
    if (name === 'search_notes') {
        const q = z.string().min(1).parse(args.query).toLowerCase();
        const nbFilter = typeof args.notebookId === 'string' ? args.notebookId : null;
        const limit = typeof args.limit === 'number' ? Math.min(50, Math.max(1, args.limit)) : 20;
        const snap = await storage.loadSnapshot();
        const hits = snap.notes
            .filter((n) => !n.archived && (!nbFilter || n.notebookId === nbFilter))
            .map((n) => {
            const body = extractNoteText(n);
            const hay = `${n.title}\n${(n.tags ?? []).join(' ')}\n${body}`.toLowerCase();
            const idx = hay.indexOf(q);
            if (idx < 0)
                return null;
            return {
                id: n.id,
                notebookId: n.notebookId,
                title: n.title,
                contentType: n.contentType,
                excerpt: body.slice(0, 220),
                score: idx === 0 ? 100 : 100 / (1 + idx),
            };
        })
            .filter((x) => Boolean(x))
            .sort((a, b) => b.score - a.score)
            .slice(0, limit);
        return { query: q, results: hits };
    }
    if (name === 'read_note') {
        const noteId = z.string().min(1).parse(args.noteId);
        const snap = await storage.loadSnapshot();
        const note = snap.notes.find((n) => n.id === noteId);
        if (!note)
            throw new Error(`Note not found: ${noteId}`);
        return {
            note: {
                id: note.id,
                notebookId: note.notebookId,
                title: note.title,
                contentType: note.contentType,
                tags: note.tags ?? [],
                favorite: Boolean(note.favorite),
                archived: Boolean(note.archived),
                updatedAt: note.updatedAt,
            },
            markdown: extractNoteText(note),
            ...(note.contentType === 'canvas' ? { doc: getCanvasDocFromNote(note) } : {}),
            ...(note.contentType === 'kanban' ? { kanbanData: note.kanbanData } : {}),
        };
    }
    if (name === 'manage_notebooks') {
        const action = z.enum(['create', 'update', 'archive', 'restore']).parse(args.action);
        const snap = await storage.loadSnapshot();
        if (action === 'create') {
            const nb = {
                id: `nb_${randomUUID().slice(0, 8)}`,
                title: z.string().min(1).max(120).parse(args.title),
                ...(typeof args.description === 'string' ? { description: args.description } : {}),
                color: typeof args.color === 'string' ? args.color : '#38bdf8',
                favorite: Boolean(args.favorite),
                archived: false,
                order: snap.notebooks.length,
                createdAt: now,
                updatedAt: now,
            };
            await storage.commitBatch({ commitMessage: `mcp: create notebook ${nb.title}`, upsertNotebooks: [nb] });
            return { ok: true, notebook: nb };
        }
        const id = z.string().min(1).parse(args.notebookId);
        const existing = snap.notebooks.find((n) => n.id === id);
        if (!existing)
            throw new Error(`Notebook not found: ${id}`);
        const updated = {
            ...existing,
            ...(typeof args.title === 'string' ? { title: args.title.slice(0, 120) } : {}),
            ...(typeof args.description === 'string' ? { description: args.description } : {}),
            ...(typeof args.color === 'string' ? { color: args.color } : {}),
            ...(typeof args.favorite === 'boolean' ? { favorite: args.favorite } : {}),
            archived: action === 'archive' ? true : action === 'restore' ? false : existing.archived,
            updatedAt: now,
        };
        await storage.commitBatch({ commitMessage: `mcp: ${action} notebook ${updated.title}`, upsertNotebooks: [updated] });
        return { ok: true, notebook: updated };
    }
    if (name === 'organize_notes') {
        const action = z.enum(['create', 'update', 'move', 'archive', 'restore', 'duplicate']).parse(args.action);
        const snap = await storage.loadSnapshot();
        if (action === 'create') {
            const notebookId = typeof args.notebookId === 'string' ? args.notebookId : snap.notebooks[0]?.id ?? 'default';
            const contentType = z.enum(['canvas', 'kanban', 'markdown']).default('canvas').parse(args.contentType);
            const note = {
                id: `note_${randomUUID().slice(0, 10)}`,
                notebookId,
                title: typeof args.title === 'string' && args.title.trim() ? args.title.trim() : 'Untitled Note',
                order: snap.notes.filter((n) => n.notebookId === notebookId).length,
                createdAt: now,
                updatedAt: now,
                tags: Array.isArray(args.tags) ? args.tags.map(String) : [],
                favorite: Boolean(args.favorite),
                archived: false,
                contentType,
                ...(contentType === 'canvas' ? { canvasData: { doc: emptyDoc(), schemaVersion: 2 } } : {}),
                ...(contentType === 'kanban'
                    ? {
                        kanbanData: {
                            columns: [
                                { id: 'todo', title: 'To do', order: 0, hue: 'blue' },
                                { id: 'doing', title: 'Doing', order: 1, hue: 'amber' },
                                { id: 'done', title: 'Done', order: 2, hue: 'teal', finishes: true },
                            ],
                            cards: [],
                        },
                    }
                    : {}),
                ...(contentType === 'markdown' ? { markdownData: { markdown: '' } } : {}),
            };
            await storage.commitBatch({ commitMessage: `mcp: create note ${note.title}`, upsertNotes: [note] });
            return { ok: true, note };
        }
        const noteId = z.string().min(1).parse(args.noteId);
        const existing = snap.notes.find((n) => n.id === noteId);
        if (!existing)
            throw new Error(`Note not found: ${noteId}`);
        if (action === 'duplicate') {
            const copy = {
                ...structuredClone(existing),
                id: `note_${randomUUID().slice(0, 10)}`,
                title: `${existing.title} copy`,
                createdAt: now,
                updatedAt: now,
            };
            await storage.commitBatch({ commitMessage: `mcp: duplicate note ${existing.title}`, upsertNotes: [copy] });
            return { ok: true, note: copy };
        }
        const updated = {
            ...existing,
            ...(typeof args.notebookId === 'string' ? { notebookId: args.notebookId } : {}),
            ...(typeof args.title === 'string' ? { title: args.title } : {}),
            ...(Array.isArray(args.tags) ? { tags: args.tags.map(String) } : {}),
            ...(typeof args.favorite === 'boolean' ? { favorite: args.favorite } : {}),
            archived: action === 'archive' ? true : action === 'restore' ? false : existing.archived,
            updatedAt: now,
        };
        await storage.commitBatch({ commitMessage: `mcp: ${action} note ${updated.title}`, upsertNotes: [updated] });
        return { ok: true, note: updated };
    }
    if (name === 'write_markdown_note') {
        const markdown = z.string().parse(args.markdown);
        const mode = args.mode === 'append' ? 'append' : 'replace';
        const snap = await storage.loadSnapshot();
        const existing = typeof args.noteId === 'string' ? snap.notes.find((n) => n.id === args.noteId) : undefined;
        if (!existing) {
            const notebookId = typeof args.notebookId === 'string' ? args.notebookId : snap.notebooks[0]?.id ?? 'default';
            const note = {
                id: `note_${randomUUID().slice(0, 10)}`,
                notebookId,
                title: typeof args.title === 'string' && args.title.trim() ? args.title.trim() : 'Untitled Note',
                order: snap.notes.length,
                createdAt: now,
                updatedAt: now,
                contentType: 'markdown',
                markdownData: { markdown },
            };
            await storage.commitBatch({ commitMessage: `mcp: write markdown note ${note.title}`, upsertNotes: [note] });
            return { ok: true, noteId: note.id };
        }
        if (existing.contentType === 'markdown') {
            const nextMd = mode === 'append' && existing.markdownData?.markdown ? `${existing.markdownData.markdown}\n\n${markdown}` : markdown;
            const updated = {
                ...existing,
                ...(typeof args.title === 'string' ? { title: args.title } : {}),
                markdownData: { markdown: nextMd },
                updatedAt: now,
            };
            await storage.commitBatch({ commitMessage: `mcp: update markdown ${updated.title}`, upsertNotes: [updated] });
            return { ok: true, noteId: updated.id };
        }
        if (existing.contentType === 'canvas') {
            const doc = getCanvasDocFromNote(existing);
            const mdBlock = Object.values(doc.objects).find((o) => o.type === 'block' && o.blockType === 'undone:markdown');
            const ops = mdBlock && mdBlock.type === 'block'
                ? [
                    {
                        op: 'patch',
                        id: mdBlock.id,
                        set: {
                            props: {
                                ...mdBlock.props,
                                title: typeof args.title === 'string' ? args.title : mdBlock.props.title,
                                markdown: mode === 'append' && typeof mdBlock.props.markdown === 'string' && mdBlock.props.markdown
                                    ? `${mdBlock.props.markdown}\n\n${markdown}`
                                    : markdown,
                            },
                        },
                    },
                ]
                : [
                    {
                        op: 'put',
                        object: {
                            id: randomUUID(),
                            type: 'block',
                            blockType: 'undone:markdown',
                            x: 80,
                            y: 80,
                            w: 420,
                            h: 280,
                            rotation: 0,
                            z: 1,
                            parentId: null,
                            locked: false,
                            opacity: 1,
                            meta: {},
                            props: { title: typeof args.title === 'string' ? args.title : existing.title, markdown },
                        },
                    },
                ];
            const nextDoc = applyOps(doc, ops).doc;
            const updated = {
                ...existing,
                canvasData: { ...existing.canvasData, doc: nextDoc, schemaVersion: 2 },
                updatedAt: now,
            };
            await storage.commitBatch({ commitMessage: `mcp: write markdown block in ${updated.title}`, upsertNotes: [updated] });
            return { ok: true, noteId: updated.id };
        }
        throw new Error('Target note is a kanban board; use manage_kanban_board instead.');
    }
    if (name === 'edit_canvas_ops') {
        const noteId = z.string().min(1).parse(args.noteId);
        const ops = z.array(z.record(z.string(), z.unknown())).parse(args.ops);
        const snap = await storage.loadSnapshot();
        const existing = snap.notes.find((n) => n.id === noteId);
        if (!existing || existing.contentType !== 'canvas')
            throw new Error(`Canvas note not found: ${noteId}`);
        const doc = getCanvasDocFromNote(existing);
        const applied = applyOps(doc, ops);
        const validated = parseCanvasDoc(applied.doc);
        if (!validated.ok)
            throw new Error(`Invalid canvas doc after ops: ${validated.error}`);
        const updated = {
            ...existing,
            canvasData: { ...existing.canvasData, doc: validated.doc, schemaVersion: 2 },
            updatedAt: now,
        };
        await storage.commitBatch({ commitMessage: `mcp: edit canvas ${updated.title}`, upsertNotes: [updated] });
        return { ok: true, appliedCount: applied.applied.length, objectCount: Object.keys(validated.doc.objects).length };
    }
    if (name === 'compose_canvas_layout') {
        const noteId = z.string().min(1).parse(args.noteId);
        const snap = await storage.loadSnapshot();
        const existing = snap.notes.find((n) => n.id === noteId);
        if (!existing || existing.contentType !== 'canvas')
            throw new Error(`Canvas note not found: ${noteId}`);
        const doc = getCanvasDocFromNote(existing);
        const compiled = compileSpatialLayout(doc, args.spec);
        const nextDoc = applyOps(doc, compiled.ops).doc;
        const updated = {
            ...existing,
            canvasData: { ...existing.canvasData, doc: nextDoc, schemaVersion: 2 },
            updatedAt: now,
        };
        await storage.commitBatch({ commitMessage: `mcp: compose layout in ${updated.title}`, upsertNotes: [updated] });
        return { ok: true, createdIds: compiled.createdIds, opCount: compiled.ops.length };
    }
    if (name === 'manage_kanban_board') {
        const noteId = z.string().min(1).parse(args.noteId);
        const action = z.enum(['add_column', 'rename_column', 'delete_column', 'add_card', 'update_card', 'move_card', 'delete_card']).parse(args.action);
        const snap = await storage.loadSnapshot();
        const existing = snap.notes.find((n) => n.id === noteId);
        if (!existing || existing.contentType !== 'kanban')
            throw new Error(`Kanban note not found: ${noteId}`);
        const columns = (existing.kanbanData?.columns ?? []).map((col) => ({ ...col }));
        let cards = (existing.kanbanData?.cards ?? []).map((card) => ({ ...card }));
        if (action === 'add_column') {
            columns.push({ id: `col_${randomUUID().slice(0, 6)}`, title: z.string().min(1).parse(args.title), order: columns.length });
        }
        else if (action === 'rename_column') {
            const col = columns.find((c) => c.id === args.columnId);
            if (!col)
                throw new Error('Column not found');
            col.title = z.string().min(1).parse(args.title);
        }
        else if (action === 'delete_column') {
            if (columns.length <= 1)
                throw new Error('Cannot delete the last column');
            const idx = columns.findIndex((c) => c.id === args.columnId);
            if (idx >= 0) {
                const [removed] = columns.splice(idx, 1);
                columns.forEach((c, i) => { c.order = i; });
                // Nobody can undo this from here, so the cards move next door instead of going with their column.
                const next = columns[Math.max(0, idx - 1)];
                let order = cards.filter((c) => c.columnId === next.id).length;
                cards = cards.map((c) => (c.columnId === removed.id ? { ...c, columnId: next.id, order: order++ } : c));
            }
        }
        else if (action === 'add_card') {
            const colId = typeof args.columnId === 'string' ? args.columnId : columns[0]?.id;
            if (!colId)
                throw new Error('No column available');
            cards.push({
                id: `card_${randomUUID().slice(0, 8)}`,
                columnId: colId,
                title: z.string().min(1).parse(args.title),
                ...(typeof args.description === 'string' ? { description: args.description } : {}),
                ...(typeof args.priority === 'string' ? { priority: args.priority } : {}),
                ...(typeof args.dueDate === 'string' ? { dueDate: args.dueDate } : {}),
                ...(typeof args.minutes === 'number' && args.minutes >= 0 ? { minutes: args.minutes } : {}),
                ...(Array.isArray(args.labelIds) ? { labelIds: args.labelIds.map(String) } : {}),
                ...(Array.isArray(args.tags) ? { tags: args.tags.map(String) } : {}),
                order: cards.filter((c) => c.columnId === colId).length,
                createdAt: now,
                updatedAt: now,
            });
        }
        else if (action === 'update_card') {
            const card = cards.find((c) => c.id === args.cardId);
            if (!card)
                throw new Error('Card not found');
            if (typeof args.title === 'string')
                card.title = args.title;
            if (typeof args.description === 'string')
                card.description = args.description;
            if (typeof args.priority === 'string')
                card.priority = args.priority;
            if (typeof args.dueDate === 'string')
                card.dueDate = args.dueDate;
            if (typeof args.minutes === 'number' && args.minutes >= 0)
                card.minutes = args.minutes;
            if (Array.isArray(args.labelIds))
                card.labelIds = args.labelIds.map(String);
            if (Array.isArray(args.tags))
                card.tags = args.tags.map(String);
            card.updatedAt = now;
        }
        else if (action === 'move_card') {
            const card = cards.find((c) => c.id === args.cardId);
            const targetColId = z.string().min(1).parse(args.targetColumnId);
            if (!card || !columns.some((c) => c.id === targetColId))
                throw new Error('Card or target column not found');
            card.columnId = targetColId;
            card.order = cards.filter((c) => c.columnId === targetColId).length;
            card.updatedAt = now;
        }
        else if (action === 'delete_card') {
            const idx = cards.findIndex((c) => c.id === args.cardId);
            if (idx >= 0)
                cards.splice(idx, 1);
        }
        const updated = {
            ...existing,
            kanbanData: { ...(existing.kanbanData ?? {}), columns, cards },
            updatedAt: now,
        };
        await storage.commitBatch({ commitMessage: `mcp: kanban ${action} on ${updated.title}`, upsertNotes: [updated] });
        return { ok: true, columnCount: columns.length, cardCount: cards.length };
    }
    if (name === 'manage_schedule_tasks') {
        const action = z.enum(['list', 'create', 'complete', 'reopen', 'delete']).parse(args.action);
        const snap = await storage.loadSnapshot();
        if (action === 'list') {
            return { tasks: snap.schedules };
        }
        if (action === 'create') {
            const task = {
                id: `task_${randomUUID().slice(0, 8)}`,
                title: z.string().min(1).parse(args.title),
                date: typeof args.date === 'string' ? args.date : now.slice(0, 10),
                status: 'pending',
                ...(typeof args.noteId === 'string' ? { noteId: args.noteId } : {}),
                ...(typeof args.notebookId === 'string' ? { notebookId: args.notebookId } : {}),
                ...(typeof args.priority === 'string' ? { priority: args.priority } : {}),
                createdAt: now,
                updatedAt: now,
            };
            await storage.commitBatch({ commitMessage: `mcp: create task ${task.title}`, upsertSchedules: [task] });
            return { ok: true, task };
        }
        const taskId = z.string().min(1).parse(args.taskId);
        if (action === 'delete') {
            await storage.commitBatch({ commitMessage: `mcp: delete task ${taskId}`, deleteScheduleIds: [taskId] });
            return { ok: true };
        }
        const existing = snap.schedules.find((s) => s.id === taskId);
        if (!existing)
            throw new Error(`Task not found: ${taskId}`);
        const updated = {
            ...existing,
            status: action === 'complete' ? 'completed' : 'pending',
            updatedAt: now,
        };
        await storage.commitBatch({ commitMessage: `mcp: ${action} task ${updated.title}`, upsertSchedules: [updated] });
        return { ok: true, task: updated };
    }
    throw new Error(`Unknown MCP tool: ${name}`);
}
