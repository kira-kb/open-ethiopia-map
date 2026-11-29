"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { DeveloperMap, DeveloperMapPoint } from "@/components/dev/DeveloperMap";
import { API_BASE } from "@/lib/developer-content";
import { ADDIS_LANDMARKS, Landmark, buildMapStyleUrl } from "@/lib/api-config";

const STYLE_URL = buildMapStyleUrl(API_BASE, "dark", { lang: "en", showMainRoads: false });

function matchesLandmark(landmark: Landmark, needle: string): boolean {
  if (!needle) return true;
  return [landmark.name, landmark.amharicName ?? "", landmark.category, landmark.description].some((value) =>
    value.toLowerCase().includes(needle),
  );
}

export function MapShowcase() {
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState(ADDIS_LANDMARKS[0].id);

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return ADDIS_LANDMARKS.filter((landmark) => matchesLandmark(landmark, needle));
  }, [query]);

  const selected = ADDIS_LANDMARKS.find((landmark) => landmark.id === selectedId) ?? ADDIS_LANDMARKS[0];

  const points = useMemo<DeveloperMapPoint[]>(
    () => [
      {
        id: selected.id,
        lng: selected.coords[0],
        lat: selected.coords[1],
        label: selected.name,
        tone: "cyan",
      },
    ],
    [selected],
  );

  return (
    <section className="dev-section" id="landmarks">
      <div className="dev-section-head">
        <div>
          <span className="dev-eyebrow">Local preview</span>
          <h2 className="dev-section-title">Find an Addis Ababa landmark</h2>
        </div>
        <p className="dev-section-note">
          This autocomplete filters the bundled sample index locally. The live ranked endpoint is available in the
          playground.
        </p>
      </div>

      <div
        className="dev-grid dev-grid-2"
        style={{ gridTemplateColumns: "minmax(290px, 0.85fr) minmax(0, 1.15fr)", alignItems: "start" }}
      >
        <div className="dev-card dev-stack">
          <div>
            <label className="dev-label" htmlFor="search-input">
              Search places
            </label>
            <input
              id="search-input"
              className="dev-input"
              type="search"
              role="combobox"
              aria-controls="landmark-results"
              aria-expanded={results.length > 0}
              autoComplete="off"
              placeholder="Try Bole, Meskel, or መስቀል"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>

          <div className="dev-inline dev-muted" style={{ justifyContent: "space-between" }}>
            <span>
              {results.length} local match{results.length === 1 ? "" : "es"}
            </span>
            {query ? (
              <button type="button" className="dev-button dev-button-quiet" onClick={() => setQuery("")}>
                Clear
              </button>
            ) : (
              <span>{ADDIS_LANDMARKS.length} bundled landmarks</span>
            )}
          </div>

          <div
            id="landmark-results"
            role="listbox"
            aria-label="Addis Ababa landmarks"
            style={{ maxHeight: "15rem", overflowY: "auto" }}
          >
            {results.length ? (
              results.map((landmark) => {
                const active = landmark.id === selected.id;
                return (
                  <button
                    key={landmark.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => {
                      setSelectedId(landmark.id);
                      setQuery(landmark.name);
                    }}
                    style={{
                      display: "block",
                      width: "100%",
                      padding: "0.7rem 0.75rem",
                      background: active ? "rgba(255, 255, 255, 0.06)" : "transparent",
                      border: 0,
                      borderLeft: active ? "2px solid var(--ring)" : "2px solid transparent",
                      color: "var(--foreground)",
                      textAlign: "left",
                      cursor: "pointer",
                    }}
                  >
                    <span style={{ display: "block", fontWeight: 600 }}>{landmark.name}</span>
                    <span className="dev-muted">{landmark.category}</span>
                  </button>
                );
              })
            ) : (
              <p className="dev-muted" style={{ padding: "0.75rem 0" }}>
                No bundled landmark matches that text. Try a shorter name.
              </p>
            )}
          </div>

          <div className="dev-divider" />

          <div>
            <span className="dev-label">Selected place</span>
            <h3 style={{ fontSize: "1rem", fontWeight: 600 }}>{selected.name}</h3>
            <p className="dev-muted" style={{ marginTop: "0.25rem" }}>
              {selected.description}
            </p>
            <p className="dev-muted" style={{ marginTop: "0.35rem", fontFamily: "var(--font-mono)" }}>
              {selected.coords[1].toFixed(4)}, {selected.coords[0].toFixed(4)}
            </p>
          </div>

          <Link href="/playground" className="dev-button dev-button-secondary">
            Try the live search endpoint
          </Link>
        </div>

        <div className="dev-stack">
          <DeveloperMap
            styleUrl={STYLE_URL}
            points={points}
            center={selected.coords}
            zoom={13}
            minHeight={430}
          />
          <p className="dev-muted">
            Selecting a result moves the map to that point. Use the Satellite toggle for API raster imagery; landmark
            data and markers are local samples.
          </p>
        </div>
      </div>
    </section>
  );
}
