import type { MetadataRoute } from "next";

import { SITE } from "@/lib/site";

// Required under output: "export" — otherwise Next treats this route as
// dynamic and the static export build fails. The manifest has no dynamic
// data (no headers()/cookies()), so force-static is honest, not a workaround.
export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "chaff — deterministic static analysis for agent context files",
    short_name: "chaff",
    description: SITE.tagline,
    start_url: "/",
    display: "standalone",
    theme_color: "#FAF7F2",
    background_color: "#FAF7F2",
    icons: [
      { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
