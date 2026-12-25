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

export function Keys({ onClose }: { onClose: () => void }) {
  return (
    <Popup title="Quick keys" onClose={onClose}>
      <dl className={styles.keys}>
        {KEYS.map(([what, ways]) => <div key={what}><dt>{what}</dt><dd>{ways.map((way) => <span key={way.join()}>{way.map((key) => <kbd key={key}>{key}</kbd>)}</span>)}</dd></div>)}
      </dl>
    </Popup>
  );
}
