import { useCallback, useEffect, useRef, useState } from 'react';

/** A tie-up cell that was just tapped. `n` changes on every tap so the flash restarts. */
export type Flash = { treadle: number; shaft: number; n: number };

export const FLASH_MS = 600;

/**
 * On touch there's no hover, so a tap briefly outlines the block of cloth the
 * peg controls. With motion off (`still`), the outline stays put instead of
 * fading, until the next tap.
 */
export function usePegFlash(still: boolean) {
  const [flash, setFlash] = useState<Flash | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const trigger = useCallback(
    (treadle: number, shaft: number) => {
      setFlash((f) => ({ treadle, shaft, n: (f?.n ?? 0) + 1 }));
      window.clearTimeout(timer.current);
      if (!still) timer.current = window.setTimeout(() => setFlash(null), FLASH_MS);
    },
    [still]
  );

  return { flash, trigger };
}
