import type { Metadata } from "next";

import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { SITE } from "@/lib/site";

import "./globals.css";

const description = SITE.tagline;

export const metadata: Metadata = {
  metadataBase: new URL("https://chaff-xi.vercel.app"),
  title: {
    default: `${SITE.name} — deterministic static analysis for agent context files`,
    template: `%s · ${SITE.name}`,
  },
  description,
  icons: {
    icon: "/brand/favicon.svg",
  },
  openGraph: {
    title: `${SITE.name} — deterministic static analysis for agent context files`,
    description,
    url: "https://chaff-xi.vercel.app",
    siteName: SITE.name,
    images: ["/brand/og.svg"],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE.name} — deterministic static analysis for agent context files`,
    description,
    images: ["/brand/og.svg"],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col">
        <Header />
        <main className="flex-1 w-full">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
