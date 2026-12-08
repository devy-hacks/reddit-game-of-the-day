import type { TodayResponse } from '../../shared/api';
import { WORKING_PALETTE } from '../../shared/palettes';
import { ClothSvg } from '../components/ClothSvg';
import { Wordmark } from '../components/Wordmark';
import type { Settings } from '../lib/settings';
import { plural } from '../lib/ui';

type Props = {
  today: TodayResponse;
  settings: Settings;
  onToggle: (key: keyof Settings) => void;
  onStart: () => void;
  onBlanket: () => void;
  onAbout: () => void;
  /** Offered to newcomers whose first visit lands on a hard or master day. */
  onWarmup?: (() => void) | undefined;
  warmBusy?: boolean;
};

/** Inline in the feed: today's pattern and one button. */
export function StartCard({ today, settings, onToggle, onStart, onBlanket, onAbout, onWarmup, warmBusy }: Props) {
  const resumed = (today.progress?.moves ?? 0) > 0;
  return (
    <main className="screen start-screen" aria-labelledby="start-title">
      <header className="start-head">
        <Wordmark id="start-title" />
        <p className="start-meta">
          Loom #{today.day} · {today.dateLabel}
        </p>
      </header>

      <div className="start-motif">
        <ClothSvg
          cloth={today.motif.target}
          warp={WORKING_PALETTE.warp}
          weft={WORKING_PALETTE.weft}
          pattern={settings.patternOverlay}
          className="start-cloth"
          title={`Today's pattern: ${today.motif.name}`}
        />
        <p className="start-name">
          <span>{today.motif.name}</span>
          <span className="level-tag">{today.levelLabel}</span>
        </p>
        {today.chosenByVote && <p className="chosen-line">Chosen by this subreddit</p>}
        {today.streak > 0 && !today.result && (
          <p className="chosen-line streak-line">
            {today.streak === 1
              ? 'You wove yesterday. Today makes it two in a row.'
              : `${today.streak} days in a row. Today keeps it going.`}
          </p>
        )}
      </div>

      <div className="start-actions">
        <button type="button" className="btn primary wide" onClick={onStart}>
          {resumed ? 'Keep weaving' : 'Weave'}
        </button>
        {onWarmup && (
          <button type="button" className="btn quiet warmup-offer" onClick={onWarmup} disabled={warmBusy}>
            New here? Warm up on a gentle one first
          </button>
        )}
        <p className="start-line">
          No timer. Undo is free.{' '}
          {today.bandSize > 0 ? `${plural(today.bandSize, 'weaver')} so far today.` : 'Be the first weaver today.'}
        </p>
      </div>

      <footer className="start-foot">
        <div className="toggles" role="group" aria-label="Comfort settings">
          <Toggle label="Sound" on={settings.sound} onClick={() => onToggle('sound')} />
          <Toggle label="Contrast" on={settings.highContrast} onClick={() => onToggle('highContrast')} />
          <Toggle label="Dots" on={settings.patternOverlay} onClick={() => onToggle('patternOverlay')} />
          <Toggle label="Still" on={settings.reduceMotion} onClick={() => onToggle('reduceMotion')} />
        </div>
        <div className="foot-links">
          <button type="button" className="link" onClick={onBlanket}>
            The blanket
          </button>
          <button type="button" className="link" onClick={onAbout}>
            About
          </button>
        </div>
      </footer>
    </main>
  );
}

function Toggle({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`toggle ${on ? 'on' : ''}`} aria-pressed={on} onClick={onClick}>
      <span className="toggle-dot" aria-hidden="true" />
      {label}
    </button>
  );
}
