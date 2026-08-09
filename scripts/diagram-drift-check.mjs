// CI drift check for the mechanism diagram (DESIGN-DIRECTION.md), mirroring
// scripts/brand-drift-check.mjs: regenerate scripts/diagram.mjs's output
// into a scratch directory and fail if it differs from the committed
// apps/web/public/diagram/context-bands.svg. diagram.mjs computes its three
// numbers from the committed fixtures/case-study/before/ set every run, so a
// diff here means either the fixture changed and the diagram was not
// regenerated, or the generator itself drifted — either way, someone needs
// to notice before the page ships a number the repo can no longer reproduce.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const committedFile = path.join(repoRoot, "apps", "web", "public", "diagram", "context-bands.svg");
const generatorPath = path.join(repoRoot, "scripts", "diagram.mjs");

const tmp = mkdtempSync(path.join(tmpdir(), "chaff-diagram-drift-"));
try {
  execFileSync(process.execPath, [generatorPath, `--out=${tmp}`], { stdio: "pipe" });

  const generatedFile = path.join(tmp, "context-bands.svg");
  const a = readFileSync(generatedFile);
  const b = readFileSync(committedFile);

  if (!a.equals(b)) {
    console.error("FAIL diagram-drift: apps/web/public/diagram/context-bands.svg differs from a fresh generator run.");
    console.error('diagram-drift: run "pnpm diagram" and commit the result.');
    process.exit(1);
  }
  console.log("ok   diagram-drift: apps/web/public/diagram/context-bands.svg matches a fresh generator run");
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
