/**
 * The slice of the Devvit Redis client that Loom uses. Keeping it narrow lets
 * the game logic run against an in-memory fake in tests.
 *
 * Devvit Redis has no list type, so "lists" in the design doc are sorted sets
 * scored by insertion order.
 */
export type ZMember = { member: string; score: number };

export type RedisLike = {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<string>;
  del(...keys: string[]): Promise<void>;
  expire(key: string, seconds: number): Promise<void>;
  incrBy(key: string, value: number): Promise<number>;
  hGet(key: string, field: string): Promise<string | undefined>;
  hMGet(key: string, fields: string[]): Promise<(string | null)[]>;
  hSet(key: string, fieldValues: { [field: string]: string }): Promise<number>;
  hSetNX(key: string, field: string, value: string): Promise<number>;
  hIncrBy(key: string, field: string, value: number): Promise<number>;
  zAdd(key: string, ...members: ZMember[]): Promise<number>;
  zCard(key: string): Promise<number>;
  zRange(
    key: string,
    start: number | string,
    stop: number | string,
    options?: { by: 'score' | 'lex' | 'rank'; reverse?: boolean; limit?: { offset: number; count: number } }
  ): Promise<ZMember[]>;
};

/** Every Redis key in one place (all keys are already scoped per subreddit install). */
export const keys = {
  postDay: (postId: string) => `post:${postId}:day`,
  postKind: (postId: string) => `post:${postId}:kind`,
  dayMotif: (d: number) => `day:${d}:motif`,
  /** hash userId -> JSON StoredStrip. Doubles as the "already played" check (HSETNX). */
  dayDone: (d: number) => `day:${d}:done`,
  /** zset userId scored by completion order. */
  dayBand: (d: number) => `day:${d}:band`,
  dayCount: (d: number) => `day:${d}:count`,
  /** hash userId -> hints used today. */
  dayHints: (d: number) => `day:${d}:hints`,
  userDays: (userId: string) => `user:${userId}:days`,
  userProgress: (userId: string, d: number) => `user:${userId}:inprogress:${d}`,
  blanketDays: (month: string) => `blanket:${month}:days`,
  /** hash day -> postId, so the cron never double-posts a day. */
  dailyPosts: 'posts:daily',
  /** hash month -> postId for the monthly reveal. */
  revealPosts: 'posts:reveal',
  /** JSON array of motif ids: the ballot for day d+1, voted on during day d. */
  dayCandidates: (d: number) => `day:${d}:candidates`,
  /** hash motifId -> votes cast during day d for day d+1. */
  dayVotes: (d: number) => `day:${d}:votes`,
  /** hash userId -> motifId. HSETNX makes it one vote per weaver. */
  dayVoters: (d: number) => `day:${d}:voters`,
  /** Set when day d's motif won the previous day's vote (value: total votes). */
  dayPicked: (d: number) => `day:${d}:picked`,
  /** "1" once the weaver joined the subreddit from the result card. */
  userJoined: (userId: string) => `user:${userId}:joined`,
  /** hash username -> highest flair milestone given. */
  flairGiven: 'flair:given',
} as const;
