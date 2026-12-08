// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Band, SolveResult, TodayResponse, VoteResponse } from '../shared/api';
import { weekOf } from '../shared/calendar';
import { targetCloth } from '../shared/weave';
import { MOTIFS } from '../shared/motifs';
import { par, toPublicMotif } from '../shared/weave';
import { hitTest, layoutBlanket } from './blanket/layout';
import { About } from './components/About';
import { api } from './lib/api';
import { LoomScreen } from './loom/LoomScreen';
import { Tutorial } from './loom/Tutorial';
import { initLoom, loomReducer } from './loom/reducer';
import type { Settings } from './lib/settings';
import { Colourway } from './screens/Colourway';
import { ResultCard } from './screens/ResultCard';
import { StartCard } from './screens/StartCard';
import { VotePanel } from './screens/VotePanel';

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
    streak: 0,
    chosenByVote: false,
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
    s = loomReducer(s, { type: 'hint', hint: { kind: 'tieup', treadle: 0, shaft: 0, lift: true }, hints: 1 });
    expect(s.hint).not.toBeNull();
    expect(s.hints).toBe(1);
    s = loomReducer(s, { type: 'toggle', treadle: 0, shaft: 0 });
    expect(s.hint).toBeNull();
  });

  it('a hint for a different cell stays put', () => {
    let s = initLoom(motif, null, 0);
    s = loomReducer(s, { type: 'hint', hint: { kind: 'tieup', treadle: 1, shaft: 1, lift: true }, hints: 1 });
    s = loomReducer(s, { type: 'toggle', treadle: 0, shaft: 0 });
    expect(s.hint).toEqual({ kind: 'tieup', treadle: 1, shaft: 1, lift: true });
  });
});

