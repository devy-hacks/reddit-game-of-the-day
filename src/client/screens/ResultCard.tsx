import { useEffect, useState } from 'react';
import type { Band, SolveResult } from '../../shared/api';
import { COLD_START_THRESHOLD } from '../../shared/api';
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
      <p className="result-foot">
        {plural(result.daysWoven, 'strip')} woven
        {result.streak > 1 ? ` · ${result.streak} days in a row` : ''}
        {result.flair ? ` · new flair: ${result.flair}` : ''}. A new pattern arrives at midnight UTC.
      </p>
    </main>
  );
}
