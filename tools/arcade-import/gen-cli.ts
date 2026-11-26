import { existsSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { GAME_LEVELS } from "@bubble/shared";
import { roundFile } from "./fetch";
import { buildArcadeReport, serializeArcade } from "./build";

// Bundled to tools/arcade-import/dist/gen-cli.js.
const here = dirname(fileURLToPath(import.meta.url));
const cacheDir = join(here, "..", "cache");
const out = resolve(here, "..", "..", "..", "shared", "src", "levels", "arcade-levels.json");

if (!existsSync(join(cacheDir, roundFile(1)))) {
  console.error(`gen-arcade: screenshot cache missing at ${cacheDir}. Run "npm run arcade-import -w tools" (fetch) first.`);
  process.exit(1);
}
const { levels, warnings } = buildArcadeReport(cacheDir, join(here, "..", "overrides"), GAME_LEVELS);
writeFileSync(out, serializeArcade(levels), "utf8");
console.log(`gen-arcade: wrote ${levels.length} levels to ${out}`);
if (warnings.length > 0) {
  console.warn(`gen-arcade: ${warnings.length} validateLevel warning(s):`);
  for (const w of warnings) console.warn(`  ${w}`);
}
