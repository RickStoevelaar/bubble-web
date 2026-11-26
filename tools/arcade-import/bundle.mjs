// Bundles cli.ts and gen-cli.ts to dist/ for Node.
// Usage: node tools/arcade-import/bundle.mjs (named bundle.mjs so "./build" resolves to build.ts)
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const root = dirname(fileURLToPath(import.meta.url));
mkdirSync(join(root, "dist"), { recursive: true });
await esbuild.build({
  entryPoints: [join(root, "cli.ts"), join(root, "gen-cli.ts")],
  outdir: join(root, "dist"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  logLevel: "info",
});
