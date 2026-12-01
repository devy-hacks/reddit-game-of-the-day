import { parseMotif } from './motif-schema';
import { isFlatStripe, par, solveMotif, targetCloth } from './weave';
import type { Motif } from './weave';

/** Design rules beyond the schema. Returns a list of problems (empty = good). */
export function checkMotif(m: Motif): string[] {
  const problems: string[] = [];
  const { count } = solveMotif(m);
  if (count === 0) problems.push(`${m.id}: target can't be woven (bug)`);
  else if (count > 1) problems.push(`${m.id}: ${count} different answers weave this; it must be exactly 1`);
  if (par(m) < 2) problems.push(`${m.id}: too easy (par ${par(m)} < 2)`);
  if (isFlatStripe(targetCloth(m))) problems.push(`${m.id}: the cloth is a flat stripe`);
  const usedShafts = new Set(m.threading);
  if (usedShafts.size !== m.shafts) problems.push(`${m.id}: not every shaft is threaded`);
  if (new Set(m.treadling).size !== m.treadles) problems.push(`${m.id}: not every treadle is used`);
  return problems;
}

/** Validate a whole collection: schema, design rules, unique ids and no duplicate cloths. */
export function checkMotifs(raws: readonly unknown[]): { motifs: Motif[]; problems: string[] } {
  const problems: string[] = [];
  const motifs: Motif[] = [];
  for (const raw of raws) {
    try {
      motifs.push(parseMotif(raw));
    } catch (e) {
      problems.push(e instanceof Error ? e.message : String(e));
    }
  }
  const ids = new Map<string, number>();
  const cloths = new Map<string, string>();
  const names = new Map<string, string>();
  for (const m of motifs) {
    ids.set(m.id, (ids.get(m.id) ?? 0) + 1);
    problems.push(...checkMotif(m));
    const key = JSON.stringify(targetCloth(m));
    const dup = cloths.get(key);
    if (dup) problems.push(`${m.id}: same cloth as ${dup}`);
    else cloths.set(key, m.id);
    const nameKey = m.name.toLowerCase();
    const dupName = names.get(nameKey);
    if (dupName) problems.push(`${m.id}: same name as ${dupName}`);
    else names.set(nameKey, m.id);
  }
  for (const [id, n] of ids) if (n > 1) problems.push(`${id}: id used ${n} times`);
  return { motifs, problems };
}
