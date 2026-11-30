"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { buildMapStyleUrl } from "@/lib/api-config";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { DeveloperMap } from "@/components/dev/DeveloperMap";
import { CodeBlock } from "@/components/dev/CodeBlock";
import { AgentSkillPanel } from "@/components/dev/AgentSkillPanel";
import { IntegrationExamples } from "@/components/dev/IntegrationExamples";
import {
  API_BASE,
  EMBEDDED_PUBLIC_KEY,
  ENDPOINTS,
  ENDPOINT_GROUPS,
  EndpointDoc,
  ERROR_RESPONSES,
  PUBLIC_KEY_PERMISSIONS,
  PUBLIC_KEY_PREFIX,
  RATE_LIMITS,
  REDIS_AGENT_SECTION,
  playgroundHref,
} from "@/lib/developer-content";

type CodeTab = "curl" | "fetch" | "response";
type GuideId =
  | "quickstart"
  | "auth"
  | "maps"
  | "profiles"
  | "limits"
  | "examples";

type DocsSelection =
  | { kind: "guide"; id: GuideId }
  | { kind: "endpoint"; id: string };

const STYLE_URL = buildMapStyleUrl(API_BASE, "dark", { lang: "en", showMainRoads: false });

const GUIDES: Array<{ id: GuideId; label: string; eyebrow: string; title: string; subtitle: string }> = [
  {
    id: "quickstart",
    label: "1. Quickstart",
    eyebrow: "Getting Started",
    title: "Quickstart Guide",
    subtitle: "Make your first place search or route request in under a minute.",
  },
  {
    id: "auth",
    label: "2. Authentication",
    eyebrow: "Security & Keys",
    title: "Authentication & API Keys",
    subtitle: "Understand browser-safe public keys, server keys, and admin tokens.",
  },
  {
    id: "maps",
    label: "3. Map Styles & Tiles",
    eyebrow: "Map Rendering",
    title: "Map Styles, Vector Tiles & Labels",
    subtitle: "Render fast, bilingual Ethiopian maps in English or Amharic.",
  },
  {
    id: "profiles",
    label: "4. Routing Profiles",
    eyebrow: "Navigation",
    title: "Travel Profiles & Reliability",
    subtitle: "How driving, bajaj, motorcycle, cycling, and walking routes are computed.",
  },
  {
    id: "limits",
    label: "5. Rate Limits & Errors",
    eyebrow: "Operations",
    title: "Rate Limits & Error Handling",
    subtitle: "Per-key quotas, standard error shapes, and troubleshooting.",
  },
  {
    id: "examples",
    label: "6. Code Examples",
    eyebrow: "Recipes",
    title: "Framework Integration Examples",
    subtitle: "Ready-to-use snippets for integrating Open Ethiopia Map.",
  },
];

const PROFILES = [
  { profile: "driving", provider: "OSRM motorized graph", note: "Default road routing for cars." },
  { profile: "bajaj", provider: "OSRM motorized graph", note: "Three-wheeler routing on the motorized graph." },
  { profile: "motorcycle", provider: "OSRM motorized graph", note: "Motorcycle routing on the motorized graph." },
  { profile: "cycling", provider: "GraphHopper bike", note: "Dedicated bike routing; never remapped to driving." },
  { profile: "walking", provider: "GraphHopper foot", note: "Dedicated pedestrian routing; preserves foot ETAs." },
];

function accessBadgeLabel(access: EndpointDoc["access"]): string {
  if (access === "public") return "Browser Ready";
  if (access === "keyless") return "Open";
  if (access === "service") return "Service Key";
  return "Admin Token";
}

