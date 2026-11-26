import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import arcadeLevels from "../src/levels/arcade-levels.json";
import { ARCADE_BATCHES } from "./support/arcade-batches";

const sha = (levels: unknown[]): string => createHash("sha256").update(JSON.stringify(levels)).digest("hex");

describe("reviewed arcade batches are pinned", () => {
  it("batches are contiguous from round 1 and in range", () => {
    let next = 1;
    for (const b of ARCADE_BATCHES) {
      expect(b.from, b.name).toBe(next);
      expect(b.to, b.name).toBeGreaterThanOrEqual(b.from);
      expect(b.to, b.name).toBeLessThanOrEqual(arcadeLevels.length);
      next = b.to + 1;
    }
  });

  for (const b of ARCADE_BATCHES) {
    it(`${b.name}: arcade-levels.json rounds ${b.from}-${b.to} match the pinned hash`, () => {
      expect(sha(arcadeLevels.slice(b.from - 1, b.to))).toBe(b.sha256);
    });
  }
});
