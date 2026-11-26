# Arcade Levels (original 1986 layouts) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a household pick "ARCADE" levels (the original 99 platform layouts with the original monster start positions, plus the existing boss round 100) when creating a room, next to the existing 100 original ("CLASSIC") rounds.

**Architecture:** A build-time importer (`tools/arcade-import`) downloads the guide's per-level screenshots and metadata, extracts the 32x28 tile grid, enemy spawns, bubble flags and theme into draft data, a reviewed per-level override layer fixes what image analysis gets wrong, and a deterministic generator writes `shared/src/levels/arcade-levels.json` (committed, like `levels.json`). At runtime a room has a level *set* chosen by its creator; the set travels in the `joined` message and the save file, and the client renders from the matching set. The sim is untouched: it already takes any `LevelData[]`.

**Tech Stack:** TypeScript strict, vitest (from repo root), esbuild, Node 22. One dev-only GIF decoder in `tools/` (`omggif`). Nothing new at server runtime.

**Spec:** `docs/superpowers/specs/2026-11-25-bubble-web-design.md` (Level data pipeline, "Builder's calls"). This plan adds the Decisions below as an addendum; the spec's "original layouts, never original art/audio" rule still holds: only *layout and spawn data* is imported, no pixels ship.

## Source facts (verified 2026-11-26, do not re-litigate)

- `https://adamdawes.com/retrogaming/bubble-bobble-level-guide.js` defines `LevelData = [{Round, Difficulty, Fruit, Bubbles, Strategy, VideoLink}, ...]` (strings; `Bubbles` like `"none"`, `"standard"`, `"standard, water"`).
- Per-level screenshot: `https://adamdawes.com/retrogaming/images/bbguide/round01_large.gif` (two-digit round, `_large`), 387x315 GIF, static. Shows platforms, monsters at their start positions, Bub bottom-left, round number in the top-left wall. Scale is 1.5x the arcade's 8 px tile (12 px per tile); the picture is cropped (26 visible tile rows of the engine's 28), so grid origin/pitch must be calibrated, not assumed.
- The text gives **no** layout/spawn data, only the pictures do. Round 7 (checked by eye): left/right staggered ledges, 4 white Zen-Chan-like monsters, symmetrical.
- The guide's footer: Copyright 1994-2026 adamdawes.com; asks for credit and a link when publishing its strategies.

## Global Constraints

- Only `shared/src/levels/arcade-levels.json` (tiles, enemies, flags, theme index) is committed. Downloaded GIFs and any pixel data live in `tools/arcade-import/cache/` which is gitignored. No arcade sprite, colour table or sound enters the client.
- Format is the existing `LevelData` (`shared/src/level.ts`): 28 rows x 32 chars of `#`/`.`, `enemies` of `{type, col, row, delayTicks}`, `drift`, optional `flags`. `validateLevel` returns `[]` for all 100 entries.
- Shared sim stays deterministic: no banned Math fns in `shared/src` (hypot/sin/cos/tan/atan2/pow/exp/log); `shared` never imports `tools`.
- Round 100 in the arcade set is the existing `BOSS_ARENA`; secret rooms stay in `secret-rooms.ts` for both sets.
- Wire change is additive and optional (`set?: "classic" | "arcade"`); a missing value means classic. Existing saves load unchanged.
- Never edit `arcade-levels.json` by hand: it is generated and a test proves it is byte-identical to a fresh run (same rule as `levels.json`).
- Credit "Level screenshots and notes: Adam Dawes, adamdawes.com/retrogaming" in `docs/levels.md` and the title-screen credits line if one exists.
- Pushing to `main` auto-deploys and restarts the container (drops live rooms): the controller asks the user before any push.

## Decisions (owner can veto; ledger them)

