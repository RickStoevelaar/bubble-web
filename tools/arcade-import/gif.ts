import { GifReader } from "omggif";

export interface Image {
  width: number;
  height: number;
  rgba: Uint8Array;
}

/** Decodes the first frame of a GIF to RGBA. */
export function decodeGif(buf: Uint8Array): Image {
  const reader = new GifReader(buf as Buffer);
  const width = reader.width;
  const height = reader.height;
  const rgba = new Uint8Array(width * height * 4);
  reader.decodeAndBlitFrameRGBA(0, rgba as unknown as Uint8ClampedArray);
  return { width, height, rgba };
}
