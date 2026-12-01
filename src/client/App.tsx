import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { InitResponse, SolveResult, TodayResponse } from '../shared/api';
import type { ThreadingGuess, Tieup } from '../shared/weave';
import { BlanketView } from './blanket/BlanketView';
import { About } from './components/About';
import { Sheet } from './components/Sheet';
import { ErrorState, Loading } from './components/States';
import { Wordmark } from './components/Wordmark';
import { api, ApiError } from './lib/api';
import { useSettings } from './lib/settings';
import type { Settings } from './lib/settings';
import { chord } from './lib/sound';
import { LoomScreen } from './loom/LoomScreen';
import { Colourway } from './screens/Colourway';
import { ResultCard } from './screens/ResultCard';
import { StartCard } from './screens/StartCard';

type Attempt = { tieup: Tieup; threadingGuess: ThreadingGuess; moves: number; hints: number };

type Phase =
  | { name: 'loading' }
  | { name: 'error'; message: string }
  | { name: 'reveal'; month: string }
  | { name: 'start' }
  | { name: 'weaving' }
  | { name: 'colourway'; attempt: Attempt }
  | { name: 'result'; justSolved: boolean }
  | { name: 'blanket'; back: 'start' | 'result' };

const SETTING_LABELS: [keyof Settings, string, string][] = [
  ['sound', 'Sound', 'A soft wooden clack as you weave'],
  ['highContrast', 'High contrast', 'Stronger edges and brighter text'],
  ['patternOverlay', 'Dots on warp', 'Marks lifted threads, so colour is never the only cue'],
  ['reduceMotion', 'Keep still', 'No animations'],
];

export function App() {
  const { settings, toggle } = useSettings();
  const [phase, setPhase] = useState<Phase>({ name: 'loading' });
  const [today, setToday] = useState<TodayResponse | null>(null);
  const [result, setResult] = useState<SolveResult | null>(null);
  const [stitching, setStitching] = useState(false);
  const [stitchError, setStitchError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'about' | 'settings' | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // Only sets state from the promise, so it's safe to run from an effect.
  const fetchInit = useCallback(() => {
    api
      .init()
      .then((res: InitResponse) => {
        if (res.kind === 'reveal') {
          setPhase({ name: 'reveal', month: res.month });
          return;
        }
        setToday(res);
        setResult(res.result);
        setPhase(res.result ? { name: 'result', justSolved: false } : { name: 'start' });
      })
      .catch((e: unknown) =>
        setPhase({ name: 'error', message: e instanceof ApiError ? e.message : "Couldn't load today's pattern." })
      );
  }, []);

  useEffect(fetchInit, [fetchInit]);
  const load = () => {
    setPhase({ name: 'loading' });
    fetchInit();
  };

  const onSolved = useCallback((attempt: Attempt) => {
    setStitchError(null);
    setPhase((p) => (p.name === 'weaving' ? { name: 'colourway', attempt } : p));
  }, []);

  const stitch = async (attempt: Attempt, palette: string) => {
    setStitching(true);
    setStitchError(null);
    try {
      const res = await api.solve({
        tieup: attempt.tieup,
        threadingGuess: attempt.threadingGuess,
        moves: attempt.moves,
        palette,
      });
      if (settings.sound) chord();
      setResult(res.result);
      setPhase({ name: 'result', justSolved: !res.result.alreadySolved });
      if (res.result.flair) showToast(`New flair: ${res.result.flair}`);
    } catch (e) {
      setStitchError(e instanceof ApiError ? e.message : "Couldn't stitch your strip. Try again.");
    } finally {
      setStitching(false);
    }
  };

  const showBar = today && (phase.name === 'weaving' || phase.name === 'result' || phase.name === 'colourway');

  let body: ReactNode;
  switch (phase.name) {
    case 'loading':
      body = <Loading />;
      break;
    case 'error':
      body = <ErrorState message={phase.message} onRetry={load} />;
      break;
    case 'reveal':
      body = <BlanketView month={phase.month} reveal />;
      break;
    case 'start':
      body = today && (
        <StartCard
          today={today}
          settings={settings}
          onToggle={toggle}
          onStart={() => setPhase({ name: 'weaving' })}
          onBlanket={() => setPhase({ name: 'blanket', back: 'start' })}
          onAbout={() => setSheet('about')}
        />
      );
      break;
    case 'weaving':
      body = today && <LoomScreen today={today} settings={settings} onSolved={onSolved} onToast={showToast} />;
      break;
    case 'colourway':
      body = today && (
        <Colourway
          cloth={today.motif.target}
          motifName={today.motif.name}
          moves={Math.max(today.par, phase.attempt.moves)}
          par={today.par}
          pattern={settings.patternOverlay}
          loggedIn={today.loggedIn}
          busy={stitching}
          error={stitchError}
          onStitch={(p) => void stitch(phase.attempt, p)}
        />
      );
      break;
    case 'result':
      body = today && result && (
        <ResultCard
          result={result}
          cloth={today.motif.target}
          pattern={settings.patternOverlay}
          justSolved={phase.justSolved}
          onBlanket={() => setPhase({ name: 'blanket', back: 'result' })}
          onToast={showToast}
        />
      );
      break;
    case 'blanket':
      body = (
        <BlanketView
          onBack={() => setPhase(phase.back === 'start' ? { name: 'start' } : { name: 'result', justSolved: false })}
        />
      );
      break;
  }

  return (
    <div className="app">
      {showBar && (
        <header className="bar">
          <Wordmark small />
          <p className="bar-meta">
            #{today.day} · {today.levelLabel}
          </p>
          <div className="bar-actions">
            <button type="button" className="icon-btn" onClick={() => setSheet('settings')} aria-label="Comfort settings">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
                <circle cx="16" cy="7" r="2" />
                <circle cx="10" cy="17" r="2" />
              </svg>
            </button>
            <button type="button" className="icon-btn" onClick={() => setSheet('about')} aria-label="How Loom works">
              ?
            </button>
          </div>
        </header>
      )}
      {body}
      <div className={`toast ${toast ? 'show' : ''}`} role="status" aria-live="polite">
        {toast}
      </div>
      <Sheet open={sheet === 'about'} title="About Loom" onClose={() => setSheet(null)}>
        <About />
      </Sheet>
      <Sheet open={sheet === 'settings'} title="Comfort settings" onClose={() => setSheet(null)}>
        <ul className="settings-list">
          {SETTING_LABELS.map(([key, label, help]) => (
            <li key={key}>
              <button
                type="button"
                className={`setting ${settings[key] ? 'on' : ''}`}
                aria-pressed={settings[key]}
                onClick={() => toggle(key)}
              >
                <span className="setting-text">
                  <span className="setting-label">{label}</span>
                  <span className="setting-help">{help}</span>
                </span>
                <span className="switch" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
    </div>
  );
}
