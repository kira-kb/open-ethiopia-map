import fs from "fs";

import type { GeoArchiveFormat } from "../../domain/entities/geo-dataset.entity";
import { normalizeEtag, sha256File } from "./checksum";

export interface GeoFileValidationOptions {
  expectedSizeBytes?: number;
  expectedSha256?: string;
  maxBytes: number;
}

export interface GeoFileValidationResult {
  sizeBytes: number;
  sha256: string;
  valid: boolean;
  issues: string[];
}

export class GeoValidationError extends Error {
  constructor(message: string, readonly issues: string[]) {
    super(message);
    this.name = "GeoValidationError";
  }
}

const GEOJSON_TYPES = new Set([
  "FeatureCollection",
  "Feature",
  "Point",
  "MultiPoint",
  "LineString",
  "MultiLineString",
  "Polygon",
  "MultiPolygon",
  "GeometryCollection",
]);

function startsWith(buffer: Buffer, value: string | number[]): boolean {
  const expected = typeof value === "string" ? Buffer.from(value, "binary") : Buffer.from(value);
  if (buffer.length < expected.length) return false;
  return buffer.subarray(0, expected.length).equals(expected);
}

async function readEdges(filePath: string, size: number): Promise<{ prefix: Buffer; suffix: Buffer }> {
  const handle = await fs.promises.open(filePath, "r");
  try {
    const prefixLength = Math.min(16, size);
    const suffixLength = Math.min(8, size);
    const prefix = Buffer.alloc(prefixLength);
    const suffix = Buffer.alloc(suffixLength);
    await handle.read(prefix, 0, prefixLength, 0);
    if (suffixLength > 0) {
      await handle.read(suffix, 0, suffixLength, Math.max(0, size - suffixLength));
    }
    return { prefix, suffix };
  } finally {
    await handle.close();
  }
}

function formatIssues(
  format: GeoArchiveFormat,
  prefix: Buffer,
  suffix: Buffer,
  text: string | null,
): string[] {
  switch (format) {
    case "zip":
      return startsWith(prefix, [0x50, 0x4b, 0x03, 0x04]) || startsWith(prefix, [0x50, 0x4b, 0x05, 0x06])
        ? []
        : ["ZIP signature not found"];
    case "parquet":
      return prefix.subarray(0, 4).toString("ascii") === "PAR1" &&
        suffix.subarray(Math.max(0, suffix.length - 4)).toString("ascii") === "PAR1"
        ? []
        : ["Parquet header/footer signature not found"];
    case "pmtiles":
      return prefix.subarray(0, 7).toString("ascii") === "PMTiles" ? [] : ["PMTiles signature not found"];
    case "gpkg":
      return startsWith(prefix, "SQLite format 3\u0000") ? [] : ["GeoPackage/SQLite signature not found"];
    case "tif":
    case "tiff":
      return startsWith(prefix, [0x49, 0x49, 0x2a, 0x00]) || startsWith(prefix, [0x4d, 0x4d, 0x00, 0x2a])
        ? []
        : ["TIFF signature not found"];
    case "shp":
      return prefix.length >= 4 && prefix.readInt32BE(0) === 9994 ? [] : ["Shapefile signature not found"];
    case "osm.pbf": {
      // OSM PBF blocks start with a 4-byte big-endian BlobHeader length, then
      // a BlobHeader whose first protobuf field is the block type. The first
      // block type is "OSMHeader". This is a cheap signature guard, not a full
      // PBF decode; a parser is intentionally out of scope.
      if (prefix.length < 15) return ["OSM PBF header not found"];
      const headerLength = prefix.readUInt32BE(0);
      const typeLength = prefix[5];
      const blockType = prefix.toString("ascii", 6, 6 + typeLength);
      return headerLength > 0 && headerLength <= 64 * 1024 && prefix[4] === 0x0a && blockType === "OSMHeader"
        ? []
        : ["OSM PBF header not found"];
    }
    case "json":
      if (text === null) return ["JSON file could not be decoded as UTF-8"];
      try {
        JSON.parse(text);
        return [];
      } catch {
        return ["Invalid JSON payload"];
      }
    case "geojson":
      if (text === null) return ["GeoJSON file could not be decoded as UTF-8"];
      try {
        const parsed = JSON.parse(text) as { type?: string; features?: unknown };
        if (!parsed || typeof parsed !== "object" || !GEOJSON_TYPES.has(parsed.type ?? "")) {
          return ["Missing or unsupported GeoJSON type"];
        }
        if (parsed.type === "FeatureCollection" && !Array.isArray(parsed.features)) {
          return ["GeoJSON FeatureCollection has no features array"];
        }
        return [];
      } catch {
        return ["Invalid GeoJSON payload"];
      }
    case "csv":
      if (text === null) return ["CSV file could not be decoded as UTF-8"];
      return text.trim().length === 0 || text.includes("\u0000")
        ? ["CSV payload is empty or contains NUL bytes"]
        : [];
    case "unknown":
      return [];
    default:
      return [`Unsupported format: ${format}`];
  }
}

/** Basic non-parser validation. Format checks are intentionally cheap and fail closed. */
export async function validateArchivedFile(
  filePath: string,
  format: GeoArchiveFormat,
  options: GeoFileValidationOptions,
): Promise<GeoFileValidationResult> {
  const stat = await fs.promises.stat(filePath);
  const issues: string[] = [];

  if (!stat.isFile()) issues.push("Archive path is not a regular file");
  if (stat.size <= 0) issues.push("Archive file is empty");
  if (options.maxBytes > 0 && stat.size > options.maxBytes) {
    issues.push(`Archive file exceeds maxDatasetBytes (${options.maxBytes})`);
  }
  if (
    Number.isFinite(options.expectedSizeBytes) &&
    (options.expectedSizeBytes as number) > 0 &&
    stat.size !== options.expectedSizeBytes
  ) {
    issues.push(`Size mismatch: expected ${options.expectedSizeBytes}, received ${stat.size}`);
  }

  let text: string | null = null;
  if (format === "json" || format === "geojson" || format === "csv") {
    text = await fs.promises.readFile(filePath, "utf8");
  }
  const { prefix, suffix } = await readEdges(filePath, stat.size);
  issues.push(...formatIssues(format, prefix, suffix, text));

  const sha256 = await sha256File(filePath);
  const expectedSha256 = normalizeEtag(options.expectedSha256);
  if (expectedSha256 && sha256.toLowerCase() !== expectedSha256.toLowerCase()) {
    issues.push(`SHA-256 mismatch: expected ${expectedSha256}, received ${sha256}`);
  }

  return {
    sizeBytes: stat.size,
    sha256,
    valid: issues.length === 0,
    issues,
  };
}