1. **Selector, not replacement.** Creator picks the set on the join form; joiners follow the room. Default CLASSIC. Remembered in localStorage.
2. **Enemy mapping** (arcade name -> engine type): Zen-Chan -> walker; Mighta -> thrower; Hidegons -> breather; Banebou -> bouncer; Pulpul -> flyer; Monsta -> chaser; Drunk and Invader -> thrower. Types are classified from sprite colour signature and confirmed against the guide's strategy text ("Zen-Chan", "Mighta", ...). Engine art stays our original sprites.
3. **Spawn delay** for imported enemies is 0 (the arcade places the whole wave at once).
4. **Drift** is empty for imported rounds (the arcade's per-level bubble currents are not visible in screenshots). Possible follow-up.
5. **Theme** (owner ruling 2026-11-26: only layout and monster start positions are copied; everything else stays as in the classic set): arcade round N takes the theme of classic round N. Drift stays empty because it is tied to the classic layout.
6. **Flags**: copied from classic round N. The guide text is not used for level data.
7. **Super mode** is orthogonal: the Super room uses whichever set its creator picked (hard-mode replay, as today).
8. **Fruit/power-up per round** (guide's `Fruit`) is ignored: the sim's item system is already round-independent.

## Review Focus

1. Mirrored/rotated import: a level extracted flipped or off by one tile row/column still validates but plays wrong. Pin with a golden test of rounds 1 and 7 against hand-written expected rows.
2. Monster inside a wall or floating (snapped to the wrong row): `validateLevel` catches walls only; add a test that every enemy stands on or hangs near a platform (feet row is solid within 3 rows below) unless its type is flyer/boss.
3. A level original players beat with bubble-jumping that our jump physics cannot clear: lint `reach-*` errors. Each must be fixed or allowlisted with a written reason (Task 7).
4. Resume after a restart with an arcade room: the save must carry the set or the rejoined run loads classic levels into arcade state (wrong layout, possibly crash on `enemies`). Test in Task 8.
5. A client on the wrong set (old cached bundle, or `joined` without `set`) must fall back to classic rather than render garbage. Test in Task 9.

---

## File Structure

- `tools/arcade-import/` (new, dev only): `fetch.ts` (download + cache), `gif.ts` (decode to RGBA), `grid.ts` (calibration, tile classification), `sprites.ts` (blob detection, type classification), `meta.ts` (guide text -> flags/theme), `build.ts` (draft + overrides -> JSON), `overrides/NNN.json`, `cli.ts`, `cache/` (gitignored).
- `shared/src/levels/arcade-levels.json` (generated), `shared/src/levels/arcade.ts` (exports `ARCADE_LEVELS`, `levelSet(set)`), `shared/src/levels/index.ts` (re-export).
- `shared/src/protocol.ts` (`set` on `join` and `joined`), `server/src/{rooms,room,persist,validate}.ts`, `client/src/{main,net}.ts`, `client/src/screens/join-form.ts`.
- Tests: `tools/test/arcade-import-*.test.ts`, `shared/test/arcade-levels*.test.ts`, `server/test/arcade-set.test.ts`, `client/test/join-form-set.test.ts`.

---

### Task 1: Fetch, cache, decode, calibrate

**Files:**
- Create: `tools/arcade-import/{fetch.ts,gif.ts,grid.ts,cli.ts}`, `tools/test/arcade-import-grid.test.ts`
- Modify: `.gitignore` (add `tools/arcade-import/cache/`), `tools/package.json` (devDependency `omggif`)

**Interfaces:**
- Produces: `fetchAll(cacheDir: string): Promise<void>` (guide.js + `round01..99_large.gif`, skips cached, polite delay of 300 ms between requests, fails loudly on non-200); `decodeGif(buf: Uint8Array): {width: number; height: number; rgba: Uint8Array}`; `calibrate(img): {x0: number; y0: number; pitch: number; cols: 32; rows: number; rowOffset: number}` mapping image pixels to engine tile (col,row).

- [ ] **Step 1: Write the failing test** `calibrates round 1 and round 7 to a 12 px pitch with the left/right walls on columns 0-1 and 30-31` using the cached GIFs (test skips with a clear message if the cache is missing, and the plan's CI-less workflow runs `fetch` first).
- [ ] **Step 2: Run** `npx vitest run tools/test/arcade-import-grid.test.ts` -> FAIL (modules missing).
- [ ] **Step 3: Implement** `fetch.ts`/`gif.ts`/`calibrate` in `grid.ts`. Calibrate by locating the side-wall columns (a run of identical wall-coloured cells at both edges) and the pitch from the repeating block width; `rowOffset` = how many engine rows the crop removed from the top (decide from where the floor row sits relative to the engine's bottom; record the rule in a comment and in `docs/levels.md`).
- [ ] **Step 4: Run** `npx tsx tools/arcade-import/cli.ts fetch` then the test -> PASS. Confirm 99 GIFs + `guide.js` cached.
- [ ] **Step 5: Commit** `feat(tools): arcade-import fetch, decode and grid calibration`.

### Task 2: Tile extraction

**Files:** Modify `tools/arcade-import/grid.ts`; Create `tools/test/arcade-import-tiles.test.ts`, `tools/arcade-import/expected/round-001.txt`, `round-007.txt`.

**Interfaces:**
- Consumes: Task 1 `calibrate`, `decodeGif`.
- Produces: `extractTiles(img, cal): string[]` (28 strings of 32 chars `#`/`.`); wall-tile colour is learned per image (most common non-black, non-sprite tile colour touching the left wall column). Cells covered by sprites, the round number or Bub are treated as empty. Rows removed by the crop are filled per the rule from Task 1 (ceiling/floor rows as the engine's classic levels do; copy their convention from `shared/src/levels/levels.json` round 1).

- [ ] **Step 1: Write the failing test** `round 1 and round 7 tiles equal the hand-checked expected rows` (expected files written by viewing the cached GIFs: you may open the GIF with the Read tool; both rounds are symmetric, check mirror symmetry as an extra assertion for round 7).
- [ ] **Step 2: Run** -> FAIL.
- [ ] **Step 3: Implement** `extractTiles`.
- [ ] **Step 4: Run** -> PASS; also run extraction over all 99 and assert `validateLevel` has no row/length problems (`tools/test`: `every round extracts a 28x32 grid`).
- [ ] **Step 5: Commit** `feat(tools): extract arcade tile grids`.

### Task 3: Enemy extraction and classification

**Files:** Create `tools/arcade-import/sprites.ts`, `tools/test/arcade-import-sprites.test.ts`.

**Interfaces:**
- Produces: `extractEnemies(img, cal, tiles): {type: EnemyType; col: number; row: number; delayTicks: 0; confidence: number}[]`. Blobs = connected non-background, non-tile, non-Bub pixels of monster size (about 16x16 arcade px = 24 px in the picture); position = tile of the blob's feet centre (bottom-centre), snapped so the enemy stands on the platform below. Type from a colour-signature table in `sprites.ts` (arcade colours appear only here, as numeric classifier constants, never shipped). Low-confidence blobs are flagged for review.

- [ ] **Step 1: Write the failing test** `round 7 has 4 walkers at the expected (col,row)` and `round 1 has 3 walkers`, expected cells written by eye from the GIFs; plus `no extracted enemy is inside a solid tile`.
- [ ] **Step 2: Run** -> FAIL.
- [ ] **Step 3: Implement** blob detection + classifier + snapping.
- [ ] **Step 4: Run** -> PASS; run over all 99, print a table (round, count, types, low-confidence count) to `tools/arcade-import/out/enemies-report.txt` (gitignored).
- [ ] **Step 5: Commit** `feat(tools): extract arcade monster spawns`.

### Task 4: Theme and flags from the classic round

**Files:** Create `tools/arcade-import/meta.ts`, `tools/test/arcade-import-meta.test.ts`.

**Interfaces:**
- Produces: `inheritFromClassic(round: number, classic: LevelData[]): {theme: number; flags: LevelData["flags"]; drift: DriftCell[]}` (theme and flags of classic round N, empty drift). No guide text, wall colours or arcade palettes are read.

- [ ] **Step 1: Write failing tests** `round 5 inherits theme and flags of classic round 5`, `drift is always empty`, `result does not alias the classic level object`.
- [ ] **Step 2-4:** run -> FAIL, implement, run -> PASS.
- [ ] **Step 5: Commit** `feat(tools): arcade rounds inherit theme and flags from classic`.

### Task 5: Build, overrides, review batches

**Files:** Create `tools/arcade-import/build.ts`, `overrides/001.json..099.json` (only when needed), `tools/test/arcade-import-build.test.ts`, `shared/test/support/arcade-batches.ts`; Modify `tools/package.json` (script `gen-arcade`).

**Interfaces:**
- Produces: `buildArcade(cache, overrides): LevelData[]` deterministic (stable key order, `JSON.stringify(x, null, 1)` identical to how `levels.json` is written); override file shape `{tiles?: {row: number; text: string}[]; enemies?: EnemySpawn[]; remove?: number[]; theme?: number; flags?: ...; note: string}` (`note` mandatory: why the override exists).
- `npm run gen-arcade` writes `shared/src/levels/arcade-levels.json` with rounds 1-99 imported and round 100 = `BOSS_ARENA`.

Review loop (the real work): for each batch of 10 rounds (1-10 ... 91-99) render draft vs GIF side by side with `tools/level-viewer` (extend it with a `?set=arcade&round=N` mode and an "original image" pane read from the local cache), compare tile by tile and monster by monster, write overrides for every mismatch, and record the batch's `sha256` in `arcade-batches.ts` (same mechanism as `batches.ts`). A reviewer subagent may do the visual comparison by reading the GIF and the viewer screenshot.

- [ ] **Step 1: Write the failing test** `committed arcade-levels.json is byte-identical to a fresh build` and `round 100 equals BOSS_ARENA`.
- [ ] **Step 2: Run** -> FAIL. **Step 3: Implement** build + CLI + viewer mode. **Step 4: Run** -> PASS.
- [ ] **Step 5: Review batches 1-10 ... 91-99** (nine sub-steps, each: view, override, regenerate, pin hash). Commit per batch: `feat(levels): arcade rounds 11-20 reviewed`.

### Task 6: Runtime export and structural tests

**Files:** Create `shared/src/levels/arcade.ts`, `shared/test/arcade-levels.test.ts`; Modify `shared/src/levels/index.ts`, `shared/src/index.ts`.

**Interfaces:**
- Produces: `export type LevelSetId = "classic" | "arcade"`; `ARCADE_LEVELS: LevelData[]`; `levelSet(id: LevelSetId | undefined): LevelData[]` (undefined -> classic = `GAME_LEVELS`).

- [ ] **Step 1: Write failing tests**: `100 levels, round numbers 1..100`; `validateLevel clean for all`; `every non-flyer, non-boss enemy has a solid tile within 3 rows below its row` (Review Focus 2); `round 1 and 7 match the hand-written expected rows` (Review Focus 1); `levelSet(undefined) === GAME_LEVELS`.
- [ ] **Step 2-4:** run -> FAIL, implement, run -> PASS.
- [ ] **Step 5: Commit** `feat(shared): ARCADE_LEVELS and levelSet`.

### Task 7: Lint and playability gate

**Files:** Create `shared/test/arcade-lint.test.ts`, `shared/test/support/arcade-allowlist.ts`, `shared/test/arcade-smoke.test.ts`; Modify `tools/check-levels/cli.ts` only if `--file` cannot already take the arcade JSON.

- [ ] **Step 1:** Run `npm run check-levels -- --strict --file shared/src/levels/arcade-levels.json`. Record the result in the task report (expect some `reach-*` errors: the arcade expects bubble-jumping and has tight gaps).
- [ ] **Step 2: Triage every finding** into (a) extraction error -> fix via override, (b) real physics gap -> check the same spot with the sim (can a player bubble-jump or jump there?) and if yes allowlist with a one-line reason in `arcade-allowlist.ts`, if no tweak one tile via override with a `note`. No blanket suppression.
- [ ] **Step 3: Write the tests**: `lint is clean apart from the allowlist` (batches of 12 rounds, mirroring `levels-lint-*.test.ts`), and `every arcade round is clearable by the bot` using the same smoke harness the classic set uses (copy its pattern from `levels-smoke-001-012.test.ts`, parametrised by set).
- [ ] **Step 4: Run** `npx vitest run shared/test/arcade-lint.test.ts shared/test/arcade-smoke.test.ts` -> PASS.
- [ ] **Step 5: Commit** `test(levels): arcade lint and smoke gates`.

### Task 8: Server and protocol: room level set

**Files:** Modify `shared/src/protocol.ts` (`join.set?`, `joined.set`), `server/src/validate.ts` (accept only `"classic" | "arcade"`, anything else -> treat as absent), `server/src/rooms.ts` (new rooms pick `levelSet(msg.set)`; existing rooms ignore `msg.set`), `server/src/room.ts` and `server/src/persist.ts` (save the set; on resume use the saved set); Create `server/test/arcade-set.test.ts`.

**Interfaces:**
- Consumes: `levelSet`. Produces: `RoomOpts.set?: LevelSetId`; `joined` carries `set` (always present, `"classic"` for old behaviour); save file field `set` optional.

- [ ] **Step 1: Write failing tests**: `new room with set arcade plays arcade round 1 layout (compare a tile row)`; `second joiner asking for classic still gets arcade`; `suspend and restore keeps arcade` (Review Focus 4); `old save without a set restores classic`; `garbage set value is ignored`; `startRound dev shortcut clamps to the chosen set's length`.
- [ ] **Step 2-4:** run -> FAIL, implement, run `npx vitest run server/test` -> PASS.
- [ ] **Step 5: Commit** `feat(server): per-room level set (classic or arcade), persisted`.

### Task 9: Client: selector and rendering

**Files:** Modify `client/src/screens/join-form.ts` (a two-state control "LEVELS: CLASSIC / ARCADE", note "applies to a new room", persisted in localStorage under a new key; focusable by touch and keyboard), `client/src/net.ts` (send `set`, read `joined.set`), `client/src/main.ts` (pick `levelSet(joined.set)` for `ClientGame` and `render`; fall back to classic when absent), Create `client/test/join-form-set.test.ts`.

- [ ] **Step 1: Write failing tests**: `join message carries the chosen set`; `choice persists across reloads`; `missing set in joined renders with classic levels` (Review Focus 5); `control is reachable at phone width` (reuse the layout test pattern in the existing join-form tests).
- [ ] **Step 2-4:** run -> FAIL, implement, run `npx vitest run client/test` -> PASS; then `npm run build` and the full `npx vitest run` and `npx tsc -b` clean.
- [ ] **Step 5: Commit** `feat(client): choose classic or arcade levels when creating a room`.

### Task 10: Docs and release

**Files:** Modify `docs/levels.md` (arcade set section: provenance, how to regenerate, overrides, credit to Adam Dawes, GIFs not committed), `docs/deploy.md` (nothing to change except a note that a new bundle ships both sets), `README` if it lists features.

- [ ] **Step 1:** Write the docs. **Step 2:** `npx vitest run` whole suite + `npm run check-levels -- --strict` (classic still clean) + `npm run build`. **Step 3: Commit** `docs: arcade level set`.
- [ ] **Step 4 (controller, with the user's go):** push to `main`; check `/var/log/bubbleweb-autodeploy.log` for `health ok`; smoke: create a room as ARCADE, confirm round 1 shows three monsters.

---

## Self-review notes

- Spec coverage: layout + spawns (T2, T3), flags/theme (T4), review/determinism (T5), runtime + selection (T6, T8, T9), gates (T7), docs/credit (T10). Fruit, drift, exact palettes, arcade Super-mode rearrangement are explicit non-goals.
- Risk concentrated in T3 (monster classification from pixels) and T7 (arcade levels vs our jump physics). Both have a human-visible review loop and nothing downstream is built until they pass.
- Rough size: T1-T4 tooling, T5 the long tail (9 review batches), T6-T9 are small and mechanical.
