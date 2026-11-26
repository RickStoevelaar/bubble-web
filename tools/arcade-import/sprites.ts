import type { EnemyType } from "@bubble/shared";
import type { Image } from "./gif";
import { learnSignature, type Calibration } from "./grid";

/**
 * Spawn convention (read from shared/src/sim/sim.ts loadRound and tools/gen-levels/place.ts): an EnemySpawn {col,row}
 * puts the body CENTRE x at col*8+4 and the FEET (bottom edge) at (row+1)*8, i.e. the enemy stands in tile row `row` on a
 * solid tile at row+1 (place.ts: standing tile = platform row - 1). Picture tile row p is engine row p+1.
 */

export interface PixelBlob {
  /** Pixel bbox, inclusive. */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  pixels: number[];
}

export interface ExtractedEnemy {
  type: EnemyType;
  col: number;
  row: number;
  delayTicks: 0;
  confidence: number;
  /** True when no solid tile lies within 3 rows below the snapped position (drawn in mid air: drops in or flies). */
  floating: boolean;
  /** Why confidence is below 1 (empty when sure). */
  notes: string[];
}

const brightness = (img: Image, i: number): number => img.rgba[i]! + img.rgba[i + 1]! + img.rgba[i + 2]!;

const colourKey = (img: Image, i: number): number => (img.rgba[i]! << 16) | (img.rgba[i + 1]! << 8) | img.rgba[i + 2]!;

/**
 * Colours of the round's blocks (learned from the ceiling, see grid.ts) plus the colours of the drop shadows (learned from
 * empty cells right of / below a solid one). Used to strip tile remnants that peek out around a monster standing in front
 * of a block (the arcade draws a monster over the block it overlaps, so that block cell is not detected as solid).
 */
function tileColours(img: Image, cal: Calibration, solid: (c: number, r: number) => boolean): Set<number> {
  const out = learnSignature(img, cal);
  const counts = new Map<number, number>();
  let total = 0;
  const P = cal.pitch;
  for (let r = 0; r < cal.rows; r++) {
    for (let c = 2; c < cal.cols - 2; c++) {
      if (solid(c, r)) continue;
      const fromAbove = solid(c, r - 1);
      const fromLeft = solid(c - 1, r);
      if (!fromAbove && !fromLeft) continue;
      for (let oy = 0; oy < P; oy++) {
        for (let ox = 0; ox < P; ox++) {
          if (!((fromAbove && oy <= 6) || (fromLeft && ox <= 6))) continue;
          const i = ((cal.y0 + r * P + oy) * img.width + cal.x0 + c * P + ox) * 4;
          if (brightness(img, i) < 24) continue;
          const k = colourKey(img, i);
          counts.set(k, (counts.get(k) ?? 0) + 1);
          total++;
        }
      }
    }
  }
  for (const [k, n] of counts) if (total > 0 && n / total >= 0.03) out.add(k);
  return out;
}

/**
 * A Banebou's spring is drawn as stripes with black gaps, so its parts are separate 8-connected blobs. Joins blobs that
 * overlap horizontally and are at most this many px apart vertically (and pieces of at least MIN_PART pixels).
 */
const MERGE_GAP = 3;
const MIN_PART = 20;
function mergeStacked(blobs: PixelBlob[]): PixelBlob[] {
  const list = blobs.slice();
  let changed = true;
  while (changed) {
    changed = false;
    outer: for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i]!;
        const b = list[j]!;
        if (Math.min(a.pixels.length, b.pixels.length) < MIN_PART) continue;
        const overlapX = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) + 1;
        const gapY = Math.max(a.y0, b.y0) - Math.min(a.y1, b.y1) - 1;
        if (overlapX >= Math.min(a.x1 - a.x0, b.x1 - b.x0) / 2 && overlapX > 4 && gapY >= 0 && gapY <= MERGE_GAP) {
          list[i] = { x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), y0: Math.min(a.y0, b.y0), y1: Math.max(a.y1, b.y1), pixels: a.pixels.concat(b.pixels) };
          list.splice(j, 1);
          changed = true;
          break outer;
        }
      }
    }
  }
  return list;
}

