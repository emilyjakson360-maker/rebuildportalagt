import { useEffect, useRef, useState } from "react";

const MIN_SPLASH_DURATION_MS = 2500;

export function useMinimumSplash(isLoading: boolean) {
  const [showSplash, setShowSplash] = useState(isLoading);
  const startedAt = useRef<number | null>(isLoading ? performance.now() : null);

  useEffect(() => {
    if (isLoading) {
      startedAt.current ??= performance.now();
      return;
    }

    if (startedAt.current === null) return;

    const remaining = Math.max(
      0,
      MIN_SPLASH_DURATION_MS - (performance.now() - startedAt.current),
    );
    const timeout = window.setTimeout(() => {
      startedAt.current = null;
      setShowSplash(false);
    }, remaining);

    return () => window.clearTimeout(timeout);
  }, [isLoading]);

  return isLoading || showSplash;
}
