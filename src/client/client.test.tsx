// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Band, TodayResponse } from '../shared/api';
import { MOTIFS } from '../shared/motifs';
import { par, toPublicMotif } from '../shared/weave';
import { hitTest, layoutBlanket } from './blanket/layout';
import { About } from './components/About';
import { LoomScreen } from './loom/LoomScreen';
import { initLoom, loomReducer } from './loom/reducer';
import type { Settings } from './lib/settings';
import { Colourway } from './screens/Colourway';
import { StartCard } from './screens/StartCard';

vi.mock('@devvit/web/client', () => ({ showLoginPrompt: vi.fn() }));

const easy = MOTIFS.find((m) => m.level === 'easy')!;
const master = MOTIFS.find((m) => m.level === 'master')!;

function today(m = easy): TodayResponse {
  return {
    status: 'ok',
    kind: 'daily',
    day: 1,
    level: m.level,
    levelLabel: 'Gentle',
    dateLabel: 'Tue 1 Dec',
    motif: toPublicMotif(m),
    par: par(m),
    progress: null,
    result: null,
    bandSize: 0,
    hints: 0,
    loggedIn: true,
  };
}

const settings: Settings = { sound: false, highContrast: false, patternOverlay: false, reduceMotion: true };

beforeAll(() => {
  // jsdom has no layout; give the draft a size so the cloth renders.
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 340 });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 300 });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
});

async function serious(container: HTMLElement) {
  const res = await axe.run(container, {
    rules: { 'color-contrast': { enabled: false } }, // jsdom can't compute colours; palettes are tested separately
  });
  return res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id);
}

describe('loom reducer', () => {
  const motif = toPublicMotif(easy);

  it('starts empty, with nulls for unknown threading', () => {
    const s = initLoom(toPublicMotif(master), null, 0);
    expect(s.tieup.flat().every((v) => !v)).toBe(true);
    expect(s.guess.every((g) => g === null)).toBe(true);
    expect(s.moves).toBe(0);
  });

  it('resumes saved progress', () => {
    const tieup = [
      [true, false],
      [false, false],
    ];
    const s = initLoom(motif, { tieup, threadingGuess: motif.threading, moves: 4 }, 2);
    expect(s.tieup).toEqual(tieup);
    expect(s.moves).toBe(4);
    expect(s.hints).toBe(2);
  });

  it('toggle flips one cell and counts a move', () => {
    const s = loomReducer(initLoom(motif, null, 0), { type: 'toggle', treadle: 1, shaft: 0 });
    expect(s.tieup[1]![0]).toBe(true);
    expect(s.tieup[0]![0]).toBe(false);
    expect(s.moves).toBe(1);
  });

  it('undo restores the previous tie-up and is free', () => {
    let s = initLoom(motif, null, 0);
    s = loomReducer(s, { type: 'toggle', treadle: 0, shaft: 0 });
    s = loomReducer(s, { type: 'toggle', treadle: 0, shaft: 1 });
    s = loomReducer(s, { type: 'undo' });
    expect(s.tieup[0]).toEqual([true, false]);
    expect(s.moves).toBe(2);
  });

  it('undo with no history does nothing', () => {
    const s = initLoom(motif, null, 0);
    expect(loomReducer(s, { type: 'undo' })).toBe(s);
  });

  it('ignores toggles outside the grid', () => {
    const s = initLoom(motif, null, 0);
    expect(loomReducer(s, { type: 'toggle', treadle: 9, shaft: 0 })).toBe(s);
    expect(loomReducer(s, { type: 'toggle', treadle: 0, shaft: 9 })).toBe(s);
  });

  it('cycles a hidden column through every shaft', () => {
    const m = toPublicMotif(master);
    let s = initLoom(m, null, 0);
    const col = m.hiddenThreading[0]!;
    const seen: (number | null)[] = [];
    for (let i = 0; i < 5; i++) {
      s = loomReducer(s, { type: 'cycleThread', col, shafts: 4 });
      seen.push(s.guess[col]!);
    }
    expect(seen).toEqual([0, 1, 2, 3, 0]);
  });

  it('a hint is cleared once you act on it', () => {
    let s = initLoom(motif, null, 0);
    s = loomReducer(s, { type: 'hint', hint: { kind: 'tieup', treadle: 0, shaft: 0 }, hints: 1 });
    expect(s.hint).not.toBeNull();
    expect(s.hints).toBe(1);
    s = loomReducer(s, { type: 'toggle', treadle: 0, shaft: 0 });
    expect(s.hint).toBeNull();
  });

  it('a hint for a different cell stays put', () => {
    let s = initLoom(motif, null, 0);
    s = loomReducer(s, { type: 'hint', hint: { kind: 'tieup', treadle: 1, shaft: 1 }, hints: 1 });
    s = loomReducer(s, { type: 'toggle', treadle: 0, shaft: 0 });
    expect(s.hint).toEqual({ kind: 'tieup', treadle: 1, shaft: 1 });
  });
});

