"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { DeveloperMap, DeveloperMapPoint } from "@/components/dev/DeveloperMap";
import { buildMapStyleUrl, getEffectiveApiUrl, mapRequestHeaders } from "@/lib/api-config";
import { API_BASE, playgroundHref } from "@/lib/developer-content";

const STYLE_URL = buildMapStyleUrl(API_BASE, "dark", { lang: "en", showMainRoads: false });
const ADDIS_CENTER: [number, number] = [38.7578, 8.9806];
const ADDIS_BBOX = "8.9,38.6,9.1,38.9";
const DEFAULT_QUERY = "Bole";
const RESULT_LIMIT = 25;

const QUICK_QUERIES = ["Bole", "Meskel", "Hospital", "School", "መስቀል"];

interface ApiPlace {
  id?: string;
  name?: string;
  matchedName?: string;
  latitude: number;
  longitude: number;
  source?: string;
  badge?: string;
  confidence?: number;
  language?: string;
}

interface AutocompleteMeta {
  total?: number;
  sources?: string[];
  degraded?: boolean;
  processingTime?: number;
}

type Tone = NonNullable<DeveloperMapPoint["tone"]>;

function toneFor(place: ApiPlace): Tone {
  if (place.source === "GAZETTEER") return "emerald";
  if (place.source === "PROVIDER") return "cyan";
  return "amber";
}

function labelFor(place: ApiPlace): string {
  return place.name || place.matchedName || "Unnamed place";
}

