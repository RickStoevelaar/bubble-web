import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { GAME_LEVELS, validateLevel } from "@bubble/shared";
import { describe, expect, it } from "vitest";
import { buildArcade, buildArcadeReport, serializeArcade } from "../arcade-import/build";
import { roundFile } from "../arcade-import/fetch";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "arcade-import");
const cache = join(root, "cache");
const committed = join(root, "..", "..", "shared", "src", "levels", "arcade-levels.json");
const have = existsSync(join(cache, roundFile(1))) && existsSync(join(cache, roundFile(99)));
if (!have) console.warn("arcade-import-build: SKIPPED, GIF cache missing (run `npm run arcade-import -w tools` to fetch it)");

const emptyDir = mkdtempSync(join(tmpdir(), "arcade-ov-empty-"));
const overridesDir = join(root, "overrides");
const ovDir = (files: Record<string, unknown>): string => {
  const d = mkdtempSync(join(tmpdir(), "arcade-ov-"));
  for (const [n, v] of Object.entries(files)) writeFileSync(join(d, n), JSON.stringify(v));
  return d;
};

describe.skipIf(!have)("arcade build", () => {
  const base = buildArcade(cache, emptyDir, GAME_LEVELS);

  it("builds 100 levels, rounds 1..100", () => {
    expect(base.map((l) => l.round)).toEqual(Array.from({ length: 100 }, (_, i) => i + 1));
  });

  it("every level passes validateLevel, or is reported as a warning (draft)", () => {
    const { levels, warnings } = buildArcadeReport(cache, emptyDir, GAME_LEVELS);
    const expected = levels.flatMap((l) => validateLevel(l).map((p) => `round ${l.round}: ${p}`));
    expect(warnings).toEqual(expected);
  });

  it("round 100 deep-equals the classic boss arena and does not alias it", () => {
    expect(base[99]).toEqual(GAME_LEVELS[99]);
    expect(base[99]).not.toBe(GAME_LEVELS[99]);
  });

  it("enemies are plain spawns sorted by (row, col, type); drift empty on 1..99", () => {
    for (const l of base.slice(0, 99)) {
      expect(l.drift).toEqual([]);
      for (const e of l.enemies) expect(Object.keys(e)).toEqual(["type", "col", "row", "delayTicks"]);
      const keys = l.enemies.map((e) => [e.row, e.col, e.type] as const);
      expect(keys).toEqual([...keys].sort((a, b) => a[0] - b[0] || a[1] - b[1] || (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0)));
    }
  });

  it("is deterministic", () => {
    expect(serializeArcade(buildArcade(cache, emptyDir, GAME_LEVELS))).toBe(serializeArcade(base));
  });

  it("committed arcade-levels.json is byte-identical to a fresh build", () => {
    const fresh = serializeArcade(buildArcade(cache, overridesDir, GAME_LEVELS));
    expect(readFileSync(committed, "utf8").split("\r\n").join("\n")).toBe(fresh);
  });

  describe("overrides", () => {
    const wall = "#".repeat(32);
    const r1 = base[0]!;
    it("replaces tile rows, enemies, removes, adds, theme and flags", () => {
      const d = ovDir({
        "001.json": { note: "rows", tiles: [{ row: 5, text: wall }], theme: 7, flags: { fireBubbles: true } },
        "002.json": { note: "replace", enemies: [{ type: "flyer", col: 9, row: 9, delayTicks: 0 }] },
        "003.json": {
          note: "rm+add",
          removeEnemies: [{ col: base[2]!.enemies[0]!.col, row: base[2]!.enemies[0]!.row }],
          addEnemies: [{ type: "walker", col: 1, row: 1, delayTicks: 0 }],
        },
      });
      const got = buildArcade(cache, d, GAME_LEVELS);
      expect(got[0]!.tiles[5]).toBe(wall);
      expect(got[0]!.tiles[4]).toBe(r1.tiles[4]);
      expect(got[0]!.theme).toBe(7);
      expect(got[0]!.flags).toEqual({ fireBubbles: true });
      expect(got[0]!.enemies).toEqual(r1.enemies);
      expect(got[1]!.enemies).toEqual([{ type: "flyer", col: 9, row: 9, delayTicks: 0 }]);
      expect(got[2]!.enemies.length).toBe(base[2]!.enemies.length);
      expect(got[2]!.enemies[0]).toEqual({ type: "walker", col: 1, row: 1, delayTicks: 0 });
    });

    it.each([
      ["missing note", { tiles: [] }, /001\.json.*note/],
      ["empty note", { note: " " }, /001\.json.*note/],
      ["unknown key", { note: "x", bogus: 1 }, /001\.json.*bogus/],
      ["bad row index", { note: "x", tiles: [{ row: 28, text: "#".repeat(32) }] }, /001\.json.*row/],
      ["bad length", { note: "x", tiles: [{ row: 3, text: "###" }] }, /001\.json.*text/],
      ["bad chars", { note: "x", tiles: [{ row: 3, text: "x".repeat(32) }] }, /001\.json.*text/],
      ["bad enemy", { note: "x", addEnemies: [{ type: "dragon", col: 1, row: 1, delayTicks: 0 }] }, /001\.json.*addEnemies/],
    ])("rejects %s", (_n, body, re) => {
      expect(() => buildArcade(cache, ovDir({ "001.json": body }), GAME_LEVELS)).toThrow(re);
    });
  });
});

describe("arcade build without cache", () => {
  it("throws a clear error naming the missing file", () => {
    const d = mkdtempSync(join(tmpdir(), "arcade-nocache-"));
    mkdirSync(d, { recursive: true });
    expect(() => buildArcade(d, emptyDir, GAME_LEVELS)).toThrow(/cache missing/);
  });
});
