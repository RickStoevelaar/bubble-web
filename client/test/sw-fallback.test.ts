import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const SRC = readFileSync(join(here, "..", "static", "sw.js"), "utf8");

interface Res {
  status: number;
  type: string;
  ok: boolean;
  tag: string;
  clone(): Res;
}
const res = (status: number, tag: string): Res => ({ status, type: "basic", ok: status >= 200 && status < 300, tag, clone: () => res(status, tag) });

/** Runs sw.js with a fake network and a fake cache, returns a function that answers one fetch event. */
function worker(network: (url: string) => Promise<Res>, cached: Record<string, Res>) {
  let onFetch: ((e: unknown) => void) | undefined;
  const self = {
    location: { origin: "https://bubble.example" },
    addEventListener: (t: string, l: (e: unknown) => void) => {
      if (t === "fetch") onFetch = l;
    },
    skipWaiting: () => Promise.resolve(),
    clients: { claim: () => Promise.resolve() },
  };
  const cache = {
    put: () => Promise.resolve(),
    match: (req: string | { url: string }) => Promise.resolve(cached[new URL(typeof req === "string" ? req : req.url, self.location.origin).pathname]),
  };
  const caches = { keys: () => Promise.resolve([]), delete: () => Promise.resolve(true), open: () => Promise.resolve(cache) };
  const ctx = vm.createContext({ self, caches, module: { exports: {} }, fetch: (r: { url: string }) => network(r.url), URL, Promise });
  vm.runInContext(SRC, ctx);
  return (path: string, mode = "no-cors"): Promise<Res> =>
    new Promise((resolve, reject) => {
      onFetch!({ request: { method: "GET", url: `https://bubble.example${path}`, mode }, respondWith: (p: Promise<Res>) => p.then(resolve, reject) });
    });
}

describe("sw network-first fallback", () => {
  it("serves the network answer when it is good", async () => {
    const answer = worker(() => Promise.resolve(res(200, "net")), { "/main.js": res(200, "cache") });
    expect((await answer("/main.js")).tag).toBe("net");
  });

  it("serves the cached copy when the network fails", async () => {
    const answer = worker(() => Promise.reject(new TypeError("offline")), { "/main.js": res(200, "cache") });
    expect((await answer("/main.js")).tag).toBe("cache");
  });

  it("serves the cached copy instead of a 5xx (the proxy answers 502 while the container restarts)", async () => {
    const answer = worker(() => Promise.resolve(res(502, "net")), { "/main.js": res(200, "cache"), "/": res(200, "shell") });
    expect((await answer("/main.js")).tag).toBe("cache");
    expect((await answer("/", "navigate")).tag).toBe("shell");
  });

  it("passes a 5xx through when nothing is cached, and never hides a 404", async () => {
    expect((await worker(() => Promise.resolve(res(503, "net")), {})("/main.js")).status).toBe(503);
    const answer = worker(() => Promise.resolve(res(404, "net")), { "/main.js": res(200, "cache") });
    expect((await answer("/main.js")).tag).toBe("net");
  });
});
