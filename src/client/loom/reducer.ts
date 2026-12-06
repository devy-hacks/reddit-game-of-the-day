import type { Progress } from '../../shared/api';
import { emptyTieup } from '../../shared/weave';
import type { Hint, PublicMotif, ThreadingGuess, Tieup } from '../../shared/weave';

export type LoomState = {
  tieup: Tieup;
  guess: ThreadingGuess;
  moves: number;
  /** Previous states for undo. Undo is free and doesn't count as a move. */
  history: { tieup: Tieup; guess: ThreadingGuess }[];
  hint: Hint | null;
  hints: number;
};

export type LoomAction =
  | { type: 'toggle'; treadle: number; shaft: number }
  | { type: 'cycleThread'; col: number; shafts: number }
  | { type: 'undo' }
  | { type: 'hint'; hint: Hint; hints: number }
  | { type: 'clearHint' }
  | { type: 'reset'; motif: PublicMotif };

const MAX_HISTORY = 200;

export function initLoom(motif: PublicMotif, progress: Progress | null, hints: number): LoomState {
  const fresh = emptyTieup(motif.treadles, motif.shafts);
  const blankGuess = motif.threading.map(() => null);
  return {
    tieup: progress?.tieup ?? fresh,
    guess: progress?.threadingGuess ?? blankGuess,
    moves: progress?.moves ?? 0,
    history: [],
    hint: null,
    hints,
  };
}

function snapshot(s: LoomState) {
  return [...s.history, { tieup: s.tieup, guess: s.guess }].slice(-MAX_HISTORY);
}

export function loomReducer(state: LoomState, action: LoomAction): LoomState {
  switch (action.type) {
    case 'toggle': {
      const row = state.tieup[action.treadle];
      if (!row || action.shaft < 0 || action.shaft >= row.length) return state;
      const tieup = state.tieup.map((r, t) =>
        t === action.treadle ? r.map((v, s) => (s === action.shaft ? !v : v)) : r
      );
      const hintDone =
        state.hint?.kind === 'tieup' && state.hint.treadle === action.treadle && state.hint.shaft === action.shaft;
      return {
        ...state,
        tieup,
        moves: state.moves + 1,
        history: snapshot(state),
        hint: hintDone ? null : state.hint,
      };
    }
    case 'cycleThread': {
      if (action.col < 0 || action.col >= state.guess.length) return state;
      const cur = state.guess[action.col];
      const next = cur === null || cur === undefined ? 0 : (cur + 1) % action.shafts;
      const guess = state.guess.map((g, c) => (c === action.col ? next : g));
      const hintDone = state.hint?.kind === 'threading' && state.hint.col === action.col && state.hint.shaft === next;
      return {
        ...state,
        guess,
        moves: state.moves + 1,
        history: snapshot(state),
        hint: hintDone ? null : state.hint,
      };
    }
    case 'undo': {
      const prev = state.history[state.history.length - 1];
      if (!prev) return state;
      return { ...state, tieup: prev.tieup, guess: prev.guess, history: state.history.slice(0, -1), hint: null };
    }
    case 'hint':
      return { ...state, hint: action.hint.kind === 'none' ? null : action.hint, hints: action.hints };
    case 'clearHint':
      return { ...state, hint: null };
    case 'reset':
      return initLoom(action.motif, null, state.hints);
  }
}
