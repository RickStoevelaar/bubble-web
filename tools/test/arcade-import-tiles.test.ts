import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { validateLevel } from "@bubble/shared";
import { describe, expect, it } from "vitest";
import { decodeGif } from "../arcade-import/gif";
import { roundFile } from "../arcade-import/fetch";
import { calibrate, extractTiles } from "../arcade-import/grid";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "arcade-import");
const cache = join(root, "cache");
const have = existsSync(join(cache, roundFile(1))) && existsSync(join(cache, roundFile(99)));
if (!have) console.warn("arcade-import-tiles: SKIPPED, GIF cache missing (run `npm run arcade-import -w tools` to fetch it)");
const tilesOf = (round: number) => {
  const img = decodeGif(readFileSync(join(cache, roundFile(round))));
  return extractTiles(img, calibrate(img));
};
const expected = (round: number) =>
  readFileSync(join(root, "expected", `round-${String(round).padStart(3, "0")}.txt`), "utf8").trimEnd().split("\n");
/** Rounds whose arena really has no platform (checked against the screenshot). */
const NO_PLATFORMS = new Set([77]);
const mirror = (row: string) => [...row].reverse().join("");

describe.skipIf(!have)("arcade-import tile extraction", () => {
  it("round 1 and round 7 tiles equal the hand-checked expected rows", () => {
    expect(tilesOf(1)).toEqual(expected(1));
    expect(tilesOf(7)).toEqual(expected(7));
  });

  it("round 7 is left/right mirror symmetric", () => {
    for (const row of tilesOf(7)) expect(row).toBe(mirror(row));
  });

  it("every round extracts a sane 28x32 grid (and writes a debug dump to out/)", () => {
    mkdirSync(join(root, "out"), { recursive: true });
    for (let round = 1; round <= 99; round++) {
      const tiles = tilesOf(round);
      writeFileSync(join(root, "out", `tiles-${String(round).padStart(3, "0")}.txt`), tiles.join("\n") + "\n");
      expect(validateLevel({ round, theme: 0, tiles, enemies: [], drift: [] }), `round ${round}`).toEqual([]);
      expect(tiles, `round ${round}`).toHaveLength(28);
      for (const row of tiles) expect(row, `round ${round}`).toMatch(/^[#.]{32}$/);
      for (const col of [2, 29]) expect(tiles.every((r) => r[col] === "#"), `round ${round} col ${col}`).toBe(false);
      for (const r of tiles) expect(r.slice(0, 2) + r.slice(30)).toBe("####");
      const platformRows = tiles.slice(2, 26).filter((r) => r.slice(2, 30).includes("#"));
      if (NO_PLATFORMS.has(round)) expect(platformRows, `round ${round}`).toHaveLength(0);
      else expect(platformRows.length, `round ${round} platforms`).toBeGreaterThan(0);
      expect(tiles[0], `round ${round}`).toBe(tiles[1]);
      expect(tiles[27], `round ${round}`).toBe(tiles[26]);
    }
  });
});
