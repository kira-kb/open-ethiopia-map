"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { CodeBlock } from "@/components/dev/CodeBlock";
import { DeveloperMap, DeveloperMapBounds, DeveloperMapPoint } from "@/components/dev/DeveloperMap";
import { JsonView } from "@/components/dev/JsonView";
import {
  API_BASE,
  EMBEDDED_PUBLIC_KEY,
  ENDPOINTS,
  ENDPOINT_GROUPS,
  EndpointDoc,
  EXAMPLE_POINTS,
  PlaygroundField,
  PLAYGROUND_PRESETS,
  PUBLIC_KEY_PREFIX,
  SERVICE_KEY_PREFIX,
  accessGuidance,
  buildEndpointBody,
  buildEndpointUrl,
  buildLiveCurl,
  buildMapResult,
  buildRequestHeaders,
  buildResultSummary,
  buildResultTable,
  defaultAuthMode,
  docsHref,
  endpointById,
  endpointValues,
  isFieldRequired,
  isRecord,
  parameterForField,
  playgroundHref,
  readPath,
  AuthMode,
} from "@/lib/developer-content";
import { API_BASE_URL, buildMapStyleUrl } from "@/lib/api-config";

type OutputTab = "pretty" | "json" | "exact" | "curl" | "headers";
type MapStyleName = "dark" | "light";
type MapLang = "en" | "am" | "default";
type PickTarget = "point" | "origin" | "destination" | "stop" | "pickup" | null;

const MAP_STYLES: Array<{ id: MapStyleName; label: string }> = [
  { id: "dark", label: "Dark" },
  { id: "light", label: "Light" },
];

const FEATURE_SHORTCUTS: Array<{ id: string; label: string }> = [
  { id: "autocomplete", label: "Place Search" },
  { id: "reverse-geocode", label: "Reverse Geocode" },
  { id: "nearby", label: "Nearby Places" },
  { id: "route", label: "Turn-by-Turn Route" },
  { id: "matrix", label: "Distance Matrix" },
  { id: "style", label: "Map Styles" },
  { id: "raster-tiles", label: "Raster Tiles" },
  { id: "dispatch-nearby", label: "Driver Dispatch" },
  { id: "route-session-create", label: "Route Sessions" },
];

const QUICK_LOCATIONS: Array<{ label: string; coords: [number, number] }> = [
  { label: "Meskel Sq", coords: EXAMPLE_POINTS.meskel },
  { label: "Bole Medhanialem", coords: EXAMPLE_POINTS.bole },
  { label: "Bole Airport", coords: EXAMPLE_POINTS.airport },
  { label: "Gondar", coords: EXAMPLE_POINTS.gondar },
];

interface RequestResult {
  ok: boolean;
  status: number;
  statusText: string;
  payload: unknown;
  text: string;
  imageUrl: string | null;
  isBinary: boolean;
  byteLength: number;
  elapsedMs: number;
  url: string;
  contentType: string;
  correlationId: string | null;
  rateLimitLimit: string | null;
  rateLimitRemaining: string | null;
  retryAfter: string | null;
}

interface RequestError {
  title: string;
  detail: string;
}

function parseArray(value: string): unknown[] {
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function messageFromPayload(payload: unknown): string | null {
  if (typeof payload === "string" && payload.trim()) return payload.trim().slice(0, 300);
  if (!isRecord(payload)) return null;
  if (typeof payload.message === "string" && payload.message.trim()) return payload.message.trim();
  if (isRecord(payload.error)) {
    if (typeof payload.error.message === "string" && payload.error.message.trim()) return payload.error.message.trim();
    if (typeof payload.error.code === "string" && payload.error.code.trim()) return payload.error.code.trim();
  }
  if (typeof payload.error === "string" && payload.error.trim()) return payload.error.trim();
  return null;
}

function finiteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function displayText(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  return text || null;
}

function metricText(value: unknown): string | null {
  if (isRecord(value) && value.value !== undefined && value.unit !== undefined) {
    return `${String(value.value)} ${String(value.unit)}`;
  }
  return displayText(value);
}

function booleanText(value: unknown): string {
  return value === true ? "Yes" : value === false ? "No" : "—";
}

function accessBadgeLabel(access: EndpointDoc["access"]): string {
  if (access === "public") return "Browser Ready";
  if (access === "keyless") return "Open";
  if (access === "service") return "Service Key";
  return "Admin Token";
}

function parseBbox(value: string): DeveloperMapBounds | null {
  const parts = value.split(",").map((part) => part.trim());
  if (parts.length !== 4 || parts.some((part) => !part)) return null;

  const numbers = parts.map(Number);
  if (numbers.some((number) => !Number.isFinite(number))) return null;
  const [minLat, minLng, maxLat, maxLng] = numbers;
  if (minLat < -90 || minLat > 90 || maxLat < -90 || maxLat > 90) return null;
  if (minLng < -180 || minLng > 180 || maxLng < -180 || maxLng > 180) return null;
  if (minLat > maxLat || minLng > maxLng) return null;
  return { minLat, minLng, maxLat, maxLng };
}

function bboxToValue(bbox: DeveloperMapBounds): string {
  return [bbox.minLat, bbox.minLng, bbox.maxLat, bbox.maxLng]
    .map((number) => Number(number.toFixed(5)))
    .join(",");
}

function bboxWarning(value: string): string | null {
  if (!value.trim()) return null;
  const parts = value.split(",").map((part) => part.trim());
  if (parts.length !== 4 || parts.some((part) => !part)) {
    return "Enter four comma-separated numbers (minLat, minLng, maxLat, maxLng).";
  }
  if (parts.some((part) => !Number.isFinite(Number(part)))) {
    return "All four bounding box values must be numbers.";
  }
  if (!parseBbox(value)) {
    return "Latitude must be -90 to 90, longitude -180 to 180, and minimums cannot exceed maximums.";
  }
  return null;
}

function isLatitudeField(field: PlaygroundField): boolean {
  const name = field.name.toLowerCase();
  return name === "lat" || name === "latitude" || name.endsWith(".lat") || name.endsWith(".latitude") || name.includes("latitude");
}

function isLongitudeField(field: PlaygroundField): boolean {
  const name = field.name.toLowerCase();
  return (
    name === "lng" ||
    name === "lon" ||
    name === "longitude" ||
    name.endsWith(".lng") ||
    name.endsWith(".lon") ||
    name.endsWith(".longitude") ||
    name.includes("longitude")
  );
}

function coordinateRangeError(lat: number | null, lng: number | null): string | null {
  if (lat === null || lng === null) return "Enter numeric latitude and longitude.";
  if (lat < -90 || lat > 90) return "Latitude must be -90 to 90.";
  if (lng < -180 || lng > 180) return "Longitude must be -180 to 180.";
  return null;
}

function numericParameterError(endpoint: EndpointDoc, field: PlaygroundField, raw: string): string | null {
  const parameter = parameterForField(endpoint, field);
  const value = Number(raw);
  if (!Number.isFinite(value)) return "Enter a valid number.";
  if (!parameter || !/^(integer|number)/.test(parameter.type)) return null;
  if (parameter.type.startsWith("integer") && !Number.isInteger(value)) return "Enter a whole number.";

  const range = parameter.type.match(/(-?\d+(?:\.\d+)?)\s*[–-]\s*(-?\d+(?:\.\d+)?)/);
  if (range) {
    const min = Number(range[1]);
    const max = Number(range[2]);
    if (value < min || value > max) return `Use a value from ${min} to ${max}.`;
  }
  const minimum = parameter.type.match(/≥\s*(-?\d+(?:\.\d+)?)/);
  if (minimum && value < Number(minimum[1])) return `Use a value ≥ ${minimum[1]}.`;
  return null;
}

function parseJsonValue(raw: string): { value: unknown; error: string | null } {
  try {
    return { value: JSON.parse(raw || "[]"), error: null };
  } catch {
    return { value: undefined, error: "Enter valid JSON." };
  }
}

function validateField(endpoint: EndpointDoc, field: PlaygroundField, rawValue: string): string | null {
  const raw = rawValue ?? "";
  const trimmed = raw.trim();
  if (isFieldRequired(endpoint, field) && !trimmed) return "This field is required.";
  if (!trimmed) return null;

  if (field.name === "q" && trimmed.length < 2) return "Enter at least 2 characters.";
  if (field.name === "bbox") return bboxWarning(trimmed);

  if (field.type === "number") {
    const parameterError = numericParameterError(endpoint, field, trimmed);
    if (parameterError) return parameterError;
    const value = Number(trimmed);
    if (isLatitudeField(field) && (value < -90 || value > 90)) return "Latitude must be -90 to 90.";
    if (isLongitudeField(field) && (value < -180 || value > 180)) return "Longitude must be -180 to 180.";
    return null;
  }

  if (field.type === "json" || field.type === "stops" || field.type === "points" || field.type === "pairs") {
    const parsed = parseJsonValue(trimmed);
    if (parsed.error) return parsed.error;
    if (field.type === "json") {
      const parameter = parameterForField(endpoint, field);
      if (parameter?.type.includes("[]") && !Array.isArray(parsed.value)) return "Enter a JSON array.";
      if ((field.name === "extraDetails" || field.name === "ranking") && !isRecord(parsed.value)) {
        return "Enter a JSON object.";
      }
      return null;
    }
    if (!Array.isArray(parsed.value)) return "Enter a JSON array.";
    for (let index = 0; index < parsed.value.length; index += 1) {
      const item = parsed.value[index];
      if (field.type === "pairs") {
        if (!Array.isArray(item) || item.length < 2) return `Point ${index + 1} must be [longitude, latitude].`;
        const error = coordinateRangeError(finiteNumber(item[1]), finiteNumber(item[0]));
        if (error) return `Point ${index + 1}: ${error}`;
        continue;
      }
      const latKey = field.type === "stops" ? "lat" : "latitude";
      const lngKey = field.type === "stops" ? "lng" : "longitude";
      if (!isRecord(item)) return `Point ${index + 1} must be an object.`;
      const error = coordinateRangeError(finiteNumber(item[latKey]), finiteNumber(item[lngKey]));
      if (error) return `Point ${index + 1}: ${error}`;
    }
  }

  return null;
}

function fieldErrorsFor(endpoint: EndpointDoc, values: Record<string, string>): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const field of endpoint.fields) {
    const error = validateField(endpoint, field, values[field.name] ?? field.defaultValue);
    if (error) errors[field.name] = error;
  }
  return errors;
}

interface PlaceItem {
  index: number;
  id: string | null;
  name: string;
  address: string | null;
  city: string | null;
  category: string | null;
  source: string | null;
  latitude: number | null;
  longitude: number | null;
  confidence: number | null;
  distanceText: string | null;
  matchedName: string | null;
  language: string | null;
  locationType: string | null;
  verified: boolean | null;
  raw: Record<string, unknown>;
}

