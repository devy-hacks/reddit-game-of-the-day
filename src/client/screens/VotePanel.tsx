import { useEffect, useState } from 'react';
import type { VoteResponse } from '../../shared/api';
import { WORKING_PALETTE } from '../../shared/palettes';
import { ClothSvg } from '../components/ClothSvg';
import { api, ApiError } from '../lib/api';

type Props = {
  pattern: boolean;
  onToast: (msg: string) => void;
};

function share(v: VoteResponse, id: string): number {
  return v.total > 0 ? Math.round(((v.counts[id] ?? 0) / v.total) * 100) : 0;
}

/**
 * "Pick tomorrow's pattern": three small cloths on the result card. One tap
 * votes; then everyone's share shows. Hidden if the ballot can't load, or if
 * voting has closed and you didn't vote.
 */
export function VotePanel({ pattern, onToast }: Props) {
  const [vote, setVote] = useState<VoteResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [announce, setAnnounce] = useState('');

  useEffect(() => {
    let live = true;
    api
      .vote()
      .then((v) => {
        if (live) setVote(v);
      })
      .catch(() => {
        // The vote is a bonus; the result card stands on its own without it.
      });
    return () => {
      live = false;
    };
  }, []);

  if (!vote || (!vote.open && !vote.myVote) || vote.candidates.length < 2) return null;

  const cast = async (id: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await api.castVote(id);
      setVote(res);
      const name = res.candidates.find((c) => c.id === res.myVote)?.name ?? 'your pick';
      setAnnounce(`Vote in for ${name}. It has ${share(res, res.myVote ?? id)}% so far.`);
    } catch (e) {
      onToast(e instanceof ApiError ? e.message : "Couldn't count your vote. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const voted = vote.myVote !== null;
  return (
    <section className="vote" aria-labelledby="vote-title">
      <p id="vote-title" className="vote-title">
        {voted ? 'Tomorrow’s pattern, so far' : 'Pick tomorrow’s pattern'}
        {!vote.open && <span className="vote-closed"> · voting closed</span>}
      </p>
      <ul className="vote-row">
        {vote.candidates.map((c) => {
          const thumb = (
            <ClothSvg
              cloth={c.target}
              warp={WORKING_PALETTE.warp}
              weft={WORKING_PALETTE.weft}
              pattern={pattern}
              className="vote-cloth"
            />
          );
          const mine = vote.myVote === c.id;
          return (
            <li key={c.id}>
              {voted ? (
                <div className={`vote-choice ${mine ? 'mine' : ''}`}>
                  {thumb}
                  <span className="vote-share">
                    {share(vote, c.id)}%<span className="sr-only"> for {c.name}{mine ? ', your pick' : ''}</span>
                  </span>
                </div>
              ) : (
                <button
                  type="button"
                  className="vote-choice"
                  onClick={() => void cast(c.id)}
                  disabled={busy}
                  aria-label={`Vote for ${c.name}`}
                >
                  {thumb}
                  <span className="vote-name" aria-hidden="true">
                    {c.name}
                  </span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
    </section>
  );
}
