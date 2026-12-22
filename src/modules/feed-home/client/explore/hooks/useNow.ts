import { useSyncExternalStore } from 'react';

let loadedAt: number | undefined;
const never = () => () => {};

/** When the page loaded, or null on the server and during hydration, so both print the same dates. */
export const useNow = () => useSyncExternalStore<number | null>(never, () => (loadedAt ??= Date.now()), () => null);
