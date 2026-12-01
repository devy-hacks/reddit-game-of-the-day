import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent } from 'react';
import type { BlanketResponse } from '../../shared/api';
import { PALETTES, paletteById } from '../../shared/palettes';
import { Sheet } from '../components/Sheet';
import { ErrorState, Loading } from '../components/States';
import { monthKey } from '../../shared/calendar';
import { api, ApiError } from '../lib/api';
import { plural, useElementSize } from '../lib/ui';
import { BORDER, hitTest, layoutBlanket } from './layout';
import type { BlanketLayout, StripRect } from './layout';

type Props = {
  month?: string | undefined;
  reveal?: boolean;
  onBack?: (() => void) | undefined;
};

const BG = '#2A2320';
const BORDER_A = '#D9A441';
const BORDER_B = '#7A1F1C';

function draw(canvas: HTMLCanvasElement, layout: BlanketLayout, findMine: boolean, scale: number) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  canvas.width = Math.ceil(layout.width * scale);
  canvas.height = Math.ceil(layout.height * scale);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.fillStyle = '#3A302B';
  ctx.fillRect(0, 0, layout.width, layout.height);

  // A designed border: alternating woven triangles, so even an empty month looks like a blanket.
  const tri = BORDER;
  ctx.fillStyle = BORDER_B;
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.fillStyle = BORDER_A;
  for (let x = 0; x < layout.width; x += tri) {
    for (const [y0, dir] of [
      [0, 1],
      [layout.height, -1],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(x, y0);
      ctx.lineTo(x + tri / 2, y0 + dir * tri);
      ctx.lineTo(x + tri, y0);
      ctx.fill();
    }
  }
  for (let y = 0; y < layout.height; y += tri) {
    for (const [x0, dir] of [
      [0, 1],
      [layout.width, -1],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(x0, y);
      ctx.lineTo(x0 + dir * tri, y + tri / 2);
      ctx.lineTo(x0, y + tri);
      ctx.fill();
    }
  }
  ctx.fillStyle = BG;
  ctx.fillRect(BORDER, BORDER, layout.width - BORDER * 2, layout.height - BORDER * 2);

  ctx.strokeStyle = 'rgba(243,237,228,0.12)';
  ctx.lineWidth = 1;
  for (const y of layout.dividers) {
    ctx.beginPath();
    ctx.moveTo(BORDER + 4, y);
    ctx.lineTo(layout.width - BORDER - 4, y);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(243,237,228,0.7)';
  ctx.font = '600 9px "Atkinson Hyperlegible", system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  for (const l of layout.labels) {
    const [wd, ...rest] = l.text.split(' ');
    ctx.fillText(wd ?? '', l.x, l.y - 6);
    ctx.fillText(rest.join(' '), l.x, l.y + 6);
  }

  for (const r of layout.rects) {
    if (!r.strip) {
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = 'rgba(243,237,228,0.35)';
      ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.size - 1, r.size - 1);
      ctx.setLineDash([]);
      continue;
    }
    const p = paletteById(r.strip.palette) ?? PALETTES[0]!;
    const cloth = r.band.cloth;
    const n = cloth.length;
    const cell = r.size / n;
    ctx.globalAlpha = findMine && !r.strip.mine ? 0.25 : 1;
    for (let i = 0; i < n; i++) {
      const row = cloth[i]!;
      for (let j = 0; j < row.length; j++) {
        ctx.fillStyle = row[j] ? p.warp : p.weft;
        ctx.fillRect(r.x + j * cell, r.y + i * cell, cell + 0.02, cell + 0.02);
      }
    }
    ctx.globalAlpha = 1;
    if (findMine && r.strip.mine) {
      ctx.strokeStyle = '#F3EDE4';
      ctx.lineWidth = 2;
      ctx.strokeRect(r.x - 1.5, r.y - 1.5, r.size + 3, r.size + 3);
      ctx.lineWidth = 1;
    }
  }
}

type View = { x: number; y: number; z: number };

