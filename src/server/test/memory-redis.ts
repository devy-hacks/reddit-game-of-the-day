import type { RedisLike, ZMember } from '../core/store';

/** A tiny in-memory stand-in for Devvit Redis, enough for Loom's game logic. */
export function memoryRedis(): RedisLike & { dump(): Map<string, unknown> } {
  const strings = new Map<string, string>();
  const hashes = new Map<string, Map<string, string>>();
  const zsets = new Map<string, Map<string, number>>();

  const hash = (k: string) => {
    let h = hashes.get(k);
    if (!h) hashes.set(k, (h = new Map()));
    return h;
  };
  const zset = (k: string) => {
    let z = zsets.get(k);
    if (!z) zsets.set(k, (z = new Map()));
    return z;
  };
  const sorted = (k: string): ZMember[] =>
    [...(zsets.get(k) ?? new Map<string, number>()).entries()]
      .map(([member, score]) => ({ member, score }))
      .sort((a, b) => a.score - b.score || a.member.localeCompare(b.member));

  return {
    async get(k) {
      return strings.get(k);
    },
    async set(k, v) {
      strings.set(k, v);
      return 'OK';
    },
    async del(...ks) {
      for (const k of ks) {
        strings.delete(k);
        hashes.delete(k);
        zsets.delete(k);
      }
    },
    async expire() {},
    async incrBy(k, by) {
      const n = (Number(strings.get(k)) || 0) + by;
      strings.set(k, String(n));
      return n;
    },
    async hGet(k, f) {
      return hashes.get(k)?.get(f);
    },
    async hMGet(k, fs) {
      return fs.map((f) => hashes.get(k)?.get(f) ?? null);
    },
    async hSet(k, values) {
      const h = hash(k);
      let added = 0;
      for (const [f, v] of Object.entries(values)) {
        if (!h.has(f)) added++;
        h.set(f, v);
      }
      return added;
    },
    async hSetNX(k, f, v) {
      const h = hash(k);
      if (h.has(f)) return 0;
      h.set(f, v);
      return 1;
    },
    async hIncrBy(k, f, by) {
      const h = hash(k);
      const n = (Number(h.get(f)) || 0) + by;
      h.set(f, String(n));
      return n;
    },
    async zAdd(k, ...members) {
      const z = zset(k);
      let added = 0;
      for (const m of members) {
        if (!z.has(m.member)) added++;
        z.set(m.member, m.score);
      }
      return added;
    },
    async zCard(k) {
      return zsets.get(k)?.size ?? 0;
    },
    async zRange(k, start, stop, options) {
      let all = sorted(k);
      if (options?.reverse) all = all.reverse();
      if (options?.by === 'score') {
        return all.filter((m) => m.score >= Number(start) && m.score <= Number(stop));
      }
      const s = Number(start);
      const e = Number(stop);
      const end = e < 0 ? all.length + e : e;
      return all.slice(s, end + 1);
    },
    dump() {
      return new Map<string, unknown>([...strings, ...hashes, ...zsets]);
    },
  };
}
