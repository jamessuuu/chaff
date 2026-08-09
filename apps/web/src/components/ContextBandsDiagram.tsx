import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * The mechanism diagram (DESIGN-DIRECTION.md): resident vs. on-demand vs.
 * dropped, three bands sized to real token counts. Inlined directly into the
 * page (not an <img src>) so the SVG's own <title>/<desc> are part of the
 * accessibility tree — an externally-referenced <img> only exposes its `alt`
 * text, never the file's internal title/desc. The markup is read verbatim
 * from the committed, generator-produced file (scripts/diagram.mjs), so the
 * inline copy can never diverge from what `pnpm ci:diagram-drift` checks —
 * there is exactly one artifact, read in two places.
 */
export function ContextBandsDiagram(): React.JSX.Element {
  const svgPath = path.join(process.cwd(), "public", "diagram", "context-bands.svg");
  const svg = readFileSync(svgPath, "utf8");
  return <div className="[&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />;
}
