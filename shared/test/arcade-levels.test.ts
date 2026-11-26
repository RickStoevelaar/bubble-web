import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ARCADE_LEVELS, BOSS_ARENA, GAME_LEVELS, isLevelSetId, levelSet, validateLevel } from "../src/index";

const rows = (name: string): string[] =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8").split(/\r?\n/).filter((l) => l.length > 0);

const PLACEABLE = ["walker", "chaser", "thrower", "breather", "bouncer", "flyer"];

describe("ARCADE_LEVELS", () => {
  it("has 100 levels, round numbers 1..100 in order", () => {
    expect(ARCADE_LEVELS.map((l) => l.round)).toEqual(Array.from({ length: 100 }, (_, i) => i + 1));
  });
  it("validateLevel is clean for all", () => {
    for (const lv of ARCADE_LEVELS) expect(validateLevel(lv), `round ${lv.round}`).toEqual([]);
  });
  it("round 1 and 7 match the hand-written expected rows", () => {
    expect(ARCADE_LEVELS[0]!.tiles).toEqual(rows("arcade-round-001.txt"));
    expect(ARCADE_LEVELS[6]!.tiles).toEqual(rows("arcade-round-007.txt"));
  });
  it("round 7 is mirror symmetric with exactly 4 throwers", () => {
    const lv = ARCADE_LEVELS[6]!;
    for (const r of lv.tiles) expect(r).toBe([...r].reverse().join(""));
    expect(lv.enemies.filter((e) => e.type === "thrower").length).toBe(4);
  });
  it("round 100 is the classic boss arena", () => {
    expect(ARCADE_LEVELS[99]).toEqual(BOSS_ARENA);
    expect(ARCADE_LEVELS[99]).toEqual(GAME_LEVELS[99]);
  });
  it("shares no object identity with GAME_LEVELS", () => {
    const classic = new Set<object>();
    for (const lv of GAME_LEVELS) {
      classic.add(lv);
      classic.add(lv.tiles);
      classic.add(lv.enemies);
      classic.add(lv.drift);
      for (const e of lv.enemies) classic.add(e);
    }
    for (const lv of ARCADE_LEVELS) {
      expect(classic.has(lv)).toBe(false);
      expect(classic.has(lv.tiles)).toBe(false);
      expect(classic.has(lv.enemies)).toBe(false);
      expect(classic.has(lv.drift)).toBe(false);
      for (const e of lv.enemies) expect(classic.has(e)).toBe(false);
    }
  });
  it("has 1..12 enemies per level", () => {
    for (const lv of ARCADE_LEVELS) {
      expect(lv.enemies.length, `round ${lv.round}`).toBeGreaterThanOrEqual(1);
      expect(lv.enemies.length, `round ${lv.round}`).toBeLessThanOrEqual(12);
    }
  });
  it("no two enemies share a (col,row) cell", () => {
    for (const lv of ARCADE_LEVELS) {
      const seen = new Set<string>();
      for (const e of lv.enemies) {
        const k = `${e.col},${e.row}`;
        expect(seen.has(k), `round ${lv.round} dup ${k}`).toBe(false);
        seen.add(k);
      }
    }
  });
  it("theme, flags and drift match classic for rounds 1..99; delayTicks 0", () => {
    for (let i = 0; i < 99; i++) {
      const a = ARCADE_LEVELS[i]!;
      const c = GAME_LEVELS[i]!;
      expect(a.theme, `round ${a.round}`).toBe(c.theme);
      expect(a.flags, `round ${a.round}`).toEqual(c.flags);
      expect(a.drift, `round ${a.round}`).toEqual([]);
      for (const e of a.enemies) expect(e.delayTicks).toBe(0);
    }
  });
  it("uses only the six placeable enemy types (rounds 1..99)", () => {
    for (const lv of ARCADE_LEVELS.slice(0, 99)) for (const e of lv.enemies) expect(PLACEABLE).toContain(e.type);
  });
});

describe("levelSet", () => {
  it("selects sets", () => {
    expect(levelSet(undefined)).toBe(GAME_LEVELS);
    expect(levelSet("classic")).toBe(GAME_LEVELS);
    expect(levelSet("arcade")).toBe(ARCADE_LEVELS);
    expect(levelSet("bogus" as never)).toBe(GAME_LEVELS);
  });
  it("isLevelSetId", () => {
    expect(isLevelSetId("classic")).toBe(true);
    expect(isLevelSetId("arcade")).toBe(true);
    expect(isLevelSetId("x")).toBe(false);
    expect(isLevelSetId(undefined)).toBe(false);
  });
});
