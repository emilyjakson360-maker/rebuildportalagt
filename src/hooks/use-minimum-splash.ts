import { useEffect, useReducer, useRef } from "react";

const MIN_SPLASH_DURATION_MS = 2500;

export function useMinimumSplash(isLoading: boolean) {
  const startedAt = useRef<number | null>(null);
  const [, refresh] = useReducer((version: number) => version + 1, 0);

  useEffect(() => {
    if (isLoading) {
      startedAt.current ??= performance.now();
      return;
    }

    if (startedAt.current === null) return;

    const remaining = Math.max(0, MIN_SPLASH_DURATION_MS - (performance.now() - startedAt.current));
    const timeout = window.setTimeout(() => {
      startedAt.current = null;
      refresh();
    }, remaining);

    return () => window.clearTimeout(timeout);
  }, [isLoading]);

  return isLoading || startedAt.current !== null;
}
