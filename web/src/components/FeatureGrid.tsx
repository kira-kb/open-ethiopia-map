import React from "react";
import Link from "next/link";
import { PUBLIC_KEY_PREFIX } from "@/lib/developer-content";

const SCOPE_ITEMS = [
  {
    label: "Validated coverage",
    title: "Honest by area",
    description:
      "Addis Ababa is the validated named area used in this site's examples. The service does not claim nationwide coverage from these samples.",
    detail: "Read the scope notes",
    href: "/docs#quickstart",
  },
  {
    label: "Routing",
    title: "Profiles with clear limits",
    description:
      "OSRM is the bundled motorized engine and GraphHopper is the fallback when configured. Cycling and walking use capable providers instead of being remapped to driving.",
    detail: "See routing parameters",
    href: "/docs#api-reference",
  },
  {
    label: "Gazetteer",
    title: "Records, not polygons",
    description:
      "Place details and hierarchy endpoints return verified records and point-to-record administrative evidence. No polygon containment is claimed.",
    detail: "Inspect gazetteer endpoints",
    href: "/docs#api-reference",
  },
  {
    label: "Keys",
    title: "Read and write are separate",
    description: `Public keys (${PUBLIC_KEY_PREFIX}…) are origin-restricted and may include compute-only route:write for POST /route. Service/admin operations stay on a trusted backend.`,
    detail: "Review authentication",
    href: "/docs#quickstart",
  },
  {
    label: "Route sessions",
    title: "Audit-ready where integrated",
    description:
      "Delivery-integrated flows can use canonical route sessions with immutable revisions and history. Planned geometry and actual tracking remain separate.",
    detail: "Open the portal",
    href: "/portal",
  },
  {
    label: "Operations",
    title: "Visible limits and health",
    description:
      "Rate limits are applied per tenant and key. Liveness and readiness probes expose process and dependency state without a browser secret.",
    detail: "Check operational details",
    href: "/docs#limits-and-errors",
  },
];

export function FeatureGrid() {
  return (
    <section className="dev-section" id="scope">
      <div className="dev-section-head">
        <div>
          <span className="dev-eyebrow">Technical scope</span>
          <h2 className="dev-section-title">What is real today</h2>
        </div>
        <p className="dev-section-note">
          This section describes active contracts only. It avoids apply, import, and coverage claims that the service does
          not implement here.
        </p>
      </div>

      <div className="dev-grid dev-grid-3">
        {SCOPE_ITEMS.map((item) => (
          <div key={item.title} className="dev-card dev-stack">
            <div>
              <span className="dev-label">{item.label}</span>
              <h3 style={{ fontSize: "0.98rem", fontWeight: 600 }}>{item.title}</h3>
            </div>
            <p className="dev-muted">{item.description}</p>
            <div className="dev-divider" style={{ margin: "auto 0 0" }} />
            <Link href={item.href} className="dev-button dev-button-quiet" style={{ padding: 0, minHeight: "auto" }}>
              {item.detail}
            </Link>
          </div>
        ))}
      </div>
    </section>
  );
}
