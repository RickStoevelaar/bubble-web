import { describe, expect, it } from "vitest";
import { ARCADE_LEVELS, lintLevel, lintRamp } from "../../src";
import type { LintIssue } from "../../src";
import { ARCADE_ALLOWLIST, ARCADE_OPEN_UNLINTED, type ArcadeAllow } from "./arcade-allowlist";
import { LINT_TIMEOUT } from "./levelLint";
import { memoised } from "./memo";

/**
 * Which case of its code an issue is, for the codes whose messages cover more than one (read from the lint's message
 * text): `spawn` (mid-air warning vs. inside a solid tile / outside the field errors), `enemy-space` (no standing position
 * below a ground-bound enemy vs. a flier in unconnected open space) and `spawn-headroom` (body overlaps a tile vs. no
 * floor / outside the grid). Undefined for every other code.
 */
export function issueKind(i: LintIssue): string | undefined {
  switch (i.code) {
    case "spawn":
      return i.message.includes("inside a solid tile") ? "inside-solid" : i.message.includes("outside the playfield") ? "outside" : i.message.includes("no solid tile within 3 rows") ? "mid-air" : "other";
    case "enemy-space":
      return i.message.includes("open space") ? "open-space" : i.message.includes("no standing position") ? "no-standing" : "other";
    case "spawn-headroom":
      return i.message.includes("has no headroom") ? "overlap" : "other";
    default:
      return undefined;
  }
}

/** An allowlist entry matches an issue of its round by code, severity, case (`issueKind`) and the exact col/row the lint reports. */
export const allows = (a: ArcadeAllow, i: LintIssue): boolean =>
  a.code === i.code && a.severity === i.severity && a.kind === issueKind(i) && a.col === i.col && a.row === i.row;

/** The reason prefix of every accepted known gap (owner ruling: kept allowlisted, engine unchanged). */
export const OPEN_PREFIX = "OPEN (owner decision): ";

const show = (i: LintIssue): string => `${i.severity} ${i.code}${issueKind(i) ? `/${issueKind(i)}` : ""} (${i.col ?? "-"},${i.row ?? "-"}) ${i.message}`;

/**
 * The arcade counterpart of `describeLevelLint`: one test per round `from..to`. The lint runs exactly as
 * `check-levels --arcade` runs it (`overlapSpawns`: the reach analysis also starts from a spawn the original draws
 * over a tile). Every issue must be matched by an entry of `ARCADE_ALLOWLIST` for that round, and every entry must
 * still match an issue (a stale entry fails too, so the allowlist shrinks with the data). Files of about twelve rounds
 * (arcade-lint-001-012.test.ts, ...) let vitest run them in parallel workers.
 */
export function describeArcadeLint(from: number, to: number): void {
  describe(`arcade lintLevel, rounds ${from}-${to}: clean apart from the allowlist`, () => {
    for (let r = from; r <= to; r++) {
      it(`round ${r}`, { timeout: LINT_TIMEOUT }, () => {
        const level = ARCADE_LEVELS[r - 1]!;
        const kind = level.enemies.some((e) => e.type === "boss") ? "boss" : "normal";
        const issues = memoised(level, "arcade-lint", () => lintLevel(level, { kind, overlapSpawns: true }));
        const allowed = ARCADE_ALLOWLIST.filter((a) => a.round === r);
        expect(issues.filter((i) => !allowed.some((a) => allows(a, i))).map(show), "issues not on the allowlist").toEqual([]);
        expect(allowed.filter((a) => !issues.some((i) => allows(a, i))), "stale allowlist entries").toEqual([]);
      });
    }
  });
}

