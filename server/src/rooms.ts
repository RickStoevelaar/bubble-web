import { SUPER_CODE, levelSet } from "@bubble/shared";
import type { ClientMsg, LevelData } from "@bubble/shared";
import { RateLimiter, Room, realTimers, verifyPin } from "./room";
import type { Persist, RoomOptions, SocketLike } from "./room";
import { parseClientMsg } from "./validate";

export const MAX_LIVE_ROOMS = 20;
export const JOIN_TIMEOUT_MS = 10_000;

export interface ManagerOptions extends RoomOptions {
  maxRooms?: number;
  joinTimeoutMs?: number;
  /** ALLOW_DEV=1: a join that creates a new room may carry `startRound`. Off by default; never reported to clients. */
  allowDev?: boolean;
}

/** Registry of live rooms: routes first messages, enforces the room cap, resumes dormant rooms. */
export class RoomManager {
  readonly rooms = new Map<string, Room>();
  private readonly limiter: RateLimiter;
  private readonly maxRooms: number;

  constructor(
    private levels: LevelData[],
    private persist: Persist,
    private opts: ManagerOptions,
  ) {
    this.limiter = opts.limiter ?? new RateLimiter(opts.now ?? Date.now);
    this.maxRooms = opts.maxRooms ?? MAX_LIVE_ROOMS;
  }

  /** Takes over a fresh connection: its first message must be a valid join. */
  attach(sock: SocketLike): void {
    const timers = this.opts.timers ?? realTimers;
    let joined = false;
    const timer = timers.setTimeout(() => {
      if (!joined) this.closeQuietly(sock);
    }, this.opts.joinTimeoutMs ?? JOIN_TIMEOUT_MS);
    sock.onClose(() => timers.clearTimeout(timer));
    sock.onMessage((data) => {
      if (joined) return;
      joined = true;
      timers.clearTimeout(timer);
      try {
        const msg = parseClientMsg(data);
        if (msg?.t !== "join") return this.badMsg(sock);
        this.join(sock, msg);
      } catch (err) {
        console.error("join routing failed", err);
        this.badMsg(sock);
      }
    });
  }

  join(sock: SocketLike, msg: Extract<ClientMsg, { t: "join" }>): void {
    const superRoom = msg.room === SUPER_CODE; // msg.room is already validated and upper-cased
    // PIN first, for every room: before any room lookup/creation (which would read a save), before the room cap
    // answer and before the Super gate, so a stranger learns nothing (not even "full" or "locked") and costs nothing.
    const pin = verifyPin(this.limiter, sock.ip ?? "unknown", msg.pin, this.opts.pin);
    if (pin !== "ok") return this.rejectJoin(sock, pin);
    if (superRoom && this.opts.unlocks?.isSuperUnlocked?.() !== true) return this.rejectJoin(sock, "locked");
    let room = this.rooms.get(msg.room);
    const created = !room;
    if (!room) {
      if (this.rooms.size >= this.maxRooms) {
        sock.send(JSON.stringify({ t: "err", code: "full" }));
        this.closeQuietly(sock);
        return;
      }
      // Dev shortcut: only for a NEW room, only with allowDev, only an in-range integer; otherwise silently ignored.
      // Only the room's creator chooses the level set; later joiners' msg.set is ignored (Room.join reports the room's own).
      const set = msg.set === "arcade" ? "arcade" : "classic";
      const setLen = (set === "arcade" ? levelSet("arcade") : this.levels).length;
      const sr = msg.startRound;
      const startRound =
        this.opts.allowDev === true && sr !== undefined && Number.isInteger(sr) && sr >= 1 && sr <= setLen ? sr : undefined;
      room = new Room(msg.room, this.levels, this.persist, {
        ...this.opts,
        startRound,
        set,
        superMode: superRoom,
        limiter: this.limiter,
        onSuspend: (r) => {
          if (this.rooms.get(r.code) === r) this.rooms.delete(r.code);
        },
      });
      this.rooms.set(msg.room, room);
    }
    room.join(sock, msg, true);
    // A rejected first join (bad PIN etc.) must not leave an empty room occupying a slot.
    if (created && room.connectedCount() === 0) this.rooms.delete(msg.room);
    else if (created) room.start();
  }

  closeAll(): void {
    for (const room of [...this.rooms.values()]) room.suspend();
    this.rooms.clear();
  }

  private rejectJoin(sock: SocketLike, code: "badpin" | "ratelimit" | "locked"): void {
    try {
      sock.send(JSON.stringify({ t: "err", code }));
    } catch {
      /* ignore */
    }
    this.closeQuietly(sock);
  }

  private badMsg(sock: SocketLike): void {
    try {
      sock.send(JSON.stringify({ t: "err", code: "badmsg" }));
    } catch {
      /* ignore */
    }
    this.closeQuietly(sock);
  }

  private closeQuietly(sock: SocketLike): void {
    try {
      sock.close();
    } catch {
      /* ignore */
    }
  }
}
