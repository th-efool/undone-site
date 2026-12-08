export type ChatSuggestion = { id: string; label: string; prompt: string };

/**
 * Chips are one-tap chat prompts. They must push the cohort forward, never repeat a
 * button the current stage already shows, never use internal jargon and never perform
 * a destructive action (cancel, delete) in one tap.
 */
export function planningSuggestions(input: {
  goal?: string;
  firstLessonTitle?: string;
  asksAboutBackground: boolean;
}): ChatSuggestion[] {
  const goal = input.goal?.trim();
  return [
    input.firstLessonTitle
      ? {
          id: 'objectives',
          label: 'Refine objectives',
          prompt: `Refine the objectives for ${input.firstLessonTitle}`,
        }
      : goal
      ? {
          id: 'draft_now',
          label: 'Draft it now',
          prompt: `Draft the cohort for ${goal} now`,
        }
      : {
          id: 'suggest_goal',
          label: 'Suggest a goal',
          prompt: 'Suggest a few learning goals I could start with',
        },
    input.asksAboutBackground || !goal
      ? {
          id: 'beginner',
          label: 'Make it beginner-friendly',
          prompt: `I'm a beginner${goal ? ` in ${goal}` : ''}. Make it beginner-friendly.`,
        }
      : {
          id: 'project',
          label: 'Add a practice project',
          prompt: `Add a hands-on practice project for ${goal}`,
        },
    {
      id: 'shorter_lessons',
      label: 'Shorter lessons',
      prompt: 'Keep each lesson short, about 15 minutes.',
    },
  ];
}

export function stageSuggestions(
  step: string | undefined,
  input: {
    goal?: string;
    firstLessonTitle?: string;
    asksAboutBackground: boolean;
  }
): ChatSuggestion[] {
  if (step === 'chat' || step === 'review') {
    return planningSuggestions(input);
  }
  if (step === 'recommendations') {
    // "More advanced", "More practical" and "Create my own" are stage buttons already.
    return [
      { id: 'beginner_options', label: 'More beginner-friendly', prompt: 'Show options that are more beginner-friendly' },
      { id: 'shorter_options', label: 'Shorter options', prompt: 'Show shorter options I can finish in a few weeks' },
    ];
  }
  if (step === 'discovery') {
    return [
      { id: 'search_again', label: 'Search again', prompt: 'Search again' },
      { id: 'prefer_video', label: 'Prefer videos', prompt: 'Prefer video sources' },
    ];
  }
  if (step === 'goal_setup') {
    return [
      { id: 'daily_time', label: '30 minutes a day', prompt: '30 minutes per day' },
      { id: 'beginner', label: "I'm a beginner", prompt: "I'm a beginner" },
    ];
  }
  if (step === 'starting_point' || step === 'material_input') {
    // The stage view already offers every starting choice as a button.
    return [];
  }
  if (step === 'processing') {
    return [{ id: 'how_it_works', label: 'How this works', prompt: 'How does building my cohort work?' }];
  }
  if (step === 'ready') {
    return [
      { id: 'project', label: 'Add a practice project', prompt: 'Add a hands-on practice project' },
      { id: 'shorter_lessons', label: 'Shorter lessons', prompt: 'Keep each lesson short, about 15 minutes.' },
      { id: 'next_steps', label: 'What happens next?', prompt: 'What happens next?' },
    ];
  }
  if (step === 'published') {
    return [
      { id: 'view_cohort', label: 'Open cohort', prompt: 'View cohort page' },
      { id: 'start_learning', label: 'Start learning in feed', prompt: 'Start learning in feed' },
    ];
  }
  return [
    { id: 'shorter_desc', label: 'Shorter description', prompt: 'Make the description shorter' },
    { id: 'clearer_title', label: 'Clearer title', prompt: 'Make the title clearer' },
    { id: 'clarify_obj', label: 'Clarify objectives', prompt: 'Clarify the learning objectives' },
  ];
}
