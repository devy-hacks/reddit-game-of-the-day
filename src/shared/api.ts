import type { Cloth, Hint, Level, PublicMotif, ThreadingGuess, Tieup } from './weave';

export type ErrorResponse = { status: 'error'; message: string };

export type Progress = {
  tieup: Tieup;
  threadingGuess: ThreadingGuess;
  moves: number;
};

export type SolveResult = {
  day: number;
  motifName: string;
  moves: number;
  par: number;
  hints: number;
  palette: string;
  /** 1-based place in today's band. */
  position: number;
  bandSize: number;
  daysWoven: number;
  streak: number;
  /** True when this sort was already stored (a repeat submit). */
  alreadySolved: boolean;
  /** Set when a strip count milestone earned flair just now. */
  flair: string | null;
};

export type TodayResponse = {
  status: 'ok';
  kind: 'daily';
  day: number;
  level: Level;
  levelLabel: string;
  dateLabel: string;
  motif: PublicMotif;
  par: number;
  progress: Progress | null;
  result: SolveResult | null;
  bandSize: number;
  hints: number;
  loggedIn: boolean;
};

/**
 * An unranked warm-up for newcomers who land on a hard day. Never stored: no
 * strip, no blanket, no streak, no hints.
 */
export type WarmupResponse = {
  status: 'ok';
  motif: PublicMotif;
  par: number;
  levelLabel: string;
};

export type RevealResponse = {
  status: 'ok';
  kind: 'reveal';
  month: string;
};

export type InitResponse = TodayResponse | RevealResponse;

export type ProgressRequest = {
  tieup: Tieup;
  threadingGuess?: ThreadingGuess;
  moves: number;
};

export type SolveRequest = {
  tieup: Tieup;
  threadingGuess?: ThreadingGuess;
  moves: number;
  palette: string;
};

export type SolveResponse = { status: 'ok'; result: SolveResult };

export type HintRequest = {
  tieup: Tieup;
  threadingGuess?: ThreadingGuess;
};

export type HintResponse = { status: 'ok'; hint: Hint; hints: number };

export type Strip = {
  username: string;
  palette: string;
  moves: number;
  hints: number;
  mine: boolean;
};

export type Band = {
  day: number;
  dateLabel: string;
  motifName: string;
  cloth: Cloth;
  count: number;
  strips: Strip[];
};

export type BlanketResponse = {
  status: 'ok';
  month: string;
  monthLabel: string;
  today: number;
  bands: Band[];
};

export type WeaverResponse = {
  status: 'ok';
  username: string;
  snoovatar: string | null;
};

export type ShareResponse = { status: 'ok'; asUser: boolean; commentUrl: string | null };

/** Max strips returned per band in one blanket page. */
export const BAND_PAGE = 150;

/** Fewer weavers than this today → the gentle cold-start message. */
export const COLD_START_THRESHOLD = 5;
