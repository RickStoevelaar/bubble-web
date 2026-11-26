import type { Image } from "./gif";

export interface Calibration {
  /** Image x of the left edge of picture column 0 (the left wall). */
  x0: number;
  /** Image y of the top edge of picture row 0 (the top wall). */
  y0: number;
  /** Pixels per tile (the screenshots are ~1.5x the arcade's 8 px tile, i.e. 12). */
  pitch: number;
  cols: 32;
  /** Number of tile rows visible in the picture (26: top wall .. floor). */
  rows: number;
  /** engineRow = pictureRow + rowOffset. */
  rowOffset: number;
}

/**
 * rowOffset rule: the picture shows 26 tile rows (top wall = picture row 0, floor = picture row 25) while the engine
 * grid has 28. The picture is the arcade's 25+1 row playfield with the HUD rows cropped away; compared with
 * shared/src/levels/levels.json round 1 (platforms on engine rows 11, 16, 21; floor on 26-27; row 0 the wrap row) the
 * round 1 platforms sit on picture rows 10, 15, 20, so picture row p is engine row p + 1. The top wall lands on engine
 * row 1 and the floor on engine row 26; engine row 0 repeats the ceiling (picture row 0) and engine row 27 repeats the
 * floor (picture row 25), so ceiling and floor are 2 tiles thick and the wrap gaps are preserved.
 */
export const ROW_OFFSET = 1;

const isBlack = (img: Image, x: number, y: number): boolean => {
  const i = (y * img.width + x) * 4;
  return img.rgba[i]! + img.rgba[i + 1]! + img.rgba[i + 2]! < 24;
};

/** Fraction of non-black pixels in column x (rows 0..height-1) or row y. */
const colFill = (img: Image, x: number): number => {
  let n = 0;
  for (let y = 0; y < img.height; y++) if (!isBlack(img, x, y)) n++;
  return n / img.height;
};
const rowFill = (img: Image, y: number): number => {
  let n = 0;
  for (let x = 0; x < img.width; x++) if (!isBlack(img, x, y)) n++;
  return n / img.width;
};

/**
 * Finds the tile grid from the pixels. The outer walls are drawn on a black background, so the first/last columns and
 * rows holding wall pixels give the extent of the 32 x 26 tile picture. The wall pattern of some rounds (rounds 4, 5, 10,
 * 12, 13, 14, 21 ...) is inset 1-2 px from the tile edge, so the raw extents wobble (span 380..384 px for 32 tiles):
 * the horizontal pitch is therefore snapped to the nearest integer when within 0.25 px of it (it is exactly 12 in every
 * round), and the left margin is taken equal to the top margin (the top wall always starts at y = 1, a 1 px black border
 * on the top and left of every screenshot). rows = round((bottomWallPixel - top) / pitch) = 26.
 */
export function calibrate(img: Image): Calibration {
  const FULL = 0.1;
  let first = 0;
  while (first < img.width && colFill(img, first) < FULL) first++;
  let last = img.width - 1;
  while (last > first && colFill(img, last) < FULL) last--;
  const estimate = (last - first) / 32;
  if (Math.abs(estimate - Math.round(estimate)) > 0.25) {
    throw new Error(`calibrate: horizontal pitch ${estimate} is not within 0.25 px of an integer (wall extent ${first}..${last})`);
  }
  const pitch = Math.round(estimate);
  let top = 0;
  while (top < img.height && rowFill(img, top) < FULL) top++;
  let bottom = img.height - 1;
  while (bottom > top && rowFill(img, bottom) < FULL) bottom--;
  if (Math.abs(first - top) > 2) {
    throw new Error(`calibrate: left edge ${first} and top edge ${top} disagree by more than 2 px; cannot assume x0 = y0`);
  }
  const rows = Math.round((bottom - top) / pitch);
  return { x0: top, y0: top, pitch, cols: 32, rows, rowOffset: ROW_OFFSET };
}

/**
 * True when the cell (picture col,row) is drawn lit (a block, not black or a drop shadow). A block's drop shadow lies in
 * the left ~5 px and top ~6 px of the cell below/right of it, and brick-pattern walls have black gaps, so the cell is
 * sampled on a 3x3 grid in its lower-right part (0.6..0.9 of the pitch) and counts as lit when most samples are not black.
 */
export function isLit(img: Image, cal: Calibration, col: number, row: number): boolean {
  let lit = 0;
  for (const fy of [0.6, 0.75, 0.9]) {
    for (const fx of [0.6, 0.75, 0.9]) {
      const x = Math.round(cal.x0 + (col + fx) * cal.pitch);
      const y = Math.round(cal.y0 + (row + fy) * cal.pitch);
      if (!isBlack(img, x, y)) lit++;
    }
  }
  return lit >= 5;
}

/**
 * Samples a cell's own pixels only: the 6x6 block at offsets 6..11 of the 12 px cell. A block's drop shadow spills
 * 5-6 px right of and below it, i.e. into offsets 0..5 of the neighbouring cell, so this region never holds the
 * shadow of another cell.
 */
