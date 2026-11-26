import type { LevelData } from "../level";
import arcadeJson from "./arcade-levels.json";
import { GAME_LEVELS } from "./index";

export type LevelSetId = "classic" | "arcade";

/**
 * The 100 arcade rounds, loaded from arcade-levels.json (written by `npm run gen-arcade`; never edit by hand).
 * Round 100 is the classic boss arena.
 */
export const ARCADE_LEVELS: LevelData[] = arcadeJson as unknown as LevelData[];

export function isLevelSetId(x: unknown): x is LevelSetId {
  return x === "classic" || x === "arcade";
}

/** Level set for an id; undefined (and any unknown value at runtime) means classic. */
export function levelSet(id: LevelSetId | undefined): LevelData[] {
  return id === "arcade" ? ARCADE_LEVELS : GAME_LEVELS;
}