/** Connected (8-neighbour) non-background pixels outside solid tiles and their drop shadows. */
export function findBlobs(img: Image, cal: Calibration, tiles: string[], strip: boolean = false): PixelBlob[] {
  const P = cal.pitch;
  const solid = (c: number, r: number): boolean => c < 0 || c >= cal.cols || r < 0 || r >= cal.rows ? false : tiles[r + cal.rowOffset]![c] === "#";
  const W = img.width;
  const tileCol = strip ? tileColours(img, cal, solid) : null;
  const mask = new Uint8Array(W * img.height);
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      if (brightness(img, i) < 24) continue;
      const c = Math.floor((x - cal.x0) / P);
      const r = Math.floor((y - cal.y0) / P);
      if (c < 0 || r < 0 || c >= cal.cols || r >= cal.rows) continue;
      if (solid(c, r)) continue;
      const ox = x - cal.x0 - c * P;
      const oy = y - cal.y0 - r * P;
      const inShadow = (ox <= 6 && solid(c - 1, r)) || (oy <= 6 && solid(c, r - 1)) || (ox <= 6 && oy <= 6 && solid(c - 1, r - 1));
      if (inShadow) continue;
      if (tileCol !== null && tileCol.has(colourKey(img, i))) continue;
      mask[y * W + x] = 1;
    }
  }
  const seen = new Uint8Array(W * img.height);
  const blobs: PixelBlob[] = [];
  for (let sy = 0; sy < img.height; sy++) {
    for (let sx = 0; sx < W; sx++) {
      if (!mask[sy * W + sx] || seen[sy * W + sx]) continue;
      const stack = [sy * W + sx];
      seen[sy * W + sx] = 1;
      const b: PixelBlob = { x0: sx, y0: sy, x1: sx, y1: sy, pixels: [] };
      while (stack.length > 0) {
        const k = stack.pop()!;
        const x = k % W;
        const y = (k - x) / W;
        b.pixels.push(k);
        b.x0 = Math.min(b.x0, x);
        b.x1 = Math.max(b.x1, x);
        b.y0 = Math.min(b.y0, y);
        b.y1 = Math.max(b.y1, y);
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= W || ny >= img.height) continue;
            const nk = ny * W + nx;
            if (mask[nk] && !seen[nk]) {
              seen[nk] = 1;
              stack.push(nk);
            }
          }
        }
      }
      blobs.push(b);
    }
  }
  return mergeStacked(blobs);
}

/* ------------------------------------------------------------------ classification */

type Species = "zen-chan" | "mighta" | "hidegons" | "banebou" | "pulpul" | "monsta" | "drunk" | "invader";
/** Plan decision 2: arcade monster -> engine type. */
export const SPECIES_TYPE: Record<Species, EnemyType> = {
  "zen-chan": "walker",
  mighta: "thrower",
  hidegons: "breather",
  banebou: "bouncer",
  pulpul: "flyer",
  monsta: "chaser",
  drunk: "thrower",
  invader: "thrower",
};
export type Classification = { species: Species; type: EnemyType; confidence: number };

const CLASSES = ["white", "green", "red", "yellow", "orange", "pink", "purple", "blue", "grey"] as const;
export type ColourClass = (typeof CLASSES)[number] | "other";
/** Coarse colour classes (numeric classifier constants; the sprites are palette-swapped per round, so only hues are used). */
function colourClass(r: number, g: number, b: number): ColourClass {
  if (r > 200 && g > 200 && b > 200) return "white";
  if (g > 130 && r < 170 && b < 120) return "green";
  if (r > 200 && g < 110 && b < 150) return "red";
  if (r > 200 && g > 200 && b < 120) return "yellow";
  if (r > 200 && g >= 110 && g <= 210 && b < 110) return "orange";
  if (r > 200 && g >= 140 && b >= 140) return "pink";
  if (r >= 100 && r <= 200 && g < 100 && b >= 170) return "purple";
  if (b >= 170 && r < 110) return "blue";
  if (b >= 130 && Math.abs(r - g) < 60 && r >= 60) return "grey";
  return "other";
}