function placesFromPayload(payload: unknown): PlaceItem[] {
  const places = readPath(payload, "data.places");
  if (!Array.isArray(places)) return [];

  return places.map((candidate, index) => {
    const record = isRecord(candidate) ? candidate : {};
    const name = displayText(record.name) ?? displayText(record.label) ?? `Place ${index + 1}`;
    return {
      index,
      id: displayText(record.id),
      name,
      address: displayText(record.address),
      city: displayText(record.city),
      category: displayText(record.category),
      source: displayText(record.source),
      latitude: finiteNumber(record.latitude),
      longitude: finiteNumber(record.longitude),
      confidence: finiteNumber(record.confidence),
      distanceText: metricText(record.distance),
      matchedName: displayText(record.matchedName),
      language: displayText(record.language),
      locationType: displayText(record.locationType),
      verified: typeof record.verified === "boolean" ? record.verified : null,
      raw: record,
    };
  });
}

interface DispatchCandidate {
  index: number;
  driverId: string;
  vehicleType: string | null;
  source: string | null;
  lat: number | null;
  lng: number | null;
  lastSeenAt: string | null;
  locationAgeSeconds: number | null;
  locationFreshness: string | null;
  straightDistanceMeters: number | null;
  roadDistanceMeters: number | null;
  roadDurationSeconds: number | null;
  etaMinutes: number | null;
  etaText: string | null;
  roadDistanceText: string | null;
  estimated: boolean | null;
  assignable: boolean | null;
  rankingScore: number | null;
  vehicleLabel: string | null;
  raw: Record<string, unknown>;
}

function dispatchCandidatesFromPayload(payload: unknown): DispatchCandidate[] {
  const candidates = readPath(payload, "candidates");
  if (!Array.isArray(candidates)) return [];

  return candidates.map((candidate, index) => {
    const record = isRecord(candidate) ? candidate : {};
    const coordinates = isRecord(record.coordinates) ? record.coordinates : {};
    const lat = finiteNumber(coordinates.latitude ?? record.latitude ?? record.lat);
    const lng = finiteNumber(coordinates.longitude ?? record.longitude ?? record.lng);
    return {
      index,
      driverId: displayText(record.driverId) ?? `driver-${index + 1}`,
      vehicleType: displayText(record.vehicleType),
      source: displayText(record.source),
      lat,
      lng,
      lastSeenAt: displayText(record.lastSeenAt),
      locationAgeSeconds: finiteNumber(record.locationAgeSeconds),
      locationFreshness: displayText(record.locationFreshness),
      straightDistanceMeters: finiteNumber(record.straightDistanceMeters),
      roadDistanceMeters: finiteNumber(record.roadDistanceMeters),
      roadDurationSeconds: finiteNumber(record.roadDurationSeconds),
      etaMinutes: finiteNumber(record.etaMinutes),
      etaText: displayText(record.etaText),
      roadDistanceText: displayText(record.roadDistanceText),
      estimated: typeof record.estimated === "boolean" ? record.estimated : null,
      assignable: typeof record.assignable === "boolean" ? record.assignable : null,
      rankingScore: finiteNumber(record.rankingScore),
      vehicleLabel: displayText(record.vehicleLabel),
      raw: record,
    };
  });
}

function routeRecordsFromPayload(payload: unknown): Array<Record<string, unknown>> {
  const routes = readPath(payload, "data.routes");
  if (!Array.isArray(routes)) return [];
  return routes.filter(isRecord);
}

function routeGeometryFromRoute(route: Record<string, unknown>): Array<[number, number]> {
  const geometry = isRecord(route.geometry) ? route.geometry : {};
  const coordinates = Array.isArray(geometry.coordinates) ? geometry.coordinates : [];
  const result: Array<[number, number]> = [];

  for (const coordinate of coordinates) {
    if (!Array.isArray(coordinate) || coordinate.length < 2) continue;
    const lng = finiteNumber(coordinate[0]);
    const lat = finiteNumber(coordinate[1]);
    if (lng !== null && lat !== null) result.push([lng, lat]);
  }

  return result;
}