describe('blanket layout', () => {
  const band = (day: number, n: number): Band => ({
    day,
    dateLabel: `Day ${day}`,
    motifName: 'x',
    cloth: [[true]],
    count: n,
    strips: Array.from({ length: n }, (_, i) => ({ username: `u${i}`, palette: 'red-cream', moves: 2, hints: 0, mine: i === 0 })),
  });

  it('wraps strips into rows and stacks bands', () => {
    const l = layoutBlanket([band(1, 12), band(2, 3)], 99, 10);
    const day1 = l.rects.filter((r) => r.band.day === 1);
    expect(day1).toHaveLength(12);
    expect(day1[10]!.y).toBeGreaterThan(day1[0]!.y);
    const day2 = l.rects.filter((r) => r.band.day === 2);
    expect(day2[0]!.y).toBeGreaterThan(day1[11]!.y);
  });

  it('adds empty slots to today’s band during cold start', () => {
    const l = layoutBlanket([band(5, 2)], 5);
    expect(l.rects.filter((r) => r.strip === null)).toHaveLength(3);
  });

  it('past quiet days get no fake slots', () => {
    const l = layoutBlanket([band(1, 2)], 5);
    expect(l.rects.every((r) => r.strip !== null)).toBe(true);
  });

  it('hit-tests a strip and misses the gaps', () => {
    const l = layoutBlanket([band(1, 3)], 99);
    const r = l.rects[1]!;
    expect(hitTest(l, r.x + 2, r.y + 2)?.strip?.username).toBe('u1');
    expect(hitTest(l, 1, 1)).toBeNull();
  });
});

describe('screens (render + axe)', () => {
  it('start card: one clear action, no serious a11y issues', async () => {
    const onStart = vi.fn();
    const { container } = render(
      <StartCard today={today()} settings={settings} onToggle={vi.fn()} onStart={onStart} onBlanket={vi.fn()} onAbout={vi.fn()} />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Weave' }));
    expect(onStart).toHaveBeenCalled();
    expect(screen.getByText('No timer. Undo is free.', { exact: false })).toBeTruthy();
    expect(await serious(container)).toEqual([]);
  });

  it('start card says "Keep weaving" when there is saved progress', () => {
    const t = today();
    t.progress = { tieup: [[true, false], [false, false]], threadingGuess: t.motif.threading, moves: 3 };
    render(<StartCard today={t} settings={settings} onToggle={vi.fn()} onStart={vi.fn()} onBlanket={vi.fn()} onAbout={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Keep weaving' })).toBeTruthy();
  });

  it('loom: pegs are labelled toggle buttons, no serious a11y issues', async () => {
    const { container } = render(<LoomScreen today={today()} settings={settings} onSolved={vi.fn()} onToast={vi.fn()} />);
    const peg = screen.getByRole('button', { name: 'Treadle A, shaft 1, down' });
    expect(peg.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(peg);
    expect(screen.getByRole('button', { name: 'Treadle A, shaft 1, lifted' }).getAttribute('aria-pressed')).toBe('true');
    expect(await serious(container)).toEqual([]);
  });

  it('loom: arrow keys move between pegs', () => {
    render(<LoomScreen today={today()} settings={settings} onSolved={vi.fn()} onToast={vi.fn()} />);
    const first = screen.getByRole('button', { name: /Treadle A, shaft 1/ });
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(document.activeElement?.getAttribute('aria-label')).toMatch(/Treadle A, shaft 2/);
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(document.activeElement?.getAttribute('aria-label')).toMatch(/Treadle B, shaft 2/);
  });

  it('loom: solving hands the attempt over (server still verifies)', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"status":"ok"}')));
    const onSolved = vi.fn();
    render(<LoomScreen today={today()} settings={settings} onSolved={onSolved} onToast={vi.fn()} />);
    easy.solutionTieup.forEach((row, t) =>
      row.forEach((v, s) => {
        if (v) fireEvent.click(screen.getByRole('button', { name: new RegExp(`Treadle ${'AB'[t]}, shaft ${s + 1},`) }));
      })
    );
    await act(async () => {
      vi.advanceTimersByTime(50);
    });
    expect(onSolved).toHaveBeenCalledTimes(1);
    expect(onSolved.mock.calls[0]![0].moves).toBe(par(easy));
    vi.unstubAllGlobals();
  });

  it('loom: master days show ? buttons for lost threading', async () => {
    const { container } = render(<LoomScreen today={today(master)} settings={settings} onSolved={vi.fn()} onToast={vi.fn()} />);
    const qs = screen.getAllByRole('button', { name: /threading: unknown/ });
    expect(qs).toHaveLength(2);
    fireEvent.click(qs[0]!);
    expect(screen.getAllByRole('button', { name: /threading: shaft 1/ })).toHaveLength(1);
    expect(await serious(container)).toEqual([]);
  });

  it('colourway picker: radio group, no serious a11y issues', async () => {
    const onStitch = vi.fn();
    const { container } = render(
      <Colourway cloth={toPublicMotif(easy).target} motifName={easy.name} moves={3} par={2} pattern={false} loggedIn busy={false} error={null} onStitch={onStitch} />
    );
    fireEvent.click(screen.getByLabelText('Deep red & cream'));
    fireEvent.click(screen.getByRole('button', { name: 'Stitch it into the blanket' }));
    expect(onStitch).toHaveBeenCalledWith('red-cream');
    expect(await serious(container)).toEqual([]);
  });

  it('colourway picker asks logged-out players to log in', () => {
    render(
      <Colourway cloth={toPublicMotif(easy).target} motifName={easy.name} moves={3} par={2} pattern={false} loggedIn={false} busy={false} error={null} onStitch={vi.fn()} />
    );
    expect(screen.getByRole('button', { name: 'Log in to add your strip' })).toBeTruthy();
  });

  it('about sheet has no serious a11y issues and keeps the cultural note honest', async () => {
    const { container } = render(<About />);
    expect(container.textContent).toContain("aren't copies of any real blanket");
    expect(await serious(container)).toEqual([]);
  });
});

