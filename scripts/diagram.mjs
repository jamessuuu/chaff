// Mechanism diagram generator (DESIGN-DIRECTION.md): "resident vs on-demand
// vs dropped, drawn as three stacked bands sized to real token counts read
// from the committed case-study fixture output, with the dropped band as the
// ONE amber element." Deterministic by construction, like scripts/brand.mjs:
// no Math.random, no webfont, no network, no date stamping — the only input
// is the committed fixture, so CI can regenerate and diff (scripts/
// diagram-drift-check.mjs).
//
// The three numbers are never hand-typed: this script runs chaff's own core
// (packages/chaff/src/core, via tsx so the TypeScript source runs without a
// prior build, the same trick scripts/dev-cli.mjs uses) against the
// committed fixtures/case-study/before/ set, exactly the way the CLI or the
// web app's /case-study page would. If the fixture changes, the numbers in
// this SVG change on the next `pnpm diagram` run — the drift check is what
// makes that non-optional.
//
// Usage: node scripts/diagram.mjs [--out=<dir>]   (default apps/web/public/diagram)
import { register } from "tsx/esm/api";

register();

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));

/** @type {typeof import("../packages/chaff/src/index.ts")} */
const { loadSets, analyzeSets } = await import(
  pathToFileURL(path.join(repoRoot, "packages", "chaff", "src", "index.ts")).href
);

// Must match apps/web/src/lib/case-study.ts's CASE_STUDY_TODAY — both pin
// the same date so the committed fixture reproduces byte-identically. The
// fixture has no other date-relative content, so drift here would only ever
// show up as a diff in `stale.date-reference` findings, not in the token
// counts this diagram draws.
const CASE_STUDY_TODAY = "2026-08-09";

// docs/DESIGN.md palette (BRAND-KIT — do not invent colours).
// 2026-09-07: the site moved to the portfolio substrate's dusk lighting
// (apps/web/src/app/globals.css), so these are the same four ROLES resolved
// against a dark ground instead of cream paper. PAPER is the diagram's own
// ground and the inverse text colour on a filled bar; INK is the filled
// resident bar and all normal text; AMBER stays the one signal colour; RULE
// stays the hairline. Values are the sRGB resolutions of that file's
// --color-surface / --color-ink / --color-amber / --color-rule tokens, so the
// diagram sits on the panel it is drawn into rather than punching a white
// hole through it.
const PAPER = "#17120D";
const INK = "#F4F1EF";
const AMBER = "#F7A745";
const RULE = "#4C4741";
// The solid band's fill. Deliberately NOT INK: a 95%-wide bar painted in the
// text colour is a blown highlight that dominates the whole panel on a dark
// ground. This is a mid-tone that still reads as "filled" against the
// outlined on-demand band, and carries PAPER-coloured text at ~6:1.
const BAND_SOLID = "#90887F";

const MONO = "ui-monospace, 'SF Mono', 'Cascadia Code', Consolas, monospace";

function esc(s) {
  return String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
}

function fmt(n) {
  return n.toLocaleString("en-US");
}

async function computeProfile() {
  const cwd = path.join(repoRoot, "fixtures", "case-study", "before");
  const { sets } = await loadSets({ cwd });
  const result = analyzeSets(sets, { today: CASE_STUDY_TODAY });
  const set = result.sets[0];
  if (!set) throw new Error("diagram: fixtures/case-study/before produced no set");
  return {
    resident: set.profile.resident.tokens,
    residentFiles: set.profile.resident.files,
    onDemand: set.profile.onDemand.tokens,
    onDemandFiles: set.profile.onDemand.files,
    dropped: set.profile.dropped.tokens,
    tokenizer: result.tokenizer,
  };
}

/**
 * Three horizontal bands, linearly proportional to token count against a
 * shared scale (a round number just above the resident total, so the chart
 * shows headroom rather than implying "resident = everything"). The two
 * smaller bands get a minimum visible width so a real, nonzero, small number
 * is never rendered as a literal zero-width band — the exact count is always
 * printed as a label regardless, so the floor changes legibility, not the
 * claim (documented in the SVG's own <desc>).
 */
