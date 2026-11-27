# The level set

## What it is

The game plays 100 original rounds, committed as `shared/src/levels/levels.json` and exported as `GAME_LEVELS`
(`shared/src/levels/index.ts`). The server (`loadLevels()` in `server/src/index.ts`) and the client
(`client/src/main.ts`) both take their rounds from `GAME_LEVELS`. `LEVELS` (one small `TEST_LEVEL`) still exists as a
unit-test fixture only; `server/test/levels-guard.test.ts` fails if `server/src` or `client/src` ever import it.

A second set, ARCADE (`shared/src/levels/arcade-levels.json`, `levelSet("arcade")`), ships beside the classic one and is chosen
per room. See "Arcade set" below.

Format: `LevelData` (`shared/src/level.ts`): `round`, `theme`, 28 rows of 32 characters (`#` solid, `.` empty),
`enemies` (`type`, `col`, `row`, `delayTicks`), `drift` cells and optional bubble `flags`.

- Rounds 1-99 are generated; round 100 is the boss arena (`BOSS_ARENA`, one boss enemy, thunder shots only).
- Themes: ten tile themes, one per ten rounds (theme 0 = rounds 1-10 ... theme 9 = rounds 91-99); the arena has its own.
- Ramp: 3 enemies in round 1, 5 by round 5, 10 at round 30, 12 (the cap) first at round 60 and in most rounds from 76 on. Six enemy types
  (walker, chaser, thrower, breather, bouncer, flyer) are introduced and kept in rotation; later rounds use more
  spawn waves (distinct `delayTicks`), bubble flags and drift.
- Milestones: rounds 30, 40, 50 (10-11 enemies), 60, 70, 75 (11-12), 80, 90, 99 (11-12).
- Secret doors: after clearing round 20, 30 or 40 a door appears if every present player has gone 10 rounds without
  dying (`TUNING.secretDoorRounds`, `secretDoorDeathlessRounds`). The three secret rooms live in
  `shared/src/levels/secret-rooms.ts`, not in `levels.json`.
- Round 100: boss with `bossHpBase + bossHpPerPlayer * players` hp; no special bubbles, no hurry-up. Defeating it
  ends the run (true ending with two players, bad ending with one).

## How it is produced

Never edit `levels.json` by hand. The generator is `tools/gen-levels`:

- `templates/*.ts`: layout families (`tiers`, `stairs`, `keep`, ...). A template is a pure function of parameters and a
  seeded `Rng` that returns the 28 rows.
- `rounds/rounds-001-025.ts`, `-026-050`, `-051-075`, `-076-099`: one `RoundDef` per round (theme, template, params,
  enemy groups, drift, flags). `rounds/hand.ts` holds the hand-drawn rounds (literal rows), `rounds/boss.ts` round 100,
  and `rounds/index.ts` concatenates them into `ROUNDS`.
- Seeds: a round's layout seed defaults to `round * 1009 + 17` (`generate.ts`), enemy placement uses a second stream
  derived from it. Same data, same output, byte for byte.
- `npm run gen-levels` rebuilds the generator and rewrites `shared/src/levels/levels.json`.
- `tools/test/gen-levels.test.ts` proves the committed JSON is byte-identical to a fresh generator run.
- `shared/test/support/batches.ts` is the registry of batches (1-25, 26-50, 51-75, 76-99). Each entry pins
  `sha256(JSON.stringify(levels.slice(from - 1, to)))`, so a finished batch cannot change silently, plus the batch
  rules (template variety, hand-drawn rounds, enemy-count ramp, milestones, types, waves, flags, drift, fairness).

## The quality gate

```
npm run check-levels -- --strict            # all 100 levels, about 45 s, must print "0 errors, 0 warnings"
npm run check-levels -- --range 20-30       # lint only rounds A..B (ramp checks still see every level)
npm run check-levels -- --json              # machine-readable result
npm run check-levels -- --max-nodes 5000    # cap on standing positions per level (default 20000)
npm run check-levels -- --no-reach          # skip the slow reach analysis (not the real gate)
npm run check-levels -- --file <levels.json>
npm run check-levels -- --strict --arcade --file shared/src/levels/arcade-levels.json   # the arcade set; always exits 1 (see below)
```

Exit code 0 is clean, 1 lint errors (or warnings with `--strict`), 2 usage or file problems. The lint
(`shared/src/levels/lint.ts`, reach analysis in `reach.ts`) reports these codes:

- `spawn-headroom`, `spawn-sealed`, `spawn-disconnected`: a player spawn has no room or floor, is boxed into a small
  pocket, or the two spawns cannot reach each other.