export function BlanketView({ month, reveal = false, onBack }: Props) {
  const [data, setData] = useState<BlanketResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [findMine, setFindMine] = useState(false);
  const [selected, setSelected] = useState<StripRect | null>(null);
  const [avatar, setAvatar] = useState<{ name: string; url: string | null } | null>(null);
  const [userView, setUserView] = useState<{ layout: BlanketLayout; view: View } | null>(null);
  const [wrapRef, wrapSize] = useElementSize<HTMLDivElement>();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ moved: number; pinch: number | null }>({ moved: 0, pinch: null });

  // Only sets state from the promise, so it's safe to call from an effect.
  const load = useCallback((m?: string) => {
    api
      .blanket(m)
      .then((d) => {
        setError(null);
        setData(d);
      })
      .catch((e: unknown) => setError(e instanceof ApiError ? e.message : 'The blanket is tangled. Try again.'));
  }, []);

  useEffect(() => load(month), [load, month]);

  const layout = useMemo(() => (data ? layoutBlanket(data.bands, data.today) : null), [data]);

  // The fitted view is derived; panning or zooming stores a view for this layout only,
  // so a new month (or Fit) snaps back to fitted.
  const fitted = useMemo<View>(() => {
    if (!layout || wrapSize.width === 0) return { x: 0, y: 0, z: 1 };
    const z = Math.min(wrapSize.width / layout.width, wrapSize.height / layout.height, 3);
    return { z, x: (wrapSize.width - layout.width * z) / 2, y: Math.max(0, (wrapSize.height - layout.height * z) / 2) };
  }, [layout, wrapSize.width, wrapSize.height]);
  const view = userView && userView.layout === layout ? userView.view : fitted;
  const setView = (f: (v: View) => View) => {
    if (!layout) return;
    setUserView((prev) => ({ layout, view: f(prev && prev.layout === layout ? prev.view : fitted) }));
  };
  const fit = () => setUserView(null);

  useEffect(() => {
    if (canvasRef.current && layout) {
      draw(canvasRef.current, layout, findMine, Math.min(3, (window.devicePixelRatio || 1) * 1.5));
    }
  }, [layout, findMine]);

  const selectedName = selected?.strip?.username;
  const snoovatar = avatar && avatar.name === selectedName ? avatar.url : null;
  useEffect(() => {
    if (!selectedName) return;
    let live = true;
    api
      .weaver(selectedName)
      .then((w) => {
        if (live) setAvatar({ name: selectedName, url: w.snoovatar });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [selectedName]);

  const zoomAt = (factor: number, cx: number, cy: number) => {
    setView((v) => {
      const z = Math.min(8, Math.max(0.3, v.z * factor));
      const k = z / v.z;
      return { z, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k };
    });
  };

  const local = (e: ReactPointerEvent | ReactWheelEvent) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, local(e));
    gesture.current = { moved: 0, pinch: null };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const cur = local(e);
    pointers.current.set(e.pointerId, cur);
    const pts = [...pointers.current.values()];
    if (pts.length === 2) {
      const [a, b] = pts as [{ x: number; y: number }, { x: number; y: number }];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (gesture.current.pinch) zoomAt(d / gesture.current.pinch, (a.x + b.x) / 2, (a.y + b.y) / 2);
      gesture.current.pinch = d;
      gesture.current.moved += 10;
      return;
    }
    const dx = cur.x - prev.x;
    const dy = cur.y - prev.y;
    gesture.current.moved += Math.abs(dx) + Math.abs(dy);
    setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const p = local(e);
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) gesture.current.pinch = null;
    if (gesture.current.moved < 8 && layout) {
      const hit = hitTest(layout, (p.x - view.x) / view.z, (p.y - view.y) / view.z);
      if (hit?.strip) setSelected(hit);
    }
  };

  if (error)
    return (
      <ErrorState
        message={error}
        onRetry={() => {
          setError(null);
          load(month);
        }}
      />
    );
  if (!data || !layout) return <Loading label="Unrolling the blanket…" />;

  const strips = data.bands.reduce((n, b) => n + b.count, 0);
  const weavers = new Set(data.bands.flatMap((b) => b.strips.map((s) => s.username))).size;
  const mineCount = data.bands.reduce((n, b) => n + b.strips.filter((s) => s.mine).length, 0);
  const shift = (delta: number) => {
    const [y, m] = data.month.split('-').map(Number);
    const d = new Date(Date.UTC(y!, m! - 1 + delta, 1));
    load(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  };
  const strip = selected?.strip;
  const sp = strip ? (paletteById(strip.palette) ?? PALETTES[0]!) : null;

  return (
    <main className="screen blanket-screen" aria-labelledby="blanket-title">
      <header className="blanket-head">
        {onBack && (
          <button type="button" className="btn quiet small" onClick={onBack}>
            Back
          </button>
        )}
        <div className="blanket-title-wrap">
          <h1 id="blanket-title" className="display small">
            {reveal ? `The ${data.monthLabel.split(' ')[0]} blanket is finished` : `${data.monthLabel} blanket`}
          </h1>
          <p className="blanket-stats">
            {strips === 0
              ? 'No strips yet. The first one starts the blanket.'
              : `${plural(strips, 'strip')} by ${plural(weavers, 'weaver')} across ${plural(data.bands.length, 'day')}`}
          </p>
        </div>
        {!reveal && (
          <div className="month-nav">
            <button type="button" className="btn quiet small" onClick={() => shift(-1)} aria-label="Previous month">
              ‹
            </button>
            <button
              type="button"
              className="btn quiet small"
              onClick={() => shift(1)}
              aria-label="Next month"
              disabled={data.month >= monthKey(data.today)}
            >
              ›
            </button>
          </div>
        )}
      </header>

      <div
        ref={wrapRef}
        className="blanket-frame"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={(e) => {
          const p = local(e);
          zoomAt(e.deltaY < 0 ? 1.12 : 1 / 1.12, p.x, p.y);
        }}
      >
        <canvas
          ref={canvasRef}
          className="blanket-canvas"
          role="img"
          aria-label={`The community blanket for ${data.monthLabel}: ${plural(strips, 'strip')}. Each band is one day.`}
          style={{
            width: layout.width,
            height: layout.height,
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})`,
          }}
        />
      </div>

      <div className="blanket-tools">
        <button type="button" className="btn quiet small" onClick={() => zoomAt(1.25, wrapSize.width / 2, wrapSize.height / 2)} aria-label="Zoom in">
          +
        </button>
        <button type="button" className="btn quiet small" onClick={() => zoomAt(0.8, wrapSize.width / 2, wrapSize.height / 2)} aria-label="Zoom out">
          −
        </button>
        <button type="button" className="btn quiet small" onClick={fit}>
          Fit
        </button>
        <button
          type="button"
          className={`btn quiet small ${findMine ? 'on' : ''}`}
          aria-pressed={findMine}
          onClick={() => setFindMine((f) => !f)}
          disabled={mineCount === 0}
        >
          Find my strips{mineCount > 0 ? ` (${mineCount})` : ''}
        </button>
      </div>

      {/* A text version of the blanket for screen readers. */}
      <ul className="sr-only">
        {data.bands.map((b) => (
          <li key={b.day}>
            {b.dateLabel}, {b.motifName}: {plural(b.count, 'strip')}
            {b.strips.length > 0 ? ` by ${b.strips.map((s) => `u/${s.username}`).join(', ')}` : ''}
          </li>
        ))}
      </ul>

      <Sheet open={Boolean(strip)} title={strip ? `u/${strip.username}` : 'Weaver'} onClose={() => setSelected(null)}>
        {strip && selected && sp && (
          <div className="weaver">
            {snoovatar ? (
              <img className="snoovatar" src={snoovatar} alt={`Snoovatar of u/${strip.username}`} />
            ) : (
              <div className="snoovatar placeholder" aria-hidden="true">
                {strip.username.slice(0, 1).toUpperCase()}
              </div>
            )}
            <div>
              <p className="weaver-line">
                {selected.band.motifName} · {selected.band.dateLabel}
              </p>
              <p className="weaver-line">
                Woven in {strip.moves} · {plural(strip.hints, 'hint')} · {sp.name}
              </p>
              {strip.mine && <p className="weaver-line mine-note">That's your strip.</p>}
            </div>
          </div>
        )}
      </Sheet>
    </main>
  );
}
