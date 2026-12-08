import { expect, it } from 'vitest';
import { cohortWorkspaceSchema } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { cohortAssistantPrompt } from '@/src/modules/cohort-builder/server/cohort-builder/context';
it('responds to an initial topic without mandatory metadata tool calls', () => {
  const state = cohortWorkspaceSchema.parse({ schemaVersion: 1, title: 'Draft', intent: 'Data science', audience: '', dailyMinutes: 20, lessons: [] });
  const prompt = cohortAssistantPrompt(state, 0);
  expect(prompt).toContain('The initial learning goal is already saved');
  expect(prompt).not.toContain('Update set_intent and edit_presentation immediately');
  // No journey step: read-only fallback, so the prompt lists no tools.
  expect(prompt).toContain('None this turn');
});

it('drafts decisively, asks at most one question and matches the user language in chat', () => {
  const state = cohortWorkspaceSchema.parse({ schemaVersion: 1, title: 'Draft', intent: 'Watercolour for kids', audience: '', dailyMinutes: 20, lessons: [],
    journey: { version: 1, step: 'chat', branch: null, processingStarted: false, intentVersion: 0 } });
  const prompt = cohortAssistantPrompt(state, 0);
  expect(prompt).toContain('call draft_curriculum with 6 to 10 lessons');
  expect(prompt).toContain('ask at most ONE short question');
  expect(prompt).toContain('Never interrogate');
  expect(prompt).toContain('same language the user writes in');
  expect(prompt).toContain('playful and concrete for kids');
  expect(prompt).not.toContain('Never call add_lesson');
  expect(prompt).not.toContain('commit_release');
});
