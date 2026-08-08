// BRAND-KIT: "deterministic scripts/brand.mjs ... generating the assets ...
// build-time OG image". CI regenerates the committed brand assets and fails
// on any diff — brand.mjs is deterministic (no Math.random, no webfont, no
// date stamping) by construction, so a diff here means either the generator
// or the committed assets drifted from each other, and someone needs to
// notice before it ships.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const committedDir = path.join(repoRoot, "apps", "web", "public", "brand");
const generatorPath = path.join(repoRoot, "scripts", "brand.mjs");

const tmp = mkdtempSync(path.join(tmpdir(), "chaff-brand-drift-"));
try {
  execFileSync(process.execPath, [generatorPath, "--project=chaff", `--out=${tmp}`], { stdio: "pipe" });

  const committed = new Set(readdirSync(committedDir));
  const generated = new Set(readdirSync(tmp));

  let failed = false;
  for (const name of generated) {
    if (!committed.has(name)) {
      console.error(`FAIL brand-drift: generator emits ${name}, not committed in apps/web/public/brand/`);
      failed = true;
      continue;
    }
    const a = readFileSync(path.join(tmp, name));
    const b = readFileSync(path.join(committedDir, name));
    if (!a.equals(b)) {
      console.error(`FAIL brand-drift: apps/web/public/brand/${name} differs from a fresh generator run`);
      failed = true;
    }
  }
  for (const name of committed) {
    if (!generated.has(name)) {
      console.error(`FAIL brand-drift: apps/web/public/brand/${name} is committed but the generator no longer emits it`);
      failed = true;
    }
  }

  if (failed) {
    console.error('brand-drift: run "pnpm brand" and commit the result.');
    process.exit(1);
  }
  console.log(`ok   brand-drift: apps/web/public/brand/ matches a fresh generator run (${String(committed.size)} files)`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