/** Percentage of a blob's pixels per colour class. */
export function colourShares(img: Image, b: PixelBlob): Record<ColourClass, number> {
  const out: Record<string, number> = {};
  for (const c of [...CLASSES, "other"]) out[c] = 0;
  for (const k of b.pixels) {
    const i = k * 4;
    out[colourClass(img.rgba[i]!, img.rgba[i + 1]!, img.rgba[i + 2]!)]! += 1;
  }
  for (const c of Object.keys(out)) out[c] = (100 * out[c]!) / b.pixels.length;
  return out as Record<ColourClass, number>;
}

/** 0..1: how far `v` is past `lo` (0 at lo, 1 at lo + span). */
const ramp = (v: number, lo: number, span: number): number => Math.min(1, Math.max(0, (v - lo) / span));

/**
 * Species from colour shares. Each rule scores 0..1 from how far its distinguishing share is past its threshold; the best
 * score wins and the confidence is that score discounted by the runner-up (two plausible species = ambiguous).
 *  white body -> Mighta; purple -> Monsta; green -> Drunk (green hooded); orange -> Banebou; pink -> Pulpul;
 *  lavender-grey body: blue eyes -> Zen-Chan, yellow feet + white hands without blue -> Hidegons, neither -> Invader.
 */
export function classifyShares(s: Record<ColourClass, number>): Classification | null {
  const grey = ramp(s.grey, 30, 15);
  const scores: [Species, number][] = [
    ["mighta", ramp(s.white, 40, 15)],
    ["monsta", ramp(s.purple, 40, 20)],
    ["drunk", ramp(s.green, 20, 15)],
    ["banebou", ramp(s.orange, 25, 12)],
    ["pulpul", ramp(s.pink, 30, 12)],
    ["zen-chan", Math.min(grey, ramp(s.blue, 4, 4))],
    ["hidegons", Math.min(grey, ramp(s.yellow, 2, 3), ramp(s.white, 3, 3), 1 - ramp(s.blue, 2, 2))],
    ["invader", Math.min(grey, 1 - ramp(s.blue, 2, 2), 1 - ramp(s.yellow, 1.5, 1.5), 1 - ramp(s.white, 3, 3))],
  ];
  scores.sort((a, b) => b[1] - a[1]);
  const [best, second] = [scores[0]!, scores[1]!];
  if (best[1] <= 0) return null;
  return { species: best[0], type: SPECIES_TYPE[best[0]], confidence: best[1] * (1 - 0.7 * second[1]) };
}

/* ------------------------------------------------------------------ blob clean-up */

const MIN_PIXELS = 240;
/** A full monster has 360..445 pixels, one clipped by a shadow region 270..330. */
const FULL_PIXELS = 440;
const MAX_SPRITE = 27;
/** Width of a monster in the screenshots (16 arcade px). */
const SPRITE_PX = 24;
/** Pieces up to this size are accepted after clustering (k-means pieces are not exact rectangles). */
const MAX_PIECE = 31;

/** Cuts a blob into k equal slices along one axis. */
function sliceBlob(img: Image, b: PixelBlob, k: number, axis: "x" | "y"): PixelBlob[] {
  const W = img.width;
  const lo = axis === "x" ? b.x0 : b.y0;
  const span = (axis === "x" ? b.x1 - b.x0 : b.y1 - b.y0) + 1;
  const groups: number[][] = Array.from({ length: k }, () => []);
  for (const p of b.pixels) {
    const v = axis === "x" ? p % W : Math.floor(p / W);
    groups[Math.min(k - 1, Math.floor(((v - lo) * k) / span))]!.push(p);
  }
  return groups.filter((g) => g.length > 0).map((px) => {
    const xs = px.map((p) => p % W);
    const ys = px.map((p) => Math.floor(p / W));
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), pixels: px };
  });
}

