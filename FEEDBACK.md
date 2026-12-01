# Devvit friction log

Every Devvit snag we hit while building Loom, with steps to reproduce and a suggested fix. This feeds the hackathon feedback survey. Newest entries at the bottom.

---

### 1. Redis has no list type

- **What happened:** the design called for `day:{d}:band` as a list of strips in completion order. `RedisClient` has strings, hashes, sorted sets and bitfields, but no `LPUSH`/`RPUSH`/`LRANGE`.
- **Repro:** look for list methods on `redis` from `@devvit/web/server` (0.15.4). There are none.
- **Workaround:** a sorted set scored by an `INCRBY` counter, plus a hash for the strip details.
- **Suggestion:** say "no lists, use a sorted set with a counter score" on the Redis docs page, with a snippet. It's a very common need for games (feeds, queues, logs).

### 2. `set` with `nx` doesn't say what it returns when the key exists

- **What happened:** we wanted an atomic "only the first submit counts" check. `set(key, value, { nx: true })` returns `Promise<string>`, and the typings and docs don't say what that string is when the key already exists.
- **Workaround:** `hSetNX`, which returns `1` or `0` and is unambiguous.
- **Suggestion:** document the `nx` return value (or return `string | null` like node-redis).

### 3. `permissions.reddit.asUser` is in the schema but marked unused

- **What happened:** to comment as the user, the config schema lists `asUser: ["SUBMIT_COMMENT"]`, but its own description says it's "not currently in use, please set scope to `user` instead".
- **Repro:** read `config-file.v1.json` → `permissions.reddit.asUser`.
- **Workaround:** `"scope": "user"` plus `runAs: 'USER'` on `submitComment`, falling back to `runAs: 'APP'` if that throws.
- **Suggestion:** drop `asUser` from the schema (or mark it deprecated in a way editors show), and add a short "posting as the user" page that lists what needs approval.

### 4. No typed request/response for scheduler endpoints

- **What happened:** menu items have `MenuItemRequest`/`UiResponse` and triggers have `OnAppInstallRequest`/`TriggerResponse`, but we couldn't find types for cron task requests or responses in `@devvit/web/shared`.
- **Workaround:** return `{ status: 'ok' }` JSON with a 200.
- **Suggestion:** export `ScheduledTaskRequest`/`ScheduledTaskResponse` types, and say in the docs what the scheduler does with non-2xx responses (retry? log?).

### 5. `entrypoints.*.inline` is deprecated, but the template still sets it

- **What happened:** the React template's `devvit.json` has `"inline": true`, while the schema says it's deprecated and has no effect.
- **Suggestion:** remove it from the template so new apps don't copy a no-op.

### 6. Template `.nvmrc` says Node 24, the README says Node 22

- **What happened:** the React template ships `.nvmrc` 24.18.0 and `engines: >=24`, while its README says "Make sure you have Node 22". Node 22 works fine for us.
- **Suggestion:** pick one and use it everywhere.

### 7. Testing server code needs a fake Redis

- **What happened:** we wanted unit tests for the game rules without a playtest round-trip. There's a `@devvit/redis/test` folder, but no documented way to use it from Vitest.
- **Workaround:** our game logic takes a narrow `RedisLike` type, and tests use a ~100-line in-memory version (`src/server/test/memory-redis.ts`).
- **Suggestion:** publish and document an in-memory Redis/Reddit test harness for Devvit Web (`createTestContext()` or similar). It would make "has tests" much easier for every hackathon entry.

---

*Add new entries as they happen: what you expected, what you saw, exact steps, and what would have helped.*
