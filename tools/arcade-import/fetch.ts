import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const BASE = "https://adamdawes.com/retrogaming";
const DELAY_MS = 300;

export const roundFile = (round: number): string => `round${String(round).padStart(2, "0")}_large.gif`;

/** Downloads guide.js and round01..99_large.gif into cacheDir. Skips cached files; throws on any non-200. */
export async function fetchAll(cacheDir: string, log: (s: string) => void = console.log): Promise<void> {
  mkdirSync(cacheDir, { recursive: true });
  const jobs: { url: string; name: string }[] = [{ url: `${BASE}/bubble-bobble-level-guide.js`, name: "guide.js" }];
  for (let r = 1; r <= 99; r++) jobs.push({ url: `${BASE}/images/bbguide/${roundFile(r)}`, name: roundFile(r) });
  let requested = false;
  for (const { url, name } of jobs) {
    const path = join(cacheDir, name);
    if (existsSync(path)) continue;
    if (requested) await new Promise((res) => setTimeout(res, DELAY_MS));
    requested = true;
    const resp = await fetch(url);
    if (resp.status !== 200) throw new Error(`arcade-import fetch: ${url} -> HTTP ${resp.status}`);
    writeFileSync(path, new Uint8Array(await resp.arrayBuffer()));
    log(`fetched ${name}`);
  }
}
