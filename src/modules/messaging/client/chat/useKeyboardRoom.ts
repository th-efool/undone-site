import { useEffect, type RefObject } from 'react';

/** On phones the keyboard lies over the page instead of making it shorter. This tells the page which part of itself can be seen. */
export function useKeyboardRoom(page: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const seen = window.visualViewport;
    if (!seen) return;
    const tell = () => {
      page.current?.style.setProperty('--seen-height', `${seen.height}px`);
      page.current?.style.setProperty('--seen-top', `${seen.offsetTop}px`);
      page.current?.toggleAttribute('data-keyboard', seen.height < window.innerHeight * 0.8);
    };
    tell();
    seen.addEventListener('resize', tell);
    seen.addEventListener('scroll', tell);
    return () => { seen.removeEventListener('resize', tell); seen.removeEventListener('scroll', tell); };
  }, [page]);
}
