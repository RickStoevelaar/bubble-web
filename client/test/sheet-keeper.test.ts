import { describe, expect, it } from "vitest";
import { render } from "../src/render/renderer";
import type { SpriteSheet } from "../src/render/sprites";
import { SheetKeeper, watchCanvasLoss } from "../src/render/sheet-keeper";
import { goldenState, makeHarness } from "./harness";
import { TEST_LEVEL } from "@bubble/shared";

type H = (e: { persisted?: boolean }) => void;
function target() {
  const handlers: Record<string, H[]> = {};
  return {
    handlers,
    hidden: false,
    addEventListener: (t: string, h: H) => (handlers[t] ??= []).push(h),
    fire(t: string, e: { persisted?: boolean } = {}) {
      for (const h of handlers[t] ?? []) h(e);
    },
  };
}

describe("SheetKeeper", () => {
  it("builds the sheet once up front and again on every rebuild", () => {
    let n = 0;
    const k = new SheetKeeper(() => ({ id: ++n }) as unknown as SpriteSheet);
    const first = k.sheet;
    expect(n).toBe(1);
    k.rebuild();
    expect(n).toBe(2);
    expect(k.sheet).not.toBe(first);
  });

  it("keeps the old sheet when a rebuild throws (the context may still be lost)", () => {
    let fail = false;
    const errors: unknown[] = [];
    const k = new SheetKeeper(() => {
      if (fail) throw new Error("2d canvas context unavailable");
      return {} as SpriteSheet;
    }, (msg, err) => errors.push(err));
    const first = k.sheet;
    fail = true;
    k.rebuild();
    expect(k.sheet).toBe(first);
    expect(errors).toHaveLength(1);
  });

  it("a rebuilt sheet makes the renderer repaint its cached background layer (wiped pixels are not reused)", () => {
    const h1 = makeHarness();
    const h2 = makeHarness();
    let i = 0;
    const k = new SheetKeeper(() => (i++ === 0 ? h1.sheet : h2.sheet));
    render(h1.ctx, k.sheet, goldenState(), [TEST_LEVEL], 0);
    expect(h1.state.layersCreated).toBe(1);
    k.rebuild();
    render(h1.ctx, k.sheet, goldenState(), [TEST_LEVEL], 0);
    expect(h2.state.layersCreated).toBe(1);
    expect(h2.layer.some((e) => e.includes("tile_"))).toBe(true);
  });
});

describe("watchCanvasLoss", () => {
  it("recovers on contextrestored, on becoming visible, and on a bfcache pageshow", () => {
    const win = target();
    const doc = target();
    const canvas = target();
    let n = 0;
    watchCanvasLoss(win, doc, canvas, () => n++);
    canvas.fire("contextrestored");
    expect(n).toBe(1);
    doc.hidden = true;
    doc.fire("visibilitychange");
    expect(n).toBe(1); // going away: nothing to repaint yet
    doc.hidden = false;
    doc.fire("visibilitychange");
    expect(n).toBe(2);
    win.fire("pageshow", { persisted: false });
    expect(n).toBe(2); // a fresh load built everything already
    win.fire("pageshow", { persisted: true });
    expect(n).toBe(3);
  });

  it("a throwing recovery does not escape into the event dispatch", () => {
    const win = target();
    const doc = target();
    const canvas = target();
    watchCanvasLoss(win, doc, canvas, () => {
      throw new Error("boom");
    }, () => undefined);
    expect(() => canvas.fire("contextrestored")).not.toThrow();
  });
});
