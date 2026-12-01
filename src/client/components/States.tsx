/** Designed loading and error states, so nothing ever shows a blank frame. */

export function Loading({ label = 'Threading the loom…' }: { label?: string }) {
  return (
    <div className="state" role="status">
      <div className="loading-weave" aria-hidden="true">
        {Array.from({ length: 5 }, (_, i) => (
          <span key={i} style={{ animationDelay: `${i * 120}ms` }} />
        ))}
      </div>
      <p>{label}</p>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="state" role="alert">
      <svg viewBox="0 0 40 24" className="snag" aria-hidden="true">
        <path d="M2 12 H14 C18 12 17 4 21 4 C25 4 22 20 26 20 C30 20 30 12 34 12 H38" />
      </svg>
      <p>{message}</p>
      <button type="button" className="btn primary" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}
