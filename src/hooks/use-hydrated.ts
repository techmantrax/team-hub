import { useSyncExternalStore } from "react";

const noop = () => () => {};

/** False during server render and hydration, true after: for values only the browser knows (e.g. the stored theme). */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
}
