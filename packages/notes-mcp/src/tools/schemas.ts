import { z } from 'zod';
import { COLORS, SHADES } from '../notes/page';

export const id = z.string().min(1).max(200);
export const title = z.string().trim().min(1).max(200);
export const day = z.iso.date();
export const priority = z.enum(['low', 'medium', 'high', 'urgent']);
export const place = z.enum(['active', 'archive', 'trash']);
export const markdown = z.string().max(200_000);

const MARKDOWN = 'Markdown: headings, **bold**, *italic*, ==marked==, lists, - [ ] tasks, > quotes, `code`, $maths$, [links](https://…), [[Title of another note]]. A line `Question :: Answer` and every ==marked== word is also a study card. Lists have one level.';
const cell = z.string().max(20_000);

/** What a tile holds. Which fields apply depends on its kind. */
export const content = {
  markdown: markdown.optional().describe(`For text. ${MARKDOWN}`),
  title: z.string().max(200).optional().describe('For table, board and area.'),
  rows: z.array(z.array(cell).max(40)).min(1).max(1000).optional().describe('For table: all rows, the first is the heading. Plain text. A cell can work things out: =price*amount uses columns of that row; =sum, =average, =count, =min, =max the column above.'),
  columns: z.array(z.object({ kind: z.enum(['number', 'date', 'tick', 'choice']).optional(), total: z.enum(['sum', 'mean', 'count']).optional().describe('Shown under the column.') })).max(40).optional().describe('For table: about each column, in order.'),
  chart: z.boolean().optional().describe('For table: show it as a chart.'),
  lists: z.array(z.object({
    name: z.string().max(200), cards: z.array(cell).max(500).describe('The first line of a card is its title. Lines like "- [ ] step" under it are its steps, other lines its notes.'),
    color: z.enum(COLORS).optional(), limit: z.number().int().min(1).max(999).optional(),
  })).min(1).max(20).optional().describe('For board: all lists with all their cards. The last one is for what is done.'),
  formula: z.string().max(200).optional().describe('For plot: the right side of y = …, such as a*sin(x) + 2.'),
  url: z.string().max(2000).optional().describe('For link.'),
  caption: z.string().max(2000).optional().describe('For link and picture.'),
  color: z.enum(COLORS).optional(),
  shade: z.enum(SHADES).optional(),
  width: z.number().int().min(120).max(1600).optional().describe('In pixels. Leave out unless asked: 300 suits a short note, 440 a long one.'),
};

export const side = z.enum(['right', 'left', 'below', 'above']);
export const newTile = z.object({
  id: z.string().optional().describe('An id of your own, to refer to this tile in the same call.'),
  kind: z.enum(['text', 'table', 'board', 'plot', 'link', 'area']).describe('board: a small board inside the page. area: a titled frame behind tiles.'),
  joinTo: id.optional().describe('Stick it to this tile, so they form one shape and move together. Join what belongs together.'),
  side: side.optional().describe('Which side of joinTo. Default below.'),
  around: z.array(id).max(100).optional().describe('For area: the tiles it goes around.'),
  ...content,
});

export const card = {
  title: z.string().trim().min(1).max(500).optional(),
  description: z.string().max(20_000).nullable().optional(),
  priority: priority.nullable().optional(),
  dueDate: day.nullable().optional().describe('Like 2027-01-04. Null takes it away.'),
  minutes: z.number().int().min(0).max(10_000).nullable().optional().describe('How long it should take.'),
  plannedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/).nullable().optional().describe('When to work on it, like 2027-01-04T14:00. The week view shows it there.'),
  repeat: z.enum(['daily', 'weekly', 'monthly', 'revision']).nullable().optional().describe('Comes back after it is finished. revision: after 1, 3, 7 and 21 days.'),
  labels: z.array(z.string().trim().min(1).max(60)).max(20).optional().describe('Names. New ones are made. Replaces all of them.'),
  steps: z.array(z.object({ text: z.string().max(500), done: z.boolean().default(false) })).max(100).optional().describe('The checklist. Replaces all of it.'),
};
export const list = {
  color: z.enum(['teal', 'amber', 'plum', 'blue', 'red', 'grey']).optional(),
  limit: z.number().int().min(1).max(999).nullable().optional().describe('The most cards it should hold.'),
  finishes: z.boolean().optional().describe('Cards that arrive here are done. A list named Done does so by itself.'),
};