- `reach-unreachable`, `reach-trap`, `reach-rise`, `reach-limit`: a platform run no player can reach, a spot that can
  be reached but not left (one-way trap), a jump higher than the real jump allows, or the analysis exceeded `--max-nodes`.
- `enemy-space`: an enemy with no standing position a player can reach within three rows below it, or in sealed space.
- `wrap-ratio`: more than 40% of the bottom row open (warning).
- Ramp checks over the whole set: `ramp-rounds` (rounds 1..N in order), `ramp-theme` (0..9), `ramp-boss` (boss only in
  round 100), `ramp-flags`, `ramp-consecutive` and `ramp-duplicate` (repeated layouts), `ramp-enemies` (enemy count
  dropping by 4 or more against three rounds earlier, warning) and `ramp-types` (a type vanishing for too long, warning).
  The last two describe the classic set's difficulty curve: `lintRamp(levels, { enemyRamp: false })` (CLI `--arcade`)
  skips them.
- `--arcade` also passes `overlapSpawns` to the lint: a spawn whose body overlaps a tile still reports `spawn-headroom`, but
  the reach analysis runs from it anyway (players have no head collision; the original draws Bub over a tile in round 94).

## Viewer and contact sheets

- Viewer: `npm run viewer -w tools` serves http://localhost:8081/ (rebuilds on change). Page through rounds with the
  arrow keys (PageUp/PageDown jump ten), see lint issues and reach overlays, or load another levels file.
- Contact sheets: `node tools/gen-levels/sheet.mjs <from> <to> <cols> <scale> <out.png> [--overview]`, for example
  `node tools/gen-levels/sheet.mjs 1 100 10 0.6 overview.png --overview`. It renders with the client tile renderer in
  headless Edge (path via the `EDGE` environment variable if not in the default install folders).

## Adding or changing a round safely

1. Edit the round in `tools/gen-levels/rounds/rounds-*.ts` (or `hand.ts` for a drawn one). Never `levels.json`.
2. `npm run gen-levels` to regenerate; look at it in the viewer.
3. `npm run check-levels -- --strict` must stay at 0 errors and 0 warnings.
4. Run the batch tests: `npx vitest run tools/test shared/test/levels-*.test.ts shared/test/campaign.test.ts`.
5. The batch's pinned `sha256` in `shared/test/support/batches.ts` will now fail on purpose. Update it deliberately,
   in the same commit, after reviewing the change, and say why. Pins of untouched batches must not move.
6. Keep the structure: contiguous rounds 1..100, round 100 the boss arena, at most 12 enemies per round, spawn columns
   3 and 28 standable.

## How the tests are organised

- Data and pins per batch: `tools/test/gen-levels-batch-*.test.ts`, `gen-levels-all.test.ts`, `gen-levels.test.ts`.
- Lint and simulation smoke per roughly twelve rounds, so they run in parallel: `shared/test/levels-lint-*.test.ts`,
  `levels-smoke-*.test.ts` (support code in `shared/test/support/`).
- Doors: `shared/test/levels-doors.test.ts` and `secrets.test.ts`.
- Whole campaign: `shared/test/campaign.test.ts` plays rounds 1-99 with two players, clearing each through the sim's
  own death path, checks the secret-door rule, the boss, both endings and save/restore in the middle of rounds.
- Server: `server/test/campaign-server.test.ts` (real server on the default levels, resume at round 57, snapshot
  size), `levels-startup.test.ts`, `levels-guard.test.ts`. Client: `client/test/campaign-levels.test.ts`,
  `bundle.test.ts` (the built bundle really contains the 100 rounds).
- Expected time: the full `npx vitest run` takes about 70 s on a 22-thread machine; `check-levels --strict` about 45 s.

## Using a different level set

The game takes its rounds from `GAME_LEVELS`, which is the compiled-in `levels.json`. A different set must be 100
levels in the same `LevelData` format (rounds 1..100 in order, round 100 holding the boss). To use one:

1. Check it first: `npm run check-levels -- --strict --file <path>`.
2. Replace `shared/src/levels/levels.json` (or change `shared/src/levels/index.ts`). Note that `npm run gen-levels`
   will overwrite that file again from the rounds data, and the hash pins and sync test will fail until you retire them.
3. Rebuild the client (`node client/build.mjs`) and the server (`node server/build.mjs`).

