"use client";

import React, { useEffect, useState } from "react";
import { DeveloperMap, DeveloperMapPoint } from "@/components/dev/DeveloperMap";
import { DEMO_ROUTES, mapRequestHeaders } from "@/lib/api-config";
import { API_BASE } from "@/lib/developer-content";

interface HeroMapProps {
  styleUrl: string;
  points: DeveloperMapPoint[];
  center?: [number, number];
  zoom?: number;
  minHeight?: number;
}

export function HeroMap({ styleUrl, points, center = [38.777, 8.99], zoom = 12.5, minHeight = 430 }: HeroMapProps) {
  const [route, setRoute] = useState<[number, number][]>(DEMO_ROUTES[0].fallbackCoordinates);
  const [routeSource, setRouteSource] = useState<"loading" | "server" | "fallback">("loading");

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    async function loadServerRoute() {
      try {
        const res = await fetch(`${API_BASE}/api/v1/map/route`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...mapRequestHeaders("en"),
          },
          body: JSON.stringify({
            origin: { lat: 8.9806, lng: 38.7578 },
            stops: [{ lat: 8.9961, lng: 38.7877 }],
            destination: { lat: 8.985731, lng: 38.797355 },
            profile: "driving",
            steps: false,
          }),
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const payload = await res.json();
        const coords = payload?.data?.routes?.[0]?.geometry?.coordinates;
        if (!cancelled && Array.isArray(coords) && coords.length > 1) {
          setRoute(coords);
          setRouteSource("server");
          return;
        }
      } catch {
        // Keep fallback coordinates when server route is unreachable.
      }
      if (!cancelled) {
        setRouteSource("fallback");
      }
    }

    void loadServerRoute();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, []);

  return (
    <div className="dev-stack">
      <div className="dev-card" style={{ padding: "0.65rem" }}>
        <DeveloperMap
          styleUrl={styleUrl}
          points={points}
          route={route}
          center={center}
          zoom={zoom}
          minHeight={minHeight}
        />
      </div>
      <p className="dev-muted">
        {routeSource === "server"
          ? "Live road geometry fetched from POST /api/v1/map/route via OSRM."
          : "The map uses the API style endpoint and fetches live route geometry from POST /api/v1/map/route."}
      </p>
    </div>
  );
}
