import { ClothSvg } from '../components/ClothSvg';
import { SHAFT_COLOURS, TREADLE_COLOURS, shaftLabel, treadleLabel, useElementSize } from '../lib/ui';
import type { Cloth, Hint, ThreadingGuess } from '../../shared/weave';
import type { Flash } from './usePegFlash';

type Props = {
  cloth: Cloth;
  matched: boolean[][];
  threading: ThreadingGuess; // merged: known + guesses (null = still unknown)
  hidden: readonly number[];
  treadling: number[];
  shafts: number;
  warp: string;
  weft: string;
  pattern: boolean;
  /** Tie-up cell being pointed at: its cloth cells get outlined. */
  focus: { treadle: number; shaft: number } | null;
  /** Peg just tapped: its block flashes (or holds still when motion is off). */
  flash?: Flash | null;
  flashStill?: boolean;
  hint: Hint | null;
  onCycleThread: (col: number) => void;
  sweeping: boolean;
};

/**
 * The draft as weavers draw it: threading markers above the columns, treadle
 * markers beside the rows, the cloth in the middle.
 */
export function Draft(p: Props) {
  const [ref, size] = useElementSize<HTMLDivElement>();
  const rows = p.treadling.length;
  const cols = p.threading.length;
  const unit = Math.floor(Math.min(size.width / (cols + 1), size.height / (rows + 1)));
  const unknownCols = p.threading.flatMap((s, c) => (s === null ? [c] : []));
  const hot = p.focus ?? p.flash ?? null;

  return (
    <div ref={ref} className="draft-wrap">
      {unit > 0 && (
        <div
          className="draft"
          style={{ width: unit * (cols + 1), height: unit * (rows + 1), ['--u' as string]: `${unit}px` }}
        >
          {p.threading.map((s, c) => {
            const isHidden = p.hidden.includes(c);
            const hinted = p.hint?.kind === 'threading' && p.hint.col === c;
            const style = { left: unit * (c + 1), top: 0, width: unit, height: unit };
            const colour = s === null ? undefined : SHAFT_COLOURS[s];
            if (isHidden) {
              return (
                <button
                  key={c}
                  type="button"
                  className={`marker shaft-marker guess ${s === null ? 'empty' : ''} ${hinted ? 'hinted' : ''}`}
                  style={{ ...style, background: colour }}
                  onClick={() => p.onCycleThread(c)}
                  aria-label={`Column ${c + 1} threading: ${
                    s === null ? 'unknown' : `shaft ${shaftLabel(s)}`
                  }. Tap to try the next shaft.`}
                >
                  {s === null ? '?' : shaftLabel(s)}
                </button>
              );
            }
            const lit = hot !== null && s === hot.shaft;
            return (
              <span
                key={c}
                className={`marker shaft-marker ${lit ? 'lit' : ''}`}
                style={{ ...style, background: colour }}
                aria-hidden="true"
              >
                {s === null ? '' : shaftLabel(s)}
              </span>
            );
          })}
          {p.treadling.map((t, r) => (
            <span
              key={r}
              className={`marker treadle-marker ${hot?.treadle === t ? 'lit' : ''}`}
              style={{ left: 0, top: unit * (r + 1), width: unit, height: unit, background: TREADLE_COLOURS[t] }}
              aria-hidden="true"
            >
              {treadleLabel(t)}
            </span>
          ))}
          <div
            className={`cloth ${p.sweeping ? 'sweeping' : ''}`}
            style={{ left: unit, top: unit, width: unit * cols, height: unit * rows }}
          >
            <ClothSvg
              cloth={p.cloth}
              warp={p.warp}
              weft={p.weft}
              matched={p.matched}
              pattern={p.pattern}
              unknownCols={unknownCols}
              className="cloth-svg"
            />
            {p.focus && <Outline cell={p.focus} treadling={p.treadling} threading={p.threading} />}
            {p.hint?.kind === 'tieup' && !p.focus && (
              <Outline cell={p.hint} treadling={p.treadling} threading={p.threading} className="hint" />
            )}
            {p.flash && (
              <Outline
                key={p.flash.n}
                cell={p.flash}
                treadling={p.treadling}
                threading={p.threading}
                className={p.flashStill ? 'still' : 'flash'}
              />
            )}
            {p.sweeping && <div className="shuttle" aria-hidden="true" />}
          </div>
        </div>
      )}
    </div>
  );
}

/** Outlines every cloth cell a tie-up peg controls (its treadle's rows × its shaft's columns). */
function Outline({
  cell,
  treadling,
  threading,
  className = '',
}: {
  cell: { treadle: number; shaft: number };
  treadling: number[];
  threading: ThreadingGuess;
  className?: string;
}) {
  return (
    <svg viewBox={`0 0 ${threading.length} ${treadling.length}`} className={`cloth-focus ${className}`} aria-hidden="true">
      {treadling.flatMap((t, r) =>
        threading.map((s, c) =>
          t === cell.treadle && s === cell.shaft ? (
            <rect key={`${r}-${c}`} x={c + 0.06} y={r + 0.06} width={0.88} height={0.88} rx={0.12} />
          ) : null
        )
      )}
    </svg>
  );
}
