import type { SpriteSheet } from "./sprites";

type Log = (msg: string, err: unknown) => void;
const consoleLog: Log = (msg, err) => console.error(msg, err);

/**
 * Holds the sprite sheet and can build it again. The sheet (and the renderer's background layer, cached per sheet)
 * is painted ONCE into offscreen canvases; when a phone drops the canvas backing stores (2D context loss after a GPU
 * reset, or the OS purging a backgrounded page's canvases) those come back transparent and every frame would be
 * drawn from empty pixels: a black field that never recovers. Rebuilding gives fresh canvases; the background cache
 * is keyed by the sheet object, so it is repainted too.
 */
export class SheetKeeper {
  private current: SpriteSheet;

  constructor(
    private readonly build: () => SpriteSheet,
    private readonly log: Log = consoleLog,
  ) {
    this.current = build();
  }

  get sheet(): SpriteSheet {
    return this.current;
  }

  /** Builds a fresh sheet; on failure (a context that is still lost) the old one stays and the next trigger retries. */
  rebuild(): void {
    try {
      this.current = this.build();
    } catch (err) {
      this.log("sprite sheet rebuild failed", err);
    }
  }
}

interface Target {
  addEventListener(type: string, h: (e: { persisted?: boolean }) => void): void;
}

/**
 * Calls `recover` at every moment canvas pixels may have been lost: the main canvas' `contextrestored` (Chromium),
 * the page becoming visible again, and a back/forward-cache restore (iOS fires no context events at all).
 */
export function watchCanvasLoss(
  win: Target,
  doc: Target & { readonly hidden: boolean },
  canvas: Target,
  recover: () => void,
  log: Log = consoleLog,
): void {
  const safe = (): void => {
    try {
      recover();
    } catch (err) {
      log("canvas recovery failed", err);
    }
  };
  canvas.addEventListener("contextrestored", safe);
  doc.addEventListener("visibilitychange", () => {
    if (!doc.hidden) safe();
  });
  win.addEventListener("pageshow", (e) => {
    if (e.persisted) safe();
  });
}
