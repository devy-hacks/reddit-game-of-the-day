import { useCallback, useEffect, useState } from 'react';

export type Settings = {
  sound: boolean;
  highContrast: boolean;
  patternOverlay: boolean;
  reduceMotion: boolean;
};

const KEY = 'loom:settings';

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

function load(): Settings {
  const defaults: Settings = {
    sound: false,
    highContrast: false,
    patternOverlay: false,
    reduceMotion: prefersReducedMotion(),
  };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults;
    const v = JSON.parse(raw) as Partial<Settings>;
    return {
      sound: v.sound === true,
      highContrast: v.highContrast === true,
      patternOverlay: v.patternOverlay === true,
      reduceMotion: v.reduceMotion === true || defaults.reduceMotion,
    };
  } catch {
    return defaults;
  }
}

/** Sensory settings, remembered on this device. Applied as classes on <html>. */
export function useSettings() {
  const [settings, setSettings] = useState<Settings>(load);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(settings));
    } catch {
      // storage can be blocked; settings just won't persist
    }
    const root = document.documentElement;
    root.classList.toggle('high-contrast', settings.highContrast);
    root.classList.toggle('reduce-motion', settings.reduceMotion);
  }, [settings]);

  const toggle = useCallback((key: keyof Settings) => {
    setSettings((s) => ({ ...s, [key]: !s[key] }));
  }, []);

  return { settings, toggle };
}

/** One-time flags, e.g. whether the first-run hint has been seen. */
export function getFlag(name: string): boolean {
  try {
    return localStorage.getItem(`loom:flag:${name}`) === '1';
  } catch {
    return false;
  }
}

export function setFlag(name: string): void {
  try {
    localStorage.setItem(`loom:flag:${name}`, '1');
  } catch {
    // ignore
  }
}
