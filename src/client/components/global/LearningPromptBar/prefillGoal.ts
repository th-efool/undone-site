import { draftForContent, saveIntakeDraft } from '@/src/modules/cohort-builder/client/cohortBuilder/intake-draft';

/** Puts a goal in the prompt bar on the home page, ready to edit. Nothing is submitted. */
export function prefillGoal(prompt: string) {
  try {
    saveIntakeDraft(draftForContent({ prompt }, null), null);
  } catch {
    // The home page then simply opens with an empty bar.
  }
}
