import type { DriftCell, LevelData } from "@bubble/shared";

export interface InheritedMeta {
  theme: number;
  /** Omitted (key absent) when the classic level has no flags. */
  flags?: LevelData["flags"];
  drift: DriftCell[];
}

/**
 * Everything an arcade round takes from the classic round of the same number
 * (1-based: classic[round - 1]): theme and flags, as deep copies. Drift is
 * always empty. Round 100 would also work here (it returns the boss arena's
 * theme/flags), but Task 5 does NOT call this for round 100: the arcade set
 * reuses BOSS_ARENA unchanged, including any drift it has.
 */
export function inheritFromClassic(round: number, classic: LevelData[]): InheritedMeta {
  const src = Number.isInteger(round) ? classic[round - 1] : undefined;
  if (!src) throw new Error(`inheritFromClassic: round ${round} is outside 1..${classic.length}`);
  const out: InheritedMeta = { theme: src.theme, drift: [] };
  if (src.flags) out.flags = { ...src.flags };
  return out;
}
