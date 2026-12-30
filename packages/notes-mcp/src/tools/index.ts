import { z } from 'zod';
import type { Workspace } from '../storage/workspace';
import { noteTools } from './notes';
import { boardTools } from './boards';
import { studyTools } from './study';
import { NotesError } from '../storage/types';

export interface NotesTool {
  name: string;
  /** Whether it changes anything. A key that may only look isn't shown the others. */
  writes: boolean;
  title: string;
  description: string;
  schema: z.ZodType;
  /** Can take away what somebody wrote. */
  destructive?: boolean;
  run(workspace: Workspace, args: never): Promise<unknown>;
}

const TOOLS: NotesTool[] = [...noteTools, ...boardTools, ...studyTools];

export interface McpToolDefinition {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: { title: string; readOnlyHint: boolean; destructiveHint: boolean; idempotentHint?: boolean; openWorldHint: boolean };
}

export const notesToolsFor = (mayWrite: boolean): McpToolDefinition[] => TOOLS.filter(({ writes }) => mayWrite || !writes).map(({ name, title, description, schema, writes, destructive }) => {
  const { $schema: _, ...inputSchema } = z.toJSONSchema(schema, { io: 'input' }) as Record<string, unknown>;
  return { name, title, description, inputSchema, annotations: { title, readOnlyHint: !writes, destructiveHint: Boolean(destructive), openWorldHint: false } };
});
export const NOTES_TOOLS = notesToolsFor(true);
export const isNotesTool = (name: string) => TOOLS.some((tool) => tool.name === name);

export async function runNotesTool(workspace: Workspace, name: string, args: unknown, mayWrite = true): Promise<unknown> {
  const tool = TOOLS.find((one) => one.name === name);
  if (!tool) throw new NotesError(`There is no tool "${name}".`);
  if (tool.writes && !mayWrite) throw new NotesError('This key may read notes but not change them. Make another key in Undone to change that.');
  const read = tool.schema.safeParse(args ?? {});
  if (!read.success) throw new NotesError(`That isn't right yet. ${read.error.issues.slice(0, 5).map(({ path, message }) => `${path.join('.') || 'input'}: ${message}`).join('; ')}`);
  return tool.run(workspace, read.data as never);
}
