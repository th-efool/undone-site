import {
  DEFAULT_BACKGROUND,
  DEFAULT_PRIORITY,
  DEFAULT_TYPE,
  HUES,
  HUE_LIST,
  columnHue,
  dueDay,
  formatLength,
  isFinishingColumn,
  newId,
  type BoardLabel,
  type Card,
  type ChecklistItem,
  type Column,
  type CustomFieldDef,
  type CustomFieldKind,
  type Hue,
} from './board';

const TRELLO_COLOR_MAP: Record<string, Hue> = {
  green: 'teal',
  lime: 'teal',
  sky: 'teal',
  yellow: 'amber',
  orange: 'amber',
  red: 'red',
  pink: 'plum',
  purple: 'plum',
  blue: 'blue',
  black: 'grey',
};

export interface TrelloImportPreview {
  boardName: string;
  columns: Column[];
  cards: Card[];
  labels: BoardLabel[];
  customFields: CustomFieldDef[];
  stats: {
    lists: number;
    openCards: number;
    archivedCards: number;
    checklists: number;
    labels: number;
    customFields: number;
  };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** 4 calm vector cover presets (plus users can upload any picture file). */
export const COVER_PRESETS: Array<{ name: string; dataUrl: string }> = [
  {
    name: 'Teal wave',
    dataUrl: `data:image/svg+xml;utf8,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 96" preserveAspectRatio="none"><rect width="280" height="96" fill="#17646B"/><path d="M0 52C24 14 44 14 68 52s44 38 68 0 44-48 68-6 40 42 76-4" fill="none" stroke="#FBDDA6" stroke-width="4"/><circle cx="42" cy="48" r="9" fill="#EFCBD7"/></svg>`,
    )}`,
  },
  {
    name: 'Amber horizon',
    dataUrl: `data:image/svg+xml;utf8,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 96" preserveAspectRatio="none"><rect width="280" height="96" fill="#FBDDA6"/><circle cx="212" cy="36" r="24" fill="#A65508" opacity="0.85"/><path d="M0 70 Q90 42 180 68 T280 60 L280 96 L0 96 Z" fill="#241326" opacity="0.14"/></svg>`,
    )}`,
  },
  {
    name: 'Plum geometry',
    dataUrl: `data:image/svg+xml;utf8,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 96" preserveAspectRatio="none"><rect width="280" height="96" fill="#4A1636"/><circle cx="64" cy="48" r="34" fill="#8E2A4F"/><rect x="128" y="20" width="56" height="56" rx="12" fill="#EFCBD7"/><circle cx="226" cy="48" r="18" fill="#B5DEDA"/></svg>`,
    )}`,
  },
  {
    name: 'Dusk peaks',
    dataUrl: `data:image/svg+xml;utf8,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 96" preserveAspectRatio="none"><rect width="280" height="96" fill="#23527A"/><polygon points="0,96 68,32 138,96" fill="#173c5b"/><polygon points="96,96 176,22 260,96" fill="#C6DFEF" opacity="0.38"/><circle cx="232" cy="26" r="10" fill="#FBDDA6"/></svg>`,
    )}`,
  },
];

/**
 * Parses a Trello board JSON export into Undone Kanban columns, cards, labels, checklists,
 * archived items, and custom fields.
 */
export function parseTrelloExport(jsonText: string): TrelloImportPreview {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(jsonText) as Record<string, unknown>;
  } catch {
    throw new Error('That file does not look like valid JSON. Export JSON from Trello → Share → Export JSON.');
  }
  if (!raw || typeof raw !== 'object' || (!Array.isArray(raw.lists) && !Array.isArray(raw.cards))) {
    throw new Error('This JSON does not have Trello lists or cards.');
  }

  const rawLists = (Array.isArray(raw.lists) ? raw.lists : []) as Array<Record<string, unknown>>;
  const rawCards = (Array.isArray(raw.cards) ? raw.cards : []) as Array<Record<string, unknown>>;
  const rawChecklists = (Array.isArray(raw.checklists) ? raw.checklists : []) as Array<Record<string, unknown>>;
  const rawLabels = (Array.isArray(raw.labels) ? raw.labels : []) as Array<Record<string, unknown>>;
  const rawCustomFields = (Array.isArray(raw.customFields) ? raw.customFields : []) as Array<Record<string, unknown>>;

  const sortedLists = [...rawLists].sort((a, b) => Number(a.pos ?? 0) - Number(b.pos ?? 0));
  const openLists = sortedLists.filter((l) => !l.closed);
  const closedListIds = new Set(sortedLists.filter((l) => Boolean(l.closed)).map((l) => String(l.id)));

  const columns: Column[] = (openLists.length > 0 ? openLists : [{ id: 'trello-todo', name: 'Imported' }]).map(
    (list, idx) => {
      const label = String(list.name ?? `Column ${idx + 1}`).trim() || `Column ${idx + 1}`;
      const finishes = /\b(done|complete|completed|shipped|finished)\b/i.test(label);
      const hue: Hue = finishes
        ? 'teal'
        : /\b(doing|progress|active)\b/i.test(label)
          ? 'amber'
          : HUE_LIST[idx % HUE_LIST.length] ?? 'blue';
      return {
        id: String(list.id ?? newId('col')),
        label,
        hue,
        ...(finishes ? { finishes: true } : {}),
      };
    },
  );
  const fallbackColId = columns[0]!.id;
  const openColIds = new Set(columns.map((c) => c.id));

  // Labels: ensure every imported label has both colour and visible text
  const labels: BoardLabel[] = [];
  const labelIdMap = new Map<string, string>();
  for (const rl of rawLabels) {
    const origId = String(rl.id ?? '');
    const colorName = typeof rl.color === 'string' ? rl.color.toLowerCase() : '';
    const rawName = typeof rl.name === 'string' ? rl.name.trim() : '';
    if (!rawName && !colorName) continue;
    const hue: Hue = TRELLO_COLOR_MAP[colorName] ?? 'grey';
    const name = rawName || `${colorName.charAt(0).toUpperCase()}${colorName.slice(1)} label`;
    const id = origId || newId('lbl');
    labels.push({ id, name: name.slice(0, 60), hue });
    if (origId) labelIdMap.set(origId, id);
  }

  // Checklists grouped by idCard
  const checklistsByCard = new Map<string, ChecklistItem[]>();
  let checklistCount = 0;
  for (const cl of rawChecklists) {
    const cardId = String(cl.idCard ?? '');
    const items = (Array.isArray(cl.checkItems) ? cl.checkItems : []) as Array<Record<string, unknown>>;
    if (!cardId || !items.length) continue;
    checklistCount += 1;
    const sortedItems = [...items].sort((a, b) => Number(a.pos ?? 0) - Number(b.pos ?? 0));
    const list = checklistsByCard.get(cardId) ?? [];
    for (const item of sortedItems) {
      const text = String(item.name ?? '').trim();
      if (!text) continue;
      list.push({
        id: String(item.id ?? newId('step')),
        text,
        completed: item.state === 'complete',
      });
    }
    checklistsByCard.set(cardId, list);
  }

  // Custom fields
  const customFields: CustomFieldDef[] = [];
  const cfOptionMap = new Map<string, string>(); // optionId -> text
  for (const cf of rawCustomFields) {
    const cfId = String(cf.id ?? newId('cf'));
    const cfName = String(cf.name ?? 'Field').trim().slice(0, 80) || 'Field';
    const trelloType = String(cf.type ?? 'text');
    const kind: CustomFieldKind =
      trelloType === 'number'
        ? 'number'
        : trelloType === 'checkbox'
          ? 'checkbox'
          : trelloType === 'date'
            ? 'date'
            : trelloType === 'list'
              ? 'select'
              : 'text';
    const options: string[] = [];
    if (Array.isArray(cf.options)) {
      for (const opt of cf.options as Array<Record<string, unknown>>) {
        const optId = String(opt.id ?? '');
        const optVal = (opt.value as Record<string, unknown> | undefined)?.text;
        if (typeof optVal === 'string' && optVal.trim()) {
          options.push(optVal.trim());
          if (optId) cfOptionMap.set(optId, optVal.trim());
        }
      }
    }
    customFields.push({
      id: cfId,
      name: cfName,
      kind,
      ...(options.length ? { options } : {}),
      showOnCard: Boolean((cf.display as Record<string, unknown> | undefined)?.cardFront ?? true),
    });
  }
  const cfById = new Map(customFields.map((f) => [f.id, f]));

  // Cards
  const nowIso = new Date().toISOString();
  const sortedCards = [...rawCards].sort((a, b) => Number(a.pos ?? 0) - Number(b.pos ?? 0));
  let archivedCards = 0;

  const cards: Card[] = sortedCards.map((rc) => {
    const origId = String(rc.id ?? newId('card'));
    const listId = String(rc.idList ?? '');
    const isArchived = Boolean(rc.closed) || closedListIds.has(listId);
    if (isArchived) archivedCards += 1;
    const colId = openColIds.has(listId) ? listId : fallbackColId;

    const rawIdLabels = Array.isArray(rc.idLabels) ? rc.idLabels.map(String) : [];
    const cardLabelIds = rawIdLabels
      .map((lid) => labelIdMap.get(lid))
      .filter((x): x is string => Boolean(x));

    const dueRaw = typeof rc.due === 'string' && /^\d{4}-\d{2}-\d{2}/.test(rc.due) ? rc.due.slice(0, 10) : undefined;
    const dueComplete = Boolean(rc.dueComplete);
    const steps = checklistsByCard.get(origId);

    const fields: Record<string, string | number | boolean> = {};
    if (Array.isArray(rc.customFieldItems)) {
      for (const item of rc.customFieldItems as Array<Record<string, unknown>>) {
        const cfId = String(item.idCustomField ?? '');
        const def = cfById.get(cfId);
        if (!def) continue;
        if (def.kind === 'select' && typeof item.idValue === 'string') {
          const text = cfOptionMap.get(item.idValue);
          if (text) fields[cfId] = text;
        } else if (item.value && typeof item.value === 'object') {
          const vObj = item.value as Record<string, unknown>;
          if (def.kind === 'number' && vObj.number !== undefined) {
            const num = Number(vObj.number);
            if (Number.isFinite(num)) fields[cfId] = num;
          } else if (def.kind === 'checkbox' && vObj.checked !== undefined) {
            fields[cfId] = String(vObj.checked) === 'true';
          } else if (def.kind === 'date' && typeof vObj.date === 'string') {
            fields[cfId] = vObj.date.slice(0, 10);
          } else if (typeof vObj.text === 'string' && vObj.text.trim()) {
            fields[cfId] = vObj.text.trim();
          }
        }
      }
    }

    return {
      id: origId,
      column: colId,
      label: String(rc.name ?? 'Untitled').trim() || 'Untitled',
      description: typeof rc.desc === 'string' ? rc.desc : '',
      type: DEFAULT_TYPE,
      priority: DEFAULT_PRIORITY,
      ...(cardLabelIds.length ? { labelIds: cardLabelIds } : {}),
      ...(dueRaw ? { dueDate: dueRaw } : {}),
      ...(dueComplete ? { doneAt: nowIso } : {}),
      ...(steps?.length ? { checklists: steps } : {}),
      ...(Object.keys(fields).length ? { fields } : {}),
      ...(isArchived ? { archivedAt: nowIso } : {}),
      createdAt: nowIso,
      updatedAt: typeof rc.dateLastActivity === 'string' ? rc.dateLastActivity : nowIso,
      history: [{ text: 'Imported from Trello', at: nowIso }],
    };
  });

  return {
    boardName: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : 'Trello board',
    columns,
    cards,
    labels,
    customFields,
    stats: {
      lists: columns.length,
      openCards: cards.length - archivedCards,
      archivedCards,
      checklists: checklistCount,
      labels: labels.length,
      customFields: customFields.length,
    },
  };
}

function csvCell(value: unknown): string {
  const text = value === undefined || value === null ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function boardToCsv(
  columns: readonly Column[],
  cards: readonly Card[],
  labels: readonly BoardLabel[],
  customFields: readonly CustomFieldDef[] = [],
): string {
  const colMap = new Map(columns.map((c) => [c.id, c]));
  const labelMap = new Map(labels.map((l) => [l.id, l.name]));
  const headers = [
    'Card',
    'Column',
    'Done',
    'Labels',
    'Due',
    'Estimated Minutes',
    'Spent Minutes',
    'Priority',
    'Planned At',
    'Steps',
    'Notes',
    ...customFields.map((cf) => cf.name),
  ];

  const rows = cards
    .filter((c) => !c.archivedAt)
    .map((card) => {
      const col = colMap.get(card.column);
      const done = isFinishingColumn(col) ? 'Yes' : 'No';
      const cardLabels = (card.labelIds ?? [])
        .map((id) => labelMap.get(id))
        .filter(Boolean)
        .join('; ');
      const steps = card.checklists?.length
        ? `${card.checklists.filter((s) => s.completed).length}/${card.checklists.length}`
        : '';
      return [
        card.label ?? '',
        col?.label ?? card.column,
        done,
        cardLabels,
        dueDay(card),
        card.minutes ?? '',
        card.spentMinutes ?? '',
        card.priority ?? DEFAULT_PRIORITY,
        card.plannedAt ?? '',
        steps,
        card.description ?? '',
        ...customFields.map((cf) => card.fields?.[cf.id] ?? ''),
      ]
        .map(csvCell)
        .join(',');
    });

  return `\uFEFF${[headers.map(csvCell).join(','), ...rows].join('\r\n')}\r\n`;
}

export function boardToMarkdown(
  boardTitle: string,
  columns: readonly Column[],
  cards: readonly Card[],
  labels: readonly BoardLabel[],
): string {
  const labelMap = new Map(labels.map((l) => [l.id, l.name]));
  const sections = columns.map((col) => {
    const done = isFinishingColumn(col);
    const colCards = cards.filter((c) => c.column === col.id && !c.archivedAt);
    const lines = colCards.flatMap((c) => {
      const due = dueDay(c);
      const tags = (c.labelIds ?? []).map((id) => labelMap.get(id)).filter(Boolean);
      const tagText = tags.length ? ` [${tags.join(', ')}]` : '';
      const lenText = c.minutes ? ` (${formatLength(c.minutes)})` : '';
      const dueText = due ? ` (due ${due})` : '';
      return [
        `- [${done ? 'x' : ' '}] ${c.label || 'Untitled'}${tagText}${lenText}${dueText}`,
        ...(c.description?.trim()
          ? c.description.trim().split(/\r?\n/).map((l) => `  ${l}`)
          : []),
        ...(c.checklists ?? []).map((s) => `  - [${s.completed ? 'x' : ' '}] ${s.text}`),
      ];
    });
    return [`## ${col.label}`, ...(lines.length ? [lines.join('\n')] : ['_Empty_'])].join('\n\n');
  });
  return `${[`# ${boardTitle.trim() || 'Board'}`, ...sections].join('\n\n')}\n`;
}