Runtime loading of an external level file (a `LEVELS_FILE` setting) is NOT implemented. Client and server must play
exactly the same set (the sim runs on both), so it would take the server reading and validating the file at startup
(`validateLevelSet` already does the cheap check) and serving it, for example as `/levels.json`, with the client
fetching it before joining and passing it to `ClientGame` and the renderer. Rooms saved on disk also refer to rounds by
number, so changing the set under a saved room changes what that room plays. That is a design decision for the owner.

## Arcade import

`tools/arcade-import` fetches the adamdawes.com round screenshots (`npm run arcade-import -w tools` -> `tools/arcade-import/cache/`,
gitignored) and calibrates the tile grid. The screenshots are 387x315: 32 columns x 26 rows at a 12 px pitch, origin (1,1),
top wall = picture row 0, floor = picture row 25. Picture row p is engine row p + 1 (`rowOffset` 1): round 1's platforms on
picture rows 10/15/20 match the engine's rows 11/16/21; engine rows 1 and 26 are picture rows 0 (ceiling) and 25 (floor); engine row 0 repeats the ceiling and engine row 27 repeats the floor, so
ceiling and floor are 2 tiles thick and the wrap gaps are preserved.

### Arcade set

Credit: Level screenshots and notes: Adam Dawes, adamdawes.com/retrogaming. Owner ruling: only the layout (tiles) and the monster
start positions are taken from the screenshots. Theme and flags of arcade round N are copied from classic round N, `drift` is empty
(classic drift cells belong to classic layouts, so the arcade set has none), and round 100 is the classic boss arena, unchanged. No screenshot, pixel data or arcade colour table is committed: `tools/arcade-import/cache/`,
`tools/arcade-import/out/` and the viewer's copied GIFs (`tools/level-viewer/dist/`) are gitignored.

The screenshots are fetched from `https://adamdawes.com/retrogaming` (`bubble-bobble-level-guide.js` and `roundNN_large.gif`, one per round,
300 ms apart) by `tools/arcade-import/fetch.ts`. Anyone can rebuild the set from the cache, but the GIFs themselves are never committed.
Credit for the level designs and the guide goes to Adam Dawes; the committed JSON is our reduction of his screenshots, not a copy of them.

