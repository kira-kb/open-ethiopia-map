"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { DeveloperMap, DeveloperMapPoint } from "@/components/dev/DeveloperMap";
import { ADDIS_LANDMARKS, DEMO_ROUTES, buildMapStyleUrl } from "@/lib/api-config";
import { ComponentPattern, endpointsForPattern } from "@/lib/component-catalog";
import { API_BASE, EndpointDoc, PUBLIC_KEY_PREFIX, isRecord, playgroundHref, readPath } from "@/lib/developer-content";

const STYLE_URL = buildMapStyleUrl(API_BASE, "dark", { lang: "en", showMainRoads: false });

const PREVIEW_ENDPOINT: Record<string, string> = {
  "route-session-authority": "route-session-history",
  "driver-deviation": "route-session-deviation",
  "health-dashboard": "health-ready",
  "admin-key-manager": "admin-keys-list",
  "saved-places-manager": "saved-places-list",
  "gazetteer-ops": "scrapers-list",
};

function parseResponse(endpoint?: EndpointDoc): unknown {
  if (!endpoint) return null;
  try {
    return JSON.parse(endpoint.response);
  } catch {
    return null;
  }
}

function formatValue(value: unknown): string {
  if (value === undefined || value === null || value === "") return "—";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return `${value.length} item${value.length === 1 ? "" : "s"}`;
  return JSON.stringify(value);
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function coordinate(value: unknown): { lat: number; lng: number } | null {
  if (!isRecord(value)) return null;
  const rawLat = value.latitude ?? value.lat;
  const rawLng = value.longitude ?? value.lng;
  const lat = Number(rawLat);
  const lng = Number(rawLng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng };
}

function pointsFrom(items: unknown[], labelKeys: string[] = ["name", "label", "driverId"]): DeveloperMapPoint[] {
  return items.flatMap((item, index) => {
    const nested = isRecord(item) ? item.coordinates : undefined;
    const point = coordinate(item) ?? coordinate(nested);
    if (!point || !isRecord(item)) return [];
    const label = labelKeys.map((key) => item[key]).find((value) => typeof value === "string" && value.length > 0);
    return [
      {
        id: String(item.id ?? label ?? index),
        lat: point.lat,
        lng: point.lng,
        label: typeof label === "string" ? label : undefined,
        tone: (["cyan", "emerald", "amber"] as const)[index % 3],
      },
    ];
  });
}

function asCoordinates(value: unknown): Array<[number, number]> {
  return asArray(value).flatMap((entry) => {
    if (!Array.isArray(entry) || entry.length < 2) return [];
    const lng = Number(entry[0]);
    const lat = Number(entry[1]);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return [];
    return [[lng, lat] as [number, number]];
  });
}

function ValueRows({ rows }: { rows: Array<[string, unknown]> }) {
  return (
    <div className="dev-preview-rows">
      {rows.map(([label, value]) => (
        <div key={label} className="dev-preview-row">
          <span className="dev-muted">{label}</span>
          <code>{formatValue(value)}</code>
        </div>
      ))}
    </div>
  );
}

function SampleTable({ headers, rows }: { headers: string[]; rows: string[][] }) {
  return (
    <div className="dev-table-wrap">
      <table className="dev-table">
        <thead>
          <tr>
            {headers.map((header) => (
              <th key={header}>{header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, cellIndex) => (
                <td key={cellIndex}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function LocalSearchPreview() {
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState(ADDIS_LANDMARKS[0].id);
  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return ADDIS_LANDMARKS.slice(0, 6);
    return ADDIS_LANDMARKS.filter((landmark) =>
      [landmark.name, landmark.amharicName ?? "", landmark.category].some((value) =>
        value.toLowerCase().includes(needle),
      ),
    ).slice(0, 6);
  }, [query]);
  const selected = ADDIS_LANDMARKS.find((landmark) => landmark.id === selectedId) ?? ADDIS_LANDMARKS[0];
  const points: DeveloperMapPoint[] = [
    { id: selected.id, lng: selected.coords[0], lat: selected.coords[1], label: selected.name, tone: "cyan" },
  ];

  return (
    <div className="dev-grid dev-grid-2">
      <div className="dev-stack">
        <input
          className="dev-input"
          type="search"
          aria-label="Preview local place search"
          placeholder="Try Bole, Meskel, or መስቀል"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="dev-preview-list">
          {results.length ? (
            results.map((landmark) => (
              <button
                key={landmark.id}
                type="button"
                className="dev-preview-list-item"
                data-active={landmark.id === selectedId}
                onClick={() => setSelectedId(landmark.id)}
              >
                <span>{landmark.name}</span>
                <span className="dev-muted">{landmark.category}</span>
              </button>
            ))
          ) : (
            <p className="dev-muted">No bundled landmark matches that text.</p>
          )}
        </div>
      </div>
      <DeveloperMap
        styleUrl={STYLE_URL}
        points={points}
        center={selected.coords}
        zoom={13}
        minHeight={340}
      />
    </div>
  );
}

export function ComponentPreview({ pattern }: { pattern: ComponentPattern }) {
  const endpoints = endpointsForPattern(pattern);
  const previewEndpointId = PREVIEW_ENDPOINT[pattern.id] ?? pattern.generatorEndpointId;
  const previewEndpoint =
    endpoints.find((endpoint) => endpoint.id === previewEndpointId) ?? endpoints[0] ?? undefined;
  const payload = useMemo(() => parseResponse(previewEndpoint), [previewEndpoint]);
  const demoRoute = DEMO_ROUTES[0];

  if (pattern.preview === "search") return <LocalSearchPreview />;

  if (pattern.preview === "map") {
    const points: DeveloperMapPoint[] = ADDIS_LANDMARKS.slice(0, 4).map((landmark, index) => ({
      id: landmark.id,
      lng: landmark.coords[0],
      lat: landmark.coords[1],
      label: landmark.name,
      tone: (["cyan", "emerald", "amber"] as const)[index % 3],
    }));
    return <DeveloperMap styleUrl={STYLE_URL} points={points} center={[38.767, 8.988]} zoom={12.6} minHeight={340} />;
  }

  if (pattern.preview === "route" || pattern.preview === "trace") {
    const matched = pattern.preview === "trace" ? readPath(payload, "data.matchedCoordinates") : undefined;
    const route = asCoordinates(matched).length ? asCoordinates(matched) : demoRoute.fallbackCoordinates;
    const routePoints: DeveloperMapPoint[] = [
      {
        id: "start",
        lng: demoRoute.origin.coords[0],
        lat: demoRoute.origin.coords[1],
        label: demoRoute.origin.name,
        tone: "cyan",
      },
      {
        id: "end",
        lng: demoRoute.destination.coords[0],
        lat: demoRoute.destination.coords[1],
        label: demoRoute.destination.name,
        tone: "emerald",
      },
    ];
    return (
      <div className="dev-stack">
        <DeveloperMap styleUrl={STYLE_URL} points={routePoints} route={route} center={[38.777, 8.983]} zoom={12.6} minHeight={340} />
        <ValueRows
          rows={[
            ["Sample status", readPath(payload, "data.status") ?? "route preview"],
            ["Confidence", readPath(payload, "data.confidence") ?? "—"],
            ["Coordinates", `${route.length} points`],
          ]}
        />
      </div>
    );
  }

  if (pattern.preview === "nearby") {
    const places = asArray(readPath(payload, "data.places"));
    const points = pointsFrom(places);
    return (
      <div className="dev-grid dev-grid-2">
        <DeveloperMap
          styleUrl={STYLE_URL}
          points={points.length ? points : pointsFrom(ADDIS_LANDMARKS.slice(0, 3))}
          center={[38.767, 8.988]}
          zoom={12.8}
          minHeight={340}
        />
        <div className="dev-stack">
          <ValueRows
            rows={[
              ["Radius", `${readPath(payload, "meta.radius") ?? "documented metres"}`],
              ["Results", `${places.length} sample rows`],
            ]}
          />
          <div className="dev-preview-list">
            {places.length ? (
              places.slice(0, 4).map((place, index) => (
                <div key={index} className="dev-preview-list-item" data-active={false}>
                  <span>{formatValue(isRecord(place) ? place.name : place)}</span>
                  <span className="dev-muted">{formatValue(isRecord(place) ? readPath(place, "distance.value") : undefined)} m</span>
                </div>
              ))
            ) : (
              <p className="dev-muted">Sample response has no place rows to render.</p>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (pattern.preview === "matrix") {
    const matrix = asArray(readPath(payload, "durationsFormatted"));
    const rows = matrix.map((row) => asArray(row).map((cell) => formatValue(cell)));
    return (
      <div className="dev-stack">
        <SampleTable
          headers={["Origin / destination", ...(rows[0]?.map((_, index) => `Dest ${index + 1}`) ?? [])]}
          rows={rows.map((row, index) => [`Origin ${index + 1}`, ...row])}
        />
        <ValueRows
          rows={[
            ["State", readPath(payload, "state")],
            ["Estimated cells", readPath(payload, "estimatedCells") ? "reported per cell" : "—"],
            ["Provider", readPath(payload, "provider")],
          ]}
        />
      </div>
    );
  }

  if (pattern.preview === "timeline") {
    const revisions = asArray(readPath(payload, "data.revisions"));
    return (
      <div className="dev-stack">
        {revisions.length ? (
          revisions.map((revision, index) => (
            <div key={index} className="dev-card-quiet">
              <ValueRows
                rows={[
                  ["Version", isRecord(revision) ? revision.version : undefined],
                  ["Reason", isRecord(revision) ? revision.reason : undefined],
                  ["Previous", isRecord(revision) ? revision.previousRevisionId : undefined],
                  ["Provider", isRecord(revision) ? revision.provider : undefined],
                  ["Cache hit", isRecord(revision) ? revision.cacheHit : undefined],
                ]}
              />
            </div>
          ))
        ) : (
          <p className="dev-muted">Sample response has no revisions to render.</p>
        )}
      </div>
    );
  }

  if (pattern.preview === "dispatch") {
    const candidates = asArray(readPath(payload, "candidates"));
    const points = pointsFrom(candidates, ["driverId"]);
    return (
      <div className="dev-grid dev-grid-2">
        <div className="dev-stack">
          <ValueRows
            rows={[
              ["State", readPath(payload, "state")],
              ["Confidence", readPath(payload, "confidence")],
              ["Ranking source", readPath(payload, "rankingSource")],
              ["Assignment allowed", readPath(payload, "assignmentAllowed")],
            ]}
          />
          <div className="dev-note">Ranking only. This pattern never assigns a driver.</div>
        </div>
        <div className="dev-stack">
          <DeveloperMap
            styleUrl={STYLE_URL}
            points={points}
            center={[38.767, 8.983]}
            zoom={12.8}
            minHeight={260}
          />
          <div className="dev-preview-list">
            {candidates.slice(0, 4).map((candidate, index) => (
              <div key={index} className="dev-preview-list-item" data-active={false}>
                <span>{formatValue(isRecord(candidate) ? candidate.driverId : candidate)}</span>
                <span className="dev-muted">{formatValue(isRecord(candidate) ? candidate.etaText : undefined)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (pattern.preview === "telemetry") {
    return (
      <ValueRows
        rows={[
          ["Driver", readPath(payload, "data.driverId")],
          ["Processed pings", readPath(payload, "data.processedPings")],
          ["Average speed", `${formatValue(readPath(payload, "data.averageSpeedKmh"))} km/h`],
          ["Congested cells", readPath(payload, "data.congestedSegmentsRecorded")],
        ]}
      />
    );
  }

  if (pattern.preview === "status") {
    const checks = readPath(payload, "checks");
    return (
      <div className="dev-stack">
        <ValueRows
          rows={[
            ["Status", readPath(payload, "status")],
            ["Version", readPath(payload, "version")],
            ["Uptime", `${formatValue(readPath(payload, "uptime"))} s`],
          ]}
        />
        {isRecord(checks) ? (
          <ValueRows rows={Object.entries(checks).map(([key, value]) => [key, isRecord(value) ? value.status : value])} />
        ) : null}
      </div>
    );
  }

  if (pattern.preview === "keys") {
    const keys = asArray(readPath(payload, "keys"));
    return (
      <div className="dev-stack">
        <div className="dev-note">
          Browser builds may embed only origin-restricted <code>{PUBLIC_KEY_PREFIX}…</code> keys. Secrets returned once by
          admin create/rotate are never displayed here.
        </div>
        {keys.length ? (
          keys.map((key, index) => (
            <div key={index} className="dev-card-quiet">
              <ValueRows
                rows={[
                  ["Name", isRecord(key) ? key.name : undefined],
                  ["Role", isRecord(key) ? key.role : undefined],
                  ["Permissions", isRecord(key) ? key.permissions : undefined],
                  ["Rate limit", isRecord(key) ? key.rateLimit : undefined],
                ]}
              />
            </div>
          ))
        ) : (
          <p className="dev-muted">No key metadata rows in the sample response.</p>
        )}
      </div>
    );
  }

  if (pattern.preview === "form") {
    return (
      <div className="dev-form-preview">
        {previewEndpoint?.fields.slice(0, 6).map((field) => (
          <label key={field.name} className="dev-preview-field">
            <span className="dev-label">{field.label}</span>
            <input className="dev-input" value={field.defaultValue} readOnly aria-label={`${field.label} preview`} />
          </label>
        ))}
      </div>
    );
  }

  if (pattern.preview === "point" || pattern.preview === "place") {
    return (
      <div className="dev-stack">
        <ValueRows
          rows={[
            ["Name", readPath(payload, "data.place.name") ?? readPath(payload, "data.address.formatted")],
            ["Source", readPath(payload, "data.place.source") ?? readPath(payload, "data.source")],
            ["Verified", readPath(payload, "data.place.verified")],
            ["Admin levels", readPath(payload, "data.adminLevels") ?? readPath(payload, "data.place.address.city")],
            ["Evidence", readPath(payload, "meta.evidence") ?? readPath(payload, "data.degraded")],
          ]}
        />
        {previewEndpoint ? (
          <Link href={playgroundHref(previewEndpoint.id)} className="dev-button dev-button-quiet" style={{ padding: 0 }}>
            Open this endpoint in the playground →
          </Link>
        ) : null}
      </div>
    );
  }

  return (
    <div className="dev-stack">
      <ValueRows
        rows={[
          ["Records", readPath(payload, "data.places") ?? readPath(payload, "data.scrapers") ?? readPath(payload, "count")],
          ["Total", readPath(payload, "meta.total")],
          ["Success", readPath(payload, "success")],
        ]}
      />
    </div>
  );
}
