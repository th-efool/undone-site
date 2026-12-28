/** Shown at the end of the landing page and repeated in its search data. */
interface FaqItem {
  question: string;
  answer: string;
}

export const FAQ_ITEMS: FaqItem[] = [
  {
    question: 'What do I have to do?',
    answer: 'Add a link, a file or some text. Undone breaks it into pieces that take a few minutes and lines them up. You just start.',
  },
  {
    question: 'What can I bring?',
    answer: 'Videos and playlists from YouTube, PDFs, books saved as a PDF, articles, web pages and your own notes. Nothing in mind? Type what you want to learn.',
  },
  {
    question: 'Can my friends join?',
    answer: 'Yes. Share the link and they get the same pieces and a group chat with you. You can also meet in a study room.',
  },
  {
    question: 'Do I have to go in order?',
    answer: 'No. Follow the order Undone suggests or jump to what you feel like. It remembers what you’ve done.',
  },
  {
    question: 'Is it free?',
    answer: 'Yes, you can start for free. No credit card needed.',
  },
];
