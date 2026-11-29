import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Open Ethiopia Map — Maps and routing for developers",
  description:
    "Developer-facing map and routing service with place search, reverse geocoding, nearby lookup, road routing, read-only gazetteer records, and MapLibre assets. Examples use Addis Ababa, the validated named area.",
  keywords: [
    "Ethiopia map",
    "Addis Ababa routing",
    "MapLibre Ethiopia",
    "OSRM Ethiopia",
    "Ethiopian geocoding",
    "reverse geocode Addis Ababa",
    "Ethiopia logistics",
  ],
  authors: [{ name: "Open Ethiopia Map Contributors" }],
  openGraph: {
    title: "Open Ethiopia Map — Maps and routing for developers",
    description:
      "Place search, road routing, read-only gazetteer records, and MapLibre assets with Addis-validated examples.",
    siteName: "Open Ethiopia Map",
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Open Ethiopia Map — Maps and routing for developers",
    description:
      "Place search, road routing, read-only gazetteer records, and MapLibre assets with Addis-validated examples.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Keep browser builds free of external font requests. globals.css uses
  // system font stacks with local fallbacks; no Google assets are loaded.
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
