"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { buildRasterTileUrl, getEffectiveApiUrl, PUBLIC_MAP_API_KEY } from "@/lib/api-config";

export interface DeveloperMapPoint {
  id: string;
  lng: number;
  lat: number;
  label?: string;
  sublabel?: string;
  openPopup?: boolean;
  tone?: "cyan" | "emerald" | "amber";
}

export interface DeveloperMapBounds {
  minLat: number;
  minLng: number;
  maxLat: number;
  maxLng: number;
}

interface DeveloperMapProps {
  styleUrl: string;
  points?: DeveloperMapPoint[];
  route?: Array<[number, number]>;
  center?: [number, number];
  zoom?: number;
  minHeight?: number;
  bbox?: DeveloperMapBounds | null;
  bboxEnabled?: boolean;
  onBboxChange?: (bbox: DeveloperMapBounds | null) => void;
  radiusCircle?: { lat: number; lng: number; radiusMeters: number } | null;
  onMapClick?: (coords: { lat: number; lng: number }) => void;
  pickModeLabel?: string | null;
  showBasemapToggle?: boolean;
}

const ADDIS_CENTER: [number, number] = [38.7612, 9.0105];
const ETHIOPIA_MAX_BOUNDS: [[number, number], [number, number]] = [
  [32.0, 2.5],
  [49.0, 16.0],
];

const TONE_COLORS: Record<NonNullable<DeveloperMapPoint["tone"]>, string> = {
  cyan: "#38bdf8",
  emerald: "#10b981",
  amber: "#f59e0b",
};

const MAP_MAX_ZOOM = 22;
const SATELLITE_MAX_ZOOM = 19;

function isSatelliteStyleUrl(styleUrl: string): boolean {
  return /\/api\/v1\/map\/styles\/satellite\.json(?:\?|$)/.test(styleUrl);
}

function makeSatelliteStyle(tileUrl: string): any {
  return {
    version: 8,
    name: "Open Ethiopia Map - Satellite imagery",
    sources: {
      satellite: {
        type: "raster",
        tiles: [tileUrl],
        tileSize: 256,
        maxzoom: SATELLITE_MAX_ZOOM,
        attribution: "Imagery: Esri World Imagery",
      },
    },
    layers: [
      {
        id: "satellite-imagery",
        type: "raster",
        source: "satellite",
      },
    ],
  };
}

function boundsToFeature(bbox: DeveloperMapBounds) {
  return {
    type: "Feature",
    properties: {},
    geometry: {
      type: "Polygon",
      coordinates: [
        [
          [bbox.minLng, bbox.minLat],
          [bbox.maxLng, bbox.minLat],
          [bbox.maxLng, bbox.maxLat],
          [bbox.minLng, bbox.maxLat],
          [bbox.minLng, bbox.minLat],
        ],
      ],
    },
  };
}

function circleToFeature(lat: number, lng: number, radiusMeters: number) {
  const steps = 48;
  const earthRadius = 6378137;
  const latRad = (lat * Math.PI) / 180;
  const coords: Array<[number, number]> = [];
  for (let i = 0; i <= steps; i += 1) {
    const angle = (i / steps) * Math.PI * 2;
    const dLat = (radiusMeters * Math.cos(angle)) / earthRadius;
    const dLng = (radiusMeters * Math.sin(angle)) / (earthRadius * Math.cos(latRad));
    coords.push([lng + (dLng * 180) / Math.PI, lat + (dLat * 180) / Math.PI]);
  }
  return {
    type: "Feature",
    properties: {},
    geometry: {
      type: "Polygon",
      coordinates: [coords],
    },
  };
}

