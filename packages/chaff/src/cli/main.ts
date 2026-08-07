#!/usr/bin/env node
/**
 * bin `chaff` — the only file in the repo allowed to touch process.exit /
 * env / cwd (SPEC §4).
 */
import { runCli } from "./run.js";

const code = await runCli(process.argv.slice(2), {
  stdout: (chunk) => {
    process.stdout.write(chunk);
  },
  stderr: (chunk) => {
    process.stderr.write(chunk);
  },
  cwd: process.cwd(),
  env: process.env,
});
process.exit(code);