function buildSvg({ resident, residentFiles, onDemand, onDemandFiles, dropped, tokenizer }) {
  const W = 880;
  const chartLeft = 224;
  const chartRight = W - 132;
  const barAreaWidth = chartRight - chartLeft;
  const scaleMax = Math.max(1000, Math.ceil(resident / 1000) * 1000);
  const px = (tokens) => (tokens / scaleMax) * barAreaWidth;
  const FLOOR = 20;

  const bands = [
    {
      key: "resident",
      label: "RESIDENT",
      gloss: ["loads on", "every turn"],
      tokens: resident,
      files: residentFiles,
      width: Math.max(px(resident), resident > 0 ? FLOOR : 0),
      fill: BAND_SOLID,
      stroke: BAND_SOLID,
      strokeWidth: 0,
    },
    {
      key: "on-demand",
      label: "ON-DEMAND",
      gloss: ["loads only when a", "rule path matches"],
      tokens: onDemand,
      files: onDemandFiles,
      width: Math.max(px(onDemand), onDemand > 0 ? FLOOR : 0),
      fill: PAPER,
      stroke: INK,
      strokeWidth: 2.5,
    },
    {
      key: "dropped",
      label: "DROPPED",
      gloss: ["past the read limit,", "never reaches the model"],
      tokens: dropped,
      files: null,
      width: Math.max(px(dropped), dropped > 0 ? FLOOR : 0),
      fill: AMBER,
      stroke: AMBER,
      strokeWidth: 0,
    },
  ];

  const bandHeight = 56;
  const bandGap = 30;
  const chartTop = 96;

  // A bar wide enough to hold its own count label gets it printed INSIDE,
  // right-aligned near the bar's end, in the bar's own contrasting color
  // (avoids the resident band's label running off the right edge of the
  // diagram, since that bar can be close to the full chart width). A narrow
  // bar (on-demand, dropped, most of the time) prints its label outside, to
  // the right, in ink — the same real number either way.
  const INSIDE_LABEL_MIN_WIDTH = 150;

  const rows = bands.map((b, i) => {
    const y = chartTop + i * (bandHeight + bandGap);
    const cy = y + bandHeight / 2;
    const barEndX = chartLeft + b.width;
    const cutMark =
      b.key === "dropped" && b.tokens > 0
        ? `<path d="M${(barEndX + 6).toFixed(1)} ${(y - 6).toFixed(1)} l10 ${(bandHeight + 12).toFixed(1)} M${(barEndX + 16).toFixed(1)} ${(y - 6).toFixed(1)} l10 ${(bandHeight + 12).toFixed(1)}" stroke="${AMBER}" stroke-width="2.5"/>`
        : "";
    const countLine =
      b.files === null
        ? `${fmt(b.tokens)} tok`
        : `${fmt(b.tokens)} tok · ${String(b.files)} file${b.files === 1 ? "" : "s"}`;
    const inside = b.width >= INSIDE_LABEL_MIN_WIDTH;
    const countLabel = inside
      ? `<text x="${(barEndX - 14).toFixed(1)}" y="${(cy + 5).toFixed(1)}" text-anchor="end" font-family="${MONO}" font-size="14" font-weight="600" fill="${PAPER}">${esc(countLine)}</text>`
      : `<text x="${(barEndX + 20).toFixed(1)}" y="${(cy + 5).toFixed(1)}" font-family="${MONO}" font-size="14" font-weight="600" fill="${INK}">${esc(countLine)}</text>`;
    const glossLines = b.gloss
      .map(
        (line, gi) =>
          `<text x="${chartLeft - 16}" y="${(cy + 4 + gi * 13).toFixed(1)}" text-anchor="end" font-family="${MONO}" font-size="11" fill="${INK}" fill-opacity="0.55">${esc(line)}</text>`
      )
      .join("\n      ");
    return `
    <g>
      <text x="${chartLeft - 16}" y="${(cy - 12).toFixed(1)}" text-anchor="end" font-family="${MONO}" font-size="14" font-weight="600" letter-spacing="0.06em" fill="${INK}">${esc(b.label)}</text>
      ${glossLines}
      <rect x="${chartLeft}" y="${y}" width="${b.width.toFixed(1)}" height="${bandHeight}" fill="${b.fill}" ${b.strokeWidth > 0 ? `stroke="${b.stroke}" stroke-width="${b.strokeWidth}"` : ""}/>
      ${cutMark}
      ${countLabel}
    </g>`;
  });

  const axisY = chartTop + bands.length * (bandHeight + bandGap) - bandGap + 34;
  const gridStep = scaleMax / 6;
  const gridLines = [];
  for (let v = 0; v <= scaleMax; v += gridStep) {
    const x = chartLeft + px(v);
    gridLines.push(
      `<line x1="${x.toFixed(1)}" y1="${chartTop - 8}" x2="${x.toFixed(1)}" y2="${(axisY - 10).toFixed(1)}" stroke="${RULE}" stroke-width="1" stroke-opacity="0.45"/>`
    );
    gridLines.push(
      `<text x="${x.toFixed(1)}" y="${(axisY + 8).toFixed(1)}" text-anchor="middle" font-family="${MONO}" font-size="10" fill="${INK}" fill-opacity="0.5">${fmt(Math.round(v))}</text>`
    );
  }

  const H = axisY + 56;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="cbd-title cbd-desc">
  <title id="cbd-title">Resident, on-demand, and dropped tokens: a real chaff profile</title>
  <desc id="cbd-desc">A horizontal bar chart with three bands, drawn to scale from a real chaff analysis of the committed fixtures/case-study/before context set (o200k_base tokenizer, --today ${CASE_STUDY_TODAY}). Resident: ${fmt(resident)} ref tokens across ${String(residentFiles)} file(s); this content loads into the model's context on every turn, filled solid. On-demand: ${fmt(onDemand)} ref tokens across ${String(onDemandFiles)} file(s); this content loads only when a path-scoped rule matches the file being worked on, drawn as an outline. Dropped: ${fmt(dropped)} ref tokens; content past MEMORY.md's documented 200-line read limit that is silently cut and never reaches the model at all, filled amber, the one amber element in this diagram. Bars are linearly proportional to token count against a shared 0-${fmt(scaleMax)} scale; the two smaller bands use a minimum visible width for legibility, and the exact count is always printed as a label regardless of bar width. Reproduce with chaff analyze --today ${CASE_STUDY_TODAY} against fixtures/case-study/before.</desc>
  <rect width="${W}" height="${H}" fill="${PAPER}"/>
  <text x="${chartLeft}" y="40" font-family="${MONO}" font-size="12" fill="${AMBER}" letter-spacing="0.08em">CHAFF'S OWN CASE-STUDY FIXTURE, BEFORE THE FIX</text>
  <text x="${chartLeft}" y="62" font-family="${MONO}" font-size="13" fill="${INK}" fill-opacity="0.65">resident vs. on-demand vs. dropped &#8212; ${esc(tokenizer)} ref tokens, one real file set</text>
  ${rows.join("\n")}
  <line x1="${chartLeft}" y1="${(axisY - 10).toFixed(1)}" x2="${chartRight}" y2="${(axisY - 10).toFixed(1)}" stroke="${INK}" stroke-width="1.5"/>
  ${gridLines.join("\n  ")}
  <text x="${chartRight}" y="${(axisY + 26).toFixed(1)}" text-anchor="end" font-family="${MONO}" font-size="10" fill="${INK}" fill-opacity="0.5">ref tok (${esc(tokenizer)})</text>
</svg>
`;
}

async function main() {
  const args = Object.fromEntries(
    process.argv.slice(2).map((a) => {
      const [k, v] = a.replace(/^--/, "").split("=");
      return [k, v ?? true];
    })
  );
  const outDir = args.out ? path.resolve(String(args.out)) : path.join(repoRoot, "apps", "web", "public", "diagram");

  const profile = await computeProfile();
  const svg = buildSvg(profile);

  mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, "context-bands.svg");
  writeFileSync(outFile, svg);

  console.log(
    `diagram: resident=${String(profile.resident)} onDemand=${String(profile.onDemand)} dropped=${String(profile.dropped)} (${profile.tokenizer}) -> ${outFile}`
  );
}

await main();
