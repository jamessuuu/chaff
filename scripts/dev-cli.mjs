// Dev driver: run the TS CLI with an explicit cwd.
// Usage: node scripts/dev-cli.mjs <cwd> <args...>
import { register } from "tsx/esm/api";
register();
const { runCli } = await import("../packages/chaff/src/index.js");
const [cwd, ...args] = process.argv.slice(2);
const code = await runCli(args, {
  stdout: (c) => process.stdout.write(c),
  stderr: (c) => process.stderr.write(c),
  cwd,
});
process.exit(code);
