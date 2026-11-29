export function haversine(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export interface BoundingBox {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

export function boundingBox(
  lat: number,
  lng: number,
  radiusMeters: number,
): BoundingBox {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(radiusMeters) || radiusMeters < 0) {
    throw new RangeError("Invalid bounding-box input");
  }

  const clampedLat = Math.max(-90, Math.min(90, lat));
  const normalizedLng = ((((lng + 180) % 360) + 360) % 360) - 180;
  const latDelta = (radiusMeters / 6371000) * (180 / Math.PI);
  const lngDelta = latDelta / Math.max(Math.cos(toRad(clampedLat)), 1e-6);

  return {
    minLat: Math.max(-90, clampedLat - latDelta),
    maxLat: Math.min(90, clampedLat + latDelta),
    minLng: Math.max(-180, normalizedLng - lngDelta),
    maxLng: Math.min(180, normalizedLng + lngDelta),
  };
}

export function coordinateCacheKey(lat: number, lng: number): string {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new RangeError("Invalid coordinates for cache key");
  }
  return `${lat.toFixed(7)}:${lng.toFixed(7)}`;
}
