/** "Loom" in the display face, with a small woven mark. */
export function Wordmark({ id, small = false }: { id?: string; small?: boolean }) {
  return (
    <h1 id={id} className={`wordmark ${small ? 'small' : ''}`}>
      <svg viewBox="0 0 4 4" className="wordmark-mark" aria-hidden="true">
        {[0, 1, 2, 3].flatMap((r) =>
          [0, 1, 2, 3].map((c) => (
            <rect
              key={`${r}${c}`}
              x={c + 0.08}
              y={r + 0.08}
              width={0.84}
              height={0.84}
              rx={0.15}
              className={(r + c) % 4 < 2 ? 'wm-warp' : 'wm-weft'}
            />
          ))
        )}
      </svg>
      Loom
    </h1>
  );
}