/** k-means on pixel coordinates, seeded by farthest points: separates sprites that touch. */
function splitBlob(img: Image, b: PixelBlob, k: number): PixelBlob[] {
  const W = img.width;
  const pts = b.pixels.map((p) => [p % W, Math.floor(p / W)] as const);
  const centres: [number, number][] = [[pts[0]![0], pts[0]![1]]];
  while (centres.length < k) {
    let far = pts[0]!;
    let best = -1;
    for (const p of pts) {
      const d = Math.min(...centres.map((c) => (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2));
      if (d > best) {
        best = d;
        far = p;
      }
    }
    centres.push([far[0], far[1]]);
  }
  const groups: number[][] = centres.map(() => []);
  for (let it = 0; it < 12; it++) {
    for (const g of groups) g.length = 0;
    pts.forEach((p, idx) => {
      let bi = 0;
      let bd = Infinity;
      centres.forEach((c, ci) => {
        const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2;
        if (d < bd) {
          bd = d;
          bi = ci;
        }
      });
      groups[bi]!.push(idx);
    });
    groups.forEach((g, ci) => {
      if (g.length === 0) return;
      centres[ci] = [g.reduce((a, i) => a + pts[i]![0], 0) / g.length, g.reduce((a, i) => a + pts[i]![1], 0) / g.length];
    });
  }
  return groups
    .filter((g) => g.length > 0)
    .map((g) => {
      const xs = g.map((i) => pts[i]![0]);
      const ys = g.map((i) => pts[i]![1]);
      return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), pixels: g.map((i) => b.pixels[i]!) };
    });
}

/* ------------------------------------------------------------------ extraction */

const PITCH_TOLERANCE = 0.3;

/**
 * Column rule. A 16 px arcade sprite spans two tiles, so its centre normally falls on a tile boundary (n). The engine
 * body is centred in a tile (col*8+4), so one of the two tiles has to be picked: the one nearer the middle of the field
 * (n on the left half, n-1 on the right half; the centre line n = 16 gives 15). That choice is mirror symmetric
 * (c <-> 31-c), so a symmetric screenshot yields a symmetric level. Off-boundary centres use floor.
 */
function pickCols(t: number): { primary: number; alt: number } {
  const n = Math.round(t);
  if (Math.abs(t - n) <= PITCH_TOLERANCE) {
    const inward = n <= 15 ? n : n - 1;
    return { primary: inward, alt: inward === n ? n - 1 : n };
  }
  const f = Math.floor(t);
  return { primary: f, alt: t - f < 0.5 ? f - 1 : f + 1 };
}

const AIRBORNE: ReadonlySet<EnemyType> = new Set<EnemyType>(["bouncer", "flyer"]);

/**
 * True when the round's tile/shadow colours are (almost) absent from its well-formed isolated monsters, so stripping those
 * colours from the blobs cannot eat into a sprite (grey tiles with grey monsters, rounds 63, 89, 95 ..., are not stripped).
 */
function safeToStrip(img: Image, cal: Calibration, tiles: string[]): boolean {
  const clean = findBlobs(img, cal, tiles).filter((b) => b.pixels.length >= 330 && b.pixels.length <= 450 && b.x1 - b.x0 < 27 && b.y1 - b.y0 < 27 && b.y0 > cal.y0 + cal.pitch);
  if (clean.length === 0) return false;
  const solid = (c: number, r: number): boolean => c < 0 || c >= cal.cols || r < 0 || r >= cal.rows ? false : tiles[r + cal.rowOffset]![c] === "#";
  const colours = tileColours(img, cal, solid);
  const shares = clean.map((b) => b.pixels.filter((k) => colours.has(colourKey(img, k * 4))).length / b.pixels.length).sort((a, c) => a - c);
  return shares[Math.floor(shares.length / 2)]! < 0.05;
}

/**
 * Blobs, with the oversized ones (merged with tile remnants or with a neighbouring monster: wider/taller than a sprite or
 * with more pixels than one) re-cut from a version of the image where the tile and shadow colours are stripped, when that
 * is safe for the round (see safeToStrip). Well-formed blobs are never touched.
 */
function withoutRemnants(img: Image, cal: Calibration, tiles: string[]): PixelBlob[] {
  const plain = findBlobs(img, cal, tiles);
  const oversized = (b: PixelBlob): boolean => b.x1 - b.x0 + 1 > MAX_SPRITE || b.y1 - b.y0 + 1 > MAX_SPRITE || b.pixels.length > FULL_PIXELS;
  if (!plain.some(oversized) || !safeToStrip(img, cal, tiles)) return plain;
  const stripped = findBlobs(img, cal, tiles, true);
  const owner = new Map<number, PixelBlob>();
  const out: PixelBlob[] = [];
  for (const b of plain) {
    if (!oversized(b)) {
      out.push(b);
      continue;
    }
    for (const k of b.pixels) owner.set(k, b);
  }
  for (const s of stripped) {
    if (s.pixels.length >= MIN_PIXELS / 2 && owner.has(s.pixels[0]!)) out.push(s);
  }
  return out;
}

