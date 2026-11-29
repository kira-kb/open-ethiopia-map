import React from "react";
import Link from "next/link";
import { ENDPOINTS, docsHref, playgroundHref } from "@/lib/developer-content";

const FEATURED_IDS = [
  "autocomplete",
  "reverse-geocode",
  "nearby",
  "route",
  "matrix",
  "place-details",
  "place-hierarchy",
  "style",
  "dispatch-nearby",
  "route-session-create",
  "locations-ingest",
  "health-ready",
];

export function ApiEndpoints() {
  const featured = FEATURED_IDS.flatMap((id) => {
    const endpoint = ENDPOINTS.find((item) => item.id === id);
    return endpoint ? [endpoint] : [];
  });

  return (
    <section className="dev-section" id="reference">
      <div className="dev-section-head">
        <div>
          <span className="dev-eyebrow">API surface</span>
          <h2 className="dev-section-title">Real endpoints, with limits attached</h2>
        </div>
        <div className="dev-inline">
          <Link href="/docs#api-reference" className="dev-button dev-button-secondary">
            Open API reference
          </Link>
          <Link href="/playground" className="dev-button dev-button-quiet">
            Open playground
          </Link>
        </div>
      </div>

      <div className="dev-card" style={{ overflowX: "auto" }}>
        <table className="dev-table">
          <thead>
            <tr>
              <th>Method</th>
              <th>Endpoint</th>
              <th>Access</th>
              <th>Permission</th>
              <th>Rate limit</th>
              <th>Links</th>
            </tr>
          </thead>
          <tbody>
            {featured.map((endpoint) => (
              <tr key={endpoint.id}>
                <td>
                  <span className="dev-tag">{endpoint.method}</span>
                </td>
                <td>
                  <code>{endpoint.path}</code>
                  <div className="dev-muted" style={{ marginTop: "0.2rem" }}>
                    {endpoint.title}
                  </div>
                </td>
                <td>
                  <span className={`dev-access dev-access-${endpoint.access}`}>{endpoint.access}</span>
                </td>
                <td className="dev-muted">{endpoint.permission}</td>
                <td className="dev-muted">{endpoint.rateLimit}</td>
                <td>
                  <div className="dev-inline">
                    <Link href={docsHref(endpoint.id)} className="dev-muted">
                      Docs
                    </Link>
                    <Link href={playgroundHref(endpoint.id)} className="dev-muted">
                      Try
                    </Link>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="dev-muted" style={{ marginTop: "1rem" }}>
        Public keys work for search, geocoding, nearby, place details, map assets, compute-only routing, and matrix calls.
        Service and admin endpoints are documented and testable as guided requests; a browser key intentionally receives
        401 or 403 for those scopes. All {ENDPOINTS.length} endpoints are in the{" "}
        <Link href="/docs#api-reference" className="dev-link">full reference</Link>.
      </p>
    </section>
  );
}
