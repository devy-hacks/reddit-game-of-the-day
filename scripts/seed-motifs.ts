/**
 * Drafts the launch set of motifs from classic loom structures (point draws,
 * twills, block weaves) and writes them to src/shared/motifs/*.json.
 *
 *   npx tsx scripts/seed-motifs.ts          # write files + print previews
 *   npx tsx scripts/seed-motifs.ts --dry    # previews only
 *
 * New motifs are easier to make by hand in scripts/motif-designer.html.
 * Every file is still checked by scripts/validate-motifs.ts in CI.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LEVEL_SPEC, isFlatStripe, par, solveMotif, targetCloth } from '../src/shared/weave';
import type { Level, Motif } from '../src/shared/weave';
import { writeMotifIndex } from './index-motifs';

type Recipe = {
  name: string;
  level: Level;
  threading: string;
  treadling?: string; // defaults to "as threaded"
  tieup: string; // rows separated by "/", e.g. "10/01"
};

const T: Record<string, string> = {
  plain2: '10/01',
  swap2: '01/10',
  ell2a: '11/10',
  ell2b: '11/01',
  ell2c: '10/11',
  ell2d: '01/11',
  diag3: '100/010/001',
  anti3: '001/010/100',
  twill3: '110/011/101',
  step3: '100/110/011',
  stair3: '110/010/011',
  twill22: '1100/0110/0011/1001',
  twill13: '1000/0100/0010/0001',
  twill31: '1110/0111/1011/1101',
  broken: '1100/0011/0110/1001',
  wave: '1100/0110/0011/1000',
};

const RECIPES: Recipe[] = [
  // Gentle: 2 shafts × 2 treadles, 6×6 cloth.
  { name: 'First light', level: 'easy', threading: '010101', tieup: T.plain2! },
  { name: 'Little blocks', level: 'easy', threading: '001100', tieup: T.plain2! },
  { name: 'Window', level: 'easy', threading: '011110', tieup: T.plain2! },
  { name: 'Corner', level: 'easy', threading: '000111', tieup: T.ell2a! },
  { name: 'Steps', level: 'easy', threading: '001011', tieup: T.swap2! },
  { name: 'Doorway', level: 'easy', threading: '011110', treadling: '001111', tieup: T.ell2b! },
  { name: 'Rain', level: 'easy', threading: '010010', treadling: '011011', tieup: T.plain2! },
  { name: 'Furrows', level: 'easy', threading: '011011', treadling: '010101', tieup: T.ell2c! },
  { name: 'Courtyard', level: 'easy', threading: '100001', tieup: T.ell2d! },
  { name: 'Hopscotch', level: 'easy', threading: '010110', treadling: '001101', tieup: T.swap2! },

  // Steady: 3 shafts × 3 treadles, 8×8 cloth.
  { name: 'Mountain step', level: 'medium', threading: '01210121', tieup: T.diag3! },
  { name: 'Twill path', level: 'medium', threading: '01201201', tieup: T.twill3! },
  { name: 'River bend', level: 'medium', threading: '01210121', treadling: '01201201', tieup: T.diag3! },
  { name: 'Hearth', level: 'medium', threading: '00112211', tieup: T.diag3! },
  { name: 'Kraal', level: 'medium', threading: '01222210', tieup: T.twill3! },
  { name: 'Chevron', level: 'medium', threading: '01210121', treadling: '01201201', tieup: T.twill3! },
  { name: 'Granary', level: 'medium', threading: '00122100', tieup: T.anti3! },
  { name: 'Weaver bird', level: 'medium', threading: '01210121', treadling: '00112211', tieup: T.twill3! },
  { name: 'Footpath', level: 'medium', threading: '01201201', treadling: '01210121', tieup: T.step3! },
  { name: 'Terraces', level: 'medium', threading: '00112200', treadling: '01201201', tieup: T.stair3! },

  // Bold: 4 shafts × 4 treadles, 8×8 cloth.
  { name: 'Diamond', level: 'hard', threading: '01232101', tieup: T.twill22! },
  { name: 'Rosepath', level: 'hard', threading: '01230321', tieup: T.twill22! },
  { name: 'Lightning', level: 'hard', threading: '01230123', treadling: '01232101', tieup: T.twill22! },
  { name: 'Arrowhead', level: 'hard', threading: '01232101', treadling: '01230123', tieup: T.twill31! },
  { name: 'Broken reed', level: 'hard', threading: '01320132', treadling: '01232101', tieup: T.broken! },

  // Master weave: 4×4, 10×10 cloth, two columns of threading to work out.
  { name: 'Great diamond', level: 'master', threading: '0123210123', tieup: T.twill22! },
  { name: 'Morning star', level: 'master', threading: '0123032101', tieup: T.twill22! },
  { name: 'Zigzag field', level: 'master', threading: '0123012301', treadling: '0123210123', tieup: T.twill22! },
  { name: 'Hilltops', level: 'master', threading: '0123210123', treadling: '0123012301', tieup: T.twill31! },
  { name: 'Eye of the loom', level: 'master', threading: '0123210123', tieup: T.twill13! },
  { name: 'Thorn hedge', level: 'master', threading: '0101232301', treadling: '0123210123', tieup: T.twill22! },
  { name: 'Ripple', level: 'master', threading: '0123210123', treadling: '0123210123', tieup: T.wave! },
  { name: 'Crossroads', level: 'master', threading: '0012332100', tieup: T.twill22! },
  { name: 'Calabash', level: 'master', threading: '0123321012', treadling: '0123210123', tieup: T.broken! },
  { name: 'Long shadow', level: 'master', threading: '0123012321', treadling: '0123012321', tieup: T.twill31! },
];

function digits(s: string): number[] {
  return [...s].map(Number);
}

function build(r: Recipe, index: number): Motif {
  const spec = LEVEL_SPEC[r.level];
  const threading = digits(r.threading);
  const treadling = digits(r.treadling ?? r.threading);
  const solutionTieup = r.tieup.split('/').map(digits);
  const base: Motif = {
    id: `m-${String(index + 1).padStart(3, '0')}`,
    name: r.name,
    inspiration: '',
    level: r.level,
    size: { rows: spec.rows, cols: spec.cols },
    shafts: spec.shafts,
    treadles: spec.treadles,
    threading,
    treadling,
    solutionTieup,
    hiddenThreading: [],
  };
  if (spec.hidden === 0) return base;
  // Pick the first pair of hidden columns (spread across the cloth) that keeps the answer unique.
  const cols = threading.map((_, i) => i);
  const order = [...cols].sort((a, b) => Math.abs(a - 4.5) - Math.abs(b - 4.5));
  for (const a of order) {
    for (const b of order) {
      if (b <= a || b - a < 3) continue;
      const m = { ...base, hiddenThreading: [a, b] };
      if (solveMotif(m).count === 1) return m;
    }
  }
  throw new Error(`${r.name}: no hidden pair keeps a unique solution`);
}

function preview(m: Motif): string {
  return targetCloth(m)
    .map((row) => row.map((v) => (v ? '██' : '░░')).join(''))
    .join('\n');
}

const dry = process.argv.includes('--dry');
const outDir = join(import.meta.dirname, '..', 'src', 'shared', 'motifs');
if (!dry) mkdirSync(outDir, { recursive: true });

const seen = new Set<string>();
let problems = 0;
RECIPES.forEach((r, i) => {
  const m = build(r, i);
  const cloth = targetCloth(m);
  const key = JSON.stringify(cloth);
  const issues: string[] = [];
  if (solveMotif(m).count !== 1) issues.push('not unique');
  if (par(m) < 2) issues.push('par < 2');
  if (isFlatStripe(cloth)) issues.push('flat stripe');
  if (seen.has(key)) issues.push('duplicate cloth');
  seen.add(key);
  problems += issues.length;
  console.log(`\n${m.id} ${m.name} [${m.level}] par ${par(m)} hidden ${JSON.stringify(m.hiddenThreading)} ${issues.join(', ')}`);
  console.log(preview(m));
  if (!dry) writeFileSync(join(outDir, `${m.id}.json`), JSON.stringify(m, null, 2) + '\n');
});
if (problems) {
  console.error(`\n${problems} problem(s)`);
  process.exit(1);
}
if (!dry) console.log(`\nIndexed ${writeMotifIndex(outDir).length} motifs`);