/** Whole-set checks: the structural ramp rules (the classic enemy ramp does not apply) and the allowlist's own shape. */
export function describeArcadeSet(): void {
  describe("arcade set", () => {
    it("lintRamp without the classic enemy ramp is clean", () => {
      expect(lintRamp(ARCADE_LEVELS, { enemyRamp: false })).toEqual([]);
    });
    it("every allowlist entry names a round, a code, its location and a reason, once", () => {
      const keys = new Set<string>();
      for (const a of ARCADE_ALLOWLIST) {
        expect(a.round, JSON.stringify(a)).toBeGreaterThanOrEqual(1);
        expect(a.round, JSON.stringify(a)).toBeLessThanOrEqual(100);
        expect(a.code.length, JSON.stringify(a)).toBeGreaterThan(0);
        expect(a.reason.trim().length, JSON.stringify(a)).toBeGreaterThan(10);
        expect(a.kind === undefined, `kind is set exactly for spawn / enemy-space / spawn-headroom: ${JSON.stringify(a)}`).toBe(!["spawn", "enemy-space", "spawn-headroom"].includes(a.code));
        const k = `${a.round}|${a.code}|${a.severity}|${a.kind}|${a.col}|${a.row}`;
        expect(keys.has(k), `duplicate ${k}`).toBe(false);
        keys.add(k);
      }
    });
    it("an entry matches only its own severity and case of the code", () => {
      const entry: ArcadeAllow = { round: 1, code: "spawn", severity: "warn", kind: "mid-air", col: 15, row: 5, reason: "test entry" };
      const midAir: LintIssue = { severity: "warn", code: "spawn", message: "enemy #1 (walker) at (15, 5) is a ground-bound enemy with no solid tile within 3 rows below it", col: 15, row: 5 };
      const inside: LintIssue = { severity: "error", code: "spawn", message: "enemy #1 (walker) at (15, 5) is inside a solid tile", col: 15, row: 5 };
      expect(allows(entry, midAir)).toBe(true);
      expect(allows(entry, inside)).toBe(false);
      const ground: ArcadeAllow = { round: 1, code: "enemy-space", severity: "warn", kind: "no-standing", col: 9, row: 9, reason: "test entry" };
      const flier: LintIssue = { severity: "warn", code: "enemy-space", message: "enemy #3 (flyer) at (9, 9) sits in open space no player spawn connects to", col: 9, row: 9 };
      expect(allows(ground, flier)).toBe(false);
    });
    it("the OPEN set is pinned (owner ruling: known gaps stay allowlisted; changing the set is a deliberate edit here)", () => {
      const open = ARCADE_ALLOWLIST.filter((a) => a.reason.startsWith(OPEN_PREFIX)).map((a) => `${a.round}|${a.code}|${a.col}|${a.row}`);
      expect(open).toEqual(PINNED_OPEN);
      expect(ARCADE_OPEN_UNLINTED.map((u) => `${u.round}|${u.type}|${u.col}|${u.row}`)).toEqual(PINNED_OPEN_UNLINTED);
      for (const u of ARCADE_OPEN_UNLINTED) expect(u.reason.startsWith(OPEN_PREFIX), JSON.stringify(u)).toBe(true);
    });
    it("every unlinted OPEN gap names a monster that is really there", () => {
      for (const u of ARCADE_OPEN_UNLINTED) {
        expect(ARCADE_LEVELS[u.round - 1]!.enemies.some((e) => e.type === u.type && e.col === u.col && e.row === u.row), JSON.stringify(u)).toBe(true);
      }
    });
  });
}

/** Keys (round|code|col|row) of the allowlist entries marked OPEN, in file order. */
const PINNED_OPEN: string[] = [
  "19|reach-trap|2|21",
  "19|spawn-disconnected|28|25",
  "19|spawn-disconnected|3|25",
  "35|reach-trap|12|8",
  "61|reach-trap|12|5",
  "61|spawn-disconnected|28|25",
  "61|spawn-disconnected|3|25",
  "65|spawn|15|21",
  "65|reach-trap|12|3",
  "65|spawn-disconnected|28|25",
  "65|spawn-disconnected|3|25",
  "65|enemy-space|15|21",
  "66|enemy-space|15|20",
  "66|enemy-space|17|20",
  "72|reach-trap|2|21",
  "72|spawn-disconnected|28|25",
  "72|spawn-disconnected|3|25",
  "73|enemy-space|24|23",
  "78|reach-trap|9|3",
  "78|spawn-disconnected|28|25",
  "78|spawn-disconnected|3|25",
  "78|reach-unreachable|15|5",
  "78|reach-unreachable|12|7",
  "78|reach-unreachable|18|7",
  "78|reach-unreachable|9|12",
  "78|reach-unreachable|20|12",
  "78|reach-unreachable|15|19",
  "78|reach-unreachable|6|24",
  "78|reach-unreachable|20|24",
  "78|enemy-space|15|4",
  "78|enemy-space|13|5",
  "78|enemy-space|18|5",
  "78|enemy-space|12|6",
  "78|enemy-space|18|6",
  "78|enemy-space|11|11",
  "78|enemy-space|20|11",
  "82|enemy-space|22|16",
  "83|enemy-space|15|10",
  "86|reach-trap|13|7",
  "92|reach-trap|4|21",
  "92|spawn-disconnected|28|25",
  "92|spawn-disconnected|3|25",
  "94|enemy-space|15|20",
  "94|enemy-space|8|23",
  "94|enemy-space|11|23",
  "94|enemy-space|15|23",
  "94|enemy-space|19|23",
  "94|enemy-space|22|23",
  "97|enemy-space|12|11",
  "97|enemy-space|11|18",
  "98|reach-trap|8|21",
  "99|reach-trap|6|23",
  "99|spawn-disconnected|28|25",
  "99|spawn-disconnected|3|25",
];

/** Keys (round|type|col|row) of the OPEN gaps the lint does not report (enemy placement in 2-tile cups). */
const PINNED_OPEN_UNLINTED: string[] = [
  "16|chaser|18|7",
  "54|thrower|15|15",
  "65|breather|15|23",
];
