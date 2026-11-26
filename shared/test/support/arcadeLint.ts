import { describe, expect, it } from "vitest";
import { ARCADE_LEVELS, lintLevel, lintRamp } from "../../src";
import type { LintIssue } from "../../src";
import { ARCADE_ALLOWLIST, type ArcadeAllow } from "./arcade-allowlist";
import { LINT_TIMEOUT } from "./levelLint";
import { memoised } from "./memo";

/** An allowlist entry matches an issue of its round by code and the exact col/row the lint reports. */
export const allows = (a: ArcadeAllow, i: LintIssue): boolean => a.code === i.code && a.col === i.col && a.row === i.row;

const show = (i: LintIssue): string => `${i.severity} ${i.code} (${i.col ?? "-"},${i.row ?? "-"}) ${i.message}`;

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
        const k = `${a.round}|${a.code}|${a.col}|${a.row}`;
        expect(keys.has(k), `duplicate ${k}`).toBe(false);
        keys.add(k);
      }
    });
  });
}
