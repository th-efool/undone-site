'use client';

import { useToast } from '@/src/client/hooks/useToast';

/** Hands over my friend link: the phone's own share sheet, or the clipboard. */
export function useShareLink(code: string) {
  const toast = useToast();
  return async () => {
    const url = `${window.location.origin}/friend/${code}`;
    try {
      if (navigator.share && window.matchMedia('(pointer: coarse)').matches) await navigator.share({ title: 'Undone', text: 'Come and learn something next to me.', url });
      else {
        await navigator.clipboard.writeText(url);
        toast.success('Link copied. Send it to somebody you like.');
      }
    } catch (error) {
      if ((error as Error).name !== 'AbortError') toast.error(`Copy it yourself: ${url}`, 15_000);
    }
  };
}
