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
 * row 1 and the floor on engine row 26; engine rows 0 and 27 are not in the picture and stay open ('.'), which is what the
 * engine's vertical wrap expects above the top and below the bottom.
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
