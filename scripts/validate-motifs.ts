/**
 * CI gate for daily content:  npm run validate:motifs
 * Checks every src/shared/motifs/m-*.json for schema, unique solution, par,
 * flat stripes and duplicates, and that index.ts lists every file.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkMotifs } from '../src/shared/motif-check';
import { LEVEL_SPEC } from '../src/shared/weave';
import type { Level } from '../src/shared/weave';
import { motifFiles } from './index-motifs';

const dir = join(import.meta.dirname, '..', 'src', 'shared', 'motifs');
const files = motifFiles(dir);
const raws = files.map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as unknown);
const { motifs, problems } = checkMotifs(raws);

files.forEach((f, i) => {
  const id = motifs[i]?.id;
  if (id && `${id}.json` !== f) problems.push(`${f}: file name doesn't match id ${id}`);
});

const index = readFileSync(join(dir, 'index.ts'), 'utf8');
for (const f of files) {
  if (!index.includes(`'./${f}'`)) problems.push(`${f}: missing from index.ts (run npm run motifs:index)`);
}

if (motifs.length < 30) problems.push(`only ${motifs.length} motifs; we promised at least 30`);
for (const level of Object.keys(LEVEL_SPEC) as Level[]) {
  if (!motifs.some((m) => m.level === level)) problems.push(`no motifs for level ${level}`);
}

if (problems.length) {
  console.error(problems.map((p) => `✗ ${p}`).join('\n'));
  process.exit(1);
}
const byLevel = motifs.reduce<Record<string, number>>((acc, m) => {
  acc[m.level] = (acc[m.level] ?? 0) + 1;
  return acc;
}, {});
console.log(`✓ ${motifs.length} motifs valid  ${JSON.stringify(byLevel)}`);