export function boardToIcs(
  boardTitle: string,
  columns: readonly Column[],
  cards: readonly Card[],
  now = new Date(),
): string {
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, '');
  const pad = (n: number) => String(n).padStart(2, '0');
  const finishCols = new Set(columns.filter((c) => isFinishingColumn(c)).map((c) => c.id));
  const esc = (s: string) =>
    s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

  const events = cards
    .filter((c) => !c.archivedAt && !finishCols.has(c.column) && (c.plannedAt || dueDay(c)))
    .flatMap((c) => {
      const planned = c.plannedAt && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(c.plannedAt) ? c.plannedAt : null;
      const day = (planned ?? dueDay(c)).slice(0, 10);
      const [y, m, d] = day.split('-').map(Number);
      if (!y || !m || !d) return [];
      const uid = `kanban-${String(c.id).replace(/[^\w-]/g, '-')}@undone`;
      if (planned) {
        const [hh, mm] = planned.slice(11, 16).split(':').map(Number);
        const start = new Date(y, m - 1, d, hh ?? 9, mm ?? 0);
        const end = new Date(start.getTime() + (c.minutes || 30) * 60_000);
        const fmt = (dt: Date) =>
          `${dt.getFullYear()}${pad(dt.getMonth() + 1)}${pad(dt.getDate())}T${pad(dt.getHours())}${pad(dt.getMinutes())}00`;
        return [
          'BEGIN:VEVENT',
          `UID:${uid}`,
          `DTSTAMP:${stamp}`,
          `DTSTART:${fmt(start)}`,
          `DTEND:${fmt(end)}`,
          `SUMMARY:${esc(c.label || 'Card')}`,
          ...(c.description ? [`DESCRIPTION:${esc(c.description)}`] : []),
          'END:VEVENT',
        ];
      }
      const next = new Date(y, m - 1, d + 1);
      const dayStr = `${y}${pad(m)}${pad(d)}`;
      const nextStr = `${next.getFullYear()}${pad(next.getMonth() + 1)}${pad(next.getDate())}`;
      return [
        'BEGIN:VEVENT',
        `UID:${uid}`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${dayStr}`,
        `DTEND;VALUE=DATE:${nextStr}`,
        `SUMMARY:${esc(c.label || 'Card')}`,
        ...(c.description ? [`DESCRIPTION:${esc(c.description)}`] : []),
        'END:VEVENT',
      ];
    });

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//Undone//${esc(boardTitle || 'Board')}//EN`,
    ...events,
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

const COL_TINTS: Record<Hue, string> = {
  teal: '#d7ecea',
  amber: '#fdeccb',
  plum: '#f6e1e9',
  blue: '#dfecf6',
  red: '#faddd5',
  grey: '#efedf0',
};

/** Builds a clean high-contrast SVG snapshot of the board for `.png` / `.svg` picture export. */
export function boardToSvg(
  boardTitle: string,
  columns: readonly Column[],
  cards: readonly Card[],
  labels: readonly BoardLabel[],
  background = DEFAULT_BACKGROUND,
): string {
  const colW = 260;
  const gap = 14;
  const pad = 24;
  const headerH = 52;
  const cardH = 58;
  const cardGap = 8;
  const labelMap = new Map(labels.map((l) => [l.id, l]));

  const cols = columns.map((col, idx) => ({
    col,
    hue: columnHue(col, idx),
    list: cards.filter((c) => c.column === col.id && !c.archivedAt),
  }));

  const maxCards = Math.max(1, ...cols.map((c) => c.list.length));
  const width = Math.max(480, pad * 2 + cols.length * colW + Math.max(0, cols.length - 1) * gap);
  const colBodyH = 44 + maxCards * (cardH + cardGap) + 12;
  const height = pad * 2 + headerH + colBodyH;

  const colBlocks = cols
    .map(({ col, hue, list }, idx) => {
      const x = pad + idx * (colW + gap);
      const y = pad + headerH;
      const fill = COL_TINTS[hue];
      const dot = HUES[hue].dot;
      const cardRects = list
        .map((card, cIdx) => {
          const cy = y + 42 + cIdx * (cardH + cardGap);
          const title = escapeXml((card.label || 'Untitled').slice(0, 34));
          const firstLab = card.labelIds?.[0] ? labelMap.get(card.labelIds[0]) : undefined;
          const metaParts = [
            firstLab?.name,
            dueDay(card),
            card.minutes ? formatLength(card.minutes) : '',
          ]
            .filter(Boolean)
            .join(' · ');
          return `<g transform="translate(${x + 8},${cy})">
            <rect width="${colW - 16}" height="${cardH}" rx="11" fill="#ffffff"/>
            <text x="12" y="24" font-family="Manrope, system-ui, sans-serif" font-size="13.5" font-weight="700" fill="#241326">${title}</text>
            ${metaParts ? `<text x="12" y="44" font-family="Manrope, system-ui, sans-serif" font-size="11.5" font-weight="600" fill="#6f6671">${escapeXml(metaParts.slice(0, 38))}</text>` : ''}
          </g>`;
        })
        .join('');

      return `<g>
        <rect x="${x}" y="${y}" width="${colW}" height="${colBodyH}" rx="16" fill="${fill}"/>
        <rect x="${x + 14}" y="${y + 15}" width="10" height="10" rx="3" fill="${dot}"/>
        <text x="${x + 30}" y="${y + 25}" font-family="Manrope, system-ui, sans-serif" font-size="14.5" font-weight="800" fill="#241326">${escapeXml(col.label.slice(0, 22))} (${list.length})</text>
        ${cardRects}
      </g>`;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <rect width="${width}" height="${height}" fill="${escapeXml(background || DEFAULT_BACKGROUND)}"/>
    <text x="${pad}" y="${pad + 28}" font-family="Manrope, system-ui, sans-serif" font-size="22" font-weight="800" fill="#241326">${escapeXml(boardTitle || 'Board')}</text>
    ${colBlocks}
  </svg>`;
}

export function downloadBlob(blob: Blob, filename: string) {
  const safe = filename.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'board';
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safe;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function exportBoardPicture(
  boardTitle: string,
  columns: readonly Column[],
  cards: readonly Card[],
  labels: readonly BoardLabel[],
  background = DEFAULT_BACKGROUND,
): Promise<'png' | 'svg'> {
  const svg = boardToSvg(boardTitle, columns, cards, labels, background);
  const baseName = (boardTitle || 'Board').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) || 'Board';
  const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const w = img.naturalWidth || 960;
    const h = img.naturalHeight || 540;
    const canvas = document.createElement('canvas');
    canvas.width = w * 2;
    canvas.height = h * 2;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.scale(2, 2);
      ctx.drawImage(img, 0, 0, w, h);
      const pngBlob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
      if (pngBlob) {
        downloadBlob(pngBlob, `${baseName}.png`);
        return 'png';
      }
    }
  } catch {
    // Headless or restricted canvas environment: download vector SVG cleanly
  } finally {
    URL.revokeObjectURL(url);
  }
  downloadBlob(svgBlob, `${baseName}.svg`);
  return 'svg';
}
