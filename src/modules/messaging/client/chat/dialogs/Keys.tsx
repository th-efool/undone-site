'use client';

import { Popup } from './parts';
import styles from './popups.module.css';

const KEYS: [string, string[][]][] = [
  ['Search people and messages', [['Ctrl', 'K']]],
  ['Search in this chat', [['Ctrl', 'F']]],
  ['Chat above, chat below', [['Alt', '↑'], ['Alt', '↓']]],
  ['Send', [['Enter']]],
  ['New line', [['Shift', 'Enter']]],
  ['Change what you said last', [['↑']]],
  ['Bold, italic', [['Ctrl', 'B'], ['Ctrl', 'I']]],
  ['Find an emoji', [[':', 'word']]],
  ['Close one thing', [['Esc']]],
  ['This list', [['Ctrl', '/']]],
];

const HANDS: Record<'mouse' | 'finger', [string, string][]> = {
  mouse: [
    ['Pull a message down to the writing line', 'answers it'],
    ['Pull a message onto somebody in the list', 'sends it on'],
    ['Pull one friend onto another', 'starts a group'],
    ['Pull a chat to the bottom', 'pins it or puts it away'],
    ['Drop files on somebody', 'sends them there'],
    ['Double-click a message', 'gives it a heart'],
  ],
  finger: [
    ['Pull a message to the right', 'answers it'],
    ['Tap a message twice', 'gives it a heart'],
    ['Push the chat to the right', 'goes back'],
    ['Pull the chat to the left', 'shows what it’s about'],
    ['Pull somebody in the list right or left', 'read, or put away'],
    ['Hold, then move', 'carries it'],
    ['Hold the microphone, then up', 'goes on without your finger'],
  ],
};

export function Keys({ onClose }: { onClose: () => void }) {
  const finger = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  return (
    <Popup title={finger ? 'With a finger' : 'Quick ways'} onClose={onClose}>
      <dl className={styles.keys}>
        {HANDS[finger ? 'finger' : 'mouse'].map(([what, then]) => <div key={what}><dt>{what}</dt><dd>{then}</dd></div>)}
      </dl>
      {!finger && <dl className={styles.keys}>
        {KEYS.map(([what, ways]) => <div key={what}><dt>{what}</dt><dd>{ways.map((way) => <span key={way.join()}>{way.map((key) => <kbd key={key}>{key}</kbd>)}</span>)}</dd></div>)}
      </dl>}
    </Popup>
  );
}
