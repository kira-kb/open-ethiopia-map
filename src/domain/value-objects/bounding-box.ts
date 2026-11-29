/**
 * Inclusive geographic bounding box in latitude/longitude degrees.
 * Order is deliberately explicit: minLatitude,minLongitude,maxLatitude,maxLongitude.
 */
export interface CoordinateBoundingBox {
  minLatitude: number;
  minLongitude: number;
  maxLatitude: number;
  maxLongitude: number;
}

export function normalizeCoordinateBoundingBox(
  value?: CoordinateBoundingBox | null,
): CoordinateBoundingBox | undefined {
  if (value === undefined || value === null) return undefined;
  const { minLatitude, minLongitude, maxLatitude, maxLongitude } = value;
  if (
    !Number.isFinite(minLatitude) ||
    !Number.isFinite(minLongitude) ||
    !Number.isFinite(maxLatitude) ||
    !Number.isFinite(maxLongitude)
  ) {
    throw new Error("Invalid bbox: all four coordinates must be finite numbers");
  }
  if (
    minLatitude < -90 ||
    maxLatitude > 90 ||
    minLongitude < -180 ||
    maxLongitude > 180 ||
    minLatitude > maxLatitude ||
    minLongitude > maxLongitude
  ) {
    throw new Error(
      "Invalid bbox: expected minLatitude,minLongitude,maxLatitude,maxLongitude within -90/-180 to 90/180",
    );
  }
  return { minLatitude, minLongitude, maxLatitude, maxLongitude };
}

export function parseCoordinateBoundingBox(raw?: string): CoordinateBoundingBox | undefined {
  if (raw === undefined || raw.trim().length === 0) return undefined;
  const parts = raw.split(",").map((part) => part.trim());
  if (parts.length !== 4 || parts.some((part) => part.length === 0)) {
    throw new Error("bbox must be minLatitude,minLongitude,maxLatitude,maxLongitude");
  }
  const values = parts.map(Number);
  return normalizeCoordinateBoundingBox({
    minLatitude: values[0],
    minLongitude: values[1],
    maxLatitude: values[2],
    maxLongitude: values[3],
  });
}

export function coordinateBoundingBoxKey(bbox?: CoordinateBoundingBox | null): string {
  if (!bbox) return "";
  return [bbox.minLatitude, bbox.minLongitude, bbox.maxLatitude, bbox.maxLongitude].join(",");
}

export function isWithinCoordinateBoundingBox(
  bbox: CoordinateBoundingBox | undefined,
  latitude: number,
  longitude: number,
): boolean {
  if (!bbox) return true;
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= bbox.minLatitude &&
    latitude <= bbox.maxLatitude &&
    longitude >= bbox.minLongitude &&
    longitude <= bbox.maxLongitude
  );
}
