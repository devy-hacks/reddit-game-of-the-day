import { useState } from 'react';
import { showLoginPrompt } from '@devvit/web/client';
import { DEFAULT_PALETTE_ID, PALETTES } from '../../shared/palettes';
import type { Cloth } from '../../shared/weave';
import { ClothSvg } from '../components/ClothSvg';

type Props = {
  cloth: Cloth;
  motifName: string;
  moves: number;
  par: number;
  pattern: boolean;
  loggedIn: boolean;
  busy: boolean;
  error: string | null;
  onStitch: (paletteId: string) => void;
};

/** After solving: pick one of six colourways. This is what colours the shared blanket. */
export function Colourway({ cloth, motifName, moves, par, pattern, loggedIn, busy, error, onStitch }: Props) {
  const [choice, setChoice] = useState(DEFAULT_PALETTE_ID);
  const chosen = PALETTES.find((p) => p.id === choice) ?? PALETTES[0]!;

  return (
    <main className="screen colourway-screen sheet-up" aria-labelledby="cw-title">
      <div className="cw-head">
        <p className="eyebrow">Woven in {moves} · par {par}</p>
        <h1 id="cw-title" className="display">
          Choose your colourway
        </h1>
      </div>
      <div className="cw-preview">
        <ClothSvg
          cloth={cloth}
          warp={chosen.warp}
          weft={chosen.weft}
          pattern={pattern}
          className="cw-cloth"
          title={`${motifName} in ${chosen.name}`}
        />
      </div>
      <fieldset className="swatches">
        <legend className="sr-only">Colourway</legend>
        {PALETTES.map((p) => (
          <label key={p.id} className={`swatch ${p.id === choice ? 'chosen' : ''}`}>
            <input
              type="radio"
              name="palette"
              value={p.id}
              checked={p.id === choice}
              onChange={() => setChoice(p.id)}
              className="sr-only"
            />
            <span className="swatch-yarn" aria-hidden="true">
              <span style={{ background: p.warp }} />
              <span style={{ background: p.weft }} />
            </span>
            <span className="swatch-name">{p.name}</span>
          </label>
        ))}
      </fieldset>
      {error && (
        <p className="error-line" role="alert">
          {error}
        </p>
      )}
      {loggedIn ? (
        <button type="button" className="btn primary wide" disabled={busy} onClick={() => onStitch(choice)}>
          {busy ? 'Stitching…' : 'Stitch it into the blanket'}
        </button>
      ) : (
        <button type="button" className="btn primary wide" onClick={() => showLoginPrompt()}>
          Log in to add your strip
        </button>
      )}
    </main>
  );
}
