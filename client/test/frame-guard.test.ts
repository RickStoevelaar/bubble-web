import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { FATAL_AFTER_FAILURES, FrameGuard } from "../src/frame-guard";

function guard(limit?: number) {
  const logged: unknown[] = [];
  let fatal = 0;
  const g = new FrameGuard({ onFatal: () => fatal++, log: (_m, err) => logged.push(err), limit });
  return { g, logged, fatal: () => fatal };
}

describe("FrameGuard", () => {
  it("swallows a throwing draw and reports it once, not every frame", () => {
    const { g, logged } = guard();
    for (let i = 0; i < 5; i++) {
      expect(() =>
        g.run(() => {
          throw new Error("unknown sprite frame x#9");
        }),
      ).not.toThrow();
    }
    expect(logged).toHaveLength(1);
    expect((logged[0] as Error).message).toBe("unknown sprite frame x#9");
  });

  it("logs again when the failure changes", () => {
    const { g, logged } = guard();
    g.run(() => {
      throw new Error("a");
    });
    g.run(() => {
      throw new Error("b");
    });
    expect(logged).toHaveLength(2);
  });

  it("raises the fatal overlay once after repeated consecutive failures", () => {
    const { g, fatal } = guard(3);
    const bad = () => {
      throw new Error("x");
    };
    g.run(bad);
    g.run(bad);
    expect(fatal()).toBe(0);
    g.run(bad);
    expect(fatal()).toBe(1);
    for (let i = 0; i < 10; i++) g.run(bad);
    expect(fatal()).toBe(1);
  });

  it("a good frame resets the count: an occasional failure is never fatal", () => {
    const { g, fatal } = guard(3);
    const bad = () => {
      throw new Error("x");
    };
    for (let i = 0; i < 20; i++) {
      g.run(bad);
      g.run(bad);
      g.run(() => undefined);
    }
    expect(fatal()).toBe(0);
  });

  it("a throwing onFatal does not escape either", () => {
    const g = new FrameGuard({ onFatal: () => { throw new Error("dom"); }, log: () => undefined, limit: 1 });
    expect(() => g.run(() => { throw new Error("x"); })).not.toThrow();
  });

  it("defaults to about half a second of failing frames", () => {
    expect(FATAL_AFTER_FAILURES).toBeGreaterThanOrEqual(10);
    expect(FATAL_AFTER_FAILURES).toBeLessThanOrEqual(120);
  });
});

describe("index.html fatal overlay", () => {
  const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "index.html"), "utf8");

  it("has a hidden overlay with a RELOAD button that works without main.js", () => {
    expect(html).toMatch(/<div id="fatal"[^>]*hidden/);
    expect(html).toMatch(/<button id="fatal-reload"[^>]*onclick="location\.reload\(\)"[^>]*>RELOAD<\/button>/);
  });

  it("shows the overlay when main.js fails to load (a 502 during a deploy would otherwise leave a black page)", () => {
    expect(html).toMatch(/<script defer src="main\.js" onerror="document\.getElementById\('fatal'\)\.hidden = false"><\/script>/);
  });
});
