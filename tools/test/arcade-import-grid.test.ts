import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { decodeGif } from "../arcade-import/gif";
import { roundFile } from "../arcade-import/fetch";
import { calibrate, isLit } from "../arcade-import/grid";

const cache = join(dirname(fileURLToPath(import.meta.url)), "..", "arcade-import", "cache");
const have = existsSync(join(cache, roundFile(1))) && existsSync(join(cache, roundFile(99)));
if (!have) console.warn("arcade-import-grid: SKIPPED, GIF cache missing (run `npm run arcade-import -w tools` to fetch it)");
const load = (round: number) => decodeGif(readFileSync(join(cache, roundFile(round))));

describe.skipIf(!have)("arcade-import grid calibration", () => {
  it("calibrates round 1 and round 7 to a 12 px pitch with the left/right walls on columns 0-1 and 30-31", () => {
    for (const round of [1, 7]) {
      const img = load(round);
      const cal = calibrate(img);
      expect(cal.cols).toBe(32);
      expect(Math.abs(cal.pitch - 12)).toBeLessThanOrEqual(0.25);
      for (let row = 0; row < cal.rows; row++) {
        for (const col of [0, 1, 30, 31]) expect(isLit(img, cal, col, row)).toBe(true);
      }
      // The columns next to the walls are open playfield in at least one row.
      expect([2, 29].every((col) => Array.from({ length: cal.rows }, (_, r) => isLit(img, cal, col, r)).some((v) => !v))).toBe(true);
    }
    expect(calibrate(load(1))).toEqual(calibrate(load(7)));
  });

  it("gives the identical calibration for every round", () => {
    const ref = calibrate(load(1));
    expect(ref).toEqual({ x0: 1, y0: 1, pitch: 12, cols: 32, rows: 26, rowOffset: 1 });
    for (let round = 1; round <= 99; round++) expect(calibrate(load(round)), `round ${round}`).toEqual(ref);
  });

  it("maps picture rows to engine rows with rowOffset 1 (round 1 platforms sit on engine rows 11, 16, 21)", () => {
    const img = load(1);
    const cal = calibrate(img);
    expect(cal.rows).toBe(26);
    expect(cal.rowOffset).toBe(1);
    const solidRows = [];
    for (let row = 0; row < cal.rows; row++) if (isLit(img, cal, 10, row)) solidRows.push(row + cal.rowOffset);
    expect(solidRows).toEqual([1, 11, 16, 21, 26]);
  });
});
