import type { Metadata } from "next";

/**
 * Shared, production-facing SEO content.
 *
 * This file intentionally avoids SDK/library-led language. The site is
 * described by the outcomes it provides, and coverage claims stay bounded to
 * the Addis Ababa-validated examples rather than implying nationwide data.
 */

export const SITE_URL = "https://open-ethiopia-map.vercel.app";
export const SITE_NAME = "Open Ethiopia Map";

export const SITE_SEO = {
  name: SITE_NAME,
  title: "Open Ethiopia Map — Ethiopia Map & Routing API",
  description:
    "Build Ethiopia location flows with place search, reverse geocoding, nearby lookup, road routing, and delivery route sessions. Honest Addis-validated data.",
  shortDescription:
    "Ethiopia-focused map, routing, and location intelligence APIs with production access controls.",
  keywords: [
    "Ethiopia map API",
    "Ethiopia routing API",
    "Addis Ababa map API",
    "Addis Ababa routing",
    "Ethiopian place search",
    "Ethiopia reverse geocoding",
    "Ethiopia geocoding API",
    "Ethiopia location intelligence",
    "Ethiopia delivery routing",
    "bajaj routing Ethiopia",
    "Ethiopian address lookup",
    "Ethiopia vector map tiles",
    "Ethiopia logistics maps",
  ],
  locale: "en_US",
  type: "website",
} as const;

export interface PageSeo {
  title: string;
  description: string;
  path: string;
  keywords: readonly string[];
  index?: boolean;
}

export const PAGE_SEO = {
  home: {
    title: "Ethiopia Map & Routing API",
    description: SITE_SEO.description,
    path: "/",
    keywords: SITE_SEO.keywords,
  },
  docs: {
    title: "API Reference & Integration Guides",
    description:
      "Explore the full Open Ethiopia Map contract: authentication, place search, routing profiles, route sessions, rate limits, errors, and examples.",
    path: "/docs",
    keywords: [
      "Ethiopia API reference",
      "Addis Ababa routing API docs",
      "Ethiopia geocoding docs",
      "Ethiopia map authentication",
      "Ethiopia route session API",
    ],
  },
  components: {
    title: "Integration Patterns",
    description:
      "Production UI patterns for search, routing, dispatch, route sessions, saved places, and map layers, backed by one documented API catalog.",
    path: "/components",
    keywords: [
      "Ethiopia map integration",
      "Ethiopia routing UI patterns",
      "Ethiopia location search components",
      "Addis Ababa delivery map UI",
    ],
  },
  playground: {
    title: "Live API Playground",
    description:
      "Test documented Ethiopia map and routing endpoints against the live service and inspect exact responses, headers, status codes, and timings.",
    path: "/playground",
    keywords: [
      "Ethiopia map API playground",
      "Test Addis Ababa routing API",
      "Ethiopia geocoding requests",
    ],
  },
  portal: {
    title: "Developer Portal & API Keys",
    description:
      "Manage origin-restricted public keys, rotate secrets, and control scopes, limits, and allowed origins for your Ethiopia map integration.",
    path: "/portal",
    keywords: ["Ethiopia map API keys", "Developer portal", "API key scopes and limits"],
    index: false,
  },
} as const satisfies Record<string, PageSeo>;

export function pageTitle(title: string): string {
  return `${title} | ${SITE_NAME}`;
}

export function pageMetadata(page: PageSeo): Metadata {
  const title = pageTitle(page.title);
  const index = page.index !== false;

  return {
    title: page.title,
    description: page.description,
    keywords: [...page.keywords],
    alternates: { canonical: page.path },
    robots: { index, follow: true },
    openGraph: {
      title,
      description: page.description,
      url: page.path,
      siteName: SITE_NAME,
      locale: SITE_SEO.locale,
      type: SITE_SEO.type,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: page.description,
    },
  };
}

export const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      name: SITE_NAME,
      url: SITE_URL,
      description: SITE_SEO.description,
      inLanguage: ["en", "am"],
    },
    {
      "@type": "WebApplication",
      name: SITE_NAME,
      url: SITE_URL,
      description: SITE_SEO.description,
      applicationCategory: "DeveloperApplication",
      operatingSystem: "Web",
      keywords: SITE_SEO.keywords.join(", "),
      featureList: [
        "Place search and autocomplete",
        "Reverse geocoding",
        "Nearby landmark lookup",
        "Road routing for multiple travel profiles",
        "Distance matrix and dispatch candidate search",
        "Immutable delivery route sessions",
        "English and Amharic map labels",
        "Origin-restricted public API keys",
      ],
    },
  ],
} as const;