export function DeveloperMap({
  styleUrl,
  points = [],
  route = [],
  center = ADDIS_CENTER,
  zoom = 12.2,
  minHeight = 430,
  bbox = null,
  bboxEnabled = false,
  onBboxChange,
  radiusCircle = null,
  onMapClick,
  pickModeLabel = null,
  showBasemapToggle = true,
}: DeveloperMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const libRef = useRef<any>(null);
  const markersRef = useRef<any[]>([]);
  const bboxHandlesRef = useRef<any[]>([]);
  const pendingMarkerRef = useRef<any>(null);
  const firstCornerRef = useRef<[number, number] | null>(null);
  const appliedStyleRef = useRef<any>(styleUrl);
  const onBboxChangeRef = useRef(onBboxChange);
  const onMapClickRef = useRef(onMapClick);
  const [mapReady, setMapReady] = useState(false);
  const [styleReady, setStyleReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drawMode, setDrawMode] = useState(false);
  const [pendingCorner, setPendingCorner] = useState<[number, number] | null>(null);
  const [satellite, setSatellite] = useState(() => isSatelliteStyleUrl(styleUrl));
  const [satelliteTileUrl, setSatelliteTileUrl] = useState<string | null>(null);
  const satelliteStyle = useMemo(
    () => (satelliteTileUrl ? makeSatelliteStyle(satelliteTileUrl) : null),
    [satelliteTileUrl],
  );

  useEffect(() => {
    onBboxChangeRef.current = onBboxChange;
  }, [onBboxChange]);

  useEffect(() => {
    onMapClickRef.current = onMapClick;
  }, [onMapClick]);

  useEffect(() => {
    setSatellite(isSatelliteStyleUrl(styleUrl));
  }, [styleUrl]);

  useEffect(() => {
    setSatelliteTileUrl(buildRasterTileUrl(getEffectiveApiUrl(), "satellite"));
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      if (!containerRef.current || mapRef.current) return;
      try {
        const maplibregl = (await import("maplibre-gl")).default;
        if (cancelled || !containerRef.current || mapRef.current) return;

        const safeCenter: [number, number] =
          center && Number.isFinite(center[0]) && Number.isFinite(center[1]) && (center[0] !== 0 || center[1] !== 0)
            ? center
            : ADDIS_CENTER;

        const map = new maplibregl.Map({
          container: containerRef.current,
          style: styleUrl,
          center: safeCenter,
          zoom,
          minZoom: 4.5,
          maxZoom: MAP_MAX_ZOOM,
          maxBounds: ETHIOPIA_MAX_BOUNDS,
          attributionControl: false,
          pitch: 0,
          transformRequest: (url: string) => {
            if (PUBLIC_MAP_API_KEY && url.includes("/api/v1/map/")) {
              return {
                url,
                headers: { "X-API-Key": PUBLIC_MAP_API_KEY },
              };
            }
            return { url };
          },
        });

        mapRef.current = map;
        libRef.current = maplibregl;
        setMapReady(true);
        map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");
        map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
        map.on("load", () => {
          if (!cancelled) setStyleReady(true);
        });
      } catch {
        if (!cancelled) setError("Map preview could not be initialized in this browser.");
      }
    }

    init();

    return () => {
      cancelled = true;
      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = [];
      bboxHandlesRef.current.forEach((marker) => marker.remove());
      bboxHandlesRef.current = [];
      pendingMarkerRef.current?.remove();
      pendingMarkerRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
      libRef.current = null;
      setMapReady(false);
      setStyleReady(false);
    };
    // The map instance is created once; style changes are handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const usingSatellite = Boolean(satellite && satelliteStyle);
    const desiredStyle = usingSatellite ? satelliteStyle : styleUrl;
    if (appliedStyleRef.current === desiredStyle) return;
    appliedStyleRef.current = desiredStyle;
    // Real satellite imagery ends at z=19; z=20 is an upstream placeholder and
    // z=21+ is rejected by our tile route. Vector styles can still overzoom.
    map.setMaxZoom(usingSatellite ? SATELLITE_MAX_ZOOM : MAP_MAX_ZOOM);
    setStyleReady(false);
    setError(null);
    map.setStyle(desiredStyle, { diff: false });
    const onStyleLoad = () => setStyleReady(true);
    map.once("style.load", onStyleLoad);
    return () => {
      map.off("style.load", onStyleLoad);
    };
  }, [mapReady, satellite, satelliteStyle, styleUrl]);

  useEffect(() => {
    const map = mapRef.current;
    const maplibregl = libRef.current;
    if (!map || !maplibregl || !styleReady) return;

    markersRef.current.forEach((marker) => marker.remove());
    markersRef.current = [];

    const bounds: Array<[number, number]> = [];

    for (const point of points) {
      if (!Number.isFinite(point.lng) || !Number.isFinite(point.lat) || (point.lng === 0 && point.lat === 0)) continue;
      const color = TONE_COLORS[point.tone || "cyan"];
      const marker = new maplibregl.Marker({ color }).setLngLat([point.lng, point.lat]);

      if (point.label) {
        const content = document.createElement("div");
        const title = document.createElement("div");
        title.style.fontWeight = "600";
        title.textContent = point.label;
        content.appendChild(title);
        if (point.sublabel) {
          const sub = document.createElement("div");
          sub.style.marginTop = "2px";
          sub.style.fontSize = "0.72rem";
          sub.style.color = "#a1a1aa";
          sub.textContent = point.sublabel;
          content.appendChild(sub);
        }
        const popup = new maplibregl.Popup({ offset: 14, closeOnClick: false }).setDOMContent(content);
        marker.setPopup(popup);
        marker.addTo(map);
        if (point.openPopup) {
          marker.togglePopup();
        }
      } else {
        marker.addTo(map);
      }
      markersRef.current.push(marker);
      bounds.push([point.lng, point.lat]);
    }

    const routeData = {
      type: "Feature",
      properties: {},
      geometry: {
        type: "LineString",
        coordinates: route,
      },
    };

    if (route.length > 1) {
      route.forEach((coordinate) => {
        if (
          Array.isArray(coordinate) &&
          coordinate.length >= 2 &&
          Number.isFinite(coordinate[0]) &&
          Number.isFinite(coordinate[1])
        ) {
          bounds.push([coordinate[0], coordinate[1]]);
        }
      });

      if (map.getSource("developer-route")) {
        map.getSource("developer-route").setData(routeData);
      } else {
        map.addSource("developer-route", { type: "geojson", data: routeData });
        map.addLayer({
          id: "developer-route-casing",
          type: "line",
          source: "developer-route",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-color": "#0b3b2b", "line-width": 7, "line-opacity": 0.85 },
        });
        map.addLayer({
          id: "developer-route-line",
          type: "line",
          source: "developer-route",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-color": "#22c55e", "line-width": 3 },
        });
      }
    } else if (map.getLayer("developer-route-line")) {
      map.removeLayer("developer-route-line");
      map.removeLayer("developer-route-casing");
      map.removeSource("developer-route");
    }

    if (bbox) {
      bounds.push([bbox.minLng, bbox.minLat], [bbox.maxLng, bbox.maxLat]);
    }

    const safeCenter: [number, number] =
      center && Number.isFinite(center[0]) && Number.isFinite(center[1]) && (center[0] !== 0 || center[1] !== 0)
        ? center
        : ADDIS_CENTER;

    if (bounds.length > 1) {
      const lngLatBounds = new maplibregl.LngLatBounds();
      for (const [lng, lat] of bounds) {
        if (Number.isFinite(lng) && Number.isFinite(lat)) {
          lngLatBounds.extend([lng, lat]);
        }
      }
      if (!lngLatBounds.isEmpty()) {
        map.fitBounds(lngLatBounds, { padding: 56, maxZoom: 14, duration: 500 });
      }
    } else if (bounds.length === 1) {
      map.easeTo({ center: bounds[0], zoom: 13.5, duration: 500 });
    } else {
      map.easeTo({ center: safeCenter, zoom, duration: 500 });
    }
  }, [bbox, center, points, route, styleReady, zoom]);

  useEffect(() => {
    const map = mapRef.current;
    const maplibregl = libRef.current;
    if (!map || !maplibregl || !styleReady) return;

    bboxHandlesRef.current.forEach((marker) => marker.remove());
    bboxHandlesRef.current = [];

    for (const layerId of ["developer-bbox-line", "developer-bbox-fill"]) {
      if (map.getLayer(layerId)) map.removeLayer(layerId);
    }
    if (map.getSource("developer-bbox")) map.removeSource("developer-bbox");

    if (!bbox) return;

    map.addSource("developer-bbox", { type: "geojson", data: boundsToFeature(bbox) as any });
    map.addLayer({
      id: "developer-bbox-fill",
      type: "fill",
      source: "developer-bbox",
      paint: { "fill-color": "#38bdf8", "fill-opacity": 0.08 },
    });
    map.addLayer({
      id: "developer-bbox-line",
      type: "line",
      source: "developer-bbox",
      paint: { "line-color": "#38bdf8", "line-width": 2, "line-dasharray": [2, 1] },
    });

    const corners: Array<[number, number]> = [
      [bbox.minLng, bbox.minLat],
      [bbox.maxLng, bbox.minLat],
      [bbox.maxLng, bbox.maxLat],
      [bbox.minLng, bbox.maxLat],
    ];

    corners.forEach((corner, index) => {
      const marker = new maplibregl.Marker({ color: "#38bdf8", draggable: true }).setLngLat(corner);
      marker.on("dragend", () => {
        const lngLat = marker.getLngLat();
        corners[index] = [lngLat.lng, lngLat.lat];
        const lats = corners.map((item) => item[1]);
        const lngs = corners.map((item) => item[0]);
        onBboxChangeRef.current?.({
          minLat: Math.min(...lats),
          minLng: Math.min(...lngs),
          maxLat: Math.max(...lats),
          maxLng: Math.max(...lngs),
        });
      });
      marker.addTo(map);
      bboxHandlesRef.current.push(marker);
    });
  }, [bbox, styleReady]);

  useEffect(() => {
    const map = mapRef.current;
    const maplibregl = libRef.current;
    if (!map || !maplibregl || !styleReady) return;

    pendingMarkerRef.current?.remove();
    pendingMarkerRef.current = null;
    if (pendingCorner) {
      pendingMarkerRef.current = new maplibregl.Marker({ color: "#f59e0b" })
        .setLngLat(pendingCorner)
        .addTo(map);
    }
  }, [pendingCorner, styleReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady || !bboxEnabled || !drawMode) return;

    const onClick = (event: any) => {
      const corner: [number, number] = [event.lngLat.lng, event.lngLat.lat];
      if (!firstCornerRef.current) {
        firstCornerRef.current = corner;
        setPendingCorner(corner);
        return;
      }

      const first = firstCornerRef.current;
      firstCornerRef.current = null;
      setPendingCorner(null);
      setDrawMode(false);
      onBboxChangeRef.current?.({
        minLat: Math.min(first[1], corner[1]),
        minLng: Math.min(first[0], corner[0]),
        maxLat: Math.max(first[1], corner[1]),
        maxLng: Math.max(first[0], corner[0]),
      });
    };

    map.on("click", onClick);
    return () => {
      map.off("click", onClick);
    };
  }, [bboxEnabled, drawMode, styleReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady) return;

    for (const layerId of ["developer-radius-line", "developer-radius-fill"]) {
      if (map.getLayer(layerId)) map.removeLayer(layerId);
    }
    if (map.getSource("developer-radius")) map.removeSource("developer-radius");

    if (!radiusCircle || radiusCircle.radiusMeters <= 0) return;

    map.addSource("developer-radius", {
      type: "geojson",
      data: circleToFeature(radiusCircle.lat, radiusCircle.lng, radiusCircle.radiusMeters) as any,
    });
    map.addLayer({
      id: "developer-radius-fill",
      type: "fill",
      source: "developer-radius",
      paint: { "fill-color": "#38bdf8", "fill-opacity": 0.08 },
    });
    map.addLayer({
      id: "developer-radius-line",
      type: "line",
      source: "developer-radius",
      paint: { "line-color": "#38bdf8", "line-width": 1.5, "line-dasharray": [3, 2] },
    });
  }, [radiusCircle, styleReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !onMapClick || (bboxEnabled && drawMode)) return;

    const onClick = (event: any) => {
      onMapClickRef.current?.({
        lat: Number(event.lngLat.lat.toFixed(6)),
        lng: Number(event.lngLat.lng.toFixed(6)),
      });
    };

    map.on("click", onClick);
    return () => {
      map.off("click", onClick);
    };
  }, [bboxEnabled, drawMode, mapReady, onMapClick]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const activePick = Boolean(onMapClick && !(bboxEnabled && drawMode));
    map.getCanvas().style.cursor = (bboxEnabled && drawMode) || activePick ? "crosshair" : "";
    return () => {
      map.getCanvas().style.cursor = "";
    };
  }, [bboxEnabled, drawMode, mapReady, onMapClick]);

  function toggleDrawMode() {
    if (drawMode) {
      firstCornerRef.current = null;
      setPendingCorner(null);
      setDrawMode(false);
      return;
    }
    firstCornerRef.current = null;
    setPendingCorner(null);
    setDrawMode(true);
  }

  return (
    <div style={{ position: "relative" }}>
      {bboxEnabled ? (
        <div className="dev-map-toolbar">
          <div className="dev-inline">
            <button
              type="button"
              className={drawMode ? "dev-button" : "dev-button dev-button-secondary"}
              onClick={toggleDrawMode}
            >
              {drawMode ? "Cancel Area Draw" : "Draw Search Area"}
            </button>
            {bbox ? (
              <button
                type="button"
                className="dev-button dev-button-quiet"
                onClick={() => {
                  firstCornerRef.current = null;
                  setPendingCorner(null);
                  setDrawMode(false);
                  onBboxChangeRef.current?.(null);
                }}
              >
                Clear Area
              </button>
            ) : null}
          </div>
          <p className="dev-muted">
            {drawMode
              ? pendingCorner
                ? "Click the opposite corner on the map."
                : "Click the first corner of your search area."
              : bbox
                ? "Drag any corner handle to resize the search area."
                : "Draw a search area on the map, or enter coordinates in the form."}
          </p>
        </div>
      ) : pickModeLabel ? (
        <div className="dev-map-toolbar">
          <p className="dev-muted" style={{ marginTop: 0 }}>
            <strong>Click map:</strong> {pickModeLabel}
          </p>
        </div>
      ) : null}
      <div
        ref={containerRef}
        className="dev-map"
        style={{ minHeight }}
        aria-label="Map preview centered on Addis Ababa"
      />
      {showBasemapToggle ? (
        <div className="dev-map-basemap" role="group" aria-label="Basemap">
          <span className="dev-map-basemap-label">Basemap</span>
          <button
            type="button"
            className="dev-map-basemap-button"
            data-active={!satellite}
            aria-pressed={!satellite}
            onClick={() => setSatellite(false)}
          >
            Map
          </button>
          <button
            type="button"
            className="dev-map-basemap-button"
            data-active={satellite}
            aria-pressed={satellite}
            onClick={() => setSatellite(true)}
          >
            Satellite
          </button>
        </div>
      ) : null}
      {satellite ? (
        <div className="dev-map-satellite-note" role="status">
          Satellite imagery · zoom limited to 19
        </div>
      ) : null}
      {error ? (
        <div className="dev-error" style={{ position: "absolute", inset: 12, height: "fit-content" }}>
          {error}
        </div>
      ) : null}
    </div>
  );
}
