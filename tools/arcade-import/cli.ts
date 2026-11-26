import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { fetchAll } from "./fetch";

// Bundled to tools/arcade-import/dist/cli.js; the cache lives next to the sources.
const here = dirname(fileURLToPath(import.meta.url));
const cacheDir = join(here, "..", "cache");

const cmd = process.argv[2];
if (cmd === "fetch") {
  await fetchAll(cacheDir);
  console.log("arcade-import: cache complete");
} else {
  console.error("usage: cli.js fetch   (npm run arcade-import -w tools -- fetch)");
  process.exit(2);
}