function routeWaypointPoints(route: Record<string, unknown>): DeveloperMapPoint[] {
  const waypoints = Array.isArray(route.waypoints) ? route.waypoints : [];
  return waypoints.flatMap((waypoint, index) => {
    if (!isRecord(waypoint)) return [];
    const lat = finiteNumber(waypoint.lat ?? waypoint.latitude);
    const lng = finiteNumber(waypoint.lng ?? waypoint.longitude);
    if (lat === null || lng === null) return [];
    return [{
      id: `waypoint-${index}`,
      lng,
      lat,
      label: `Stop ${index + 1} (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
      tone: index === 0 ? ("cyan" as const) : index === waypoints.length - 1 ? ("amber" as const) : ("emerald" as const),
    }];
  });
}

function dispatchPickupPoint(payload: unknown, values: Record<string, string>): DeveloperMapPoint | null {
  const pickup = readPath(payload, "pickup");
  const record = isRecord(pickup) ? pickup : {};
  const lat = finiteNumber(record.latitude ?? record.lat ?? values["pickup.lat"]);
  const lng = finiteNumber(record.longitude ?? record.lng ?? values["pickup.lng"]);
  if (lat === null || lng === null) return null;
  return { id: "pickup", lng, lat, label: "Pickup Point", tone: "cyan" };
}

function candidatePoints(
  candidates: Array<Record<string, unknown>>,
  selectedIndex: number | null,
  prefix: string,
): DeveloperMapPoint[] {
  return candidates.flatMap((candidate, index) => {
    const coordinates = isRecord(candidate.coordinates) ? candidate.coordinates : candidate;
    const lat = finiteNumber(coordinates.latitude ?? coordinates.lat);
    const lng = finiteNumber(coordinates.longitude ?? coordinates.lng);
    if (lat === null || lng === null) return [];
    const driverId = displayText(candidate.driverId) ?? `driver-${index + 1}`;
    const eta = displayText(candidate.etaText) ?? (finiteNumber(candidate.etaMinutes) !== null ? `${candidate.etaMinutes} min` : null);
    return [{
      id: `${prefix}-${index}-${driverId}`,
      lng,
      lat,
      label: `${prefix === "input" ? "Candidate" : `#${index + 1}`} · ${driverId}${eta ? ` (${eta})` : ""}`,
      tone: prefix === "input" ? "cyan" : index === selectedIndex ? "amber" : "emerald",
    }];
  });
}

function guidedError(endpoint: EndpointDoc, result: RequestResult): RequestError {
  const detail = messageFromPayload(result.payload) || result.statusText || "The request was rejected.";
  const guidance = accessGuidance(endpoint);

  if (result.status === 401) {
    return {
      title: "Authentication required (401)",
      detail: `${detail} ${guidance.detail}`,
    };
  }
  if (result.status === 403) {
    return {
      title: "Permission denied (403)",
      detail: `${detail} Check your API key permissions, role, or allowed browser origins. ${guidance.detail}`,
    };
  }
  if (result.status === 429) {
    const retry = result.retryAfter ? ` Try again in ${result.retryAfter}s.` : "";
    return {
      title: "Rate limit exceeded (429)",
      detail: `${detail}${retry} Endpoint limit: ${endpoint.rateLimit}.`,
    };
  }
  return { title: `Request failed (HTTP ${result.status})`, detail };
}

interface CoordinateListEditorProps {
  name: string;
  label: string;
  value: string;
  latKey: string;
  lngKey: string;
  onChange: (value: string) => void;
  fieldId?: string;
  error?: string | null;
}

function CoordinateListEditor({
  name,
  label,
  value,
  latKey,
  lngKey,
  onChange,
  fieldId,
  error,
}: CoordinateListEditorProps) {
  const items = useMemo(() => parseArray(value), [value]);
  const [showRawJson, setShowRawJson] = useState(false);
  const controlId = fieldId ?? `field-${name}`;
  const errorId = `${controlId}-error`;
  const valid = useMemo(
    () => items.every((item) => isRecord(item) && Number.isFinite(Number(item[latKey])) && Number.isFinite(Number(item[lngKey]))),
    [items, latKey, lngKey],
  );

  function emit(next: unknown[]) {
    onChange(JSON.stringify(next, null, 2));
  }

  function update(index: number, key: string, raw: string) {
    const next = items.map((item, itemIndex) =>
      itemIndex === index && isRecord(item) ? { ...item, [key]: raw === "" ? "" : Number(raw) } : item,
    );
    emit(next);
  }

  function move(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    [next[index], next[target]] = [next[target], next[index]];
    emit(next);
  }

  return (
    <div className="dev-coord-editor">
      <div className="dev-inline" style={{ justifyContent: "space-between" }}>
        <label className="dev-label" htmlFor={controlId} style={{ marginBottom: 0 }}>
          {label}
        </label>
        <div className="dev-inline">
          <span className={`dev-tag ${valid && !error ? "" : "dev-tag-warn"}`}>
            {items.length} {items.length === 1 ? "point" : "points"}
          </span>
          <button type="button" className="dev-copy" onClick={() => setShowRawJson((prev) => !prev)}>
            {showRawJson ? "Hide JSON" : "Edit JSON"}
          </button>
        </div>
      </div>

      {items.length ? (
        <div className="dev-stack" style={{ gap: "0.45rem" }}>
          {items.map((item, index) => (
            <div className="dev-coord-row" key={`${name}-${index}`}>
              <span className="dev-coord-index">{index + 1}</span>
              <input
                aria-label={`${label} ${index + 1} latitude`}
                className="dev-input"
                type="number"
                step="any"
                placeholder="Latitude"
                value={isRecord(item) ? String(item[latKey] ?? "") : ""}
                onChange={(event) => update(index, latKey, event.target.value)}
              />
              <input
                aria-label={`${label} ${index + 1} longitude`}
                className="dev-input"
                type="number"
                step="any"
                placeholder="Longitude"
                value={isRecord(item) ? String(item[lngKey] ?? "") : ""}
                onChange={(event) => update(index, lngKey, event.target.value)}
              />
              <div className="dev-inline" style={{ flexWrap: "nowrap" }}>
                <button type="button" className="dev-mini" onClick={() => move(index, -1)} aria-label="Move earlier">↑</button>
                <button type="button" className="dev-mini" onClick={() => move(index, 1)} aria-label="Move later">↓</button>
                <button
                  type="button"
                  className="dev-mini dev-mini-danger"
                  onClick={() => emit(items.filter((_, itemIndex) => itemIndex !== index))}
                  aria-label="Remove point"
                >
                  ×
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="dev-muted" style={{ margin: 0 }}>No intermediate stops added.</p>
      )}

      <div className="dev-inline" style={{ justifyContent: "space-between" }}>
        <button
          type="button"
          className="dev-button dev-button-secondary"
          onClick={() => emit([...items, { [latKey]: 8.9961, [lngKey]: 38.7877 }])}
        >
          + Add point
        </button>
        <span className="dev-muted">Format: {latKey}, {lngKey}</span>
      </div>

      {showRawJson ? (
        <textarea
          id={controlId}
          className="dev-input dev-textarea dev-textarea-small"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          spellCheck={false}
          aria-label={`${label} JSON`}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
        />
      ) : null}

      {error ? (
        <p className="dev-field-error" id={errorId} role="status">
          {error}
        </p>
      ) : null}
    </div>
  );
}

interface FieldGridProps {
  endpoint: EndpointDoc;
  fields: PlaygroundField[];
  values: Record<string, string>;
  errors: Record<string, string>;
  updateValue: (name: string, value: string) => void;
  onExecute: () => void;
}

function FieldGrid({ endpoint, fields, values, errors, updateValue, onExecute }: FieldGridProps) {
  if (!fields.length) {
    return <p className="dev-muted">This endpoint does not require any parameters.</p>;
  }

  return (
    <div className="dev-field-grid">
      {fields.map((field) => {
        const value = values[field.name] ?? field.defaultValue;
        const fieldId = `field-${endpoint.id}-${field.name}`;
        const error = errors[field.name] ?? null;
        const required = isFieldRequired(endpoint, field);
        const placeholder =
          field.placeholder ?? (field.defaultValue ? `e.g. ${field.defaultValue}` : required ? "Required" : "Optional");
        const describedBy = error ? `${fieldId}-error` : undefined;

        if (field.type === "stops" || field.type === "points") {
          return (
            <div className="dev-field-wide" key={field.name}>
              <CoordinateListEditor
                name={field.name}
                label={field.label}
                value={value}
                latKey={field.type === "stops" ? "lat" : "latitude"}
                lngKey={field.type === "stops" ? "lng" : "longitude"}
                onChange={(next) => updateValue(field.name, next)}
                fieldId={fieldId}
                error={error}
              />
              {field.help ? <p className="dev-muted" style={{ marginTop: "0.35rem" }}>{field.help}</p> : null}
            </div>
          );
        }

        const isWide = field.type === "json" || field.type === "pairs";

        return (
          <div key={field.name} className={isWide ? "dev-field-wide" : undefined}>
            <label className="dev-label" htmlFor={fieldId}>
              {field.label}
              {required ? <span className="dev-required">*</span> : null}
              <span className="dev-field-location">{field.location}</span>
            </label>
            {field.type === "select" ? (
              <select
                id={fieldId}
                className="dev-select"
                value={value}
                aria-invalid={Boolean(error)}
                aria-describedby={describedBy}
                onChange={(event) => updateValue(field.name, event.target.value)}
              >
                {(field.options ?? []).map((option) => (
                  <option key={option} value={option}>{option}</option>
                ))}
              </select>
            ) : isWide ? (
              <textarea
                id={fieldId}
                className="dev-input dev-textarea"
                value={value}
                placeholder={placeholder}
                aria-invalid={Boolean(error)}
                aria-describedby={describedBy}
                onChange={(event) => updateValue(field.name, event.target.value)}
                spellCheck={false}
              />
            ) : (
              <input
                id={fieldId}
                className="dev-input"
                type={field.type === "number" ? "number" : "text"}
                step={field.type === "number" ? "any" : undefined}
                placeholder={placeholder}
                value={value}
                aria-invalid={Boolean(error)}
                aria-describedby={describedBy}
                onChange={(event) => updateValue(field.name, event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") onExecute();
                }}
              />
            )}
            {error ? (
              <p className="dev-field-error" id={`${fieldId}-error`} role="status">
                {error}
              </p>
            ) : null}
            {field.help ? <p className="dev-muted" style={{ marginTop: "0.25rem", fontSize: "0.73rem" }}>{field.help}</p> : null}
          </div>
        );
      })}
    </div>
  );
}

function BboxEditor({ value, onChange, error }: { value: string; onChange: (value: string) => void; error?: string | null }) {
  const parts = value.split(",");
  const cells = [parts[0] ?? "", parts[1] ?? "", parts[2] ?? "", parts[3] ?? ""];
  const warning = error ?? bboxWarning(value);

  function update(index: number, next: string) {
    const updated = [...cells];
    updated[index] = next;
    onChange(updated.join(","));
  }

  return (
    <div className="dev-bbox-editor">
      <div className="dev-inline" style={{ justifyContent: "space-between" }}>
        <span className="dev-label" style={{ marginBottom: 0 }}>Search Area (Bounding Box)</span>
        <div className="dev-inline">
          <span className={`dev-tag ${warning ? "dev-tag-warn" : ""}`}>
            {parseBbox(value) ? "Active" : "Not applied"}
          </span>
          {value.trim() ? (
            <button type="button" className="dev-copy" onClick={() => onChange("")}>
              Clear
            </button>
          ) : null}
        </div>
      </div>
      <div className="dev-bbox-grid">
        {[
          { label: "Min Latitude (South)", placeholder: "8.90" },
          { label: "Min Longitude (West)", placeholder: "38.70" },
          { label: "Max Latitude (North)", placeholder: "9.10" },
          { label: "Max Longitude (East)", placeholder: "38.90" },
        ].map((cell, index) => (
          <label key={cell.label}>
            <span className="dev-label">{cell.label}</span>
            <input
              className="dev-input"
              type="number"
              step="any"
              value={cells[index]}
              placeholder={cell.placeholder}
              onChange={(event) => update(index, event.target.value)}
              aria-invalid={Boolean(warning)}
              aria-describedby={warning ? "bbox-format-warning" : undefined}
            />
          </label>
        ))}
      </div>
      {warning ? (
        <p className="dev-field-error" id="bbox-format-warning" role="status">
          {warning}
        </p>
      ) : null}
    </div>
  );
}

function RouteBuilder({
  endpoint,
  values,
  errors,
  updateValue,
  pickTarget,
  onTogglePick,
  onExecute,
}: {
  endpoint: EndpointDoc;
  values: Record<string, string>;
  errors: Record<string, string>;
  updateValue: (name: string, value: string) => void;
  pickTarget: PickTarget;
  onTogglePick: (target: PickTarget) => void;
  onExecute: () => void;
}) {
  const findField = (name: string) => endpoint.fields.find((field) => field.name === name);
  const originLat = findField("origin.lat");
  const originLng = findField("origin.lng");
  const destinationLat = findField("destination.lat");
  const destinationLng = findField("destination.lng");
  const stopsField = findField("stops");
  const otherFields = endpoint.fields.filter(
    (field) => !["origin.lat", "origin.lng", "destination.lat", "destination.lng", "stops"].includes(field.name),
  );
  const stopCount = useMemo(() => parseArray(values.stops ?? "[]").length, [values.stops]);

  return (
    <div className="dev-stack">
      <div className="dev-route-builder">
        <div className="dev-route-step">
          <span className="dev-route-number">A</span>
          <div className="dev-route-step-fields">
            <div className="dev-inline" style={{ justifyContent: "space-between", marginBottom: "0.4rem" }}>
              <span className="dev-label" style={{ marginBottom: 0 }}>Start Point (Origin)</span>
              <button
                type="button"
                className={pickTarget === "origin" ? "dev-button dev-button-xs" : "dev-copy"}
                onClick={() => onTogglePick(pickTarget === "origin" ? null : "origin")}
              >
                {pickTarget === "origin" ? "Click map…" : "Pick on map"}
              </button>
            </div>
            <div className="dev-grid dev-grid-2" style={{ gap: "0.6rem" }}>
              {originLat ? (
                <div>
                  <input
                    id={`field-route-${originLat.name}`}
                    className="dev-input"
                    aria-label="Origin latitude"
                    type="number"
                    step="any"
                    value={values[originLat.name] ?? originLat.defaultValue}
                    placeholder="Latitude (e.g. 8.9806)"
                    aria-invalid={Boolean(errors[originLat.name])}
                    onChange={(event) => updateValue(originLat.name, event.target.value)}
                  />
                  {errors[originLat.name] ? <p className="dev-field-error">{errors[originLat.name]}</p> : null}
                </div>
              ) : null}
              {originLng ? (
                <div>
                  <input
                    id={`field-route-${originLng.name}`}
                    className="dev-input"
                    aria-label="Origin longitude"
                    type="number"
                    step="any"
                    value={values[originLng.name] ?? originLng.defaultValue}
                    placeholder="Longitude (e.g. 38.7578)"
                    aria-invalid={Boolean(errors[originLng.name])}
                    onChange={(event) => updateValue(originLng.name, event.target.value)}
                  />
                  {errors[originLng.name] ? <p className="dev-field-error">{errors[originLng.name]}</p> : null}
                </div>
              ) : null}
            </div>
          </div>
        </div>

        {stopsField ? (
          <div className="dev-route-step">
            <span className="dev-route-number">{stopCount ? "⋯" : "+"}</span>
            <div className="dev-route-step-fields">
              <div className="dev-inline" style={{ justifyContent: "space-between", marginBottom: "0.4rem" }}>
                <span className="dev-label" style={{ marginBottom: 0 }}>Intermediate Stops (In Order)</span>
                <button
                  type="button"
                  className={pickTarget === "stop" ? "dev-button dev-button-xs" : "dev-copy"}
                  onClick={() => onTogglePick(pickTarget === "stop" ? null : "stop")}
                >
                  {pickTarget === "stop" ? "Tap map to add stops…" : "Tap map to add stop"}
                </button>
              </div>
              <CoordinateListEditor
                name={stopsField.name}
                label="Stops list"
                value={values[stopsField.name] ?? stopsField.defaultValue}
                latKey="lat"
                lngKey="lng"
                onChange={(next) => updateValue(stopsField.name, next)}
                fieldId={`field-route-${stopsField.name}`}
                error={errors[stopsField.name]}
              />
            </div>
          </div>
        ) : null}

        <div className="dev-route-step">
          <span className="dev-route-number">B</span>
          <div className="dev-route-step-fields">
            <div className="dev-inline" style={{ justifyContent: "space-between", marginBottom: "0.4rem" }}>
              <span className="dev-label" style={{ marginBottom: 0 }}>End Point (Destination)</span>
              <button
                type="button"
                className={pickTarget === "destination" ? "dev-button dev-button-xs" : "dev-copy"}
                onClick={() => onTogglePick(pickTarget === "destination" ? null : "destination")}
              >
                {pickTarget === "destination" ? "Click map…" : "Pick on map"}
              </button>
            </div>
            <div className="dev-grid dev-grid-2" style={{ gap: "0.6rem" }}>
              {destinationLat ? (
                <div>
                  <input
                    id={`field-route-${destinationLat.name}`}
                    className="dev-input"
                    aria-label="Destination latitude"
                    type="number"
                    step="any"
                    value={values[destinationLat.name] ?? destinationLat.defaultValue}
                    placeholder="Latitude (e.g. 8.9857)"
                    aria-invalid={Boolean(errors[destinationLat.name])}
                    onChange={(event) => updateValue(destinationLat.name, event.target.value)}
                  />
                  {errors[destinationLat.name] ? <p className="dev-field-error">{errors[destinationLat.name]}</p> : null}
                </div>
              ) : null}
              {destinationLng ? (
                <div>
                  <input
                    id={`field-route-${destinationLng.name}`}
                    className="dev-input"
                    aria-label="Destination longitude"
                    type="number"
                    step="any"
                    value={values[destinationLng.name] ?? destinationLng.defaultValue}
                    placeholder="Longitude (e.g. 38.7973)"
                    aria-invalid={Boolean(errors[destinationLng.name])}
                    onChange={(event) => updateValue(destinationLng.name, event.target.value)}
                  />
                  {errors[destinationLng.name] ? <p className="dev-field-error">{errors[destinationLng.name]}</p> : null}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      <FieldGrid
        endpoint={endpoint}
        fields={otherFields}
        values={values}
        errors={errors}
        updateValue={updateValue}
        onExecute={onExecute}
      />
    </div>
  );
}

function PlacesResultsView({
  places,
  selectedIndex,
  onSelect,
}: {
  places: PlaceItem[];
  selectedIndex: number | null;
  onSelect: (index: number) => void;
}) {
  const selected = selectedIndex !== null ? places[selectedIndex] ?? null : null;
  if (!places.length) return null;

  return (
    <div className="dev-stack">
      <div className="dev-inline" style={{ justifyContent: "space-between" }}>
        <span className="dev-label" style={{ marginBottom: 0 }}>Matched Places</span>
        <span className="dev-tag">{places.length} returned</span>
      </div>
      <div className="dev-result-list">
        {places.map((place) => (
          <button
            key={`${place.index}-${place.id ?? place.name}`}
            type="button"
            className="dev-result-row"
            data-active={selectedIndex === place.index}
            onClick={() => onSelect(place.index)}
          >
            <div className="dev-inline" style={{ justifyContent: "space-between", width: "100%" }}>
              <span className="dev-result-row-name">{place.name}</span>
              {place.distanceText ? <span className="dev-tag">{place.distanceText}</span> : null}
            </div>
            <span className="dev-result-row-address">
              {place.address ?? place.city ?? "No address"}
              {place.category ? ` · ${place.category}` : ""}
            </span>
            <span className="dev-result-row-meta">
              {place.source ?? "unknown"}
              {place.latitude !== null && place.longitude !== null
                ? ` · ${place.latitude.toFixed(5)}, ${place.longitude.toFixed(5)}`
                : ""}
              {place.verified !== null ? ` · ${place.verified ? "Verified" : "Unverified"}` : ""}
            </span>
          </button>
        ))}
      </div>

      {selected ? (
        <div className="dev-card-quiet dev-stack">
          <div className="dev-inline" style={{ justifyContent: "space-between" }}>
            <span className="dev-label" style={{ marginBottom: 0 }}>{selected.name}</span>
            <span className="dev-tag">{selected.source ?? "Unknown source"}</span>
          </div>
          <div className="dev-detail-grid">
            <div><span className="dev-summary-label">Address</span><div>{selected.address ?? "—"}</div></div>
            <div><span className="dev-summary-label">City</span><div>{selected.city ?? "—"}</div></div>
            <div><span className="dev-summary-label">Type</span><div>{selected.locationType ?? selected.category ?? "—"}</div></div>
            <div><span className="dev-summary-label">Confidence</span><div>{selected.confidence ?? "—"}</div></div>
            <div>
              <span className="dev-summary-label">Coordinates</span>
              <div className="dev-code-inline">
                {selected.latitude !== null && selected.longitude !== null
                  ? `${selected.latitude}, ${selected.longitude}`
                  : "—"}
              </div>
            </div>
            <div><span className="dev-summary-label">Place ID</span><div className="dev-code-inline">{selected.id ?? "—"}</div></div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function RouteExplorer({
  payload,
  selectedIndex,
  onSelect,
}: {
  payload: unknown;
  selectedIndex: number;
  onSelect: (index: number) => void;
}) {
  const routes = routeRecordsFromPayload(payload);
  if (!routes.length) return null;
  const selected = routes[selectedIndex] ?? routes[0];
  const summary = isRecord(selected.summary) ? selected.summary : {};
  const stepsArray = Array.isArray(selected.steps) ? selected.steps : [];

  return (
    <div className="dev-stack">
      {routes.length > 1 ? (
        <div className="dev-route-list">
          {routes.map((route, index) => {
            const routeSummary = isRecord(route.summary) ? route.summary : {};
            return (
              <button
                key={`${index}-${displayText(route.id) ?? "route"}`}
                type="button"
                className="dev-route-option"
                data-active={index === selectedIndex}
                onClick={() => onSelect(index)}
              >
                <span className="dev-result-row-name">Route Option {index + 1}</span>
                <span className="dev-result-row-meta">
                  {displayText(route.provider) ?? "provider"}
                  {metricText(routeSummary.distance) ? ` · ${metricText(routeSummary.distance)}` : ""}
                  {metricText(routeSummary.duration) ? ` · ${metricText(routeSummary.duration)}` : ""}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="dev-card-quiet dev-stack">
        <div className="dev-detail-grid">
          <div><span className="dev-summary-label">Distance</span><div>{displayText(summary.distanceText) ?? metricText(summary.distance) ?? "—"}</div></div>
          <div><span className="dev-summary-label">Estimated Time</span><div>{displayText(summary.durationText) ?? metricText(summary.duration) ?? "—"}</div></div>
          <div><span className="dev-summary-label">Provider</span><div>{displayText(selected.provider) ?? "—"}</div></div>
          <div><span className="dev-summary-label">Maneuver Steps</span><div>{stepsArray.length}</div></div>
        </div>
        {stepsArray.length ? (
          <div>
            <span className="dev-label">Turn-by-Turn Directions</span>
            <ol className="dev-list" style={{ maxHeight: "220px", overflowY: "auto" }}>
              {stepsArray.map((step, stepIndex) => (
                <li key={`${selectedIndex}-${stepIndex}`}>
                  {isRecord(step) ? (
                    <>
                      <strong>{displayText(step.instruction) ?? `Step ${stepIndex + 1}`}</strong>
                      <span className="dev-muted">
                        {displayText(step.distanceText) ?? metricText(step.distance) ? ` · ${displayText(step.distanceText) ?? metricText(step.distance)}` : ""}
                        {displayText(step.durationText) ?? metricText(step.duration) ? ` · ${displayText(step.durationText) ?? metricText(step.duration)}` : ""}
                      </span>
                    </>
                  ) : (
                    String(step)
                  )}
                </li>
              ))}
            </ol>
          </div>
        ) : (
          <p className="dev-muted" style={{ margin: 0 }}>Turn-by-turn steps were not requested. Set &ldquo;Include steps&rdquo; to true to see maneuvers.</p>
        )}
      </div>
    </div>
  );
}

function DispatchView({
  payload,
  selectedIndex,
  onSelect,
}: {
  payload: unknown;
  selectedIndex: number | null;
  onSelect: (index: number) => void;
}) {
  const candidates = dispatchCandidatesFromPayload(payload);
  const rejected = readPath(payload, "rejectedCandidates");
  const rejectedRows = Array.isArray(rejected) ? rejected.filter(isRecord) : [];
  const selected = selectedIndex !== null ? candidates[selectedIndex] ?? null : null;

  return (
    <div className="dev-stack">
      <div className="dev-detail-grid">
        <div><span className="dev-summary-label">Evidence State</span><div>{displayText(readPath(payload, "state")) ?? "—"}</div></div>
        <div><span className="dev-summary-label">Assignment Allowed</span><div>{booleanText(readPath(payload, "assignmentAllowed"))}</div></div>
        <div><span className="dev-summary-label">Ranking Source</span><div>{displayText(readPath(payload, "rankingSource")) ?? "—"}</div></div>
        <div><span className="dev-summary-label">Confidence</span><div>{displayText(readPath(payload, "confidence")) ?? "—"}</div></div>
      </div>

      {candidates.length ? (
        <div className="dev-result-list">
          {candidates.map((candidate) => (
            <button
              key={`${candidate.index}-${candidate.driverId}`}
              type="button"
              className="dev-result-row"
              data-active={selectedIndex === candidate.index}
              onClick={() => onSelect(candidate.index)}
            >
              <div className="dev-inline" style={{ justifyContent: "space-between", width: "100%" }}>
                <span className="dev-result-row-name">
                  #{candidate.index + 1} · {candidate.driverId}
                  {candidate.vehicleLabel ? ` (${candidate.vehicleLabel})` : ""}
                </span>
                <span className={`dev-tag ${candidate.assignable ? "" : "dev-tag-warn"}`}>
                  {candidate.assignable ? "Assignable" : "Not assignable"}
                </span>
              </div>
              <span className="dev-result-row-meta">
                {candidate.etaText ?? (candidate.etaMinutes !== null ? `${candidate.etaMinutes} min` : "ETA unavailable")}
                {candidate.roadDistanceText ? ` · ${candidate.roadDistanceText}` : ""}
                {candidate.locationFreshness ? ` · ${candidate.locationFreshness}` : ""}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <p className="dev-muted">No eligible driver candidates returned.</p>
      )}

      {selected ? (
        <div className="dev-card-quiet dev-detail-grid">
          <div><span className="dev-summary-label">Driver ID</span><div className="dev-code-inline">{selected.driverId}</div></div>
          <div><span className="dev-summary-label">ETA</span><div>{selected.etaText ?? "—"}</div></div>
          <div><span className="dev-summary-label">Road Distance</span><div>{selected.roadDistanceText ?? "—"}</div></div>
          <div><span className="dev-summary-label">Straight Distance</span><div>{selected.straightDistanceMeters ?? "—"} m</div></div>
          <div><span className="dev-summary-label">Estimated</span><div>{booleanText(selected.estimated)}</div></div>
          <div><span className="dev-summary-label">Location Age</span><div>{selected.locationAgeSeconds !== null ? `${selected.locationAgeSeconds}s` : "—"}</div></div>
        </div>
      ) : null}

      {rejectedRows.length ? (
        <div className="dev-table-wrap">
          <table className="dev-table">
            <thead><tr><th>Rejected Driver</th><th>Reason</th></tr></thead>
            <tbody>
              {rejectedRows.map((row, index) => (
                <tr key={`${index}-${displayText(row.driverId) ?? "rejected"}`}>
                  <td className="dev-code-inline">{displayText(row.driverId) ?? "—"}</td>
                  <td>{displayText(row.reason) ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

export function PlaygroundClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialEndpoint = useMemo(
    () => endpointById(searchParams.get("endpoint") ?? "") ?? ENDPOINTS[0],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [endpointId, setEndpointId] = useState(initialEndpoint.id);
  const [valuesByEndpoint, setValuesByEndpoint] = useState<Record<string, Record<string, string>>>(() =>
    Object.fromEntries(ENDPOINTS.map((endpoint) => [endpoint.id, endpointValues(endpoint)])),
  );
  const [apiBase, setApiBase] = useState(API_BASE);
  const [authMode, setAuthMode] = useState<AuthMode>(defaultAuthMode(initialEndpoint));
  const [customKey, setCustomKey] = useState("");
  const [adminToken, setAdminToken] = useState("");
  const [showAuthSettings, setShowAuthSettings] = useState(false);
  const [endpointFilter, setEndpointFilter] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<RequestResult | null>(null);
  const [error, setError] = useState<RequestError | null>(null);
  const [outputTab, setOutputTab] = useState<OutputTab>("pretty");
  const [copied, setCopied] = useState<string | null>(null);
  const [selectedPlaceIndex, setSelectedPlaceIndex] = useState<number | null>(null);
  const [selectedRouteIndex, setSelectedRouteIndex] = useState(0);
  const [selectedCandidateIndex, setSelectedCandidateIndex] = useState<number | null>(null);

  // Map-wide interactive controls (covers all MapLibre style features)
  const [mapStyle, setMapStyle] = useState<MapStyleName>("dark");
  const [mapLang, setMapLang] = useState<MapLang>("en");
  const [showMainRoads, setShowMainRoads] = useState(false);
  const [mapFocusCenter, setMapFocusCenter] = useState<[number, number]>(EXAMPLE_POINTS.meskel);
  const [pickTarget, setPickTarget] = useState<PickTarget>(() =>
    initialEndpoint.id === "reverse-geocode" || initialEndpoint.id === "nearby"
      ? "point"
      : initialEndpoint.id === "route"
        ? "origin"
        : null,
  );

  const endpoint = endpointById(endpointId) ?? ENDPOINTS[0];
  const values = valuesByEndpoint[endpoint.id] ?? endpointValues(endpoint);
  const guidance = useMemo(() => accessGuidance(endpoint), [endpoint]);
  const presets = PLAYGROUND_PRESETS[endpoint.id] ?? [];
  const fieldErrors = useMemo(() => fieldErrorsFor(endpoint, values), [endpoint, values]);
  const fieldErrorCount = Object.keys(fieldErrors).length;

  useEffect(() => {
    const requested = endpointById(searchParams.get("endpoint") ?? "");
    const next = requested ?? ENDPOINTS[0];
    if (next.id !== endpointId) {
      setEndpointId(next.id);
      setResult(null);
      setError(null);
      setPickTarget(
        next.id === "reverse-geocode" || next.id === "nearby"
          ? "point"
          : next.id === "route"
            ? "origin"
            : null,
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  useEffect(() => {
    setAuthMode(defaultAuthMode(endpoint));
    if (endpoint.access === "service" || endpoint.access === "admin") {
      setShowAuthSettings(true);
    }
  }, [endpoint]);

  // Sync map style controls when testing the style endpoint directly
  useEffect(() => {
    if (endpoint.id === "style") {
      const styleVal = (values.style || "dark") as MapStyleName;
      if (MAP_STYLES.some((s) => s.id === styleVal)) setMapStyle(styleVal);
      const langVal = (values.lang || "en") as MapLang;
      if (langVal === "en" || langVal === "am" || langVal === "default") setMapLang(langVal);
      setShowMainRoads(values.showMainRoads === "true");
    }
  }, [endpoint.id, values.lang, values.showMainRoads, values.style]);

  // Revoke any previous blob URL when result changes
  useEffect(() => {
    return () => {
      if (result?.imageUrl) URL.revokeObjectURL(result.imageUrl);
    };
  }, [result]);

  const requestUrl = useMemo(() => buildEndpointUrl(endpoint, values, apiBase), [apiBase, endpoint, values]);
  const requestBody = useMemo(() => buildEndpointBody(endpoint, values), [endpoint, values]);
  const requestHeaders = useMemo(
    () =>
      buildRequestHeaders(endpoint, values, authMode, {
        key: customKey,
        token: adminToken,
        lang: values.lang ?? "en",
      }),
    [adminToken, authMode, customKey, endpoint, values],
  );
  const curl = useMemo(
    () => buildLiveCurl({ endpoint, url: requestUrl, body: requestBody, headers: requestHeaders, mode: authMode }),
    [authMode, endpoint, requestBody, requestHeaders, requestUrl],
  );

  const styleUrl = useMemo(
    () => buildMapStyleUrl(apiBase, mapStyle, { lang: mapLang, showMainRoads }),
    [apiBase, mapLang, mapStyle, showMainRoads],
  );

  const mapResult = useMemo(() => buildMapResult(endpoint, result?.payload, values), [endpoint, result, values]);
  const placeItems = useMemo(
    () => (endpoint.id === "autocomplete" || endpoint.id === "nearby" ? placesFromPayload(result?.payload) : []),
    [endpoint.id, result?.payload],
  );
  const bbox = useMemo(
    () => (endpoint.id === "autocomplete" ? parseBbox(values.bbox ?? "") : null),
    [endpoint.id, values.bbox],
  );
  const routeItems = useMemo(
    () => (endpoint.id === "route" ? routeRecordsFromPayload(result?.payload) : []),
    [endpoint.id, result?.payload],
  );
  const selectedRoute = routeItems[selectedRouteIndex] ?? routeItems[0] ?? null;
  const routeGeometry = useMemo(() => (selectedRoute ? routeGeometryFromRoute(selectedRoute) : []), [selectedRoute]);
  const selectedRouteWaypoints = useMemo(
    () => (selectedRoute ? routeWaypointPoints(selectedRoute) : []),
    [selectedRoute],
  );
  const dispatchCandidates = useMemo(
    () => (endpoint.id === "dispatch-nearby" ? dispatchCandidatesFromPayload(result?.payload) : []),
    [endpoint.id, result?.payload],
  );
  const dispatchPickup = useMemo(
    () => (endpoint.id === "dispatch-nearby" ? dispatchPickupPoint(result?.payload, values) : null),
    [endpoint.id, result?.payload, values],
  );

  const radiusCircle = useMemo(() => {
    if (endpoint.id === "nearby" || endpoint.id === "reverse-geocode") {
      const lat = finiteNumber(values.lat);
      const lng = finiteNumber(values.lng);
      const radiusMeters = finiteNumber(values.radius);
      if (lat !== null && lng !== null && radiusMeters && radiusMeters > 0) {
        return { lat, lng, radiusMeters };
      }
    }
    if (endpoint.id === "dispatch-nearby") {
      const lat = finiteNumber(values["pickup.lat"]);
      const lng = finiteNumber(values["pickup.lng"]);
      const radiusKm = finiteNumber(values.radiusKm);
      if (lat !== null && lng !== null && radiusKm && radiusKm > 0) {
        return { lat, lng, radiusMeters: radiusKm * 1000 };
      }
    }
    return null;
  }, [endpoint.id, values]);

  const mapGeometry = endpoint.id === "route" ? routeGeometry : mapResult.route;

  const mapPoints = useMemo<DeveloperMapPoint[]>(() => {
    if ((endpoint.id === "autocomplete" || endpoint.id === "nearby") && placeItems.length) {
      return placeItems.flatMap((place) => {
        if (place.latitude === null || place.longitude === null) return [];
        return [{
          id: place.id ?? `result-${place.index}`,
          lng: place.longitude,
          lat: place.latitude,
          label: place.name,
          tone: place.index === selectedPlaceIndex ? "amber" : "cyan",
        }];
      });
    }
    if (endpoint.id === "route" || endpoint.id === "route-session-create") {
      if (endpoint.id === "route" && selectedRouteWaypoints.length) return selectedRouteWaypoints;
      const pts: DeveloperMapPoint[] = [];
      const oLat = finiteNumber(values["origin.lat"]);
      const oLng = finiteNumber(values["origin.lng"]);
      if (oLat !== null && oLng !== null) pts.push({ id: "origin", lng: oLng, lat: oLat, label: "Origin (A)", tone: "cyan" });
      const stops = parseArray(values.stops ?? "[]");
      stops.forEach((stop, index) => {
        if (!isRecord(stop)) return;
        const sLat = finiteNumber(stop.lat ?? stop.latitude);
        const sLng = finiteNumber(stop.lng ?? stop.longitude);
        if (sLat !== null && sLng !== null) {
          pts.push({ id: `stop-${index}`, lng: sLng, lat: sLat, label: `Stop ${index + 1}`, tone: "emerald" });
        }
      });
      const dLat = finiteNumber(values["destination.lat"]);
      const dLng = finiteNumber(values["destination.lng"]);
      if (dLat !== null && dLng !== null) pts.push({ id: "destination", lng: dLng, lat: dLat, label: "Destination (B)", tone: "amber" });
      return pts;
    }
    if (endpoint.id === "matrix" && !mapResult.points.length) {
      const pts: DeveloperMapPoint[] = [];
      parseArray(values.origins ?? "[]").forEach((item, index) => {
        if (!isRecord(item)) return;
        const lat = finiteNumber(item.latitude ?? item.lat);
        const lng = finiteNumber(item.longitude ?? item.lng);
        if (lat !== null && lng !== null) pts.push({ id: `origin-${index}`, lng, lat, label: `Origin ${index + 1}`, tone: "cyan" });
      });
      parseArray(values.destinations ?? "[]").forEach((item, index) => {
        if (!isRecord(item)) return;
        const lat = finiteNumber(item.latitude ?? item.lat);
        const lng = finiteNumber(item.longitude ?? item.lng);
        if (lat !== null && lng !== null) pts.push({ id: `dest-${index}`, lng, lat, label: `Destination ${index + 1}`, tone: "amber" });
      });
      return pts;
    }
    if (endpoint.id === "map-match" && !mapResult.route.length) {
      return parseArray(values.coordinates ?? "[]").flatMap((pair, index) => {
        if (!Array.isArray(pair) || pair.length < 2) return [];
        const lng = finiteNumber(pair[0]);
        const lat = finiteNumber(pair[1]);
        if (lat === null || lng === null) return [];
        return [{ id: `trace-${index}`, lng, lat, label: `GPS Point ${index + 1}`, tone: "cyan" as const }];
      });
    }
    if (endpoint.id === "dispatch-nearby") {
      const pickupPoints = dispatchPickup ? [dispatchPickup] : [];
      const candidateRecords = dispatchCandidates.map((candidate) => candidate.raw);
      const responsePoints = candidatePoints(candidateRecords, selectedCandidateIndex, "ranked");
      const requestRecords = parseArray(values.candidates ?? "[]").filter(isRecord);
      return [
        ...pickupPoints,
        ...(responsePoints.length ? responsePoints : candidatePoints(requestRecords, selectedCandidateIndex, "input")),
      ];
    }
    if (endpoint.id === "reverse-geocode") {
      const lat = finiteNumber(values.lat ?? values.latitude);
      const lng = finiteNumber(values.lng ?? values.longitude);
      if (lat !== null && lng !== null && (lat !== 0 || lng !== 0)) {
        const formattedAddress = displayText(readPath(result?.payload, "data.address.formatted"));
        const source = displayText(readPath(result?.payload, "data.source"));
        const label = loading
          ? "Looking up address…"
          : formattedAddress ?? "Selected Location";
        const sublabel = formattedAddress
          ? `${lat.toFixed(5)}, ${lng.toFixed(5)}${source ? ` · ${source}` : ""}`
          : `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
        return [
          {
            id: "reverse-geocode-pin",
            lng,
            lat,
            label,
            sublabel,
            openPopup: true,
            tone: "cyan",
          },
        ];
      }
      return [];
    }
    if (mapResult.points.length) return mapResult.points;

    // Show request coordinates before running so the map is always informative
    const lat = finiteNumber(values.lat ?? values.latitude);
    const lng = finiteNumber(values.lng ?? values.longitude);
    if (lat !== null && lng !== null) {
      return [{ id: "request-point", lng, lat, label: "Selected Coordinate", tone: "cyan" }];
    }
    return [];
  }, [
    dispatchCandidates,
    dispatchPickup,
    endpoint.id,
    loading,
    mapResult.points,
    placeItems,
    result?.payload,
    selectedCandidateIndex,
    selectedPlaceIndex,
    selectedRouteWaypoints,
    values,
  ]);

  const mapCenter = useMemo<[number, number]>(() => {
    if (mapPoints.length) return [mapPoints[0].lng, mapPoints[0].lat];
    if (mapGeometry.length) return mapGeometry[0];
    return mapFocusCenter;
  }, [mapFocusCenter, mapGeometry, mapPoints]);

  const summary = useMemo(() => {
    const base = [] as Array<{ label: string; value: string }>;
    if (result) {
      base.push({ label: "Status", value: `${result.status} ${result.statusText}`.trim() });
      base.push({ label: "Time", value: `${Math.round(result.elapsedMs)} ms` });
      if (result.rateLimitRemaining) base.push({ label: "Quota Left", value: result.rateLimitRemaining });
    }
    return buildResultSummary(endpoint, result?.payload, base);
  }, [endpoint, result]);

  const filteredEndpoints = useMemo(() => {
    const filter = endpointFilter.trim().toLowerCase();
    if (!filter) return ENDPOINTS;
    return ENDPOINTS.filter((item) =>
      `${item.id} ${item.method} ${item.path} ${item.title} ${item.group}`.toLowerCase().includes(filter),
    );
  }, [endpointFilter]);

  const updateValue = useCallback(
    (name: string, value: string) => {
      setValuesByEndpoint((current) => ({
        ...current,
        [endpoint.id]: {
          ...(current[endpoint.id] ?? endpointValues(endpoint)),
          [name]: value,
        },
      }));
    },
    [endpoint],
  );

  const handleBboxChange = useCallback(
    (next: DeveloperMapBounds | null) => {
      updateValue("bbox", next ? bboxToValue(next) : "");
    },
    [updateValue],
  );

  const handleMapClick = useCallback(
    (coords: { lat: number; lng: number }) => {
      if (!pickTarget) return;
      if (pickTarget === "origin") {
        const nextValues = {
          ...(valuesByEndpoint[endpoint.id] ?? endpointValues(endpoint)),
          "origin.lat": String(coords.lat),
          "origin.lng": String(coords.lng),
        };
        setValuesByEndpoint((current) => ({
          ...current,
          [endpoint.id]: nextValues,
        }));
        if (endpoint.id === "route") {
          setPickTarget("destination");
          return;
        }
      } else if (pickTarget === "destination") {
        const nextValues = {
          ...(valuesByEndpoint[endpoint.id] ?? endpointValues(endpoint)),
          "destination.lat": String(coords.lat),
          "destination.lng": String(coords.lng),
        };
        setValuesByEndpoint((current) => ({
          ...current,
          [endpoint.id]: nextValues,
        }));
        if (endpoint.id === "route") {
          setPickTarget("origin");
          void executeWithValues(nextValues);
          return;
        }
      } else if (pickTarget === "stop") {
        const currentValues = valuesByEndpoint[endpoint.id] ?? endpointValues(endpoint);
        const existingStops = parseArray(currentValues.stops ?? "[]");
        const nextStops = [
          ...existingStops,
          { lat: Number(coords.lat.toFixed(6)), lng: Number(coords.lng.toFixed(6)) },
        ];
        const nextValues = {
          ...currentValues,
          stops: JSON.stringify(nextStops, null, 2),
        };
        setValuesByEndpoint((current) => ({
          ...current,
          [endpoint.id]: nextValues,
        }));
        if (endpoint.id === "route") {
          void executeWithValues(nextValues);
        }
        return;
      } else if (pickTarget === "pickup") {
        setValuesByEndpoint((current) => ({
          ...current,
          [endpoint.id]: {
            ...(current[endpoint.id] ?? endpointValues(endpoint)),
            "pickup.lat": String(coords.lat),
            "pickup.lng": String(coords.lng),
          },
        }));
      } else if (pickTarget === "point") {
        const latKey = endpoint.fields.some((f) => f.name === "latitude") ? "latitude" : "lat";
        const lngKey = endpoint.fields.some((f) => f.name === "longitude") ? "longitude" : "lng";
        const nextValues = {
          ...(valuesByEndpoint[endpoint.id] ?? endpointValues(endpoint)),
          [latKey]: String(coords.lat),
          [lngKey]: String(coords.lng),
        };
        setValuesByEndpoint((current) => ({
          ...current,
          [endpoint.id]: nextValues,
        }));
        if (endpoint.id === "reverse-geocode" || endpoint.id === "nearby") {
          void executeWithValues(nextValues);
          return;
        }
      }
      setPickTarget(null);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [endpoint, pickTarget, valuesByEndpoint],
  );

  const pickModeLabel = useMemo(() => {
    if (!pickTarget) return null;
    if (pickTarget === "origin") return "Click anywhere on the map to set Origin (A)";
    if (pickTarget === "destination") return "Click anywhere on the map to set Destination (B)";
    if (pickTarget === "stop") return "Click anywhere on the map to add an intermediate stop (recalculates route)";
    if (pickTarget === "pickup") return "Click anywhere on the map to set Pickup Point";
    return "Click anywhere on the map to set Latitude & Longitude";
  }, [pickTarget]);

  function selectEndpoint(id: string) {
    setEndpointId(id);
    setResult(null);
    setError(null);
    setSelectedPlaceIndex(null);
    setSelectedRouteIndex(0);
    setSelectedCandidateIndex(null);
    setPickTarget(
      id === "reverse-geocode" || id === "nearby"
        ? "point"
        : id === "route"
          ? "origin"
          : null,
    );
    setOutputTab("pretty");
    const next = new URLSearchParams(searchParams.toString());
    next.set("endpoint", id);
    router.replace(`/playground?${next.toString()}`, { scroll: false });
  }

  function applyPreset(patch: Record<string, string>) {
    setValuesByEndpoint((current) => ({
      ...current,
      [endpoint.id]: {
        ...(current[endpoint.id] ?? endpointValues(endpoint)),
        ...patch,
      },
    }));
    setResult(null);
    setError(null);
    setSelectedPlaceIndex(null);
    setSelectedRouteIndex(0);
    setSelectedCandidateIndex(null);
  }

  async function copyText(value: string, id: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(id);
      window.setTimeout(() => setCopied(null), 1400);
    } catch {
      setCopied(null);
    }
  }

  async function executeWithValues(overrideValues?: Record<string, string>) {
    if (loading) return;
    const activeValues = overrideValues ?? values;
    const activeErrors = overrideValues ? fieldErrorsFor(endpoint, activeValues) : fieldErrors;
    const activeErrorCount = Object.keys(activeErrors).length;
    if (activeErrorCount > 0) {
      setError({
        title: "Check your request fields",
        detail: `Please fix ${activeErrorCount} highlighted field${activeErrorCount === 1 ? "" : "s"} before running.`,
      });
      return;
    }

    const activeUrl = overrideValues ? buildEndpointUrl(endpoint, activeValues, apiBase) : requestUrl;
    const activeBody = overrideValues ? buildEndpointBody(endpoint, activeValues) : requestBody;
    const activeHeaders = overrideValues
      ? buildRequestHeaders(endpoint, activeValues, authMode, {
          key: customKey,
          token: adminToken,
          lang: activeValues.lang ?? "en",
        })
      : requestHeaders;

    setError(null);
    setResult(null);
    setLoading(true);
    const started = performance.now();

    try {
      const response = await fetch(activeUrl, {
        method: endpoint.method,
        headers: activeHeaders,
        body: activeBody ? JSON.stringify(activeBody) : undefined,
      });

      const contentType = response.headers.get("content-type") ?? "";
      const isImage = contentType.startsWith("image/");
      const isBinary =
        isImage ||
        contentType.includes("protobuf") ||
        contentType.includes("vector-tile") ||
        contentType.includes("octet-stream");

      let text = "";
      let payload: unknown = null;
      let imageUrl: string | null = null;
      let byteLength = 0;

      if (isBinary) {
        const buffer = await response.arrayBuffer();
        byteLength = buffer.byteLength;
        if (isImage && response.ok) {
          imageUrl = URL.createObjectURL(new Blob([buffer], { type: contentType }));
        }
        payload = {
          contentType,
          bytes: byteLength,
          note: "Binary tile/glyph payload",
        };
        text = `[Binary ${contentType || "data"} · ${byteLength.toLocaleString()} bytes]`;
      } else {
        text = await response.text();
        byteLength = text.length;
        payload = text;
        if (contentType.includes("json") || (!contentType && text.trim().startsWith("{"))) {
          try {
            payload = JSON.parse(text);
          } catch {
            payload = text;
          }
        }
      }

      const nextResult: RequestResult = {
        ok: response.ok,
        status: response.status,
        statusText: response.statusText,
        payload,
        text,
        imageUrl,
        isBinary,
        byteLength,
        elapsedMs: performance.now() - started,
        url: activeUrl,
        contentType,
        correlationId: response.headers.get("x-correlation-id"),
        rateLimitLimit: response.headers.get("x-ratelimit-limit"),
        rateLimitRemaining: response.headers.get("x-ratelimit-remaining"),
        retryAfter: response.headers.get("retry-after"),
      };

      setResult(nextResult);
      setOutputTab("pretty");
      setSelectedPlaceIndex(
        (endpoint.id === "autocomplete" || endpoint.id === "nearby") && placesFromPayload(payload).length ? 0 : null,
      );
      setSelectedRouteIndex(0);
      setSelectedCandidateIndex(
        endpoint.id === "dispatch-nearby" && dispatchCandidatesFromPayload(payload).length ? 0 : null,
      );
      if (!response.ok) setError(guidedError(endpoint, nextResult));
    } catch (caught) {
      setError({
        title: "Network error",
        detail:
          caught instanceof Error
            ? caught.message
            : "Could not reach the API server. Check the Base URL and network connection.",
      });
    } finally {
      setLoading(false);
    }
  }

  function execute() {
    return executeWithValues();
  }

  function renderRequestFields() {
    if (endpoint.id === "autocomplete") {
      const queryField = endpoint.fields.find((field) => field.name === "q");
      const bboxField = endpoint.fields.find((field) => field.name === "bbox");
      const otherFields = endpoint.fields.filter((field) => field.name !== "q" && field.name !== "bbox");
      return (
        <div className="dev-stack">
          {queryField ? (
            <div>
              <label className="dev-label" htmlFor="field-autocomplete-q">
                Search Query <span className="dev-required">*</span>
              </label>
              <input
                id="field-autocomplete-q"
                className="dev-input dev-input-hero"
                value={values.q ?? queryField.defaultValue}
                placeholder="Search places in English or Amharic (e.g. Bole, Meskel, መስቀል)"
                aria-invalid={Boolean(fieldErrors.q)}
                onChange={(event) => updateValue("q", event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void execute();
                }}
              />
              {fieldErrors.q ? <p className="dev-field-error">{fieldErrors.q}</p> : null}
              <div className="dev-inline" style={{ marginTop: "0.45rem" }}>
                {["Bole", "Meskel", "Gondar", "Piassa", "መስቀል"].map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    className="dev-chip"
                    onClick={() => updateValue("q", suggestion)}
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {bboxField ? (
            <BboxEditor
              value={values.bbox ?? bboxField.defaultValue}
              onChange={(next) => updateValue("bbox", next)}
              error={fieldErrors.bbox}
            />
          ) : null}
          <FieldGrid endpoint={endpoint} fields={otherFields} values={values} errors={fieldErrors} updateValue={updateValue} onExecute={() => void execute()} />
        </div>
      );
    }

    if (endpoint.id === "reverse-geocode" || endpoint.id === "nearby") {
      const isClickMode = pickTarget === "point";
      return (
        <div className="dev-stack">
          <div className="dev-card-quiet dev-stack" style={{ gap: "0.5rem" }}>
            <span className="dev-label" style={{ marginBottom: 0 }}>How do you want to choose the location?</span>
            <div className="dev-tabs" style={{ marginBottom: 0, paddingBottom: 0, borderBottom: 0 }}>
              <button
                type="button"
                className="dev-tab"
                data-active={isClickMode}
                onClick={() => setPickTarget("point")}
              >
                Click on Map (Auto-run)
              </button>
              <button
                type="button"
                className="dev-tab"
                data-active={!isClickMode}
                onClick={() => setPickTarget(null)}
              >
                Enter Coordinates Manually
              </button>
            </div>
            <p className="dev-muted" style={{ margin: 0 }}>
              {isClickMode
                ? "Click anywhere on the Ethiopia map on the right to set Latitude & Longitude and run immediately."
                : "Type Latitude and Longitude below, or switch to Click on Map."}
            </p>
          </div>
          {endpoint.id === "nearby" ? (
            <div className="dev-inline">
              <span className="dev-label" style={{ marginBottom: 0 }}>Quick Radius:</span>
              {["250", "500", "1000", "5000"].map((radius) => (
                <button key={radius} type="button" className="dev-chip" onClick={() => updateValue("radius", radius)}>
                  {Number(radius) >= 1000 ? `${Number(radius) / 1000} km` : `${radius} m`}
                </button>
              ))}
            </div>
          ) : null}
          <FieldGrid endpoint={endpoint} fields={endpoint.fields} values={values} errors={fieldErrors} updateValue={updateValue} onExecute={() => void execute()} />
        </div>
      );
    }

    if (
      endpoint.id === "saved-places-create" ||
      endpoint.id === "saved-places-update" ||
      endpoint.id === "location-enrichment" ||
      endpoint.id === "route-session-deviation"
    ) {
      return (
        <div className="dev-stack">
          <div className="dev-inline" style={{ justifyContent: "space-between" }}>
            <span className="dev-muted">Set coordinates visually:</span>
            <button
              type="button"
              className={pickTarget === "point" ? "dev-button dev-button-xs" : "dev-button dev-button-secondary dev-button-xs"}
              onClick={() => setPickTarget(pickTarget === "point" ? null : "point")}
            >
              {pickTarget === "point" ? "Click anywhere on map…" : "Pick on Map"}
            </button>
          </div>
          <FieldGrid endpoint={endpoint} fields={endpoint.fields} values={values} errors={fieldErrors} updateValue={updateValue} onExecute={() => void execute()} />
        </div>
      );
    }

    if (endpoint.id === "route" || endpoint.id === "route-session-create") {
      return (
        <RouteBuilder
          endpoint={endpoint}
          values={values}
          errors={fieldErrors}
          updateValue={updateValue}
          pickTarget={pickTarget}
          onTogglePick={setPickTarget}
          onExecute={() => void execute()}
        />
      );
    }

    if (endpoint.id === "dispatch-nearby") {
      return (
        <div className="dev-stack">
          <div className="dev-inline" style={{ justifyContent: "space-between" }}>
            <span className="dev-muted">Set pickup coordinate visually:</span>
            <button
              type="button"
              className={pickTarget === "pickup" ? "dev-button dev-button-xs" : "dev-button dev-button-secondary dev-button-xs"}
              onClick={() => setPickTarget(pickTarget === "pickup" ? null : "pickup")}
            >
              {pickTarget === "pickup" ? "Click map for pickup…" : "Pick pickup on map"}
            </button>
          </div>
          <FieldGrid endpoint={endpoint} fields={endpoint.fields} values={values} errors={fieldErrors} updateValue={updateValue} onExecute={() => void execute()} />
        </div>
      );
    }

    return <FieldGrid endpoint={endpoint} fields={endpoint.fields} values={values} errors={fieldErrors} updateValue={updateValue} onExecute={() => void execute()} />;
  }

  const resultTable = useMemo(
    () => (result ? buildResultTable(endpoint, result.payload) : null),
    [endpoint, result],
  );

  return (
    <div className="dev-page" style={{ display: "flex", flexDirection: "column" }}>
      <Navbar />
      <main className="dev-main dev-main-wide" style={{ flex: 1 }}>
        <div className="dev-heading" style={{ marginBottom: "1.25rem" }}>
          <div className="dev-inline" style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
            <div>
              <span className="dev-eyebrow">Interactive Studio</span>
              <h1 className="dev-title">Map &amp; API Playground</h1>
            </div>
            <div className="dev-inline">
              <Link href={docsHref(endpoint.id)} className="dev-button dev-button-secondary">
                Endpoint Docs
              </Link>
              <Link href="/portal" className="dev-button dev-button-quiet">
                API Keys
              </Link>
            </div>
          </div>
          <p className="dev-lede">
            Test every routing, search, geocoding, tile, and dispatch feature on a live Ethiopia map. Public endpoints
            run immediately; server and admin endpoints accept your own credentials in memory.
          </p>
          <div className="dev-feature-bar">
            {FEATURE_SHORTCUTS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="dev-chip"
                data-active={endpoint.id === item.id}
                onClick={() => selectEndpoint(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="dev-playground-studio">
          {/* Left sidebar: Endpoint Catalog */}
          <aside className="dev-card dev-stack dev-endpoint-picker">
            <div>
              <label className="dev-label" htmlFor="endpoint-filter">All Endpoints ({ENDPOINTS.length})</label>
              <input
                id="endpoint-filter"
                className="dev-input"
                placeholder="Search endpoints…"
                value={endpointFilter}
                onChange={(event) => setEndpointFilter(event.target.value)}
              />
            </div>
            <div className="dev-endpoint-list">
              {ENDPOINT_GROUPS.map((group) => {
                const items = filteredEndpoints.filter((item) => item.group === group);
                if (!items.length) return null;
                return (
                  <div key={group} className="dev-endpoint-group">
                    <div className="dev-endpoint-group-title">{group}</div>
                    {items.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="dev-endpoint-item"
                        data-active={item.id === endpoint.id}
                        onClick={() => selectEndpoint(item.id)}
                      >
                        <span className="dev-method">{item.method}</span>
                        <span>{item.title}</span>
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          </aside>

          {/* Center column: Human-readable Request Builder */}
          <section className="dev-card dev-stack">
            <div className="dev-inline" style={{ justifyContent: "space-between" }}>
              <div className="dev-inline">
                <span className="dev-tag">{endpoint.method}</span>
                <code className="dev-endpoint-path">{endpoint.path}</code>
              </div>
              <span className={`dev-access dev-access-${endpoint.access}`}>{accessBadgeLabel(endpoint.access)}</span>
            </div>

            <div>
              <h2 className="dev-section-title">{endpoint.title}</h2>
              <p className="dev-muted" style={{ marginTop: "0.25rem" }}>{endpoint.summary}</p>
            </div>

            <div className={`dev-note ${endpoint.access === "service" || endpoint.access === "admin" ? "dev-note-warn" : ""}`}>
              <div className="dev-inline" style={{ justifyContent: "space-between" }}>
                <strong>{guidance.title}</strong>
                <button
                  type="button"
                  className="dev-copy"
                  onClick={() => setShowAuthSettings((prev) => !prev)}
                >
                  {showAuthSettings ? "Hide Auth & Server" : "Auth & Server"}
                </button>
              </div>
              <p style={{ margin: "0.25rem 0 0" }}>{guidance.detail}</p>
            </div>

            {showAuthSettings ? (
              <div className="dev-card-quiet dev-stack">
                <div className="dev-grid dev-grid-2" style={{ gap: "0.75rem" }}>
                  <div>
                    <label className="dev-label" htmlFor="playground-base">API Server URL</label>
                    <input
                      id="playground-base"
                      className="dev-input"
                      placeholder="Same origin"
                      value={apiBase}
                      onChange={(event) => setApiBase(event.target.value)}
                    />
                    <p className="dev-muted" style={{ marginTop: "0.25rem", fontSize: "0.72rem" }}>
                      Default: <code>{API_BASE_URL || "same origin"}</code>
                    </p>
                  </div>
                  <div>
                    <span className="dev-label">Credentials</span>
                    <div className="dev-tabs" style={{ marginBottom: "0.45rem", paddingBottom: 0, borderBottom: 0 }}>
                      {(["embedded-public", "custom-key", "keyless"] as AuthMode[]).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          className="dev-tab"
                          data-active={authMode === mode}
                          onClick={() => setAuthMode(mode)}
                        >
                          {mode === "embedded-public"
                            ? "Public Key"
                            : mode === "custom-key"
                              ? "Service Key"
                              : "No Auth"}
                        </button>
                      ))}
                    </div>
                    {authMode === "embedded-public" ? (
                      <input className="dev-input" value={EMBEDDED_PUBLIC_KEY} readOnly aria-label="Embedded public key" />
                    ) : authMode === "custom-key" ? (
                      <input
                        className="dev-input"
                        type="password"
                        autoComplete="off"
                        placeholder={`Paste ${SERVICE_KEY_PREFIX}… or ${PUBLIC_KEY_PREFIX}…`}
                        value={customKey}
                        onChange={(event) => setCustomKey(event.target.value)}
                      />
                    ) : authMode === "admin-token" ? (
                      <input
                        className="dev-input"
                        type="password"
                        autoComplete="off"
                        placeholder="Paste Bearer token from admin login"
                        value={adminToken}
                        onChange={(event) => setAdminToken(event.target.value)}
                      />
                    ) : (
                      <div className="dev-muted">No authentication header will be sent.</div>
                    )}
                  </div>
                </div>
              </div>
            ) : null}

            {presets.length ? (
              <div>
                <span className="dev-label">Example Scenarios</span>
                <div className="dev-inline">
                  {presets.map((preset) => (
                    <button key={preset.label} type="button" className="dev-chip" onClick={() => applyPreset(preset.values)}>
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="dev-divider" style={{ margin: "0.35rem 0" }} />
            {renderRequestFields()}

            {fieldErrorCount ? (
              <div className="dev-validation-summary" role="alert">
                <strong>Please fix {fieldErrorCount} field{fieldErrorCount === 1 ? "" : "s"} before running.</strong>
              </div>
            ) : null}

            <div className="dev-request-actions">
              <code className="dev-muted dev-code-inline" style={{ flex: 1 }}>{requestUrl}</code>
              <div className="dev-inline">
                <button type="button" className="dev-button dev-button-secondary" onClick={() => void copyText(curl, "curl")}>
                  {copied === "curl" ? "Copied cURL" : "Copy cURL"}
                </button>
                <button
                  type="button"
                  className="dev-button"
                  onClick={() => void execute()}
                  disabled={loading || fieldErrorCount > 0}
                >
                  {loading ? "Running…" : `Run ${endpoint.method}`}
                </button>
              </div>
            </div>
          </section>

          {/* Right column: Live Interactive Map + Human-Readable Response */}
          <section className="dev-stack">
            <div className="dev-card dev-stack" style={{ padding: "1rem" }}>
              <div className="dev-map-controls">
                <div className="dev-inline" style={{ gap: "0.45rem" }}>
                  <label className="dev-label" htmlFor="map-style-select" style={{ marginBottom: 0 }}>Style</label>
                  <select
                    id="map-style-select"
                    className="dev-select"
                    style={{ width: "auto", padding: "0.3rem 0.55rem", fontSize: "0.78rem" }}
                    value={mapStyle}
                    onChange={(event) => {
                      const next = event.target.value as MapStyleName;
                      setMapStyle(next);
                      if (endpoint.id === "style") updateValue("style", next);
                    }}
                  >
                    {MAP_STYLES.map((style) => (
                      <option key={style.id} value={style.id}>{style.label}</option>
                    ))}
                  </select>

                  <label className="dev-label" htmlFor="map-lang-select" style={{ marginBottom: 0 }}>Labels</label>
                  <select
                    id="map-lang-select"
                    className="dev-select"
                    style={{ width: "auto", padding: "0.3rem 0.55rem", fontSize: "0.78rem" }}
                    value={mapLang}
                    onChange={(event) => {
                      const next = event.target.value as MapLang;
                      setMapLang(next);
                      if (endpoint.id === "style") updateValue("lang", next);
                    }}
                  >
                    <option value="en">English (en)</option>
                    <option value="am">አማርኛ (am)</option>
                    <option value="default">Default</option>
                  </select>

                  <button
                    type="button"
                    className="dev-chip"
                    data-active={showMainRoads}
                    onClick={() => {
                      const next = !showMainRoads;
                      setShowMainRoads(next);
                      if (endpoint.id === "style") updateValue("showMainRoads", String(next));
                    }}
                  >
                    Main Roads: {showMainRoads ? "On" : "Off"}
                  </button>
                </div>

                <div className="dev-inline" style={{ gap: "0.35rem" }}>
                  {QUICK_LOCATIONS.map((loc) => (
                    <button
                      key={loc.label}
                      type="button"
                      className="dev-copy"
                      onClick={() => setMapFocusCenter(loc.coords)}
                    >
                      {loc.label}
                    </button>
                  ))}
                </div>
              </div>

              <DeveloperMap
                styleUrl={styleUrl}
                points={mapPoints}
                route={mapGeometry}
                center={mapCenter}
                zoom={12.4}
                minHeight={390}
                bbox={bbox}
                bboxEnabled={endpoint.id === "autocomplete"}
                onBboxChange={handleBboxChange}
                radiusCircle={radiusCircle}
                onMapClick={pickTarget ? handleMapClick : undefined}
                pickModeLabel={pickModeLabel}
              />
            </div>

            {/* Human-readable Response & Inspector */}
            <div className="dev-card dev-stack">
              <div className="dev-inline" style={{ justifyContent: "space-between" }}>
                <span className="dev-label" style={{ marginBottom: 0 }}>Response</span>
                {result ? (
                  <div className="dev-inline">
                    <span className={`dev-tag ${result.ok ? "" : "dev-tag-warn"}`}>
                      HTTP {result.status} {result.statusText}
                    </span>
                    <span className="dev-muted">{Math.round(result.elapsedMs)} ms</span>
                  </div>
                ) : null}
              </div>

              {loading ? (
                <p className="dev-muted dev-loading-text" role="status">
                  <span className="dev-spinner" aria-hidden="true" /> Running request…
                </p>
              ) : null}

              {error ? (
                <div className="dev-error" role="alert">
                  <strong>{error.title}</strong>
                  <div style={{ marginTop: "0.25rem" }}>{error.detail}</div>
                </div>
              ) : null}

              {!loading && !result && !error ? (
                <p className="dev-muted" style={{ margin: 0 }}>
                  Adjust any parameters on the left (or pick points on the map) and click <strong>Run {endpoint.method}</strong> to see live results here.
                </p>
              ) : null}

              {result ? (
                <>
                  {summary.length ? (
                    <div className="dev-summary" style={{ borderTop: "1px solid var(--border)" }}>
                      {summary.map((item) => (
                        <div className="dev-summary-item" key={item.label}>
                          <div className="dev-summary-label">{item.label}</div>
                          <div className="dev-summary-value">{item.value}</div>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  <div className="dev-tabs" style={{ marginBottom: 0, paddingBottom: 0, borderBottom: 0 }}>
                    {(["pretty", "json", "exact", "curl", "headers"] as OutputTab[]).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        className="dev-tab"
                        data-active={outputTab === tab}
                        onClick={() => setOutputTab(tab)}
                      >
                        {tab === "pretty"
                          ? "Readable View"
                          : tab === "json"
                            ? "Formatted JSON"
                            : tab === "exact"
                              ? "Raw Body"
                              : tab === "curl"
                                ? "cURL"
                                : "Headers"}
                      </button>
                    ))}
                  </div>

                  {outputTab === "pretty" ? (
                    <div className="dev-stack">
                      {result.imageUrl ? (
                        <div className="dev-card-quiet dev-stack" style={{ alignItems: "center" }}>
                          <span className="dev-label" style={{ marginBottom: 0 }}>Rendered Raster Tile ({result.byteLength.toLocaleString()} bytes)</span>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={result.imageUrl}
                            alt="Rendered map tile"
                            style={{ width: 256, height: 256, borderRadius: "6px", border: "1px solid var(--border)" }}
                          />
                        </div>
                      ) : null}

                      {endpoint.id === "autocomplete" || endpoint.id === "nearby" ? (
                        <PlacesResultsView
                          places={placeItems}
                          selectedIndex={selectedPlaceIndex}
                          onSelect={setSelectedPlaceIndex}
                        />
                      ) : null}

                      {endpoint.id === "route" ? (
                        <RouteExplorer
                          payload={result.payload}
                          selectedIndex={selectedRouteIndex}
                          onSelect={setSelectedRouteIndex}
                        />
                      ) : null}

                      {endpoint.id === "dispatch-nearby" ? (
                        <DispatchView
                          payload={result.payload}
                          selectedIndex={selectedCandidateIndex}
                          onSelect={setSelectedCandidateIndex}
                        />
                      ) : null}

                      {resultTable && resultTable.rows.length ? (
                        <div className="dev-table-wrap">
                          <table className="dev-table">
                            <thead>
                              <tr>{resultTable.columns.map((column) => <th key={column}>{column}</th>)}</tr>
                            </thead>
                            <tbody>
                              {resultTable.rows.map((row, rowIndex) => (
                                <tr key={rowIndex}>
                                  {row.map((cell, cellIndex) => (
                                    <td key={cellIndex} className={cell.code ? "dev-code-inline" : undefined}>
                                      {cell.value}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : null}

                      {!result.imageUrl &&
                      endpoint.id !== "autocomplete" &&
                      endpoint.id !== "nearby" &&
                      endpoint.id !== "route" &&
                      endpoint.id !== "dispatch-nearby" &&
                      (!resultTable || !resultTable.rows.length) ? (
                        result.isBinary ? (
                          <div className="dev-card-quiet">
                            <span className="dev-muted">{result.text}</span>
                          </div>
                        ) : typeof result.payload === "string" ? (
                          <pre className="dev-json" style={{ background: "#0b0e14", borderRadius: "6px" }}>
                            <code>{result.payload || "(empty response body)"}</code>
                          </pre>
                        ) : (
                          <div className="dev-card-quiet" style={{ padding: 0, background: "#0b0e14" }}>
                            <JsonView value={result.payload} />
                          </div>
                        )
                      ) : null}
                    </div>
                  ) : null}

                  {outputTab === "json" ? (
                    <div className="dev-card-quiet" style={{ padding: 0, background: "#0b0e14" }}>
                      {typeof result.payload === "string" ? (
                        <pre className="dev-json"><code>{result.payload}</code></pre>
                      ) : (
                        <JsonView value={result.payload} />
                      )}
                    </div>
                  ) : null}

                  {outputTab === "exact" ? (
                    <div className="dev-stack">
                      <div className="dev-inline" style={{ justifyContent: "space-between" }}>
                        <span className="dev-muted">{result.contentType || "unknown"} · {result.byteLength.toLocaleString()} bytes</span>
                        <button type="button" className="dev-copy" onClick={() => void copyText(result.text, "response")}>
                          {copied === "response" ? "Copied" : "Copy Raw"}
                        </button>
                      </div>
                      <pre className="dev-json" style={{ background: "#0b0e14", borderRadius: "6px" }}>
                        <code>{result.text || "(empty response body)"}</code>
                      </pre>
                    </div>
                  ) : null}

                  {outputTab === "curl" ? <CodeBlock code={curl} label="cURL Command" compact /> : null}

                  {outputTab === "headers" ? (
                    <div className="dev-table-wrap">
                      <table className="dev-table">
                        <thead><tr><th>Header</th><th>Value</th></tr></thead>
                        <tbody>
                          {Object.entries(requestHeaders).length ? (
                            Object.entries(requestHeaders).map(([name, value]) => (
                              <tr key={name}>
                                <td><code>{name}</code></td>
                                <td className="dev-code-inline">
                                  {name.toLowerCase() === "x-api-key" && authMode === "embedded-public"
                                    ? "$PUBLIC_MAP_API_KEY"
                                    : name.toLowerCase() === "authorization"
                                      ? "Bearer <admin-token>"
                                      : value}
                                </td>
                              </tr>
                            ))
                          ) : (
                            <tr><td colSpan={2} className="dev-muted">No headers sent.</td></tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  ) : null}
                </>
              ) : null}
            </div>
          </section>
        </div>
      </main>
      <Footer />
    </div>
  );
}
