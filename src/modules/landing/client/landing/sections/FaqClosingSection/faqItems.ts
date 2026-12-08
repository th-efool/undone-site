export interface FaqItem {
  question: string;
  answer: string;
}

/** Single source for the visible FAQ and the FAQPage JSON-LD (they must match). */
export const FAQ_ITEMS: readonly FaqItem[] = [
  {
    question: 'Do courses need to be designed as microlearning first?',
    answer:
      'No. Paste any full-length lecture, tutorial series, or multi-hour playlist — Undone breaks it into focused chapters, timestamps, and bite-sized checkpoints automatically.',
  },
  {
    question: 'Can I paste any normal YouTube video or playlist?',
    answer:
      'Yes. Drop in any public YouTube video or playlist URL, or start from a topic. Undone structures the material into a clean learning path with zero manual setup.',
  },
  {
    question: 'Do I have to watch chapters in strict order?',
    answer:
      'Not at all. Follow the recommended sequence or jump straight to the chapters you need most — your progress and notes stay synced either way.',
  },
  {
    question: 'How is Undone different from 2-minute summary apps?',
    answer:
      'Summary apps flatten nuance into bullet points you forget by tomorrow. Undone keeps the real depth of the course while giving you structured chapters, recall prompts, and momentum to actually finish.',
  },
  {
    question: 'Is Undone free to start?',
    answer: 'Yes — you can start your first playlist and explore structured chapters for free, no credit card required.',
  },
];
