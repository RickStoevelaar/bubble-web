import type { ConnState, ErrCode } from "./net";

export type ShownError = ErrCode | "timeout" | "closed";

export const ERROR_TEXT: Record<ShownError, string> = {
  badpin: "That PIN is not right.",
  full: "The room is full — if you were just disconnected, try again in a few seconds.",
  ratelimit: "Too many tries. Wait a minute and try again.",
  locked: "That room opens after you beat the game together.",
  badmsg: "The server did not understand the game. Please reload the page.",
  timeout: "Could not reach the server. Check your connection and try again.",
  closed: "The connection was closed.",
};

export interface StatusInput {
  state: ConnState;
  /** True once any join has succeeded in this page life. */
  everJoined: boolean;
  /** The most recent error since the last successful join, if any. */
  error: ShownError | null;
  /** On the game screen and still no game state after NO_STATE_MS (see StateWait); shown only while joined. */
  waiting?: boolean;
}

/** Joined without a single snapshot for this long: say so instead of showing a silent black field. */
export const NO_STATE_MS = 3000;

/** Tracks how long the game screen has been waiting for its first state. */
export class StateWait {
  private since: number | null = null;

  /** `expecting`: on the game screen with nothing to draw (the banner itself only shows while joined). */
  update(now: number, expecting: boolean): boolean {
    if (!expecting) {
      this.since = null;
      return false;
    }
    this.since ??= now;
    return now - this.since >= NO_STATE_MS;
  }
}

export interface StatusView {
  showJoin: boolean;
  statusText: string | null;
  errorText: string | null;
}

/** The single decision about what the player sees: join form, banner, or neither. */
export function viewOf(i: StatusInput): StatusView {
  switch (i.state) {
    case "joined":
      return { showJoin: false, statusText: i.waiting ? "connecting…" : null, errorText: null };
    case "reconnecting":
      return {
        showJoin: false,
        statusText: i.error === "ratelimit" ? ERROR_TEXT.ratelimit : "reconnecting…",
        errorText: null,
      };
    case "connecting":
      return { showJoin: true, statusText: null, errorText: null };
    case "closed":
      return {
        showJoin: true,
        statusText: null,
        errorText: i.error ? ERROR_TEXT[i.error] : i.everJoined ? ERROR_TEXT.closed : null,
      };
  }
}
