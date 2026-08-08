// Measures the gzipped size of the o200k_base rank-table chunk (SPEC §10:
// "measure the gzipped size at M6 and publish it in the README"). Run after
// `pnpm --filter @chaff/web build`.
//
// Method: the rank table is dynamically imported ONLY inside the Worker
// (apps/web/src/app/analyze/worker.ts), so it must be the one static-export
// JS chunk under out/_next/static that no page's HTML statically references
// (every other chunk is either an initial page bundle or a
// modulepreload-linked dependency of one). We find the biggest such
// "orphan" chunk and sanity-check that it is plausibly the rank table
// (multiple hundred KB, not a coincidental small chunk) rather than hard-
// coding a content-hashed filename that changes every build.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { gzipSync } from "node:zlib";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = fileURLToPath(new URL("..", import.meta.url));
const outDir = path.join(webRoot, "out");
const chunksDir = path.join(outDir, "_next", "static", "chunks");

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (p.endsWith(".js")) out.push(p);
  }
  return out;
}

function allHtmlFiles(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) allHtmlFiles(p, out);
    else if (p.endsWith(".html")) out.push(p);
  }
  return out;
}

function main() {
  const chunkFiles = walk(chunksDir);
  const htmlFiles = allHtmlFiles(outDir);

  const referenced = new Set();
  for (const html of htmlFiles) {
    const text = readFileSync(html, "utf8");
    for (const m of text.matchAll(/(?:src|href)="([^"]*\/_next\/static\/chunks\/[^"]+\.js)"/g)) {
      referenced.add(path.basename(m[1]));
    }
  }

  const orphans = chunkFiles
    .map((f) => ({ file: f, name: path.basename(f), bytes: statSync(f).size }))
    .filter((c) => !referenced.has(c.name))
    .sort((a, b) => b.bytes - a.bytes);

  const candidate = orphans[0];
  if (candidate === undefined) {
    console.error("measure-worker-size: no orphan (dynamically-imported-only) chunk found. Did the build run?");
    process.exit(1);
  }
  if (candidate.bytes < 500_000) {
    console.error(
      `measure-worker-size: largest orphan chunk (${candidate.name}, ${String(candidate.bytes)} bytes) is too small to plausibly be the o200k_base rank table — investigate before trusting this number.`
    );
    process.exit(1);
  }

  const raw = readFileSync(candidate.file);
  const gz = gzipSync(raw, { level: 9 });

  const fmtKb = (n) => `${(n / 1024).toFixed(1)} KB`;
  const fmtMb = (n) => `${(n / 1024 / 1024).toFixed(2)} MB`;

  console.log(`o200k_base rank-table chunk: ${candidate.name}`);
  console.log(`  raw:   ${String(raw.length)} bytes (${fmtMb(raw.length)})`);
  console.log(`  gzip:  ${String(gz.length)} bytes (${fmtKb(gz.length)})`);
  console.log(`  never referenced by any page HTML — confirmed dynamic-import-only.`);
}

main();
