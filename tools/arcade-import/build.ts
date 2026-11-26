/**
 * Arcade level builder: cache (screenshots) + overrides -> 100 LevelData.
 *
 * OVERRIDES. `overrides/NNN.json` (NNN = round, zero padded, rounds 1-99) patches the extracted draft of that round.
 * Files are validated strictly (unknown key, missing/empty note, bad row, bad row text, bad enemy -> throws, naming the
 * file). Shape:
 *   {
 *     "note": "why this override exists",            // mandatory, non-empty
 *     "tiles":   [{ "row": 11, "text": "#....#" }],  // replace whole engine rows (0..27) with a 32-char '#'/'.' string
 *     "enemies": [{ type, col, row, delayTicks }],   // REPLACES the extracted enemy list entirely
 *     "addEnemies": [{ type, col, row, delayTicks }],
 *     "removeEnemies": [{ "col": 3, "row": 5 }],     // removes every enemy standing at that cell
 *     "theme": 4, "flags": { "waterBubbles": true }  // replaces the inherited theme / flags
 *   }
 * Order of application: tiles, enemies, removeEnemies, addEnemies, then enemies are sorted by (row, col, type).
 * Round 100 is the classic boss arena, unchanged; it takes no override.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { GRID_H, GRID_W, validateLevel } from "@bubble/shared";
import type { EnemySpawn, EnemyType, LevelData } from "@bubble/shared";
import { serializeLevels } from "../gen-levels/generate";
import { decodeGif } from "./gif";
import { roundFile } from "./fetch";
import { calibrate, extractTiles } from "./grid";
import { inheritFromClassic } from "./meta";
import { extractEnemies } from "./sprites";

export interface ArcadeReport {
  levels: LevelData[];
  /** validateLevel problems of the built levels, as "round N: problem". Not fatal in the draft. */
  warnings: string[];
}

interface Override {
  note: string;
  tiles?: { row: number; text: string }[];
  enemies?: EnemySpawn[];
  addEnemies?: EnemySpawn[];
  removeEnemies?: { col: number; row: number }[];
  theme?: number;
  flags?: LevelData["flags"];
}

const KEYS = ["note", "tiles", "enemies", "addEnemies", "removeEnemies", "theme", "flags"];
const TYPES: EnemyType[] = ["walker", "chaser", "thrower", "breather", "bouncer", "flyer", "boss", "hurry"];
const FLAGS = ["waterBubbles", "fireBubbles", "lightningBubbles"];

const isInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function parseOverride(file: string, raw: unknown): Override {
  const bad = (m: string): never => {
    throw new Error(`${file}: ${m}`);
  };
  if (!isObj(raw)) return bad("must be a JSON object");
  for (const k of Object.keys(raw)) if (!KEYS.includes(k)) bad(`unknown key "${k}"`);
  if (typeof raw.note !== "string" || raw.note.trim() === "") bad(`"note" is mandatory (why the override exists)`);
  const list = (k: string, each: (v: unknown, i: number) => void): void => {
    const v = raw[k];
    if (v === undefined) return;
    if (!Array.isArray(v)) bad(`"${k}" must be an array`);
    (v as unknown[]).forEach(each);
  };
  const cell = (k: string, v: unknown, i: number): Record<string, unknown> => {
    if (!isObj(v) || !isInt(v.col) || !isInt(v.row)) return bad(`${k}[${i}] needs integer col and row`);
    return v;
  };
  list("tiles", (v, i) => {
    if (!isObj(v) || Object.keys(v).some((k) => k !== "row" && k !== "text")) bad(`tiles[${i}] must be {row, text}`);
    const t = v as Record<string, unknown>;
    if (!isInt(t.row) || t.row < 0 || t.row >= GRID_H) bad(`tiles[${i}].row must be an integer 0..${GRID_H - 1}`);
    if (typeof t.text !== "string" || t.text.length !== GRID_W || !/^[#.]*$/.test(t.text)) {
      bad(`tiles[${i}].text must be ${GRID_W} characters of '#' and '.'`);
    }
  });
  for (const k of ["enemies", "addEnemies"]) {
    list(k, (v, i) => {
      const e = cell(k, v, i);
      if (!TYPES.includes(e.type as EnemyType) || !isInt(e.delayTicks) || Object.keys(e).length !== 4) {
        bad(`${k}[${i}] must be exactly {type, col, row, delayTicks}`);
      }
    });
  }
  list("removeEnemies", (v, i) => {
    if (Object.keys(cell("removeEnemies", v, i)).length !== 2) bad(`removeEnemies[${i}] must be exactly {col, row}`);
  });
  if (raw.theme !== undefined && !isInt(raw.theme)) bad(`"theme" must be an integer`);
  if (raw.flags !== undefined) {
    if (!isObj(raw.flags) || Object.entries(raw.flags).some(([k, v]) => !FLAGS.includes(k) || typeof v !== "boolean")) {
      bad(`"flags" must hold only ${FLAGS.join(", ")} booleans`);
    }
  }
  return raw as unknown as Override;
}

const spawn = (e: EnemySpawn): EnemySpawn => ({ type: e.type, col: e.col, row: e.row, delayTicks: e.delayTicks });
const byPos = (a: EnemySpawn, b: EnemySpawn): number => a.row - b.row || a.col - b.col || (a.type < b.type ? -1 : a.type > b.type ? 1 : 0);

function applyOverride(level: LevelData, o: Override): void {
  for (const t of o.tiles ?? []) level.tiles[t.row] = t.text;
  if (o.enemies) level.enemies = o.enemies.map(spawn);
  const rm = o.removeEnemies ?? [];
  level.enemies = level.enemies.filter((e) => !rm.some((r) => r.col === e.col && r.row === e.row));
  for (const e of o.addEnemies ?? []) level.enemies.push(spawn(e));
  if (o.theme !== undefined) level.theme = o.theme;
  if (o.flags !== undefined) {
    if (Object.keys(o.flags).length > 0) level.flags = { ...o.flags };
    else delete level.flags;
  }
}

/** Builds the 100 arcade levels plus the validateLevel warnings. Needs the screenshot cache. */
export function buildArcadeReport(cacheDir: string, overridesDir: string, classic: LevelData[]): ArcadeReport {
  const levels: LevelData[] = [];
  for (let round = 1; round <= 99; round++) {
    const gif = join(cacheDir, roundFile(round));
    if (!existsSync(gif)) throw new Error(`arcade cache missing ${gif}: run "npm run arcade-import -w tools" (fetch) first`);
    const img = decodeGif(readFileSync(gif));
    const cal = calibrate(img);
    const tiles = extractTiles(img, cal);
    const meta = inheritFromClassic(round, classic);
    const level: LevelData = {
      round,
      theme: meta.theme,
      tiles,
      enemies: extractEnemies(img, cal, tiles).enemies.map(spawn),
      drift: meta.drift,
    };
    if (meta.flags) level.flags = meta.flags;
    const ovFile = join(overridesDir, `${String(round).padStart(3, "0")}.json`);
    if (existsSync(ovFile)) {
      let raw: unknown;
      try {
        raw = JSON.parse(readFileSync(ovFile, "utf8"));
      } catch (err) {
        throw new Error(`${ovFile}: invalid JSON (${(err as Error).message})`);
      }
      applyOverride(level, parseOverride(ovFile, raw));
    }
    level.enemies.sort(byPos);
    levels.push(level);
  }
  if (classic.length < 100) throw new Error("buildArcade: classic set has no round 100");
  levels.push(structuredClone(classic[99]!));
  const warnings = levels.flatMap((l) => validateLevel(l).map((p) => `round ${l.round}: ${p}`));
  return { levels, warnings };
}

export function buildArcade(cacheDir: string, overridesDir: string, classic: LevelData[]): LevelData[] {
  return buildArcadeReport(cacheDir, overridesDir, classic).levels;
}

/** Same text format as levels.json (gen-levels' serializer). */
export const serializeArcade = serializeLevels;
