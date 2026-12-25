'use client';

import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { useToast } from '@/src/client/hooks/useToast';
import type { Look } from '../look';
import { listOf } from '../photo';
import { Picture } from './Picture';
import { sharePhoto } from './sharePhoto';

/** Shares a photo, or says why not. */
export function useSharePhoto() {
  const toast = useToast();
  return async (photo: Parameters<typeof sharePhoto>[0]) => {
    try {
      if (await sharePhoto(photo) === 'saved') toast.success('Saved to your downloads.');
    } catch (error) {
      if ((error as Error).name !== 'AbortError') toast.error('The photo didn’t come out. Try again.');
    }
  };
}

/** The photo of a day that is over, large, to look at and to share. */
export function BigPrint({ title, line, place, people, me, onClose }: { title: string; line?: string; place: Look['place']; people: { id: string; name: string; look: Look }[]; me: string; onClose: () => void }) {
  const share = useSharePhoto();
  const mine = Math.max(0, people.findIndex(({ id }) => id === me));
  return (
    <PaperSheet title={title} wide onClose={onClose}>
      <div style={{ overflow: 'hidden', borderRadius: 14, aspectRatio: '16 / 9' }}><Picture place={place} people={people} me={mine} always label={`${listOf(people.map(({ name }) => name))} in the photo`} /></div>
      {line && <p className={paper.lead}>{line}</p>}
      <button type="button" className={paper.main} onClick={() => share({ place, people, me: mine, caption: title })}>Share it</button>
    </PaperSheet>
  );
}
