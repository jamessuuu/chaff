import { createRequire } from "node:module";

import type { NextConfig } from "next";

const require = createRequire(import.meta.url);

/**
 * SPEC §5/§11: apps/web ships ZERO server functions — no route handlers, no
 * middleware, no runtime image optimization, everything prerendered.
 * `output: "export"` is the guarantee, not a claim: it makes Next.js refuse
 * to build anything that would require a server (dynamic route handlers,
 * middleware, the image-optimization API) and instead emit a plain static
 * `out/` directory. The zero-functions CI gate (scripts/assert-zero-functions.mjs)
 * re-verifies this from the build output rather than trusting this file alone.
 */
const nextConfig: NextConfig = {
  output: "export",
  images: {
    unoptimized: true,
  },
  // `chaff` resolves ("exports" field) to its TypeScript SOURCE in this
  // workspace (dist/ is the published-package shape only) — NodeNext-style
  // relative imports there end in ".js" for files that are actually ".ts".
  // transpilePackages runs Next's own resolve+transform pipeline over the
  // package instead of treating it as opaque node_modules, which is what
  // makes that resolution work.
  transpilePackages: ["chaff"],
  webpack: (config: { resolve: { extensionAlias?: Record<string, string[]>; alias?: Record<string, string> } }) => {
    // The other half of the ".js" specifier -> ".ts" file fix: webpack must
    // also try the TS extensions when a ".js" import doesn't literally
    // exist. Building with `next build --webpack` (this app's build script)
    // makes this config authoritative — Turbopack ignores it.
    config.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] };

    // `decode-named-character-reference` (a micromark/mdast-util-from-
    // markdown transitive dependency the markdown parser needs) ships a
    // "browser" conditional export that calls `document.createElement` at
    // MODULE SCOPE to decode HTML entities via the DOM. Webpack resolves
    // that condition for every client bundle it builds, including the
    // /analyze Worker chunk — and a Worker has no `document`, so importing
    // "chaff/browser" there threw a bare ReferenceError before any analysis
    // could run. The package's own exports map lists a "worker" condition
    // for exactly this case, pointing at a DOM-free implementation — but
    // Next's single webpack config has no way to apply a different
    // condition to one chunk. Aliasing to the package's Node-resolved path
    // (which naturally picks the DOM-free "default" export, since Node
    // never sets a "browser"/"worker" condition) sidesteps the ambiguity
    // for good: the same DOM-free code now runs identically in Node, the
    // Worker, and a real browser main thread — which is the actual
    // isomorphism guarantee this app depends on.
    config.resolve.alias = {
      ...config.resolve.alias,
      "decode-named-character-reference$": require.resolve("decode-named-character-reference"),
    };
    return config;
  },
};

export default nextConfig;