describe('hint threads', () => {
  it('a threading hint waits until the column shows the right shaft', () => {
    const col = master.hiddenThreading[0]!;
    const want = master.threading[col]!;
    let s = initLoom(toPublicMotif(master), null, 0);
    s = loomReducer(s, { type: 'hint', hint: { kind: 'threading', col, shaft: want }, hints: 1 });
    for (let i = 0; i < want; i++) {
      s = loomReducer(s, { type: 'cycleThread', col, shafts: master.shafts });
      expect(s.hint).not.toBeNull();
    }
    s = loomReducer(s, { type: 'cycleThread', col, shafts: master.shafts });
    expect(s.guess[col]).toBe(want);
    expect(s.hint).toBeNull();
  });

  it('the loom says which way to move the hinted peg', async () => {
    const t = today();
    const hintSpy = vi.spyOn(api, 'hint').mockResolvedValue({
      status: 'ok',
      hint: { kind: 'tieup', treadle: 0, shaft: 0, lift: true },
      hints: 1,
    });
    render(<LoomScreen today={t} settings={settings} onSolved={() => {}} onToast={() => {}} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Hint thread/ }));
    });
    expect(await screen.findByText(/Lift the glowing peg to fix \d+ squares?\./)).toBeTruthy();
    hintSpy.mockRestore();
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

  it('loom: a tap outlines the block that peg controls, then lets it go', async () => {
    vi.useFakeTimers();
    const moving = { ...settings, reduceMotion: false };
    const { container } = render(<LoomScreen today={today()} settings={moving} onSolved={vi.fn()} onToast={vi.fn()} />);
    expect(container.querySelector('.cloth-focus')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Treadle A, shaft 1, down' }));
    const flash = container.querySelector('.cloth-focus.flash');
    expect(flash).not.toBeNull();
    // Every outlined cell is one that treadle A × shaft 1 controls.
    const pub = toPublicMotif(easy);
    const expected = pub.treadling.filter((t) => t === 0).length * pub.threading.filter((s) => s === 0).length;
    expect(flash!.querySelectorAll('rect')).toHaveLength(expected);
    await act(async () => {
      vi.advanceTimersByTime(700);
    });
    expect(container.querySelector('.cloth-focus')).toBeNull();
  });

  it('loom: with motion off, the tapped block holds a steady outline', async () => {
    vi.useFakeTimers();
    const { container } = render(<LoomScreen today={today()} settings={settings} onSolved={vi.fn()} onToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Treadle B, shaft 2, down' }));
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(container.querySelector('.cloth-focus.still')).not.toBeNull();
    expect(container.querySelector('.cloth-focus.flash')).toBeNull();
  });

  it('warm-up loom never calls the server and offers a way out instead of hints', async () => {
    vi.useFakeTimers();
    const fetchSpy = vi.fn(async () => new Response('{"status":"ok"}'));
    vi.stubGlobal('fetch', fetchSpy);
    const onSkip = vi.fn();
    const onSolved = vi.fn();
    render(<LoomScreen today={today()} settings={settings} onSolved={onSolved} onToast={vi.fn()} warmup={{ onSkip }} />);
    expect(screen.queryByRole('button', { name: /Hint thread/ })).toBeNull();
    easy.solutionTieup.forEach((row, t) =>
      row.forEach((v, s) => {
        if (v) fireEvent.click(screen.getByRole('button', { name: new RegExp(`Treadle ${'AB'[t]}, shaft ${s + 1},`) }));
      })
    );
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(onSolved).toHaveBeenCalledTimes(1);
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('warm-up: Skip goes straight to today', () => {
    const onSkip = vi.fn();
    render(<LoomScreen today={today()} settings={settings} onSolved={vi.fn()} onToast={vi.fn()} warmup={{ onSkip }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(onSkip).toHaveBeenCalled();
  });

  it('start card offers a warm-up only when asked to', () => {
    const onWarmup = vi.fn();
    const { rerender } = render(
      <StartCard today={today(master)} settings={settings} onToggle={vi.fn()} onStart={vi.fn()} onBlanket={vi.fn()} onAbout={vi.fn()} />
    );
    expect(screen.queryByRole('button', { name: /Warm up/ })).toBeNull();
    rerender(
      <StartCard today={today(master)} settings={settings} onToggle={vi.fn()} onStart={vi.fn()} onBlanket={vi.fn()} onAbout={vi.fn()} onWarmup={onWarmup} />
    );
    fireEvent.click(screen.getByRole('button', { name: 'New here? Warm up on a gentle one first' }));
    expect(onWarmup).toHaveBeenCalled();
  });

  it('about sheet can replay the practice loom', () => {
    const onReplay = vi.fn();
    render(<About onReplay={onReplay} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show me the practice loom again' }));
    expect(onReplay).toHaveBeenCalled();
  });

  it('about sheet has no serious a11y issues and keeps the cultural note honest', async () => {
    const { container } = render(<About />);
    expect(container.textContent).toContain("aren't copies of any real blanket");
    expect(await serious(container)).toEqual([]);
  });
});


describe('first-weave tutorial', () => {
  it('points at one peg, says one line, and has no serious a11y issues', async () => {
    const { container } = render(<Tutorial settings={settings} onDone={vi.fn()} />);
    expect(screen.getByRole('dialog', { name: 'A quick practice' })).toBeTruthy();
    expect(screen.getByText('Each peg lifts a whole block of threads.')).toBeTruthy();
    const ghost = container.querySelectorAll('.peg.ghost');
    expect(ghost).toHaveLength(1);
    expect(ghost[0]!.getAttribute('aria-label')).toBe('Treadle A, shaft 1, down');
    expect(await serious(container)).toEqual([]);
  });

  it('tapping the right peg matches the cloth, then hands over to today', async () => {
    vi.useFakeTimers();
    const onDone = vi.fn();
    const { container } = render(<Tutorial settings={settings} onDone={onDone} />);
    fireEvent.click(screen.getByRole('button', { name: 'Treadle A, shaft 1, down' }));
    expect(screen.getByText('Now match today’s pattern.')).toBeTruthy();
    expect(container.querySelector('.peg.ghost')).toBeNull();
    expect(onDone).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('a different peg changes the cloth but never says "wrong"', () => {
    render(<Tutorial settings={settings} onDone={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Treadle B, shaft 1, down' }));
    expect(document.body.textContent).not.toMatch(/wrong/i);
    expect(screen.getByText(/Tap it again to drop it/)).toBeTruthy();
  });

  it('Skip finishes it once', () => {
    const onDone = vi.fn();
    render(<Tutorial settings={settings} onDone={onDone} />);
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('makes no network calls', () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    render(<Tutorial settings={settings} onDone={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Treadle A, shaft 1, down' }));
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe('pick tomorrow’s pattern', () => {
  const pool = MOTIFS.filter((m) => m.level === 'medium').slice(0, 3);
  const ballot = (over: Partial<VoteResponse> = {}): VoteResponse => ({
    status: 'ok',
    day: 1,
    open: true,
    candidates: pool.map((m) => ({ id: m.id, name: m.name, target: toPublicMotif(m).target })),
    counts: Object.fromEntries(pool.map((m) => [m.id, 0])),
    total: 0,
    myVote: null,
    ...over,
  });

  it('shows three choices, votes with one tap, then shows the share', async () => {
    const calls: { url: string; body: unknown }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, body: init?.body ? JSON.parse(init.body as string) : null });
        if (init?.method === 'POST') {
          return new Response(
            JSON.stringify(ballot({ myVote: pool[1]!.id, total: 4, counts: { [pool[0]!.id]: 1, [pool[1]!.id]: 3, [pool[2]!.id]: 0 } }))
          );
        }
        return new Response(JSON.stringify(ballot()));
      })
    );
    const { container } = render(<VotePanel pattern={false} onToast={vi.fn()} />);
    const buttons = await screen.findAllByRole('button', { name: /^Vote for / });
    expect(buttons).toHaveLength(3);
    expect(await serious(container)).toEqual([]);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: `Vote for ${pool[1]!.name}` }));
    });
    expect(calls.at(-1)).toEqual({ url: '/api/vote', body: { motifId: pool[1]!.id } });
    expect(screen.getByText('Tomorrow’s pattern, so far')).toBeTruthy();
    expect(screen.getByText('75%')).toBeTruthy();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    vi.unstubAllGlobals();
  });

  it('stays out of the way when voting closed and you didn’t vote', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(ballot({ open: false })))));
    const { container } = render(<VotePanel pattern={false} onToast={vi.fn()} />);
    await act(async () => {});
    expect(container.textContent).toBe('');
    vi.unstubAllGlobals();
  });

  it('the start card credits the subreddit when today’s pattern won the vote', () => {
    const t = { ...today(), chosenByVote: true };
    render(<StartCard today={t} settings={settings} onToggle={vi.fn()} onStart={vi.fn()} onBlanket={vi.fn()} onAbout={vi.fn()} />);
    expect(screen.getByText('Chosen by this subreddit')).toBeTruthy();
  });
});

describe('coming back tomorrow', () => {
  function result(over: Partial<SolveResult> = {}): SolveResult {
    return {
      day: 8,
      motifName: easy.name,
      moves: 4,
      par: 4,
      hints: 0,
      palette: 'ochre-indigo',
      position: 2,
      bandSize: 2,
      daysWoven: 3,
      streak: 3,
      alreadySolved: false,
      flair: null,
      week: weekOf(8, [6, 7, 8]),
      tomorrowLabel: 'Steady',
      joined: false,
      ...over,
    };
  }

  function renderResult(r: SolveResult, onToast = vi.fn()) {
    vi.spyOn(api, 'blanket').mockRejectedValue(new Error('offline'));
    vi.spyOn(api, 'vote').mockRejectedValue(new Error('offline'));
    return render(
      <ResultCard result={r} cloth={targetCloth(easy)} pattern={false} justSolved={false} onBlanket={vi.fn()} onToast={onToast} />
    );
  }

  it('shows the week climbing to the master weave, the streak, and tomorrow', async () => {
    const { container } = renderResult(result());
    await act(async () => {});
    const pips = screen.getAllByRole('listitem');
    expect(pips).toHaveLength(7);
    expect(pips[0]!.getAttribute('aria-label')).toBe('Mon 7 Dec, Gentle: woven');
    expect(pips[1]!.getAttribute('aria-label')).toBe('Tue 8 Dec, Gentle: woven');
    expect(pips[6]!.getAttribute('aria-label')).toBe('Sun 13 Dec, Master weave: to come');
    expect(screen.getByText('3 days in a row')).toBeTruthy();
    expect(container.querySelector('.week-next')?.textContent).toMatch(/^Tomorrow: Steady · opens in \d+ (h \d+ )?m$/);
    expect(await serious(container)).toEqual([]);
  });

  it('joins the subreddit once, then hides the offer', async () => {
    const joinSpy = vi.spyOn(api, 'join').mockResolvedValue({ status: 'ok', joined: true });
    const onToast = vi.fn();
    renderResult(result(), onToast);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /tomorrow’s pattern in your feed/ }));
    });
    expect(joinSpy).toHaveBeenCalledOnce();
    expect(onToast).toHaveBeenCalledWith(expect.stringContaining('Joined'));
    expect(screen.queryByRole('button', { name: /in your feed/ })).toBeNull();
  });

  it('keeps the offer when joining fails, with a gentle message', async () => {
    vi.spyOn(api, 'join').mockRejectedValue(new Error('nope'));
    const onToast = vi.fn();
    renderResult(result(), onToast);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /in your feed/ }));
    });
    expect(onToast).toHaveBeenCalledWith(expect.stringContaining('Try again'));
    expect(screen.getByRole('button', { name: /in your feed/ })).toBeTruthy();
  });

  it('does not offer to join someone who already joined', async () => {
    renderResult(result({ joined: true }));
    await act(async () => {});
    expect(screen.queryByRole('button', { name: /in your feed/ })).toBeNull();
  });

  it('the start card welcomes back a weaver on a streak', () => {
    render(<StartCard today={{ ...today(), streak: 4 }} settings={settings} onToggle={vi.fn()} onStart={vi.fn()} onBlanket={vi.fn()} onAbout={vi.fn()} />);
    expect(screen.getByText('4 days in a row. Today keeps it going.')).toBeTruthy();
  });

  it('the start card says nothing about streaks to a newcomer', () => {
    render(<StartCard today={today()} settings={settings} onToggle={vi.fn()} onStart={vi.fn()} onBlanket={vi.fn()} onAbout={vi.fn()} />);
    expect(screen.queryByText(/in a row/)).toBeNull();
  });
});
