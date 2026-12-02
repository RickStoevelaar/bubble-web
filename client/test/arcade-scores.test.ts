import { describe, expect, it } from "vitest";
import { SUPER_CODE, type LevelSetId } from "@bubble/shared";
import { makeHarness } from "./harness";
import { JoinForm, LEVELS_KEY, type JoinFormEls } from "../src/screens/join-form";
import { drawScores, fetchScores, scoresHeading, scoresUrl, type ScoreRow } from "../src/screens/scores";
import { drawTitle } from "../src/screens/title";

type H = () => void;
function ev() {
  const hs = new Map<string, H[]>();
  return {
    addEventListener: (t: string, h: H) => void (hs.get(t) ?? hs.set(t, []).get(t)!).push(h),
    fire: (t: string) => hs.get(t)?.forEach((h) => h()),
  };
}
function form(saved?: string, onSet?: (s: LevelSetId) => void) {
  const input = () => ({ value: "", focus() {}, blur() {}, ...ev() });
  const levels = { textContent: "", setAttribute() {}, ...ev() };
  const els = {
    root: { hidden: true }, form: ev(), room: input(), pin: input(), name: input(),
    rememberPin: { checked: false, ...ev() }, levels, go: {}, back: ev(), error: { textContent: "" }, hint: { textContent: "", hidden: true },
  } as unknown as JoinFormEls;
  const m = new Map<string, string>(saved ? [[LEVELS_KEY, saved]] : []);
  const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  const f = new JoinForm(els, store, SUPER_CODE, () => {}, () => {}, onSet);
  return { f, levels };
}
const row = (score: number): ScoreRow => ({ names: ["AMY"], score, round: 3, date: "d" });

describe("per-set scores", () => {
  it("scoresUrl: classic keeps the plain URL, arcade asks for its table", () => {
    expect(scoresUrl("classic")).toBe("/scores");
    expect(scoresUrl("arcade")).toBe("/scores?set=arcade");
    expect(scoresHeading("classic")).toBe("HIGH SCORES");
    expect(scoresHeading(undefined)).toBe("HIGH SCORES");
    expect(scoresHeading("arcade")).toBe("ARCADE HIGH SCORES");
  });

  it("the title fetch follows the LEVELS toggle (initial choice, then each click)", async () => {
    const urls: string[] = [];
    const fake = (async (u: string) => {
      urls.push(u);
      return { ok: true, json: async () => ({ scores: [{ names: ["X"], score: u.includes("arcade") ? 900 : 100, round: 1, date: "d" }] }) };
    }) as unknown as typeof fetch;
    const load = async (s: LevelSetId) => fetchScores(fake, scoresUrl(s));
    let latest: Promise<unknown> = Promise.resolve();
    const { f, levels } = form("arcade", (s) => void (latest = load(s)));
    expect(f.levelSetChoice).toBe("arcade");
    expect(await load(f.levelSetChoice)).toMatchObject({ rows: [{ score: 900 }] });
    levels.fire("click"); // -> classic
    expect(f.levelSetChoice).toBe("classic");
    expect(await latest).toMatchObject({ rows: [{ score: 100 }] });
    levels.fire("click"); // -> arcade
    await latest;
    expect(urls).toEqual(["/scores?set=arcade", "/scores", "/scores?set=arcade"]);
  });

  it("a missing or garbage remembered choice is classic", () => {
    expect(form().f.levelSetChoice).toBe("classic");
    expect(form("bogus").f.levelSetChoice).toBe("classic");
  });

  it("the scores screen and title ticker draw differently for arcade, and unchanged for classic", () => {
    const draw = (set?: LevelSetId) => {
      const h = makeHarness();
      drawScores(h.ctx, h.sheet, { data: { status: "ready", rows: [row(5)] }, page: 0, set });
      return h.main.join("|");
    };
    expect(draw("classic")).toBe(draw(undefined));
    expect(draw("arcade")).not.toBe(draw("classic"));
    const title = (set?: LevelSetId) => {
      const h = makeHarness();
      drawTitle(h.ctx, h.sheet, { t: 0, scores: [row(5)], touch: true, devRound: null, set });
      return h.main.join("|");
    };
    expect(title("classic")).toBe(title(undefined));
    expect(title("arcade")).not.toBe(title("classic"));
  });
});
