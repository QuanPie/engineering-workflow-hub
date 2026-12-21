import { useEffect, useState } from "react";

/**
 * Returns whole elapsed seconds once `active` has been true for at least `delaySec` seconds.
 * Returns 0 before `delaySec` or when inactive, preventing flicker on fast requests.
 */
export function useElapsedTimer(active: boolean, delaySec = 2): number {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (!active) {
      setElapsed(0);
      return;
    }
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      const sec = Math.floor((Date.now() - startedAt) / 1000);
      setElapsed(sec >= delaySec ? sec : 0);
    }, 500);
    return () => window.clearInterval(timer);
  }, [active, delaySec]);

  return elapsed;
}
