import { GRID_H, GRID_W } from "@bubble/shared";
import type { LevelData } from "@bubble/shared";

/** Arcade review page: `arcade.html?round=N`. Needs the dist/ folder served (npm run arcade-viewer), fetch() fails on file://. */
const Z = 2; // screen px per screenshot px
const PITCH = 12 * Z; // one tile
const ORIGIN = 1 * Z; // screenshots start tiles at pixel (1,1)
const FIRST_ROW = 1; // picture row 0 is engine row 1
const LETTER: Record<string, string> = { walker: "W", chaser: "C", thrower: "T", breather: "B", bouncer: "O", flyer: "F", boss: "X", hurry: "H" };
const COLOR: Record<string, string> = { walker: "#e8b04a", chaser: "#e0524a", thrower: "#5fa8e8", breather: "#e87ab8", bouncer: "#9a7ae8", flyer: "#4ad0c0", boss: "#ff3b3b", hurry: "#888" };

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>("view");
const ctx = canvas.getContext("2d")!;
let levels: LevelData[] = [];
let round = Math.max(1, Math.min(100, Number(new URLSearchParams(location.search).get("round")) || 1));

function draw(): void {
  const lv = levels[round - 1];
  if (!lv) return;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let r = FIRST_ROW; r < GRID_H; r++) {
    for (let c = 0; c < GRID_W; c++) {
      if (lv.tiles[r]![c] !== "#") continue;
      ctx.fillStyle = "#3b5bd9";
      ctx.fillRect(ORIGIN + c * PITCH, ORIGIN + (r - FIRST_ROW) * PITCH, PITCH, PITCH);
    }
  }
  if ($<HTMLInputElement>("markers").checked) {
    ctx.font = "bold 18px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const e of lv.enemies) {
      const x = ORIGIN + e.col * PITCH;
      const y = ORIGIN + (e.row - FIRST_ROW) * PITCH;
      ctx.fillStyle = COLOR[e.type] ?? "#fff";
      ctx.globalAlpha = 0.75;
      ctx.fillRect(x, y, PITCH, PITCH);
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#000";
      ctx.fillText(LETTER[e.type] ?? "?", x + PITCH / 2, y + PITCH / 2 + 1);
    }
  }
  $<HTMLImageElement>("shot").src = `arcade-cache/round${String(Math.min(round, 99)).padStart(2, "0")}_large.gif`;
  $<HTMLInputElement>("roundNum").value = String(round);
  $("info").textContent = `round ${round}, theme ${lv.theme}, ${lv.enemies.length} enemies: ${lv.enemies.map((e) => `${LETTER[e.type]}(${e.col},${e.row})`).join(" ")}`;
  history.replaceState(null, "", `?round=${round}`);
}

function go(n: number): void {
  round = Math.max(1, Math.min(levels.length || 100, n));
  draw();
}

$("prev").onclick = () => go(round - 1);
$("next").onclick = () => go(round + 1);
$("markers").onchange = draw;
$<HTMLInputElement>("roundNum").onchange = (e) => go(Number((e.target as HTMLInputElement).value) || 1);
addEventListener("keydown", (e) => {
  if ((e.target as HTMLElement).tagName === "INPUT" && (e.target as HTMLInputElement).type === "number") return;
  if (e.key === "ArrowLeft") go(round - 1);
  else if (e.key === "ArrowRight") go(round + 1);
  else if (e.key === "m" || e.key === "M") {
    $<HTMLInputElement>("markers").click();
  }
});

void fetch("./arcade-levels.json")
  .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
  .then((d: LevelData[]) => {
    levels = d;
    draw();
  })
  .catch((err) => {
    $("info").textContent = `cannot load arcade-levels.json (${String(err)}); serve dist/ with npm run arcade-viewer`;
  });
