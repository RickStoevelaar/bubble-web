import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TEST_LEVEL } from "@bubble/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer } from "../src/index";
import type { RunningServer } from "../src/index";
import { HighScores, arcadeHighScoresFile, highScoresFile } from "../src/persist";
import type { ScoreEntry } from "../src/persist";
import { Room } from "../src/room";
import type { ScoreSink } from "../src/room";
import { FakeSocket, FakeTimers, MemPersist, PIN, joinMsg, ticks } from "./helpers";

const entry = (score: number, names = ["A"]): ScoreEntry => ({ names, score, round: 2, date: "2026-01-01T00:00:00.000Z" });

function playOut(set: "classic" | "arcade") {
  const classic: ScoreEntry[] = [];
  const arcade: ScoreEntry[] = [];
  const sink = (l: ScoreEntry[]): ScoreSink => ({ record: (e) => void l.push(e) });
  const room = new Room("ABC", [TEST_LEVEL], new MemPersist(), {
    pin: PIN, timers: new FakeTimers(), seed: 1, set, scores: sink(classic), arcadeScores: sink(arcade),
  });
  const a = new FakeSocket();
  room.join(a, joinMsg({ name: "Ann" }));
  const st = room.sim!.state;
  st.players[0]!.score = 321;
  for (const p of st.players) {
    p.state = "gone";
    p.lives = 0;
  }
  ticks(room, 2);
  a.emit({ t: "continue", accept: false });
  return { classic, arcade };
}

describe("Room records into its own set's table", () => {
  it("an arcade room writes to the arcade table only", () => {
    const { classic, arcade } = playOut("arcade");
    expect(classic).toEqual([]);
    expect(arcade.map((e) => e.score)).toEqual([321]);
  });
  it("a classic room writes to the classic table only", () => {
    const { classic, arcade } = playOut("classic");
    expect(arcade).toEqual([]);
    expect(classic.map((e) => e.score)).toEqual([321]);
  });
});

describe("persistence of both tables", () => {
  it("round-trips two separate files; the classic file keeps its name and plain-array format", () => {
    const dir = mkdtempSync(join(tmpdir(), "bubble-as-"));
    try {
      expect(arcadeHighScoresFile(dir)).not.toBe(highScoresFile(dir));
      new HighScores(highScoresFile(dir)).record(entry(100));
      new HighScores(arcadeHighScoresFile(dir)).record(entry(900));
      expect(new HighScores(highScoresFile(dir)).list().map((e) => e.score)).toEqual([100]);
      expect(new HighScores(arcadeHighScoresFile(dir)).list().map((e) => e.score)).toEqual([900]);
      expect(Array.isArray(JSON.parse(readFileSync(highScoresFile(dir), "utf8")))).toBe(true);
      expect(Array.isArray(JSON.parse(readFileSync(arcadeHighScoresFile(dir), "utf8")))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it("an old classic file loads unchanged", () => {
    const dir = mkdtempSync(join(tmpdir(), "bubble-as-"));
    try {
      const old = [entry(500), entry(200)];
      writeFileSync(join(dir, "highscores.json"), JSON.stringify(old));
      expect(new HighScores(highScoresFile(dir)).list()).toEqual(old);
      expect(new HighScores(arcadeHighScoresFile(dir)).list()).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("GET /scores?set=", () => {
  let srv: RunningServer;
  let base: string;
  beforeAll(async () => {
    base = mkdtempSync(join(tmpdir(), "bubble-as-srv-"));
    const dir = join(base, "data");
    mkdirSync(dir);
    const root = join(base, "dist");
    mkdirSync(root);
    writeFileSync(join(root, "index.html"), "x");
    writeFileSync(join(dir, "highscores.json"), JSON.stringify([entry(100)]));
    writeFileSync(join(dir, "highscores-arcade.json"), JSON.stringify([entry(900), entry(800)]));
    srv = await createServer({ pin: PIN, port: 0, dataDir: dir, staticRoot: root });
  });
  afterAll(async () => {
    await srv.close();
    rmSync(base, { recursive: true, force: true });
  });
  const get = (path: string) =>
    new Promise<number[]>((resolve, reject) => {
      http
        .get({ host: "127.0.0.1", port: srv.port, path }, (res) => {
          let b = "";
          res.on("data", (d) => (b += d));
          res.on("end", () => resolve((JSON.parse(b) as { scores: { score: number }[] }).scores.map((s) => s.score)));
        })
        .on("error", reject);
    });
  it("no param is classic; set=arcade is the arcade table", async () => {
    expect(await get("/scores")).toEqual([100]);
    expect(await get("/scores?set=classic")).toEqual([100]);
    expect(await get("/scores?set=arcade")).toEqual([900, 800]);
  });
  it("unknown or garbage set is classic", async () => {
    for (const q of ["set=bogus", "set=", "set=ARCADE", "set=arcade%00", "set=%zz"]) {
      expect(await get(`/scores?${q}`), q).toEqual([100]);
    }
    expect(await get("/scores?x=1&set=arcade")).toEqual([900, 800]);
  });
});
