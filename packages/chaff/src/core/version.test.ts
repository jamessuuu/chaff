// Tests are exempt from the src/core no-node-builtins rule (they never ship);
// this one exists precisely to bridge core's no-I/O constant to the manifest.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { CHAFF_VERSION } from "./version.js";

describe("CHAFF_VERSION", () => {
  it("matches packages/chaff/package.json (core cannot read it at runtime)", () => {
    const manifestPath = fileURLToPath(new URL("../../package.json", import.meta.url));
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { version: string };
    expect(CHAFF_VERSION).toBe(manifest.version);
  });
});
