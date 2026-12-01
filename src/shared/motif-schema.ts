import { LEVEL_SPEC } from './weave';
import type { Level, Motif } from './weave';

const LEVELS: readonly Level[] = ['easy', 'medium', 'hard', 'master'];

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function intArray(v: unknown, len: number, max: number, field: string): number[] {
  if (!Array.isArray(v) || v.length !== len) throw new Error(`${field} must have ${len} entries`);
  return v.map((x, i) => {
    if (typeof x !== 'number' || !Number.isInteger(x) || x < 0 || x >= max) {
      throw new Error(`${field}[${i}] must be an integer from 0 to ${max - 1}`);
    }
    return x;
  });
}

/**
 * Check a raw motif (from JSON) against the schema and its level's size rules.
 * Throws a readable error; returns a typed Motif.
 */
export function parseMotif(raw: unknown): Motif {
  if (!isRecord(raw)) throw new Error('Motif must be an object');
  const id = raw.id;
  const where = typeof id === 'string' ? id : '(no id)';
  try {
    if (typeof id !== 'string' || !/^m-\d{3}$/.test(id)) throw new Error('id must look like m-012');
    const { name, inspiration, level, size, shafts, treadles } = raw;
    if (typeof name !== 'string' || name.trim().length === 0 || name.length > 24) {
      throw new Error('name must be 1–24 characters');
    }
    if (typeof inspiration !== 'string') throw new Error('inspiration must be a string');
    const lvl = LEVELS.find((l) => l === level);
    if (!lvl) throw new Error(`level must be one of ${LEVELS.join(', ')}`);
    const spec = LEVEL_SPEC[lvl];
    if (!isRecord(size) || size.rows !== spec.rows || size.cols !== spec.cols) {
      throw new Error(`size must be ${spec.rows}×${spec.cols} for ${lvl}`);
    }
    if (shafts !== spec.shafts || treadles !== spec.treadles) {
      throw new Error(`${lvl} motifs use ${spec.shafts} shafts and ${spec.treadles} treadles`);
    }
    const threading = intArray(raw.threading, spec.cols, spec.shafts, 'threading');
    const treadling = intArray(raw.treadling, spec.rows, spec.treadles, 'treadling');
    const tu = raw.solutionTieup;
    if (!Array.isArray(tu) || tu.length !== spec.treadles) {
      throw new Error(`solutionTieup must have ${spec.treadles} rows`);
    }
    const solutionTieup = tu.map((row, t) => intArray(row, spec.shafts, 2, `solutionTieup[${t}]`));
    const hiddenThreading = Array.isArray(raw.hiddenThreading)
      ? intArray(raw.hiddenThreading, raw.hiddenThreading.length, spec.cols, 'hiddenThreading')
      : [];
    if (hiddenThreading.length !== spec.hidden) {
      throw new Error(`${lvl} motifs hide ${spec.hidden} threading columns`);
    }
    if (new Set(hiddenThreading).size !== hiddenThreading.length) {
      throw new Error('hiddenThreading has duplicates');
    }
    return {
      id,
      name,
      inspiration,
      level: lvl,
      size: { rows: spec.rows, cols: spec.cols },
      shafts: spec.shafts,
      treadles: spec.treadles,
      threading,
      treadling,
      solutionTieup,
      hiddenThreading: [...hiddenThreading].sort((a, b) => a - b),
    };
  } catch (e) {
    throw new Error(`${where}: ${e instanceof Error ? e.message : String(e)}`, { cause: e });
  }
}