In game, the join form has a `LEVELS: CLASSIC / ARCADE` toggle (`client/src/screens/join-form.ts`). The choice applies to a new room only:
the first joiner creates the room and its choice sets the set for everyone in it (a later joiner's choice is ignored). The set is saved with
the room, so a resumed run keeps the set it started with.

Pipeline: `fetch` (cache) -> `calibrate` (grid) -> `extractTiles` (`grid.ts`) -> `extractEnemies` (`sprites.ts`, species by colour, one
spawn per monster, `delayTicks` 0) -> `inheritFromClassic` (`meta.ts`) -> `overrides/NNN.json` -> `build.ts` (`buildArcade`, enemies sorted by
row, col, type) -> `shared/src/levels/arcade-levels.json` (same text format as `levels.json`: 2-space JSON, trailing newline).

Regenerate:

```
npm run arcade-import -w tools     # once: downloads the screenshots into the cache
npm run gen-arcade                 # writes shared/src/levels/arcade-levels.json, prints validateLevel warnings
npm run arcade-viewer -w tools     # http://localhost:8081/arcade.html?round=N (or index.html?set=arcade&round=N)
```

The viewer shows the draft (tiles plus enemy letters W C T B O F, M toggles them) next to the original screenshot of the same round;
left/right arrows change round. It must be served (fetch does not work from `file://`), hence the script.

Overrides (`tools/arcade-import/overrides/NNN.json`, one per round, only where the extraction is wrong). Every file is validated strictly
(unknown key, missing note, bad row index or row text throws, naming the file):

```
{
  "note": "why this override exists",             // mandatory
  "tiles": [{ "row": 11, "text": "<32 x # or .>" }],  // replaces a whole engine row (0..27)
  "enemies": [{ "type": "walker", "col": 5, "row": 9, "delayTicks": 0 }],  // REPLACES the extracted list
  "removeEnemies": [{ "col": 3, "row": 5 }],      // drops the enemies standing at those cells
  "addEnemies": [{ "type": "walker", "col": 7, "row": 9, "delayTicks": 0 }],
  "theme": 4, "flags": { "waterBubbles": true }   // replaces the inherited values
}
```

Applied in the order tiles, enemies, removeEnemies, addEnemies, then sorted. The draft may still hold `validateLevel` problems (enemy in a
solid tile, outside the grid); `gen-arcade` prints them as warnings and the review batches fix them with overrides.

### Rounds that differ from the screenshot

These rounds go beyond "copy layout and starts only": the engine cannot do what the original sprite could (pass 1-tile
gaps, climb a narrow channel on bubbles, start a 14 px body on a tile boundary), so the data was changed on purpose. Each
change is in `tools/arcade-import/overrides/NNN.json` with its physics reason (commit 2dab084 and the review batches).

- Spawn walls trimmed (rows 24-25 only): rounds 16, 26, 28, 44, 65, 89, 92. The engine spawns at a fixed 14 px body centre
  (col 3 / col 28); the arcade's Bub stands 4 px further in, so wall cells beside the spawn overlapped the body and a player
  who stepped away could never walk back.
- Exit cells opened: rounds 15, 35, 54. The original drops through 1-tile gaps; the 14 px body always overlaps both
  neighbours, so the area above was a one-way trap. The fewest cells that give a 2-tile way down were removed.
- Ledge ladders ADDED (not in the original): rounds 72 and 97. The spawn channel is sealed and the original climbs it on
  bubbles; in the engine a bubble in a narrow channel pops as the player rises. One-tile ledges 5 rows apart make a ladder.
- Monsters shifted one column (the other half of the sprite's 16 px span, so the body no longer starts inside a wall):
  rounds 11, 14, 19, 33, 35, 37, 39, 65, 78, 81, 82, 83, 90, 94, 97, 98, 99.
- Rounds 35 and 92: blocks the visual review had first added behind sprites were removed again for playability (round 35:
  (7,12) and (24,12), which trapped players on the side ledges; round 92: (4,24), beside the spawn).

### Arcade playability gate

The arcade layouts were drawn for the original game's physics, and the engine is not changed for them, so the arcade set is
gated by the same lint and sim smoke as the classic set, plus an explicit allowlist:

- `check-levels -- --strict --arcade` always exits 1: allowlisted issues still count. It is not the gate; the allowlist and
  arcade-lint tests below are.
- `shared/test/arcade-lint-*.test.ts` (about twelve rounds per file, support in `shared/test/support/arcadeLint.ts`) lint
  every arcade round as `check-levels --arcade` does. Every issue must match an entry of
  `shared/test/support/arcade-allowlist.ts` (round, code, severity, the case of the code where it covers several, the
  exact col/row the lint reports, and a one-line reason), and every entry must still match an issue: a stale entry fails
  the test too. `arcade-lint-100.test.ts` also checks the structural ramp rules, the allowlist's shape and pins the OPEN set.
- `shared/test/arcade-smoke-*.test.ts` run the classic smoke harness (`describeSmoke(from, to, ARCADE_LEVELS, ...)`) on the
  arcade rounds: idle players and players walking right and firing, 900 ticks each, no exception, every number finite,
  enemies leave the spawning state, no ground-bound enemy ends inside a solid tile.
- Data fixes go through `tools/arcade-import/overrides/NNN.json` (the `note` says why, with the physics reason), then
  `npm run gen-arcade` and the batch hash in `shared/test/support/arcade-batches.ts`, in the same commit.
- Allowlist reasons in use: mid-air monster starts (the original draws them in the air; they fall at round start and the
  reason names where they first stand in the sim), spots the real sim reaches by bubble-jumping or with the full jump (the
  lint models neither), spawn ledges that are one-way entrances into one closed play area, one-way upward towers built from
  full one-way floors (the same in the original), the flood fill behind `enemy-space` not passing one-way platforms, and
  entries whose reason starts with `OPEN (owner decision):`: real one-way traps in the engine that the original avoids by
  dropping through 1-tile gaps, spots nobody was found to reach, and monsters whose start cell cannot hold the 14 px body.
  The owner ruled that they stay allowlisted as known gaps (engine unchanged). `ARCADE_OPEN_UNLINTED` in the same file lists
  the OPEN gaps the lint does not report (monsters in 2-tile cups); `arcade-lint-100.test.ts` pins both OPEN sets (keys and
  count), so adding or removing one is a deliberate edit.

Open playability items, as pinned at the time of writing (the pins in `shared/test/support/arcadeLint.ts` are authoritative):

- 54 allowlist entries marked `OPEN (owner decision):` across 16 rounds: 19, 35, 61, 65, 66, 72, 73, 78, 82, 83, 86, 92, 94, 97, 98, 99.
- 3 OPEN monsters the lint does not report, in 2-tile cups or shafts: rounds 16, 54 and 65.

These are real one-way traps or spots the engine cannot reach, kept visible for a layout decision. They are not fixed here.
