import { memo } from 'react';
import type { ReactNode } from 'react';
import type { Cloth } from '../../shared/weave';

type Props = {
  cloth: Cloth;
  warp: string;
  weft: string;
  /** Cells that already match the target get a soft glow. */
  matched?: boolean[][] | undefined;
  /** Dots on warp cells, so colour is never the only cue. */
  pattern?: boolean;
  /** Columns still waiting for a threading guess. */
  unknownCols?: readonly number[];
  className?: string;
  title?: string;
};

/**
 * The cloth as one SVG (not a div per cell) so it stays smooth on low-end
 * phones. Each cell carries a faint thread line: vertical on warp, horizontal
 * on weft, like real yarn.
 */
export const ClothSvg = memo(function ClothSvg({
  cloth,
  warp,
  weft,
  matched,
  pattern = false,
  unknownCols = [],
  className,
  title,
}: Props) {
  const rows = cloth.length;
  const cols = cloth[0]?.length ?? 0;
  const cells: ReactNode[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const up = cloth[r]![c]!;
      const unknown = unknownCols.includes(c);
      const glow = matched?.[r]?.[c] === true;
      const dim = matched !== undefined && !glow;
      cells.push(
        <g key={`${r}-${c}`} opacity={dim ? 0.62 : 1}>
          <rect x={c + 0.04} y={r + 0.04} width={0.92} height={0.92} rx={0.12} fill={up ? warp : weft} />
          {up ? (
            <line x1={c + 0.5} y1={r + 0.14} x2={c + 0.5} y2={r + 0.86} className="thread-line" />
          ) : (
            <line x1={c + 0.14} y1={r + 0.5} x2={c + 0.86} y2={r + 0.5} className="thread-line" />
          )}
          {pattern && up && <circle cx={c + 0.5} cy={r + 0.5} r={0.14} className="warp-dot" />}
          {glow && (
            <rect
              x={c + 0.09}
              y={r + 0.09}
              width={0.82}
              height={0.82}
              rx={0.1}
              className="match-glow"
            />
          )}
          {unknown && <rect x={c + 0.04} y={r + 0.04} width={0.92} height={0.92} className="unknown-col" />}
        </g>
      );
    }
  }
  return (
    <svg
      viewBox={`0 0 ${cols} ${rows}`}
      className={className}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      preserveAspectRatio="xMidYMid meet"
    >
      {cells}
    </svg>
  );
});