/**
 * Result of extractEnemies. `enemies` are EnemySpawn-compatible ({type,col,row,delayTicks}) plus confidence/floating/notes.
 * `rejected` are blobs that were NOT turned into enemies (colours match no monster: items, bubbles, tile fragments,
 * or no free cell), reported so a reviewer can look at them; `col,row` is where the blob's feet centre falls.
 */
export interface ExtractResult {
  enemies: ExtractedEnemy[];
  rejected: { col: number; row: number; reason: string }[];
}

/**
 * Finds the monsters of a screenshot: blobs outside tiles and their shadows, minus Bub (green, in his spawn cell at the
 * bottom-left) and minus anything touching the top or bottom wall rows (bubbles over a wall gap). Position follows the
 * engine convention documented at the top of this file.
 */
export function extractEnemies(img: Image, cal: Calibration, tiles: string[]): ExtractResult {
  const P = cal.pitch;
  const solidEng = (c: number, r: number): boolean => c < 0 || c >= cal.cols || (r >= 0 && r < tiles.length && tiles[r]![c] === "#");
  const inWallRows = (b: PixelBlob): boolean => b.y0 >= cal.y0 + P && b.y1 < cal.y0 + (cal.rows - 1) * P;
  const raw = withoutRemnants(img, cal, tiles).filter((b) => b.pixels.length >= MIN_PIXELS && inWallRows(b));
  const sprites: { b: PixelBlob; split: boolean }[] = [];
  for (const b of raw) {
    const w = b.x1 - b.x0 + 1;
    const h = b.y1 - b.y0 + 1;
    // Sprites are at most ~25 px square: split by clustering until no piece is larger (touching or overlapping monsters).
    let k = Math.max(1, Math.ceil(b.pixels.length / FULL_PIXELS));
    if (w <= MAX_SPRITE && h <= MAX_SPRITE) k = 1;
    let parts: PixelBlob[];
    if (h <= MAX_SPRITE && w > MAX_SPRITE) {
      // A single row of abutting monsters (a sprite is 24 px wide): cut it into equal slices.
      parts = sliceBlob(img, b, Math.max(2, Math.round(w / SPRITE_PX)), "x");
      k = parts.length;
    } else parts = k > 1 ? splitBlob(img, b, k) : [b];
    while (parts.length === k && k < Math.ceil(b.pixels.length / 250) && parts.some((p) => p.x1 - p.x0 + 1 > MAX_PIECE || p.y1 - p.y0 + 1 > MAX_PIECE)) {
      k++;
      parts = splitBlob(img, b, k);
    }
    for (const part of parts) sprites.push({ b: part, split: parts.length > 1 });
  }
  // Species seen with confidence in this round: a monster whose left part is hidden (no eyes) falls back to the species when the round has just one.
  const votes = new Map<Species, number>();
  for (const { b } of sprites) {
    const c = classifyShares(colourShares(img, b));
    if (c !== null && c.confidence >= 0.8) votes.set(c.species, (votes.get(c.species) ?? 0) + 1);
  }
  const majority = votes.size === 1 ? [...votes.keys()][0]! : null;
  const out: ExtractedEnemy[] = [];
  const rejected: ExtractResult["rejected"] = [];
  const centreCell = (b: PixelBlob): { col: number; row: number } => ({
    col: Math.floor(((b.x0 + b.x1 + 1) / 2 - cal.x0) / P),
    row: Math.round((b.y1 + 1 - cal.y0) / P),
  });
  for (const { b, split } of sprites) {
    const notes: string[] = [];
    const shares = colourShares(img, b);
    // Bub: green sprite standing in the bottom-left spawn cell (picture cols 2..6, bottom on picture row rows-2).
    const bubBottom = cal.y0 + (cal.rows - 1) * P - 1;
    if (shares.green >= 10 && b.x1 < cal.x0 + 7 * P && b.y1 >= bubBottom - 2 && b.y1 <= bubBottom + 1) continue;
    let w = b.x1 - b.x0 + 1;
    let x0 = b.x0;
    // A sprite touching a platform on its left lost its left ~6 px to the shadow region: restore the 24 px width.
    const cell = Math.floor((b.x0 - cal.x0) / P);
    const feetRow = Math.floor((b.y1 - cal.y0) / P) + cal.rowOffset;
    const clippedLeft = w < 22 && b.x0 - cal.x0 - cell * P <= 7 && solidEng(cell - 1, feetRow);
    if (clippedLeft) {
      x0 = b.x1 - 23;
      w = 24;
    }
    let cls = classifyShares(shares);
    if (cls !== null && cls.confidence < 0.6 && clippedLeft && majority !== null) {
      notes.push(`partly hidden sprite: type taken from the only species this round has ${majority}`);
      cls = { species: majority, type: SPECIES_TYPE[majority], confidence: 0.5 };
    }
    // A colourless sliver cut off a cluster of touching sprites is tile remnant, not a monster.
    if (cls === null && split && w < 20) continue;
    if (cls === null) {
      rejected.push({ ...centreCell(b), reason: `colours match no monster ${JSON.stringify(Object.fromEntries(Object.entries(shares).map(([k, v]) => [k, Math.round(v)])))}` });
      continue;
    }
    let confidence = cls.confidence;
    const type: EnemyType = cls.type;
    if (cls.confidence < 0.6) notes.push(`${cls.species} with ambiguous colours (${cls.confidence.toFixed(2)})`);
    if (split) {
      confidence = Math.min(confidence, 0.7);
      notes.push("touching sprites split by clustering");
    }
    if (w < 22 && !clippedLeft) {
      confidence = Math.min(confidence, 0.6);
      notes.push(`narrow blob (${w} px), partly hidden`);
    }
    const t = (x0 + (w - 1) / 2 + 0.5 - cal.x0) / P;
    const { primary, alt } = pickCols(t);
    const clampCol = (c: number): number => Math.min(Math.max(c, 2), cal.cols - 3);
    let row = Math.round((b.y1 + 1 - cal.y0) / P);
    row = Math.min(Math.max(row, 1), tiles.length - 2);
    let col = clampCol(primary);
    if (!AIRBORNE.has(type)) {
      // Standing: solid directly below, or the half-tile partner column, or one row off (pixel noise).
      const options: [number, number][] = [[col, row], [clampCol(alt), row], [col, row - 1], [col, row + 1]];
      const hit = options.find(([c, r]) => solidEng(c, r + 1));
      if (hit !== undefined) {
        if (hit[0] !== col) {
          notes.push(`column moved ${col} -> ${hit[0]} to stand on the platform`);
          confidence = Math.min(confidence, 0.85);
        }
        if (hit[1] !== row) {
          notes.push(`row moved ${row} -> ${hit[1]} (feet not on a tile boundary)`);
          confidence = Math.min(confidence, 0.8);
        }
        col = hit[0];
        row = hit[1];
      }
    } else if (solidEng(col, row)) {
      notes.push("air spawn overlaps a solid tile");
      confidence = Math.min(confidence, 0.4);
    }
    if (solidEng(col, row)) {
      // The cell is a tile (a block hidden under the sprite was missed, or the feet row is off): move up / to the partner column.
      const free = ([[col, row - 1], [col, row - 2], [clampCol(alt), row], [clampCol(alt), row - 1]] as [number, number][]).find(([c, r]) => !solidEng(c, r));
      if (free !== undefined) {
        notes.push(`inside a solid tile at (${col}, ${row}), moved to (${free[0]}, ${free[1]})`);
        [col, row] = free;
        confidence = Math.min(confidence, 0.3);
      } else {
        rejected.push({ col, row, reason: "inside a solid tile and no free neighbouring cell" });
        continue;
      }
    }
    const floating = ![1, 2, 3].some((k) => solidEng(col, row + k));
    if (floating) {
      notes.push(AIRBORNE.has(type) ? "airborne spawn (no floor within 3 rows)" : "ground monster drawn in mid air, more than 3 rows above any floor: drops in");
    }
    out.push({ type, col, row, delayTicks: 0, confidence: Math.round(confidence * 100) / 100, floating, notes });
  }
  return { enemies: out.sort((a, b) => a.row - b.row || a.col - b.col), rejected };
}
