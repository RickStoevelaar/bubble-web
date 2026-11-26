import { GAME_LEVELS } from "@bubble/shared";
import type { LevelData } from "@bubble/shared";
import { describe, expect, it } from "vitest";
import { inheritFromClassic } from "../arcade-import/meta";

describe("inheritFromClassic", () => {
  it("round 5 inherits theme and flags of classic round 5", () => {
    const r = inheritFromClassic(5, GAME_LEVELS);
    expect(r.theme).toBe(GAME_LEVELS[4]!.theme);
    expect(r.flags).toEqual(GAME_LEVELS[4]!.flags);
  });

  it("drift is always empty", () => {
    for (let n = 1; n <= GAME_LEVELS.length; n++) expect(inheritFromClassic(n, GAME_LEVELS).drift).toEqual([]);
  });

  it("result does not alias the classic level object", () => {
    const classic: LevelData[] = [
      { round: 1, theme: 3, tiles: [], enemies: [], drift: [{ col: 1, row: 1, dx: 1, dy: 0 }], flags: { waterBubbles: true } },
    ];
    const r = inheritFromClassic(1, classic);
    expect(r.flags).toEqual({ waterBubbles: true });
    expect(r.flags).not.toBe(classic[0]!.flags);
    expect(r.drift).not.toBe(classic[0]!.drift);
    r.flags!.fireBubbles = true;
    expect(classic[0]!.flags).toEqual({ waterBubbles: true });
  });

  it("flags absent stays undefined", () => {
    const classic: LevelData[] = [{ round: 1, theme: 0, tiles: [], enemies: [], drift: [] }];
    const r = inheritFromClassic(1, classic);
    expect(r.flags).toBeUndefined();
    expect("flags" in r).toBe(false);
  });

  it("throws for rounds outside 1..classic.length", () => {
    expect(() => inheritFromClassic(0, GAME_LEVELS)).toThrow(/round 0/);
    expect(() => inheritFromClassic(GAME_LEVELS.length + 1, GAME_LEVELS)).toThrow(/round/);
    expect(() => inheritFromClassic(1.5, GAME_LEVELS)).toThrow(/round/);
  });
});
