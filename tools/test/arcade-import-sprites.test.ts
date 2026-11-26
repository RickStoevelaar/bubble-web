import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { roundFile } from "../arcade-import/fetch";
import { decodeGif } from "../arcade-import/gif";
import { calibrate, extractTiles } from "../arcade-import/grid";
import { extractEnemies, SPECIES_TYPE, type ExtractedEnemy } from "../arcade-import/sprites";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "arcade-import");
const cache = join(root, "cache");
const have = existsSync(join(cache, roundFile(1))) && existsSync(join(cache, roundFile(99))) && existsSync(join(cache, "guide.js"));
if (!have) console.warn("arcade-import-sprites: SKIPPED, GIF cache missing (run `npm run arcade-import -w tools` to fetch it)");

const load = (round: number) => {
  const img = decodeGif(readFileSync(join(cache, roundFile(round))));
  const cal = calibrate(img);
  const tiles = extractTiles(img, cal);
  return { tiles, ...extractEnemies(img, cal, tiles) };
};
const cells = (es: ExtractedEnemy[]) => es.map((e) => `${e.type}@${e.col},${e.row}`).sort();
/** Engine cap on enemies per round. */
const MAX_ENEMIES = 12;
const AIR = new Set(["bouncer", "flyer"]);

describe.skipIf(!have)("arcade-import enemy extraction", () => {
  it("round 1 has 3 walkers stacked in column 15, the lowest standing on the first platform", () => {
    const { enemies } = load(1);
    expect(enemies.map((e) => e.type)).toEqual(["walker", "walker", "walker"]);
    expect(enemies.every((e) => e.col === 15 && e.delayTicks === 0)).toBe(true);
    // engine row 10 = the row above the platform on engine row 11 (read off the GIF: lowest Zen-Chan's feet touch it)
    expect(enemies.at(-1)).toMatchObject({ col: 15, row: 10, floating: false });
    expect(enemies[0]).toMatchObject({ row: 5, floating: true });
  });

  it("round 7 has 4 Mighta (thrower) at the hand-read cells, mirror symmetric", () => {
    const { enemies } = load(7);
    // hand-read from the GIF (pixel bottoms 61 and 121 over platforms at engine rows 6 and 11; centres on tile boundaries 3|4, 5|6, 26|27, 28|29)
    expect(cells(enemies)).toEqual(["thrower@26,10", "thrower@28,5", "thrower@3,5", "thrower@5,10"].sort());
    expect(enemies.every((e) => !e.floating && e.confidence >= 0.8)).toBe(true);
  });

  it("hand-verified rounds (reviewer read them off the screenshots)", () => {
    const r4 = load(4).enemies;
    expect(r4).toHaveLength(6);
    expect(r4.every((e) => e.type === "walker")).toBe(true);
    const r20 = load(20).enemies;
    expect(r20.filter((e) => e.type === "thrower")).toHaveLength(2);
    expect(cells(r20.filter((e) => e.type === "flyer"))).toEqual(["flyer@15,12", "flyer@22,9", "flyer@9,9"]);
    expect(r20).toHaveLength(5);
    expect(cells(load(22).enemies)).toEqual(["flyer@13,13", "flyer@18,13", "flyer@23,13", "flyer@8,13"]);
    const r50 = load(50).enemies;
    expect(r50).toHaveLength(7);
    expect(r50.every((e) => e.type === "thrower")).toBe(true);
    for (const c of ["thrower@13,4", "thrower@18,4", "thrower@13,6", "thrower@18,6"]) expect(cells(r50)).toContain(c);
    expect(cells(load(1).enemies)).toEqual(["walker@15,10", "walker@15,5", "walker@15,8"]);
    expect(cells(load(86).enemies)).toHaveLength(1);
    expect(cells(load(87).enemies)).toHaveLength(1);
  });

  it("species map to the plan's engine types", () => {
    expect(SPECIES_TYPE).toEqual({
      "zen-chan": "walker", mighta: "thrower", hidegons: "breather", banebou: "bouncer",
      pulpul: "flyer", monsta: "chaser", drunk: "thrower", invader: "thrower",
    });
  });

  it("every round: 1..MAX enemies, none inside a solid tile, ground monsters stand or are flagged floating, deterministic", () => {
    const guideSrc = readFileSync(join(cache, "guide.js"), "utf8");
    const guide = runInNewContext(`${guideSrc};LevelData`, { window: {}, document: {} }) as { Round: string; Strategy: string }[];
    const mapped: [string, string][] = [
      ["Zen-Chan", "walker"], ["Mighta", "thrower"], ["Hidegons", "breather"], ["Banebou", "bouncer"],
      ["Pulpul", "flyer"], ["Monsta", "chaser"], ["Drunk", "thrower"], ["Invader", "thrower"],
    ];
    const lines: string[] = ["round  count  types                                   minConf  low-confidence / floating / guide mismatches"];
    const unmatchedGuide: string[] = [];
    const rejectedLines: string[] = [];
    for (let round = 1; round <= 99; round++) {
      const { tiles, enemies, rejected } = load(round);
      for (const r of rejected) rejectedLines.push(`round ${round} rejected at (${r.col},${r.row}): ${r.reason}`);
      const again = load(round).enemies;
      expect(again, `round ${round} deterministic`).toEqual(enemies);
      expect(enemies.length, `round ${round} count`).toBeGreaterThanOrEqual(1);
      expect(enemies.length, `round ${round} count`).toBeLessThanOrEqual(MAX_ENEMIES);
      for (const e of enemies) {
        expect(tiles[e.row]![e.col], `round ${round} ${e.type}@${e.col},${e.row} inside a solid tile`).toBe(".");
        expect(e.delayTicks).toBe(0);
        if (!AIR.has(e.type) && !e.floating) {
          expect([1, 2, 3].some((k) => tiles[e.row + k]?.[e.col] === "#"), `round ${round} ${e.type}@${e.col},${e.row} has no floor within 3 rows`).toBe(true);
        }
      }
      const text = (guide.find((g) => Number(g.Round) === round)?.Strategy ?? "").replace(/<[^>]+>/g, " ");
      const missing = mapped.filter(([name, type]) => new RegExp(name, "i").test(text) && !enemies.some((e) => e.type === type)).map(([n]) => n);
      if (missing.length > 0) unmatchedGuide.push(`${round}:${missing.join("/")}`);
      const counts = new Map<string, number>();
      for (const e of enemies) counts.set(e.type, (counts.get(e.type) ?? 0) + 1);
      const low = enemies.filter((e) => e.confidence < 0.8 || e.floating);
      const detail = low.map((e) => `${e.type}@${e.col},${e.row} c=${e.confidence}${e.floating ? " FLOAT" : ""} [${e.notes.join("; ")}]`);
      if (missing.length > 0) detail.push(`guide text names ${missing.join("/")} but no such type was extracted`);
      lines.push(
        `${String(round).padStart(5)}  ${String(enemies.length).padStart(5)}  ${[...counts].map(([t, n]) => `${t}x${n}`).join(",").padEnd(38)}  ${Math.min(...enemies.map((e) => e.confidence)).toFixed(2)}     ${detail.join(" | ")}`,
      );
    }
    mkdirSync(join(root, "out"), { recursive: true });
    const out = [...lines, "", "REJECTED BLOBS (not emitted as enemies; review)", ...rejectedLines, "", `GUIDE MISMATCHES: ${unmatchedGuide.join(" ") || "none"}`, ""].join("\n");
    writeFileSync(join(root, "out", "enemies-report.txt"), out);
    // The guide's prose is only a weak cross-check (it also names monsters it merely mentions): report, allow a few misses.
    expect(unmatchedGuide.length, `guide mismatches: ${unmatchedGuide.join(" ")}`).toBeLessThanOrEqual(12);
  });
});
