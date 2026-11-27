import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ARCADE_LEVELS, GAME_LEVELS, SUPER_CODE, levelSet, type ClientMsg, type ServerMsg } from "@bubble/shared";
import { ClientGame } from "../src/game";
import { Connection, type WebSocketLike } from "../src/net";
import { JoinForm, LEVELS_KEY, type JoinFormEls, type JoinValues } from "../src/screens/join-form";

type H = () => void;
function ev() {
  const hs = new Map<string, H[]>();
  return {
    addEventListener: (t: string, h: H) => void (hs.get(t) ?? hs.set(t, []).get(t)!).push(h),
    fire: (t: string, e: object = {}) => hs.get(t)?.forEach((h) => (h as (x: object) => void)(e)),
  };
}
function els() {
  const input = (value = "") => ({ value, focus() {}, blur() {}, ...ev() });
  const form = ev();
  const levels = { textContent: "", attrs: {} as Record<string, string>, setAttribute(k: string, v: string) { this.attrs[k] = v; }, ...ev() };
  const e = {
    root: { hidden: true }, form, room: input("ab"), pin: input("pw"), name: input("Bo"),
    rememberPin: { checked: false, ...ev() }, levels, go: { ...ev() }, back: { ...ev() },
    error: { textContent: "", hidden: false }, hint: { textContent: "", hidden: true },
  };
  return { e: e as unknown as JoinFormEls, form, levels };
}
function store() {
  const m = new Map<string, string>();
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

class Sock implements WebSocketLike {
  readyState = 0;
  sent: ClientMsg[] = [];
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: { code: number }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  send(d: string): void { this.sent.push(JSON.parse(d) as ClientMsg); }
  close(): void { this.readyState = 3; }
}
function conn() {
  const socks: Sock[] = [];
  const c = new Connection("ws://x", {
    createSocket: () => { const s = new Sock(); socks.push(s); return s; },
    storage: { getItem: () => null, setItem: () => {} },
    setTimer: () => 0, clearTimer: () => {},
  });
  return { c, socks };
}

describe("join form level set", () => {
  it("join message carries the chosen set", () => {
    const f = els();
    const got: JoinValues[] = [];
    new JoinForm(f.e, store(), SUPER_CODE, (v) => void got.push(v), () => {});
    (f.e.room as { value: string }).value = "ab"; // the constructor resets the fields
    (f.e.pin as { value: string }).value = "pw";
    f.form.fire("submit", { preventDefault() {} });
    expect(got[0]!.set).toBe("classic");
    f.levels.fire("click");
    expect(f.levels.textContent).toBe("LEVELS: ARCADE");
    expect(f.levels.attrs["aria-pressed"]).toBe("true");
    f.form.fire("submit", { preventDefault() {} });
    expect(got[1]!.set).toBe("arcade");

    const { c, socks } = conn();
    void c.join("FAM", "pin", "Rick", undefined, undefined, got[1]!.set).catch(() => {});
    socks[0]!.readyState = 1;
    socks[0]!.onopen?.({});
    expect(socks[0]!.sent[0]).toMatchObject({ t: "join", set: "arcade" });
    c.close();
  });

  it("choice persists across reloads", () => {
    const st = store();
    const a = els();
    new JoinForm(a.e, st, SUPER_CODE, () => {}, () => {});
    a.levels.fire("click");
    expect(st.m.get(LEVELS_KEY)).toBe("arcade");
    const b = els();
    new JoinForm(b.e, st, SUPER_CODE, () => {}, () => {});
    expect(b.levels.textContent).toBe("LEVELS: ARCADE");
    const boom = { getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("x"); } };
    const c = els();
    expect(() => new JoinForm(c.e, boom, SUPER_CODE, () => {}, () => {})).not.toThrow();
    expect(() => c.levels.fire("click")).not.toThrow();
    expect(c.levels.textContent).toBe("LEVELS: ARCADE"); // still works for this page view
  });

  it("missing set in joined renders with classic levels", () => {
    const { c, socks } = conn();
    const seen: string[] = [];
    c.onJoined((_id, set) => seen.push(set));
    void c.join("FAM", "pin", "Rick");
    socks[0]!.onopen?.({});
    const old = { t: "joined", playerId: 0, rejoinToken: "t", round: 1 } as unknown as ServerMsg; // old server
    socks[0]!.onmessage?.({ data: JSON.stringify(old) });
    expect(seen).toEqual(["classic"]);
    expect(levelSet("classic" as const)).toBe(GAME_LEVELS);
    expect(levelSet(undefined)).toBe(GAME_LEVELS);
    expect(levelSet("arcade")).toBe(ARCADE_LEVELS);
    expect(() => new ClientGame({ levels: levelSet(undefined), playerId: 0 })).not.toThrow();
    c.close();
  });

  it("control is reachable at phone width", () => {
    const html = readFileSync(join(__dirname, "../index.html"), "utf8");
    const btn = /<button id="join-levels"[^>]*>([^<]*)<\/button>/.exec(html);
    expect(btn).not.toBeNull();
    expect(btn![0]).toContain('type="button"'); // a native button: focusable by keyboard and touch
    expect(btn![0]).not.toContain("tabindex=\"-1\"");
    expect(btn![1]).toBe("LEVELS: CLASSIC");
    expect(html).toContain("applies to a new room");
    expect(html).toMatch(/#join button\.toggle \{[^}]*min-height: 44px/);
    expect(html).toMatch(/width: min\(320px, 86vw\)/); // fits a 320px phone
    expect(html).toMatch(/#join \{[^}]*overflow-y: auto/); // and scrolls on a short window
  });
});
