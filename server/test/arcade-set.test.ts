import { ARCADE_LEVELS, GAME_LEVELS, TEST_LEVEL } from "@bubble/shared";
import type { LevelData } from "@bubble/shared";
import { describe, expect, it } from "vitest";
import { RoomManager } from "../src/rooms";
import { parseClientMsg } from "../src/validate";
import { FakeSocket, FakeTimers, MemPersist, PIN } from "./helpers";

function setup(allowDev = false, persist = new MemPersist(), levels: LevelData[] = GAME_LEVELS) {
  const m = new RoomManager(levels, persist, { pin: PIN, timers: new FakeTimers(), seed: 5, allowDev });
  return { m, persist };
}
function join(m: RoomManager, extra: object = {}, room = "ABC", name = "Bob"): FakeSocket {
  const s = new FakeSocket("1.1.1.1");
  m.attach(s);
  s.emit({ t: "join", room, pin: PIN, name, ...extra });
  return s;
}

describe("room level set", () => {
  it("new room with set arcade plays arcade round 1 layout (compare a tile row)", () => {
    const { m } = setup();
    const s = join(m, { set: "arcade" });
    expect(s.last("joined").set).toBe("arcade");
    const sim = m.rooms.get("ABC")!.sim!;
    const lv = ARCADE_LEVELS[0]!;
    expect(sim.state.round).toBe(1);
    // the sim's current level layout is the arcade one, not the classic one
    const rows = (l: LevelData) => JSON.stringify((l as unknown as { rows?: string[] }).rows ?? l);
    expect(rows(sim.levels[0]!)).toBe(rows(lv));
    expect(rows(sim.levels[0]!)).not.toBe(rows(GAME_LEVELS[0]!));
    expect(sim.levels.length).toBe(ARCADE_LEVELS.length);
  });

  it("a room without set is classic and joined.set says so", () => {
    const { m } = setup();
    const s = join(m);
    expect(s.last("joined").set).toBe("classic");
    expect(m.rooms.get("ABC")!.sim!.levels.length).toBe(GAME_LEVELS.length);
  });

  it("second joiner asking for classic still gets arcade", () => {
    const { m } = setup();
    join(m, { set: "arcade" });
    const s2 = join(m, { set: "classic" }, "ABC", "Cy");
    expect(s2.last("joined").set).toBe("arcade");
    expect(m.rooms.get("ABC")!.sim!.levels.length).toBe(ARCADE_LEVELS.length);
  });

  it("suspend and restore keeps arcade", () => {
    const { m, persist } = setup();
    join(m, { set: "arcade" });
    m.closeAll();
    expect(JSON.parse(persist.files.get("ABC")!).set).toBe("arcade");
    const { m: m2 } = setup(false, persist);
    const s = join(m2, { set: "classic" });
    expect(s.last("joined").set).toBe("arcade");
    expect(m2.rooms.get("ABC")!.sim!.levels.length).toBe(ARCADE_LEVELS.length);
    // the restored state does not carry the stray save field
    expect(m2.rooms.get("ABC")!.sim!.state).not.toHaveProperty("set");
    m2.closeAll();
    expect(JSON.parse(persist.files.get("ABC")!).set).toBe("arcade");
  });

  it("old save without a set restores classic", () => {
    const { m, persist } = setup();
    join(m);
    m.closeAll();
    const saved = JSON.parse(persist.files.get("ABC")!);
    delete saved.set;
    persist.files.set("ABC", JSON.stringify(saved));
    const { m: m2 } = setup(false, persist);
    const s = join(m2, { set: "arcade" });
    expect(s.last("joined").set).toBe("classic");
    expect(m2.rooms.get("ABC")!.sim!.levels.length).toBe(GAME_LEVELS.length);
  });

  it("an unusable save with a garbage set string does not override the creator's arcade choice", () => {
    for (const garbage of [{ set: "bogus" }, { set: 7 }, { set: "arcade", round: 9999 }, {}]) {
      const persist = new MemPersist();
      persist.files.set("ABC", JSON.stringify(garbage));
      const { m } = setup(false, persist);
      const s = join(m, { set: "arcade" });
      expect(s.last("joined").set).toBe("arcade");
      expect(m.rooms.get("ABC")!.sim!.levels.length).toBe(ARCADE_LEVELS.length);
    }
  });

  it("a valid-looking but unusable save without a set loses to the creator's choice", () => {
    const { m, persist } = setup();
    join(m);
    m.closeAll();
    const saved = JSON.parse(persist.files.get("ABC")!);
    delete saved.set;
    saved.round = GAME_LEVELS.length + 50; // out of range
    persist.files.set("ABC", JSON.stringify(saved));
    const { m: m2 } = setup(false, persist);
    const s = join(m2, { set: "arcade" });
    expect(s.last("joined").set).toBe("arcade");
    expect(m2.rooms.get("ABC")!.sim!.levels.length).toBe(ARCADE_LEVELS.length);
  });

  it("garbage set value is ignored", () => {
    for (const v of ["nope", 7, null, true, {}, ["arcade"], "ARCADE"]) {
      const { m } = setup();
      const s = join(m, { set: v });
      expect(s.errCodes).toEqual([]);
      expect(s.last("joined").set).toBe("classic");
    }
    expect(parseClientMsg(JSON.stringify({ t: "join", room: "ABC", pin: "p", name: "n", set: "bogus" }))).not.toHaveProperty("set");
    expect(parseClientMsg(JSON.stringify({ t: "join", room: "ABC", pin: "p", name: "n", set: "arcade" }))).toMatchObject({ set: "arcade" });
  });

  it("startRound dev shortcut clamps to the chosen set's length", () => {
    const tiny = [TEST_LEVEL, TEST_LEVEL, TEST_LEVEL];
    // classic set (injected, 3 levels): 4 is out of range, 3 is fine
    let { m } = setup(true, new MemPersist(), tiny);
    join(m, { startRound: 4 });
    expect(m.rooms.get("ABC")!.sim!.state.round).toBe(1);
    ({ m } = setup(true, new MemPersist(), tiny));
    join(m, { startRound: 3 });
    expect(m.rooms.get("ABC")!.sim!.state.round).toBe(3);
    // arcade: uses the arcade array length, not the injected one
    ({ m } = setup(true, new MemPersist(), tiny));
    join(m, { set: "arcade", startRound: ARCADE_LEVELS.length });
    expect(m.rooms.get("ABC")!.sim!.state.round).toBe(ARCADE_LEVELS.length);
    ({ m } = setup(true, new MemPersist(), tiny));
    join(m, { set: "arcade", startRound: ARCADE_LEVELS.length + 1 });
    expect(m.rooms.get("ABC")!.sim!.state.round).toBe(1);
  });
});
