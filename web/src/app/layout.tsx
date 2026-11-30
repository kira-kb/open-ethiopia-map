import type { Metadata } from "next";
import "./globals.css";
import {
  PAGE_SEO,
  SITE_NAME,
  SITE_SEO,
  SITE_URL,
  STRUCTURED_DATA,
  pageTitle,
} from "@/lib/seo";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: SITE_SEO.title,
    template: `%s | ${SITE_NAME}`,
  },
  description: SITE_SEO.description,
  applicationName: SITE_NAME,
  category: "Ethiopia maps and routing",
  keywords: [...SITE_SEO.keywords],
  authors: [{ name: "Habesha Maps Contributors" }],
  creator: "Habesha Maps Contributors",
  publisher: "Habesha Maps Contributors",
  icons: {
    icon: [{ url: "/logo.png", type: "image/png" }],
    shortcut: ["/logo.png"],
    apple: [{ url: "/logo.png", type: "image/png" }],
  },
  alternates: { canonical: "/" },
  openGraph: {
    title: SITE_SEO.title,
    description: SITE_SEO.description,
    url: "/",
    siteName: SITE_NAME,
    locale: SITE_SEO.locale,
    type: SITE_SEO.type,
  },
  twitter: {
    card: "summary_large_image",
    title: pageTitle(PAGE_SEO.home.title),
    description: SITE_SEO.description,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large" },
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Keep browser builds free of external font requests. globals.css uses
  // system font stacks with local fallbacks; no Google assets are loaded.
  const structuredData = JSON.stringify(STRUCTURED_DATA).replace(/</g, "\\u003c");

  return (
    <html lang="en">
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: structuredData }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
