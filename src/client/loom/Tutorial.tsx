import { useEffect, useMemo, useRef, useState } from 'react';
import { WORKING_PALETTE } from '../../shared/palettes';
import { clothEquals, matchMask, weave } from '../../shared/weave';
import type { Tieup } from '../../shared/weave';
import { ClothSvg } from '../components/ClothSvg';
import type { Settings } from '../lib/settings';
import { clack } from '../lib/sound';
import { Draft } from './Draft';
import { TieupGrid } from './TieupGrid';
import { usePegFlash } from './usePegFlash';

/**
 * The practice loom: 2 shafts, 2 treadles, a 4×4 cloth. One peg is already
 * lifted; the player finds the other one and the cloth becomes a checkerboard.
 * Hard-coded here on purpose: it's not a daily motif and never reaches the server.
 */
const PRACTICE: {
  threading: number[];
  treadling: number[];
  start: Tieup;
  answer: { treadle: number; shaft: number };
} = {
  threading: [0, 1, 0, 1],
  treadling: [0, 1, 0, 1],
  start: [
    [false, false],
    [false, true],
  ],
  answer: { treadle: 0, shaft: 0 },
};

const PRACTICE_TARGET = weave(PRACTICE.threading, PRACTICE.treadling, [
  [true, false],
  [false, true],
]);

/** How long the "now match today's pattern" line shows before moving on. */
const HAND_OFF_MS = 1600;

type Props = {
  settings: Settings;
  /** Called once: after the practice is matched (and a beat to read the line), or on Skip. */
  onDone: () => void;
};

/** The first-weave tutorial: one peg, one line, then today's loom. */
export function Tutorial({ settings, onDone }: Props) {
  const [tieup, setTieup] = useState<Tieup>(() => PRACTICE.start.map((r) => [...r]));
  const [moved, setMoved] = useState(false);
  const { flash, trigger } = usePegFlash(settings.reduceMotion);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const finished = useRef(false);

  const cloth = useMemo(() => weave(PRACTICE.threading, PRACTICE.treadling, tieup), [tieup]);
  const matched = useMemo(() => matchMask(cloth, PRACTICE_TARGET), [cloth]);
  const solved = clothEquals(cloth, PRACTICE_TARGET);

  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  // Reads only refs, so the hand-off timer can safely hold on to it.
  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    done.current();
  };

  useEffect(() => headingRef.current?.focus(), []);

  useEffect(() => {
    if (!solved) return;
    const id = window.setTimeout(finish, HAND_OFF_MS);
    return () => window.clearTimeout(id);
  }, [solved]);

  const toggle = (t: number, s: number) => {
    if (solved) return;
    if (settings.sound) clack(!tieup[t]?.[s]);
    setTieup((g) => g.map((row, r) => (r === t ? row.map((v, c) => (c === s ? !v : v)) : row)));
    setMoved(true);
    trigger(t, s);
  };

  const line = solved
    ? 'Now match today’s pattern.'
    : moved
      ? 'That lifts a different block. Tap it again to drop it, then try the glowing peg.'
      : 'Each peg lifts a whole block of threads.';

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="tutorial-title">
      <main className="screen tutorial-screen">
        <header className="tutorial-head">
          <h1 id="tutorial-title" className="display small" tabIndex={-1} ref={headingRef}>
            A quick practice
          </h1>
          <button type="button" className="link" onClick={finish}>
            Skip
          </button>
        </header>

        <div className="tutorial-body">
          <figure className="target">
            <ClothSvg
              cloth={PRACTICE_TARGET}
              warp={WORKING_PALETTE.warp}
              weft={WORKING_PALETTE.weft}
              pattern={settings.patternOverlay}
              className="target-svg"
              title="The pattern to match: a checkerboard"
            />
            <figcaption>Pattern</figcaption>
          </figure>
          <Draft
            cloth={cloth}
            matched={matched}
            threading={PRACTICE.threading}
            hidden={[]}
            treadling={PRACTICE.treadling}
            shafts={2}
            warp={WORKING_PALETTE.warp}
            weft={WORKING_PALETTE.weft}
            pattern={settings.patternOverlay}
            focus={null}
            flash={flash}
            flashStill={settings.reduceMotion}
            hint={null}
            sweeping={solved && !settings.reduceMotion}
            onCycleThread={() => {}}
          />
        </div>

        <p className={`caption tutorial-line ${solved ? 'done' : ''}`} aria-live="polite">
          {line}
        </p>

        <div className="loom-bottom">
          <TieupGrid
            tieup={tieup}
            hint={null}
            ghost={solved ? null : PRACTICE.answer}
            disabled={solved}
            onToggle={toggle}
            onFocusCell={() => {}}
          />
        </div>
      </main>
    </div>
  );
}
