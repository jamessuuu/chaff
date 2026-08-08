// SPEC §4 publish shape — verify that `pnpm pack` produces a tarball whose
// package.json exports resolve to dist/, not src/ (publishConfig rewrite).
// Run after `pnpm -r build`. Fails loudly; CI treats a non-zero exit as red.
// @chaff/evidence is private and never packed, so only the published package
// is checked.
//
// SPEC §13 M7: also proves `npx chaff@1 ...` would work from a clean
// directory BEFORE publication — `npm install <tarball>` into a scratch
// project with none of this monorepo's workspace symlinks, then runs the
// INSTALLED bin's `analyze` command (offline, no fixtures module needed) on
// a fixture written inline. This is the one check the exports/bin
// inspection above cannot do: it proves the tarball's `files` entry
// actually SHIPS everything the CLI needs at runtime (including the
// `dependencies` — commander/gpt-tokenizer/mdast-util-*/yaml/zod —
// resolving for real, not via this repo's hoisted node_modules) and that
// the installed bin file actually executes and prints the right thing.
import { execFileSync, execSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const packages = ["packages/chaff"];

let failed = false;
for (const pkg of packages) {
  const tmp = mkdtempSync(join(tmpdir(), "chaff-pack-"));
  try {
    const out = execSync(`pnpm pack --pack-destination "${tmp}"`, {
      cwd: pkg,
      encoding: "utf8",
    }).trim();
    const tarball = out.split("\n").at(-1);
    // Extract with a RELATIVE path from inside tmp: GNU tar on Windows
    // interprets "C:" in an absolute path as a remote host ("Cannot connect").
    const tarballName = tarball.replace(/\\/g, "/").split("/").at(-1);
    execSync(`tar -xzf "${tarballName}"`, { cwd: tmp });
    const manifest = JSON.parse(readFileSync(join(tmp, "package", "package.json"), "utf8"));
    const exportsField = JSON.stringify(manifest.exports ?? {});
    if (exportsField.includes("src/")) {
      console.error(`FAIL ${pkg}: packed exports still point at src/ -> ${exportsField}`);
      failed = true;
    } else if (!exportsField.includes("dist/")) {
      console.error(`FAIL ${pkg}: packed exports do not point at dist/ -> ${exportsField}`);
      failed = true;
    } else {
      console.log(`ok   ${pkg}: packed exports -> dist/`);
    }
    // The CLI bin must point into dist/ AND the file must actually be in the
    // tarball — a bin that resolves to a missing file is a broken `npx chaff`.
    const binField = JSON.stringify(manifest.bin ?? {});
    if (binField.includes("src/")) {
      console.error(`FAIL ${pkg}: packed bin still points at src/ -> ${binField}`);
      failed = true;
    }
    for (const [binName, binPath] of Object.entries(manifest.bin ?? {})) {
      if (!binPath.startsWith("./dist/") && !binPath.startsWith("dist/")) {
        console.error(`FAIL ${pkg}: bin "${binName}" points outside dist/ -> ${binPath}`);
        failed = true;
        continue;
      }
      try {
        statSync(join(tmp, "package", binPath));
        console.log(`ok   ${pkg}: bin "${binName}" -> ${binPath} (present in tarball)`);
      } catch {
        console.error(`FAIL ${pkg}: bin "${binName}" -> ${binPath} missing from tarball`);
        failed = true;
      }
    }

    if (pkg === "packages/chaff") {
      const tarballPath = join(tmp, tarballName);
      if (!smokeTestPackedTarball(tarballPath)) failed = true;
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
process.exit(failed ? 1 : 0);

/**
 * `npm install <tarball>` into a directory with NONE of this monorepo's
 * workspace symlinks or hoisted devDependencies, then run the installed
 * bin's `analyze` command against a minimal fixture written directly here
 * (a single CLAUDE.md with a broken @-import — the same shape run.test.ts
 * uses, chosen so this check has zero dependency on evals/ fixture layout).
 * Returns true on success.
 */
function smokeTestPackedTarball(tarballPath) {
  const scratchDir = mkdtempSync(join(tmpdir(), "chaff-pack-check-install-"));
  const fixtureDir = mkdtempSync(join(tmpdir(), "chaff-pack-check-fixture-"));
  try {
    writeFileSync(
      join(scratchDir, "package.json"),
      JSON.stringify({ name: "chaff-pack-check-scratch", private: true, version: "0.0.0" }, null, 2)
    );
    execSync(`npm install "${tarballPath.replace(/\\/g, "/")}" --no-audit --no-fund --silent`, {
      cwd: scratchDir,
      encoding: "utf8",
      stdio: "pipe",
    });

    const installedManifest = JSON.parse(
      readFileSync(join(scratchDir, "node_modules", "chaff", "package.json"), "utf8")
    );
    const binRelative = installedManifest.bin?.chaff;
    if (typeof binRelative !== "string") {
      console.error("FAIL packages/chaff: installed package.json has no bin.chaff entry");
      return false;
    }
    const installedBin = join(scratchDir, "node_modules", "chaff", binRelative);
    statSync(installedBin); // throws if the file did not actually ship

    // A known, deterministic finding (SPEC §9: a broken @-import target).
    writeFileSync(join(fixtureDir, "CLAUDE.md"), "see @docs/missing.md\n", "utf8");

    let stdout;
    let exitCode;
    try {
      stdout = execFileSync(
        process.execPath,
        [installedBin, "analyze", "CLAUDE.md", "--today", "2026-01-01", "--json"],
        { encoding: "utf8", cwd: fixtureDir }
      );
      exitCode = 0;
    } catch (error) {
      // A non-zero exit IS the expected outcome here (default --fail-on
      // enforced, and the fixture has one enforced finding) — inspect
      // stdout/status rather than treating every throw as a failure.
      if (error && typeof error === "object" && "stdout" in error) {
        stdout = String(error.stdout ?? "");
        exitCode = error.status;
      } else {
        throw error;
      }
    }
    return checkAnalyzeOutput(stdout, exitCode);
  } catch (error) {
    console.error(`FAIL packages/chaff: tarball smoke test threw: ${String(error)}`);
    return false;
  } finally {
    rmSync(scratchDir, { recursive: true, force: true });
    rmSync(fixtureDir, { recursive: true, force: true });
  }
}

function checkAnalyzeOutput(stdout, exitCode) {
  const okExit = exitCode === 1; // SPEC §7: default --fail-on enforced
  const okContent = stdout.includes("import.broken-target") && stdout.includes('"tier": "enforced"');
  if (okExit && okContent) {
    console.log(
      "ok   packages/chaff: `npm install <tarball>` + installed `chaff analyze` in a clean scratch " +
        "dir reproduced the planted broken-import finding (exit 1, import.broken-target present)"
    );
    return true;
  }
  console.error(
    `FAIL packages/chaff: tarball smoke test — exit ${String(exitCode)} (want 1), ` +
      `output ${okContent ? "contained" : "did NOT contain"} the expected finding`
  );
  console.error(stdout);
  return false;
}