export function LivePlaceExplorer() {
  const [query, setQuery] = useState(DEFAULT_QUERY);
  const [places, setPlaces] = useState<ApiPlace[]>([]);
  const [meta, setMeta] = useState<AutocompleteMeta | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const requestRef = useRef<AbortController | null>(null);

  const runSearch = useCallback(async (term: string) => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;

    const normalized = term.trim();
    if (!normalized) {
      setPlaces([]);
      setMeta(null);
      setStatus("idle");
      setError("Enter a place name to plot live results.");
      return;
    }

    const params = new URLSearchParams({
      q: normalized,
      bbox: ADDIS_BBOX,
      lang: "en",
      limit: String(RESULT_LIMIT),
    });
    const base = getEffectiveApiUrl().replace(/\/+$/, "");

    setStatus("loading");
    setError(null);
    try {
      const response = await fetch(`${base}/api/v1/map/autocomplete?${params.toString()}`, {
        headers: mapRequestHeaders("en"),
        signal: controller.signal,
      });
      const payload = (await response.json()) as {
        success?: boolean;
        message?: string;
        data?: { places?: ApiPlace[] };
        meta?: AutocompleteMeta;
      };
      if (!response.ok || payload.success !== true) {
        throw new Error(payload.message || `Autocomplete failed with HTTP ${response.status}`);
      }
      const validPlaces = (payload.data?.places ?? []).filter(
        (place) => Number.isFinite(place.latitude) && Number.isFinite(place.longitude),
      );
      setPlaces(validPlaces);
      setMeta(payload.meta ?? null);
      setFocusedId(null);
      setStatus("success");
    } catch (caught) {
      if (controller.signal.aborted) return;
      setPlaces([]);
      setMeta(null);
      setError(caught instanceof Error ? caught.message : "Autocomplete request failed.");
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    void runSearch(DEFAULT_QUERY);
    return () => requestRef.current?.abort();
  }, [runSearch]);

  const points = useMemo<DeveloperMapPoint[]>(
    () =>
      places.map((place, index) => ({
        id: place.id || `api-${index}`,
        lng: place.longitude,
        lat: place.latitude,
        label: labelFor(place),
        sublabel: place.source || place.badge || undefined,
        tone: toneFor(place),
      })),
    [places],
  );

  const center = useMemo<[number, number]>(() => {
    if (!focusedId) return ADDIS_CENTER;
    const focused = places.find((place, index) => (place.id || `api-${index}`) === focusedId);
    return focused ? [focused.longitude, focused.latitude] : ADDIS_CENTER;
  }, [focusedId, places]);

  return (
    <section className="dev-section" id="live-places">
      <div className="dev-section-head">
        <div>
          <span className="dev-eyebrow">Live API evidence</span>
          <h2 className="dev-section-title">Plot Addis Ababa places</h2>
        </div>
        <p className="dev-section-note">
          This panel calls the documented autocomplete endpoint with the Addis Ababa bbox and plots up to 25 returned
          coordinates. The bbox is a coordinate rectangle, not an administrative boundary.
        </p>
      </div>

      <div
        className="dev-grid dev-grid-2"
        style={{ gridTemplateColumns: "minmax(290px, 0.85fr) minmax(0, 1.15fr)", alignItems: "start" }}
      >
        <div className="dev-card dev-stack">
          <div>
            <label className="dev-label" htmlFor="live-place-query">
              Place query
            </label>
            <input
              id="live-place-query"
              className="dev-input"
              type="search"
              autoComplete="off"
              placeholder="Try Bole, Meskel, or መስቀል"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void runSearch(query);
              }}
            />
          </div>

          <div className="dev-inline" style={{ flexWrap: "wrap", gap: "0.35rem" }}>
            {QUICK_QUERIES.map((item) => (
              <button
                key={item}
                type="button"
                className="dev-chip"
                onClick={() => {
                  setQuery(item);
                  void runSearch(item);
                }}
              >
                {item}
              </button>
            ))}
          </div>

          <div className="dev-inline" style={{ justifyContent: "space-between", gap: "0.5rem" }}>
            <button type="button" className="dev-button" onClick={() => void runSearch(query)} disabled={status === "loading"}>
              {status === "loading" ? "Loading…" : "Plot live results"}
            </button>
            <Link href={playgroundHref("autocomplete")} className="dev-button dev-button-secondary">
              Open in playground
            </Link>
          </div>

          <p className="dev-muted" style={{ margin: 0, fontFamily: "var(--font-mono)", fontSize: "0.72rem" }}>
            GET /api/v1/map/autocomplete?q=…&amp;bbox={ADDIS_BBOX}&amp;limit={RESULT_LIMIT}
          </p>

          {status === "loading" ? <p className="dev-muted">Requesting live places…</p> : null}
          {error ? <p className="dev-error-inline">{error}</p> : null}

          {meta ? (
            <div className="dev-live-status">
              <span>{meta.total ?? places.length} results</span>
              <span>{(meta.sources ?? []).join(", ") || "no sources reported"}</span>
              <span>{meta.degraded ? "degraded" : "not degraded"}</span>
              {Number.isFinite(meta.processingTime) ? <span>{meta.processingTime} ms</span> : null}
            </div>
          ) : null}

          <div>
            <span className="dev-label">Returned places</span>
            <div className="dev-live-place-list">
              {places.length ? (
                places.slice(0, 12).map((place, index) => {
                  const id = place.id || `api-${index}`;
                  return (
                    <button
                      key={id}
                      type="button"
                      className="dev-live-place-row"
                      data-active={focusedId === id}
                      onClick={() => setFocusedId(id)}
                    >
                      <span className="dev-live-place-dot" data-tone={toneFor(place)} />
                      <span>
                        <span className="dev-live-place-title">{labelFor(place)}</span>
                        <span className="dev-live-place-sub">
                          {place.source || "unknown source"} · {place.latitude.toFixed(4)}, {place.longitude.toFixed(4)}
                        </span>
                      </span>
                    </button>
                  );
                })
              ) : (
                <p className="dev-muted" style={{ padding: "0.75rem", margin: 0 }}>
                  {status === "loading" ? "Waiting for results…" : "No live places returned for this query."}
                </p>
              )}
            </div>
            {places.length > 12 ? (
              <p className="dev-muted" style={{ marginTop: "0.4rem" }}>
                Showing 12 of {places.length} plotted markers.
              </p>
            ) : null}
          </div>
        </div>

        <div className="dev-stack">
          <DeveloperMap
            styleUrl={STYLE_URL}
            points={points}
            center={center}
            zoom={12.4}
            minHeight={430}
          />
          <p className="dev-muted">
            Markers come from the live API response. The embedded browser-safe public key is sent in the request header;
            no service or admin key is used.
          </p>
        </div>
      </div>
    </section>
  );
}
