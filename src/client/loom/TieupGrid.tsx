import { useRef } from 'react';
import type { KeyboardEvent } from 'react';
import { SHAFT_COLOURS, TREADLE_COLOURS, shaftLabel, treadleLabel } from '../lib/ui';
import type { Hint, Tieup } from '../../shared/weave';

type Props = {
  tieup: Tieup;
  hint: Hint | null;
  /** A peg to point at with a pulsing fingertip (the first-weave tutorial). */
  ghost?: { treadle: number; shaft: number } | null;
  disabled: boolean;
  onToggle: (treadle: number, shaft: number) => void;
  onFocusCell: (cell: { treadle: number; shaft: number } | null) => void;
};

/**
 * The tie-up: rows are treadles, columns are shafts. Arrow keys move, Space or
 * Enter lifts. Only one cell is in the tab order (roving tabindex).
 *
 * Hover and focus show which cloth cells a peg controls (`onFocusCell`). Touch
 * has no hover, so the parent also flashes that block on every tap.
 */
export function TieupGrid({ tieup, hint, ghost, disabled, onToggle, onFocusCell }: Props) {
  const treadles = tieup.length;
  const shafts = tieup[0]?.length ?? 0;
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const focusAt = (t: number, s: number) => refs.current[t * shafts + s]?.focus();

  const onKey = (e: KeyboardEvent<HTMLButtonElement>, t: number, s: number) => {
    const moves: Record<string, [number, number]> = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    };
    const m = moves[e.key];
    if (m) {
      e.preventDefault();
      focusAt((t + m[0] + treadles) % treadles, (s + m[1] + shafts) % shafts);
    }
  };

  return (
    <div
      className="tieup"
      role="group"
      aria-label="Tie-up. Each treadle lifts the shafts you switch on."
      style={{ gridTemplateColumns: `var(--chip) repeat(${shafts}, var(--peg))` }}
    >
      <span className="tieup-corner" aria-hidden="true" />
      {Array.from({ length: shafts }, (_, s) => (
        <span key={s} className="chip shaft-chip" style={{ background: SHAFT_COLOURS[s] }} aria-hidden="true">
          {shaftLabel(s)}
        </span>
      ))}
      {tieup.map((row, t) => (
        <div key={t} className="tieup-row" role="presentation">
          <span className="chip treadle-chip" style={{ background: TREADLE_COLOURS[t] }} aria-hidden="true">
            {treadleLabel(t)}
          </span>
          {row.map((lifted, s) => {
            const hinted = hint?.kind === 'tieup' && hint.treadle === t && hint.shaft === s;
            const isGhost = ghost?.treadle === t && ghost.shaft === s;
            return (
              <button
                key={s}
                ref={(el) => {
                  refs.current[t * shafts + s] = el;
                }}
                type="button"
                className={`peg ${lifted ? 'lifted' : ''} ${hinted ? 'hinted' : ''} ${isGhost ? 'ghost' : ''}`}
                aria-pressed={lifted}
                aria-label={`Treadle ${treadleLabel(t)}, shaft ${shaftLabel(s)}, ${lifted ? 'lifted' : 'down'}`}
                tabIndex={t === 0 && s === 0 ? 0 : -1}
                disabled={disabled}
                onClick={() => onToggle(t, s)}
                onKeyDown={(e) => onKey(e, t, s)}
                onFocus={() => onFocusCell({ treadle: t, shaft: s })}
                onBlur={() => onFocusCell(null)}
                onPointerEnter={(e) => e.pointerType === 'mouse' && onFocusCell({ treadle: t, shaft: s })}
                onPointerLeave={(e) => e.pointerType === 'mouse' && onFocusCell(null)}
              >
                <span className="peg-knob" />
                {isGhost && <span className="ghost-finger" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
