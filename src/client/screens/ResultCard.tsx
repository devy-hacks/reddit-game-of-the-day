import { useEffect, useState } from 'react';
import type { Band, SolveResult } from '../../shared/api';
import { COLD_START_THRESHOLD } from '../../shared/api';
import { LEVEL_LABEL, formatDay, msUntilNextDay } from '../../shared/calendar';
import type { WeekDay } from '../../shared/calendar';
import { PALETTES, paletteById } from '../../shared/palettes';
import type { Cloth } from '../../shared/weave';
import { ClothSvg } from '../components/ClothSvg';
import { api, ApiError } from '../lib/api';
import { plural } from '../lib/ui';
import { VotePanel } from './VotePanel';

type Props = {
  result: SolveResult;
  cloth: Cloth;
  pattern: boolean;
  justSolved: boolean;
  onBlanket: () => void;
  onToast: (msg: string) => void;
};

const PREVIEW_STRIPS = 9;

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}

/** The payoff: your strip, its place in today's band, and what to do next. */
export function ResultCard({ result, cloth, pattern, justSolved, onBlanket, onToast }: Props) {
  const palette = paletteById(result.palette) ?? PALETTES[0]!;
  const [band, setBand] = useState<Band | null>(null);
  const [sharing, setSharing] = useState<'idle' | 'busy' | 'done'>('idle');
  const [joined, setJoined] = useState(result.joined);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    let live = true;
    api
      .blanket()
      .then((b) => {
        if (live) setBand(b.bands.find((x) => x.day === result.day) ?? null);
      })
      .catch(() => {
        // The band preview is a bonus; the card still works without it.
      });
    return () => {
      live = false;
    };
  }, [result.day]);

  const share = async () => {
    setSharing('busy');
    try {
      const res = await api.share();
      setSharing('done');
      onToast(res.asUser ? 'Shared as a comment' : 'Shared as a comment from Loom, with your name on it');
    } catch (e) {
      setSharing('idle');
      onToast(e instanceof ApiError ? e.message : "Couldn't post the comment. Try again.");
    }
  };

  const join = async () => {
    setJoining(true);
    try {
      await api.join();
      setJoined(true);
      onToast('Joined. Tomorrow’s pattern will be in your feed.');
    } catch (e) {
      onToast(e instanceof ApiError ? e.message : "Couldn't join just now. Try again.");
    } finally {
      setJoining(false);
    }
  };

  const cold = result.bandSize < COLD_START_THRESHOLD;
  const strips = band?.strips ?? [];
  const shown = strips.slice(Math.max(0, strips.length - PREVIEW_STRIPS));
  const hidden = (band?.count ?? 0) - shown.length;

  return (
    <main className="screen result-screen" aria-labelledby="result-title">
      <div className="result-head">
        <p className="eyebrow">
          Loom #{result.day} · {result.motifName}
        </p>
        <h1 id="result-title" className="display">
          Woven in {result.moves}
          <span className="result-par"> (par {result.par})</span>
        </h1>
        <p className="result-sub">
          {result.moves === result.par ? 'Not a thread wasted. ' : ''}
          {result.hints === 0 ? 'No hints.' : `${plural(result.hints, 'hint')} used.`}
        </p>
      </div>

      <div className="result-strip">
        <ClothSvg
          cloth={cloth}
          warp={palette.warp}
          weft={palette.weft}
          pattern={pattern}
          className="result-cloth"
          title={`Your strip in ${palette.name}`}
        />
      </div>

      <VotePanel pattern={pattern} onToast={onToast} />

      <section className="band-preview" aria-label="Today's band of the blanket">
        <p className="band-line">
          You're the {ordinal(result.position)} weaver today.
          {cold
            ? ' Come back tonight to see the band fill in.'
            : ` ${plural(result.bandSize, 'strip')} in today's band so far.`}
        </p>
        <div className="band-row" aria-hidden="true">
          {shown.map((s, i) => {
            const p = paletteById(s.palette) ?? PALETTES[0]!;
            return (
              <span key={`${s.username}-${i}`} className={`band-strip ${s.mine ? 'mine' : ''} ${s.mine && justSolved ? 'fly-in' : ''}`}>
                <ClothSvg cloth={cloth} warp={p.warp} weft={p.weft} />
              </span>
            );
          })}
          {Array.from({ length: Math.max(0, (cold ? COLD_START_THRESHOLD : 0) - shown.length) }, (_, i) => (
            <span key={`slot-${i}`} className="band-strip slot" />
          ))}
          {hidden > 0 && <span className="band-more">+{hidden}</span>}
        </div>
      </section>

      <div className="result-actions">
        <button type="button" className="btn primary" onClick={onBlanket}>
          See the blanket
        </button>
        <button type="button" className="btn quiet" onClick={() => void share()} disabled={sharing !== 'idle'}>
          {sharing === 'done' ? 'Shared' : sharing === 'busy' ? 'Sharing…' : 'Share my strip'}
        </button>
      </div>
      <section className="week" aria-label="Your week at the loom">
        <WeekRow week={result.week} today={result.day} />
        <div className="week-text">
          <p className="week-line">
            {result.streak > 1 ? `${result.streak} days in a row` : plural(result.daysWoven, 'strip') + ' woven'}
            {result.flair ? ` · new flair: ${result.flair}` : ''}
          </p>
          <p className="week-next">
            Tomorrow: {result.tomorrowLabel} · <NextIn />
          </p>
        </div>
        {!joined && (
          <button type="button" className="link week-join" onClick={() => void join()} disabled={joining}>
            {joining ? 'Joining…' : 'Get tomorrow’s pattern in your feed'}
          </button>
        )}
      </section>
    </main>
  );
}

/** Seven pips, Monday to Sunday, climbing from Gentle to Master weave. */
function WeekRow({ week, today }: { week: WeekDay[]; today: number }) {
  return (
    <ol className="week-row">
      {week.map((w) => {
        const state = w.woven ? 'woven' : w.day < today ? 'missed' : w.day === today ? 'today' : 'ahead';
        const words = w.woven ? 'woven' : w.day < today ? 'not woven' : w.day === today ? 'today' : 'to come';
        return (
          <li
            key={w.day}
            className={`week-pip ${state} lvl-${w.level} ${w.day === today ? 'is-today' : ''}`}
            aria-label={`${formatDay(w.day)}, ${LEVEL_LABEL[w.level]}: ${words}`}
            title={`${formatDay(w.day)} · ${LEVEL_LABEL[w.level]}`}
          >
            <span aria-hidden="true">{formatDay(w.day).slice(0, 1)}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** "opens in 7 h 12 m": a soft countdown to midnight UTC, updated each minute. */
function NextIn() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  const mins = Math.max(1, Math.ceil(msUntilNextDay(now) / 60_000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return <span>opens in {h > 0 ? `${h} h ${m} m` : `${m} m`}</span>;
}