const OWN_FROM = 6;
const pixelKey = (img: Image, x: number, y: number): number => {
  const i = (y * img.width + x) * 4;
  return (img.rgba[i]! << 16) | (img.rgba[i + 1]! << 8) | img.rgba[i + 2]!;
};
const ownPixels = (img: Image, cal: Calibration, col: number, row: number): number[] => {
  const keys: number[] = [];
  for (let dy = OWN_FROM; dy < cal.pitch; dy++) {
    for (let dx = OWN_FROM; dx < cal.pitch; dx++) {
      keys.push(pixelKey(img, cal.x0 + col * cal.pitch + dx, cal.y0 + row * cal.pitch + dy));
    }
  }
  return keys;
};

/** Colours covering at least this share of the ceiling's lit pixels belong to the round's block signature. */
const SIGNATURE_SHARE = 0.03;
/** A cell is a block when at least this share of its own pixels carry signature colours. */
const BLOCK_SHARE = 0.5;
/** A cell that is not a block but has at least this share of non-black pixels is a sprite (monster, Bub, lives icon...). */
const SPRITE_SHARE = 0.2;
/**
 * Blocks of one round are drawn from 1-2 common tile images (100-600 cells) plus rare phase variants (a pillar or a pair of
 * platform cells drawn with another pattern phase, 4-12 cells). A sprite that happens to share the block colours (monsters
 * on a grey round, a bubble over the ceiling gap) also yields cells that pass the colour test, but each as a rare pattern.
 * Rare patterns (fewer cells than this) therefore only count as blocks when a 4-neighbour cell has the identical pattern
 * (a block variant is drawn in runs, a sprite's neighbouring cells show different parts of the sprite).
 */
const COMMON_PATTERN_COUNT = 20;
/** The lives icons are drawn over the floor in its leftmost cells; sprite cells there are wall. */
const LIVES_LAST_COL = 7;

/**
 * Learns the round's block colours from the ceiling (picture row 0, cols 2..29): in every round the ceiling is built from the
 * same blocks as the platforms, whereas the side walls can differ (round 8 has a patterned wall and grey platforms).
 */
export function learnSignature(img: Image, cal: Calibration): Set<number> {
  const counts = new Map<number, number>();
  let total = 0;
  for (let col = 2; col < cal.cols - 2; col++) {
    for (const k of ownPixels(img, cal, col, 0)) {
      if (k === 0) continue;
      counts.set(k, (counts.get(k) ?? 0) + 1);
      total++;
    }
  }
  const sig = new Set<number>();
  for (const [k, n] of counts) if (n / total >= SIGNATURE_SHARE) sig.add(k);
  return sig;
}

/**
 * Extracts the engine tile grid (28 rows of 32 chars, '#' solid / '.' empty) from a screenshot. A cell is solid when most
 * of its own (shadow-free) pixels have the block colours learned from the ceiling, so sprites (monsters, Bub, bubbles)
 * and the black background are empty and a block's drop shadow never makes its neighbour solid. The sprite-covered
 * parts that are really wall are forced: columns 0-1 and 30-31 in every row (the round number is printed over the left
 * wall), and sprite cells in the floor row's left part (the lives icons sit on the floor, where blocks are not looked for). Engine row r is picture row
 * r - 1; engine row 0 repeats the ceiling (picture row 0) and engine row 27 the floor (picture row 25).
 */
export function extractTiles(img: Image, cal: Calibration): string[] {
  const sig = learnSignature(img, cal);
  const isLives = (row: number, col: number) => row === cal.rows - 1 && col <= LIVES_LAST_COL;
  const n = cal.pitch - OWN_FROM;
  const area = n * n;
  type Cell = { keys: number[]; coloured: boolean; lit: number; pattern: string };
  const cells: Cell[][] = [];
  const patternCount = new Map<string, number>();
  for (let row = 0; row < cal.rows; row++) {
    const line: Cell[] = [];
    for (let col = 0; col < cal.cols; col++) {
      const keys = ownPixels(img, cal, col, row);
      const coloured = keys.filter((k) => sig.has(k)).length / area >= BLOCK_SHARE;
      const pattern = keys.join(",");
      if (coloured && col >= 2 && col < cal.cols - 2 && !isLives(row, col)) patternCount.set(pattern, (patternCount.get(pattern) ?? 0) + 1);
      line.push({ keys, coloured, lit: keys.filter((k) => k !== 0).length / area, pattern });
    }
    cells.push(line);
  }
  const pic: string[] = [];
  for (let row = 0; row < cal.rows; row++) {
    let line = "";
    for (let col = 0; col < cal.cols; col++) {
      const c = cells[row]![col]!;
      let solid = false;
      if (c.coloured && !isLives(row, col) && col >= 2 && col < cal.cols - 2) {
        solid =
          (patternCount.get(c.pattern) ?? 0) >= COMMON_PATTERN_COUNT ||
          [[-1, 0], [1, 0], [0, -1], [0, 1]].some(([dc, dr]) => {
            const o = cells[row + dr!]?.[col + dc!];
            return o !== undefined && o.coloured && o.pattern === c.pattern;
          });
      }
      if (!solid && isLives(row, col) && c.lit >= SPRITE_SHARE) solid = true;
      if (col < 2 || col >= cal.cols - 2) solid = true;
      line += solid ? "#" : ".";
    }
    pic.push(line);
  }
  return Array.from({ length: cal.rows + 2 }, (_, r) => pic[Math.min(Math.max(r - cal.rowOffset, 0), cal.rows - 1)]!);
}
