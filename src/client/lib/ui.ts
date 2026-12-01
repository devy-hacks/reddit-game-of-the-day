import { useCallback, useEffect, useState } from 'react';

/** Shaft markers: circles with numbers. Treadle markers: squares with letters. */
export const SHAFT_COLOURS = ['#E8B04B', '#6FB3A8', '#E07A5F', '#A99BE0'] as const;
export const TREADLE_COLOURS = ['#D9A070', '#93B87F', '#D58BAA', '#7FA8DB'] as const;
export const shaftLabel = (s: number) => String(s + 1);
export const treadleLabel = (t: number) => String.fromCharCode(65 + t);

/**
 * Track an element's content size. Uses a callback ref so it still works when
 * the element mounts later (e.g. after a loading state).
 */
export function useElementSize<T extends HTMLElement>() {
  const [el, setEl] = useState<T | null>(null);
  const ref = useCallback((node: T | null) => setEl(node), []);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    if (!el) return;
    const update = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [ref, size] as const;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}