function parseHashToSelection(hash: string): DocsSelection | null {
  const clean = hash.replace(/^#/, "").trim();
  if (!clean) return null;
  if (clean.startsWith("endpoint-")) {
    const id = clean.slice("endpoint-".length);
    if (ENDPOINTS.some((e) => e.id === id)) return { kind: "endpoint", id };
  }
  if (clean === "map-preview") return { kind: "guide", id: "maps" };
  if (clean === "routing-profiles") return { kind: "guide", id: "profiles" };
  if (clean === "limits-and-errors") return { kind: "guide", id: "limits" };
  if (clean === "integration-examples" || clean === "agent-skill") return { kind: "guide", id: "examples" };
  if (GUIDES.some((g) => g.id === clean)) return { kind: "guide", id: clean as GuideId };
  return null;
}

export default function DocsPage() {
  const [selection, setSelection] = useState<DocsSelection>({ kind: "guide", id: "quickstart" });
  const [sidebarQuery, setSidebarQuery] = useState("");
  const [codeTab, setCodeTab] = useState<CodeTab>("curl");
  const quickstartEndpoint = useMemo(() => ENDPOINTS.find((endpoint) => endpoint.id === "autocomplete")!, []);

  useEffect(() => {
    const applyHash = () => {
      const next = parseHashToSelection(window.location.hash);
      if (next) setSelection(next);
    };
    applyHash();
    window.addEventListener("hashchange", applyHash);
    return () => window.removeEventListener("hashchange", applyHash);
  }, []);

  function selectGuide(id: GuideId) {
    setSelection({ kind: "guide", id });
    window.history.replaceState(null, "", `#${id}`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function selectEndpoint(id: string) {
    setSelection({ kind: "endpoint", id });
    setCodeTab("curl");
    window.history.replaceState(null, "", `#endpoint-${id}`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const filteredGroups = useMemo(() => {
    const needle = sidebarQuery.trim().toLowerCase();
    return ENDPOINT_GROUPS.map((group) => ({
      group,
      endpoints: ENDPOINTS.filter((ep) => {
        if (ep.group !== group) return false;
        if (!needle) return true;
        return `${ep.title} ${ep.path} ${ep.method} ${ep.id}`.toLowerCase().includes(needle);
      }),
    })).filter((g) => g.endpoints.length > 0);
  }, [sidebarQuery]);

  const activeGuide =
    selection.kind === "guide" ? GUIDES.find((g) => g.id === selection.id) ?? GUIDES[0] : null;
  const activeGuideIndex = activeGuide ? GUIDES.findIndex((g) => g.id === activeGuide.id) : -1;
  const nextGuide = activeGuideIndex >= 0 && activeGuideIndex < GUIDES.length - 1 ? GUIDES[activeGuideIndex + 1] : null;
  const prevGuide = activeGuideIndex > 0 ? GUIDES[activeGuideIndex - 1] : null;

  const activeEndpoint =
    selection.kind === "endpoint" ? ENDPOINTS.find((e) => e.id === selection.id) ?? ENDPOINTS[0] : null;
  const activeEndpointIndex = activeEndpoint ? ENDPOINTS.findIndex((e) => e.id === activeEndpoint.id) : -1;
  const nextEndpoint =
    activeEndpointIndex >= 0 && activeEndpointIndex < ENDPOINTS.length - 1 ? ENDPOINTS[activeEndpointIndex + 1] : null;
  const prevEndpoint = activeEndpointIndex > 0 ? ENDPOINTS[activeEndpointIndex - 1] : null;

  return (
    <div className="dev-page" style={{ display: "flex", flexDirection: "column" }}>
      <Navbar />

      <div className="docs-shell">
        {/* Left Navigation Sidebar */}
        <aside className="docs-nav-sidebar" aria-label="Documentation navigation">
          <div className="docs-nav-section">
            <div className="dev-endpoint-group-title">Guides</div>
            {GUIDES.map((guide) => {
              const active = selection.kind === "guide" && selection.id === guide.id;
              return (
                <button
                  key={guide.id}
                  type="button"
                  className="docs-nav-link"
                  data-active={active}
                  onClick={() => selectGuide(guide.id)}
                >
                  {guide.label}
                </button>
              );
            })}
          </div>

          <div className="docs-nav-section">
            <div className="dev-endpoint-group-title" style={{ marginBottom: "0.35rem" }}>
              API Reference ({ENDPOINTS.length})
            </div>
            <input
              className="dev-input"
              type="search"
              placeholder="Filter endpoints…"
              value={sidebarQuery}
              onChange={(e) => setSidebarQuery(e.target.value)}
              style={{ padding: "0.4rem 0.6rem", fontSize: "0.78rem", marginBottom: "0.5rem" }}
            />

            <div className="dev-stack" style={{ gap: "0.85rem" }}>
              {filteredGroups.map(({ group, endpoints }) => (
                <div key={group} className="docs-nav-section">
                  <div className="docs-nav-group-label">{group}</div>
                  {endpoints.map((ep) => {
                    const active = selection.kind === "endpoint" && selection.id === ep.id;
                    return (
                      <button
                        key={ep.id}
                        type="button"
                        className="docs-nav-link docs-nav-endpoint"
                        data-active={active}
                        onClick={() => selectEndpoint(ep.id)}
                      >
                        <span className="dev-method">{ep.method}</span>
                        <span>{ep.title}</span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </aside>

        {/* Focused Reading Column */}
        <main className="docs-main-column">
          {activeGuide ? (
            <article className="docs-reading-flow">
              <header className="docs-page-header">
                <span className="dev-eyebrow">{activeGuide.eyebrow}</span>
                <h1 className="dev-title">{activeGuide.title}</h1>
                <p className="dev-lede">{activeGuide.subtitle}</p>
              </header>

              {activeGuide.id === "quickstart" ? (
                <div className="dev-stack" style={{ gap: "1.5rem" }}>
                  <div className="dev-card dev-stack">
                    <h2 className="dev-section-title">1. Choose your Base URL</h2>
                    <p className="dev-muted" style={{ margin: 0 }}>
                      Browser apps should use same-origin relative URLs like <code>/api/v1/map/autocomplete</code>. When
                      running locally, Docker listens on <code>http://localhost:7860</code> and the Node service
                      listens on <code>http://localhost:8084</code>.
                    </p>
                  </div>

                  <div className="dev-card dev-stack">
                    <h2 className="dev-section-title">2. Run your first request</h2>
                    <p className="dev-muted" style={{ margin: 0 }}>
                      Every public endpoint works with the browser API key via <code>X-API-Key</code>.
                    </p>
                    <CodeBlock code={quickstartEndpoint.curl} label="cURL Example" compact />
                    <div className="dev-inline">
                      <Link href={playgroundHref("autocomplete")} className="dev-button">
                        Try this in Playground
                      </Link>
                      <button
                        type="button"
                        className="dev-button dev-button-secondary"
                        onClick={() => selectEndpoint("autocomplete")}
                      >
                        View Place Search Reference
                      </button>
                    </div>
                  </div>

                  <div className="dev-card dev-stack">
                    <h2 className="dev-section-title">3. Core Capabilities</h2>
                    <div className="dev-grid dev-grid-2">
                      <button type="button" className="dev-pattern-card" onClick={() => selectEndpoint("autocomplete")}>
                        <strong>Place Search &amp; Autocomplete</strong>
                        <span className="dev-muted">Bilingual search with optional bounding box</span>
                      </button>
                      <button type="button" className="dev-pattern-card" onClick={() => selectEndpoint("route")}>
                        <strong>Turn-by-Turn Routing</strong>
                        <span className="dev-muted">Multi-stop routes with GeoJSON &amp; maneuvers</span>
                      </button>
                      <button type="button" className="dev-pattern-card" onClick={() => selectEndpoint("reverse-geocode")}>
                        <strong>Reverse Geocoding</strong>
                        <span className="dev-muted">Convert coordinates to Ethiopian addresses</span>
                      </button>
                      <button type="button" className="dev-pattern-card" onClick={() => selectEndpoint("matrix")}>
                        <strong>Distance &amp; ETA Matrix</strong>
                        <span className="dev-muted">Origins × destinations with evidence flags</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}

              {activeGuide.id === "auth" ? (
                <div className="dev-stack" style={{ gap: "1.5rem" }}>
                  <div className="dev-card dev-stack">
                    <h2 className="dev-section-title">How Keys Work</h2>
                    <p className="dev-muted" style={{ margin: 0 }}>
                      Send credentials using <code>X-API-Key: &lt;key&gt;</code> or{" "}
                      <code>Authorization: Bearer &lt;key&gt;</code>. Query-string keys (<code>?key=...</code>) are
                      only accepted for public map styles, tiles, fonts, and sprites.
                    </p>
                  </div>

                  <div className="dev-grid dev-grid-2">
                    <div className="dev-card dev-stack">
                      <span className="dev-access dev-access-public" style={{ width: "fit-content" }}>Browser Ready</span>
                      <h3 className="dev-section-title">Public Keys (<code>{PUBLIC_KEY_PREFIX}…</code>)</h3>
                      <p className="dev-muted" style={{ margin: 0 }}>
                        Safe for browser bundles and restricted to allowed origins configured in the Portal.
                      </p>
                      <div className="dev-card-quiet">
                        <span className="dev-label">Embedded Playground Key</span>
                        <code className="dev-code-inline">{EMBEDDED_PUBLIC_KEY}</code>
                      </div>
                      <p className="dev-muted" style={{ margin: 0, fontSize: "0.78rem" }}>
                        Allowed scopes: {PUBLIC_KEY_PERMISSIONS.join(", ")}
                      </p>
                    </div>

                    <div className="dev-card dev-stack">
                      <span className="dev-access dev-access-service" style={{ width: "fit-content" }}>Server Only</span>
                      <h3 className="dev-section-title">Service &amp; Admin Keys</h3>
                      <p className="dev-muted" style={{ margin: 0 }}>
                        Used on trusted backends for driver dispatch, route sessions, saved places, telemetry, POI
                        ingestion, and key management. Never ship these in frontend code.
                      </p>
                      <Link href="/portal" className="dev-button dev-button-secondary" style={{ width: "fit-content" }}>
                        Manage Keys in Portal
                      </Link>
                    </div>
                  </div>
                </div>
              ) : null}

              {activeGuide.id === "maps" ? (
                <div className="dev-stack" style={{ gap: "1.5rem" }}>
                  <div className="dev-card dev-stack">
                    <p className="dev-muted" style={{ margin: 0 }}>
                      Self-hosted map styles support 2 vector themes (<code>dark</code> and <code>light</code>),
                      bilingual labels (<code>lang=en</code> or <code>lang=am</code>), and optional main-road
                      highlighting (<code>showMainRoads=true</code>). Use the Satellite toggle on the preview for real
                      raster imagery from <code>/api/v1/map/tiles/satellite/&#123;z&#125;/&#123;x&#125;/&#123;y&#125;.png</code>.
                      When Satellite is selected, zoom is capped at 19 because that is the last level with real imagery;
                      switching back to Map restores the higher vector-tile zoom limit. The Home page also includes a
                      live Addis Ababa place plot that calls <code>/api/v1/map/autocomplete</code> with an inclusive
                      coordinate bbox and the embedded public key.
                    </p>
                    <DeveloperMap styleUrl={STYLE_URL} center={[38.7578, 8.9806]} zoom={12.2} minHeight={360} />
                  </div>

                  <div className="dev-card dev-stack">
                    <h2 className="dev-section-title">Map Initialization</h2>
                    <CodeBlock
                      code={`const map = new maplibregl.Map({
  container: "map",
  style: "${STYLE_URL}",
  center: [38.7578, 8.9806],
  zoom: 12.2,
});`}
                      label="TypeScript"
                      compact
                    />
                    <div className="dev-inline">
                      <Link href={playgroundHref("style")} className="dev-button">
                        Switch Map Styles in Playground
                      </Link>
                      <button
                        type="button"
                        className="dev-button dev-button-secondary"
                        onClick={() => selectEndpoint("raster-tiles")}
                      >
                        Raster Tiles Reference
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}

              {activeGuide.id === "profiles" ? (
                <div className="dev-stack" style={{ gap: "1.5rem" }}>
                  <div className="dev-card">
                    <div className="dev-table-wrap">
                      <table className="dev-table">
                        <thead>
                          <tr><th>Profile</th><th>Engine</th><th>Behavior</th></tr>
                        </thead>
                        <tbody>
                          {PROFILES.map((item) => (
                            <tr key={item.profile}>
                              <td><code>{item.profile}</code></td>
                              <td>{item.provider}</td>
                              <td className="dev-muted">{item.note}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                  <div className="dev-note">
                    Profiles are never silently downgraded: if a non-motorized provider is unavailable for{" "}
                    <code>cycling</code> or <code>walking</code>, the API returns an explicit error instead of driving
                    ETAs.
                  </div>
                </div>
              ) : null}

              {activeGuide.id === "limits" ? (
                <div className="dev-stack" style={{ gap: "1.5rem" }}>
                  <div className="dev-card dev-stack">
                    <h2 className="dev-section-title">Rate Limits</h2>
                    <div className="dev-table-wrap">
                      <table className="dev-table">
                        <thead><tr><th>Scope</th><th>Limit</th><th>Notes</th></tr></thead>
                        <tbody>
                          {RATE_LIMITS.map((limit) => (
                            <tr key={limit.scope}>
                              <td>{limit.scope}</td>
                              <td><strong>{limit.limit}</strong></td>
                              <td className="dev-muted">{limit.note}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="dev-card dev-stack">
                    <h2 className="dev-section-title">Standard Error Codes</h2>
                    <div className="dev-table-wrap">
                      <table className="dev-table">
                        <thead><tr><th>Status</th><th>Meaning</th><th>Response Shape</th></tr></thead>
                        <tbody>
                          {ERROR_RESPONSES.map((error) => (
                            <tr key={error.code}>
                              <td><code>{error.code}</code></td>
                              <td>{error.meaning}</td>
                              <td className="dev-muted dev-code-inline">{error.shape}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              ) : null}

              {activeGuide.id === "examples" ? (
                <div className="dev-stack" style={{ gap: "1.5rem" }}>
                  <IntegrationExamples />
                </div>
              ) : null}

              {/* Guide Pager */}
              <footer className="docs-pager">
                {prevGuide ? (
                  <button type="button" className="dev-button dev-button-secondary" onClick={() => selectGuide(prevGuide.id)}>
                    ← {prevGuide.label}
                  </button>
                ) : <span />}
                {nextGuide ? (
                  <button type="button" className="dev-button" onClick={() => selectGuide(nextGuide.id)}>
                    Next: {nextGuide.label} →
                  </button>
                ) : (
                  <button type="button" className="dev-button" onClick={() => selectEndpoint(ENDPOINTS[0].id)}>
                    Explore API Reference →
                  </button>
                )}
              </footer>
            </article>
          ) : null}

          {activeEndpoint ? (
            <article className="docs-reading-flow">
              <header className="docs-page-header">
                <div className="dev-inline" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div className="dev-stack" style={{ gap: "0.45rem" }}>
                    <div className="dev-inline">
                      <span className="dev-eyebrow">{activeEndpoint.group}</span>
                      <span className={`dev-access dev-access-${activeEndpoint.access}`}>
                        {accessBadgeLabel(activeEndpoint.access)}
                      </span>
                    </div>
                    <h1 className="dev-title" style={{ fontSize: "clamp(1.5rem, 2.5vw, 2rem)" }}>
                      {activeEndpoint.title}
                    </h1>
                    <div className="dev-inline">
                      <span className="dev-tag">{activeEndpoint.method}</span>
                      <code className="dev-endpoint-path">{activeEndpoint.path}</code>
                    </div>
                  </div>

                  <Link href={playgroundHref(activeEndpoint.id)} className="dev-button">
                    Try in Playground
                  </Link>
                </div>

                <p className="dev-lede">{activeEndpoint.summary}</p>

                <div className="dev-inline dev-muted" style={{ gap: "0.5rem 1.25rem" }}>
                  <span><strong>Permission:</strong> <code>{activeEndpoint.permission}</code></span>
                  <span><strong>Rate Limit:</strong> {activeEndpoint.rateLimit}</span>
                </div>
              </header>

              <div className={`dev-note ${activeEndpoint.access === "service" || activeEndpoint.access === "admin" ? "dev-note-warn" : ""}`}>
                {activeEndpoint.accessNote}
              </div>

              {/* Parameters */}
              <section className="dev-stack">
                <h2 className="dev-section-title">Parameters</h2>
                {activeEndpoint.parameters.length ? (
                  <div className="docs-param-list">
                    {activeEndpoint.parameters.map((parameter) => (
                      <div className="docs-param-item" key={`${parameter.location}-${parameter.name}`}>
                        <div className="docs-param-head">
                          <code className="docs-param-name">{parameter.name}</code>
                          <span className="dev-tag">{parameter.location}</span>
                          <span className="dev-muted" style={{ fontSize: "0.76rem" }}>{parameter.type}</span>
                          {parameter.required ? (
                            <span className="docs-param-required">Required</span>
                          ) : (
                            <span className="dev-muted" style={{ fontSize: "0.74rem" }}>Optional</span>
                          )}
                          {parameter.defaultValue ? (
                            <span className="dev-muted" style={{ fontSize: "0.74rem", marginLeft: "auto" }}>
                              Default: <code>{parameter.defaultValue}</code>
                            </span>
                          ) : null}
                        </div>
                        <p className="dev-muted" style={{ margin: "0.3rem 0 0", fontSize: "0.84rem" }}>
                          {parameter.description}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="dev-card-quiet dev-muted">No parameters required for this endpoint.</div>
                )}
              </section>

              {/* Code & Example Response */}
              <section className="dev-stack">
                <div className="dev-inline" style={{ justifyContent: "space-between" }}>
                  <h2 className="dev-section-title">Example</h2>
                  <div className="dev-tabs" style={{ marginBottom: 0, paddingBottom: 0, borderBottom: 0 }}>
                    {(["curl", "fetch", "response"] as CodeTab[]).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        className="dev-tab"
                        data-active={codeTab === tab}
                        onClick={() => setCodeTab(tab)}
                      >
                        {tab === "curl" ? "cURL" : tab === "fetch" ? "TypeScript" : "Example Response"}
                      </button>
                    ))}
                  </div>
                </div>

                <CodeBlock
                  code={
                    codeTab === "curl"
                      ? activeEndpoint.curl
                      : codeTab === "fetch"
                        ? activeEndpoint.fetchExample
                        : activeEndpoint.response
                  }
                  label={codeTab === "response" ? "JSON Response" : "Request"}
                  compact
                />

                {codeTab === "response" && activeEndpoint.responseNote ? (
                  <p className="dev-muted" style={{ margin: 0 }}>{activeEndpoint.responseNote}</p>
                ) : null}
              </section>

              {/* Endpoint Pager */}
              <footer className="docs-pager">
                {prevEndpoint ? (
                  <button
                    type="button"
                    className="dev-button dev-button-secondary"
                    onClick={() => selectEndpoint(prevEndpoint.id)}
                  >
                    ← {prevEndpoint.title}
                  </button>
                ) : <span />}
                {nextEndpoint ? (
                  <button
                    type="button"
                    className="dev-button"
                    onClick={() => selectEndpoint(nextEndpoint.id)}
                  >
                    Next: {nextEndpoint.title} →
                  </button>
                ) : <span />}
              </footer>
            </article>
          ) : null}
        </main>
      </div>

      <Footer />
    </div>
  );
}
