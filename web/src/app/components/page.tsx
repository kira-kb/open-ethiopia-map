"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { ComponentCodeGenerator } from "@/components/dev/ComponentCodeGenerator";
import { ComponentPreview } from "@/components/dev/ComponentPreview";
import {
  COMPONENT_CATEGORIES,
  COMPONENT_PATTERNS,
  ComponentCategory,
  componentEndpoint,
  endpointsForPattern,
  filterComponentPatterns,
  generatorEndpointIds,
} from "@/lib/component-catalog";
import { docsHref, playgroundHref } from "@/lib/developer-content";

export default function ComponentsPage() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<ComponentCategory | "All">("All");
  const [selectedPatternId, setSelectedPatternId] = useState(COMPONENT_PATTERNS[0].id);
  const [selectedEndpointId, setSelectedEndpointId] = useState(COMPONENT_PATTERNS[0].generatorEndpointId);

  const patterns = useMemo(() => filterComponentPatterns(query, category), [query, category]);
  const generatorEndpoints = useMemo(
    () =>
      generatorEndpointIds().flatMap((id) => {
        const endpoint = componentEndpoint(id);
        return endpoint ? [endpoint] : [];
      }),
    [],
  );

  const selectedPattern =
    COMPONENT_PATTERNS.find((pattern) => pattern.id === selectedPatternId) ?? COMPONENT_PATTERNS[0];
  const selectedEndpoints = useMemo(() => endpointsForPattern(selectedPattern), [selectedPattern]);
  const selectedEndpoint =
    componentEndpoint(selectedEndpointId) ?? componentEndpoint(selectedPattern.generatorEndpointId) ?? generatorEndpoints[0];

  function selectPattern(id: string) {
    const pattern = COMPONENT_PATTERNS.find((item) => item.id === id) ?? COMPONENT_PATTERNS[0];
    setSelectedPatternId(pattern.id);
    setSelectedEndpointId(pattern.generatorEndpointId);
  }

  return (
    <div className="dev-page" style={{ display: "flex", flexDirection: "column" }}>
      <Navbar />

      <div className="docs-shell">
        {/* Left Sidebar: Component Pattern Picker */}
        <aside className="docs-nav-sidebar" aria-label="Component patterns">
          <div className="docs-nav-section" style={{ gap: "0.5rem" }}>
            <div className="dev-endpoint-group-title">Patterns ({COMPONENT_PATTERNS.length})</div>
            <input
              className="dev-input"
              type="search"
              value={query}
              placeholder="Filter patterns…"
              onChange={(event) => setQuery(event.target.value)}
              style={{ padding: "0.4rem 0.6rem", fontSize: "0.78rem" }}
            />
            <select
              className="dev-select"
              value={category}
              onChange={(event) => setCategory(event.target.value as ComponentCategory | "All")}
              style={{ padding: "0.4rem 0.6rem", fontSize: "0.78rem" }}
            >
              <option value="All">All categories</option>
              {COMPONENT_CATEGORIES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div className="docs-nav-section">
            {patterns.length ? (
              patterns.map((pattern) => (
                <button
                  key={pattern.id}
                  type="button"
                  className="docs-nav-link"
                  data-active={pattern.id === selectedPattern.id}
                  onClick={() => selectPattern(pattern.id)}
                >
                  <div style={{ fontWeight: 500 }}>{pattern.title}</div>
                  <div className="dev-muted" style={{ fontSize: "0.7rem" }}>{pattern.category}</div>
                </button>
              ))
            ) : (
              <p className="dev-muted" style={{ padding: "0.5rem" }}>No patterns match.</p>
            )}
          </div>
        </aside>

        {/* Right Main Column: Focused Pattern Preview + Multi-Language Generator */}
        <main className="docs-main-column" style={{ maxWidth: "1060px" }}>
          <div className="docs-reading-flow">
            <header className="docs-page-header">
              <div className="dev-inline" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                <div className="dev-stack" style={{ gap: "0.35rem" }}>
                  <span className="dev-eyebrow">{selectedPattern.category}</span>
                  <h1 className="dev-title" style={{ fontSize: "clamp(1.5rem, 2.5vw, 2rem)" }}>
                    {selectedPattern.title}
                  </h1>
                </div>
                <div className="dev-inline">
                  <Link href={playgroundHref(selectedEndpoint.id)} className="dev-button">
                    Try in Playground
                  </Link>
                  <Link href={docsHref(selectedEndpoint.id)} className="dev-button dev-button-secondary">
                    API Docs
                  </Link>
                </div>
              </div>
              <p className="dev-lede">{selectedPattern.summary}</p>
            </header>

            <div className="dev-grid dev-grid-2" style={{ alignItems: "start" }}>
              <div className="dev-card dev-stack">
                <div>
                  <span className="dev-label">Interactive Preview</span>
                  <p className="dev-muted" style={{ margin: 0 }}>
                    Uses safe local sample data; generated code below targets the live API.
                  </p>
                </div>
                <ComponentPreview pattern={selectedPattern} />
              </div>

              <div className="dev-stack">
                <div className="dev-card dev-stack">
                  <span className="dev-label">Integration Notes</span>
                  <ul className="dev-bullets">
                    {selectedPattern.integrationNotes.map((note) => (
                      <li key={note}>{note}</li>
                    ))}
                  </ul>
                  <div className="dev-divider" style={{ margin: "0.5rem 0" }} />
                  <span className="dev-label">Boundaries</span>
                  <ul className="dev-bullets">
                    {selectedPattern.boundaries.map((boundary) => (
                      <li key={boundary}>{boundary}</li>
                    ))}
                  </ul>
                </div>

                <div className="dev-card dev-stack">
                  <span className="dev-label">Connected Endpoints</span>
                  {selectedEndpoints.map((endpoint) => (
                    <div key={endpoint.id} className="dev-card-quiet dev-stack" style={{ gap: "0.35rem" }}>
                      <div className="dev-inline" style={{ justifyContent: "space-between" }}>
                        <div className="dev-inline">
                          <span className="dev-tag">{endpoint.method}</span>
                          <code className="dev-code-inline">{endpoint.path}</code>
                        </div>
                        <button
                          type="button"
                          className="dev-copy"
                          onClick={() => setSelectedEndpointId(endpoint.id)}
                        >
                          Generate Code
                        </button>
                      </div>
                      <p className="dev-muted" style={{ margin: 0, fontSize: "0.78rem" }}>{endpoint.summary}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <ComponentCodeGenerator
              key={`${selectedPattern.id}:${selectedEndpoint.id}`}
              endpoint={selectedEndpoint}
              endpoints={generatorEndpoints}
              onEndpointChange={setSelectedEndpointId}
              pattern={selectedPattern}
            />
          </div>
        </main>
      </div>

      <Footer />
    </div>
  );
}
