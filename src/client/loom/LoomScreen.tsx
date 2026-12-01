import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { TodayResponse } from '../../shared/api';
import { WORKING_PALETTE } from '../../shared/palettes';
import { clothEquals, matchCount, matchMask, mergeThreading, weave } from '../../shared/weave';
import type { ThreadingGuess, Tieup } from '../../shared/weave';
import { ClothSvg } from '../components/ClothSvg';
import { api, ApiError } from '../lib/api';
import { getFlag, setFlag } from '../lib/settings';
import type { Settings } from '../lib/settings';
import { clack } from '../lib/sound';
import { Draft } from './Draft';
import { TieupGrid } from './TieupGrid';
import { initLoom, loomReducer } from './reducer';

type Props = {
  today: TodayResponse;
  settings: Settings;
  onSolved: (attempt: { tieup: Tieup; threadingGuess: ThreadingGuess; moves: number; hints: number }) => void;
  onToast: (msg: string) => void;
};

const SAVE_DELAY_MS = 1500;

export function LoomScreen({ today, settings, onSolved, onToast }: Props) {
  const motif = today.motif;
  const [state, dispatch] = useReducer(loomReducer, undefined, () =>
    initLoom(motif, today.progress, today.hints)
  );
  const [focus, setFocus] = useState<{ treadle: number; shaft: number } | null>(null);
  const [hintBusy, setHintBusy] = useState(false);
  const [seenOnboarding] = useState(() => getFlag('onboarded'));
  const [captionDone, setCaptionDone] = useState(false);

  const threading = useMemo(
    () => mergeThreading(motif.threading, motif.hiddenThreading, state.guess),
    [motif, state.guess]
  );
  const cloth = useMemo(() => weave(threading, motif.treadling, state.tieup), [threading, motif, state.tieup]);
  const matched = useMemo(() => matchMask(cloth, motif.target), [cloth, motif.target]);
  const total = motif.size.rows * motif.size.cols;
  const count = matchCount(cloth, motif.target);
  const solved = threading.every((s) => s !== null) && clothEquals(cloth, motif.target);

  // Onboarding: one pulse on a peg, then one caption after the first move. That's all.
  const onboarding: 0 | 1 | 2 = seenOnboarding || solved || captionDone ? 0 : state.moves === 0 ? 1 : 2;
  useEffect(() => {
    if (onboarding !== 2) return;
    const id = window.setTimeout(() => {
      setCaptionDone(true);
      setFlag('onboarded');
    }, 4500);
    return () => window.clearTimeout(id);
  }, [onboarding]);

  // Save progress a moment after the weaver pauses, so they can leave and come back.
  const { tieup, guess, moves } = state;
  useEffect(() => {
    if (moves === 0 || !today.loggedIn || solved) return;
    const id = window.setTimeout(() => {
      api.progress({ tieup, threadingGuess: guess, moves }).catch(() => {
        // Progress is a nicety; a failed save never interrupts weaving.
      });
    }, SAVE_DELAY_MS);
    return () => window.clearTimeout(id);
  }, [tieup, guess, moves, today.loggedIn, solved]);

  // The solve moment: the shuttle sweeps, then hand over to the colourway picker.
  // Once solved the tie-up locks, so `solved` can't flip back. Latest values sit
  // in a ref so the hand-over timer isn't reset by re-renders.
  const sweeping = solved && !settings.reduceMotion;
  const latest = useRef({ state, onSolved, reduceMotion: settings.reduceMotion });
  useLayoutEffect(() => {
    latest.current = { state, onSolved, reduceMotion: settings.reduceMotion };
  });
  useEffect(() => {
    if (!solved) return;
    setFlag('onboarded');
    const { state: s, reduceMotion } = latest.current;
    const attempt = { tieup: s.tieup, threadingGuess: s.guess, moves: s.moves, hints: s.hints };
    const id = window.setTimeout(() => latest.current.onSolved(attempt), reduceMotion ? 0 : 1100);
    return () => window.clearTimeout(id);
  }, [solved]);

  const toggle = (t: number, s: number) => {
    if (settings.sound) clack(!state.tieup[t]?.[s]);
    dispatch({ type: 'toggle', treadle: t, shaft: s });
  };

  const askHint = async () => {
    if (hintBusy) return;
    setHintBusy(true);
    try {
      const res = await api.hint({ tieup: state.tieup, threadingGuess: state.guess });
      dispatch({ type: 'hint', hint: res.hint, hints: res.hints });
      if (res.hint.kind === 'none') onToast('Nothing to fix. Look again at the pattern.');
    } catch (e) {
      onToast(e instanceof ApiError ? e.message : 'No hint right now. Try again.');
    } finally {
      setHintBusy(false);
    }
  };

  const palette = WORKING_PALETTE;
  const hasHidden = motif.hiddenThreading.length > 0;
  const announce = solved ? 'Woven! The cloth matches.' : `${count} of ${total} matched`;

  return (
    <main className="screen loom-screen" aria-label={`Loom number ${today.day}, ${motif.name}`}>
      <div className="loom-top">
        <figure className="target">
          <ClothSvg
            cloth={motif.target}
            warp={palette.warp}
            weft={palette.weft}
            pattern={settings.patternOverlay}
            className="target-svg"
            title={`The pattern to match: ${motif.name}`}
          />
          <figcaption>Pattern</figcaption>
        </figure>
        <div className="progress-block">
          <p className="motif-name">{motif.name}</p>
          <div
            className="progress-thread"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={count}
            aria-label="Cells matched"
          >
            <span style={{ width: `${(count / total) * 100}%` }} />
          </div>
          <p className="progress-text" aria-hidden="true">
            {count} / {total} matched
          </p>
          <p className="sr-only" aria-live="polite">
            {announce}
          </p>
        </div>
      </div>

      <Draft
        cloth={cloth}
        matched={matched}
        threading={threading}
        hidden={motif.hiddenThreading}
        treadling={motif.treadling}
        shafts={motif.shafts}
        warp={palette.warp}
        weft={palette.weft}
        pattern={settings.patternOverlay}
        focus={focus}
        hint={state.hint}
        sweeping={sweeping}
        onCycleThread={(col) => {
          if (solved) return;
          if (settings.sound) clack(true);
          dispatch({ type: 'cycleThread', col, shafts: motif.shafts });
        }}
      />

      <p className="caption" aria-live="polite">
        {onboarding === 1 && 'Tap to lift a thread'}
        {onboarding === 2 && 'Match the pattern in the corner'}
        {onboarding === 0 && hasHidden && !solved && threading.some((s) => s === null) && (
          <>Two columns lost their thread. Tap a ? to try each shaft.</>
        )}
      </p>

      <div className="loom-bottom">
        <TieupGrid
          tieup={state.tieup}
          hint={state.hint}
          ghost={onboarding === 1}
          disabled={solved}
          onToggle={toggle}
          onFocusCell={setFocus}
        />
        <div className="loom-actions">
          <p className="moves">
            <span className="moves-n">{state.moves}</span>
            <span>{state.moves === 1 ? 'move' : 'moves'}</span>
            <span className="par">par {today.par}</span>
          </p>
          <button
            type="button"
            className="btn quiet"
            onClick={() => dispatch({ type: 'undo' })}
            disabled={state.history.length === 0 || solved}
          >
            Undo
          </button>
          <button
            type="button"
            className="btn quiet"
            onClick={() => void askHint()}
            disabled={hintBusy || solved || !today.loggedIn}
            title={today.loggedIn ? undefined : 'Log in to use hints'}
          >
            Hint thread{state.hints > 0 ? ` (${state.hints})` : ''}
          </button>
        </div>
      </div>
    </main>
  );
}
