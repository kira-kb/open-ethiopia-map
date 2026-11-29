import React from "react";
import Link from "next/link";
import { DeveloperMap, DeveloperMapPoint } from "@/components/dev/DeveloperMap";
import { API_BASE } from "@/lib/developer-content";
import { DEMO_ROUTES, buildMapStyleUrl } from "@/lib/api-config";

const STYLE_URL = buildMapStyleUrl(API_BASE, "dark", { lang: "en", showMainRoads: false });

const HERO_POINTS: DeveloperMapPoint[] = [
  { id: "meskel", lng: 38.7578, lat: 8.9806, label: "Meskel Square", tone: "cyan" },
  { id: "bole", lng: 38.7877, lat: 8.9961, label: "Bole Medhanialem", tone: "emerald" },
  { id: "airport", lng: 38.797355, lat: 8.985731, label: "Bole Airport", tone: "amber" },
];

const HERO_ROUTE = DEMO_ROUTES[0].fallbackCoordinates;

export function Hero() {
  return (
    <section className="dev-heading" style={{ marginBottom: 0 }}>
      <div className="dev-grid dev-grid-2" style={{ alignItems: "center", gap: "2rem" }}>
        <div className="dev-stack" style={{ gap: "1.1rem" }}>
          <span className="dev-eyebrow">Maps and routing for developers</span>
          <h1 className="dev-title" style={{ fontSize: "clamp(2rem, 3.8vw, 3rem)" }}>
            Ship location flows with real Addis Ababa data
          </h1>
          <p className="dev-lede">
            Open Ethiopia Map exposes place search, reverse geocoding, nearby lookup, road routing, read-only gazetteer
            records, MapLibre assets, and health checks. Addis Ababa is the validated named area used throughout this
            site; these examples are not a nationwide coverage claim.
          </p>

          <div className="dev-meta">
            <Link href="/docs" className="dev-button">
              Docs &amp; API reference
            </Link>
            <Link href="/components" className="dev-button dev-button-secondary">
              Integration catalog
            </Link>
            <Link href="/playground" className="dev-button dev-button-quiet">
              Playground
            </Link>
            <Link href="/portal" className="dev-button dev-button-quiet">
              Portal
            </Link>
          </div>

          <div className="dev-inline">
            <span className="dev-tag">MapLibre GL</span>
            <span className="dev-tag">JSON responses</span>
            <span className="dev-tag">Origin-scoped public keys</span>
          </div>
        </div>

        <div className="dev-stack">
          <div className="dev-card" style={{ padding: "0.65rem" }}>
            <DeveloperMap
              styleUrl={STYLE_URL}
              points={HERO_POINTS}
              route={HERO_ROUTE}
              center={[38.777, 8.99]}
              zoom={12.5}
              minHeight={430}
            />
          </div>
          <p className="dev-muted">
            The map uses the API style endpoint. Markers and the route line are local samples for preview only.
          </p>
        </div>
      </div>
    </section>
  );
}
