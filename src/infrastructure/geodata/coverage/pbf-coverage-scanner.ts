import fs from "fs";
import zlib from "zlib";

import type {
  GeoBoundingBox,
  GeoCoverageScanResult,
  GeoCoverageScanStats,
} from "../../../domain/entities/geo-coverage.entity";
import type { IGeoCoverageScanner } from "../../../domain/interfaces/geo-coverage-scanner.interface";
import { bytesFields, decodeProto, packedVarints, varintFields, zigzag } from "./protobuf";

const NANODEGREES = 1_000_000_000;
const ADDIS_NAME_MARKERS = ["addis ababa", "አዲስ አበባ"] as const;
const MAX_BLOB_HEADER_BYTES = 64 * 1024;

type OpenFileHandle = Awaited<ReturnType<typeof fs.promises.open>>;

/**
 * Dependency-free OSM PBF reader. It verifies block framing, inflates blobs
 * with Node's built-in zlib, decodes node coordinates, and reports evidence
 * for one named area only. It is not an importer and makes no nationwide claim.
 */
export class PbfCoverageScanner implements IGeoCoverageScanner {
  async scan(filePath: string, bbox: GeoBoundingBox): Promise<GeoCoverageScanResult> {
    validateBbox(bbox);
    const stats: GeoCoverageScanStats = {
      blocksScanned: 0,
      blocksDecompressed: 0,
      stringTableEntries: 0,
      addisNameHits: 0,
      nodesDecoded: 0,
      nodesInBoundingBox: 0,
    };
    const issues: string[] = [];
    const samples: string[] = [];
    let handle: OpenFileHandle;
    try {
      handle = await fs.promises.open(filePath, "r");
    } catch {
      // Keep operator filesystem paths out of reports and command output.
      throw new Error("Unable to open the archived OSM PBF dataset");
    }
    let position = 0;

    try {
      for (;;) {
        const lengthBytes = await readExact(handle, 4, position);
        if (!lengthBytes) break;
        position += 4;

        const headerLength = lengthBytes.readUInt32BE(0);
        if (headerLength === 0 || headerLength > MAX_BLOB_HEADER_BYTES) {
          throw new Error(`Invalid OSM PBF BlobHeader length: ${headerLength}`);
        }
        const headerBytes = await readExact(handle, headerLength, position);
        if (!headerBytes) throw new Error("Truncated OSM PBF BlobHeader");
        position += headerLength;

        const header = decodeProto(headerBytes);
        const typeBytes = bytesFields(header, 1)[0];
        if (!typeBytes) throw new Error("OSM PBF BlobHeader is missing a block type");
        const blockType = typeBytes.toString("utf8");
        const dataSize = Number(varintFields(header, 3)[0] ?? 0n);
        if (!Number.isSafeInteger(dataSize) || dataSize <= 0) {
          throw new Error(`Invalid OSM PBF Blob size: ${dataSize}`);
        }

        const blobBytes = await readExact(handle, dataSize, position);
        if (!blobBytes) throw new Error("Truncated OSM PBF Blob");
        position += dataSize;
        stats.blocksScanned += 1;

        const blob = decodeProto(blobBytes);
        // OSM Blob schema: raw = 1, offset = 2, zlib_data = 3, lzma_data = 4.
        const raw = bytesFields(blob, 1)[0];
        const zlibData = bytesFields(blob, 3)[0];
        let data: Buffer;
        if (raw) {
          data = raw;
        } else if (zlibData) {
          try {
            data = zlib.inflateSync(zlibData);
          } catch (err) {
            throw new Error(`Failed to inflate OSM PBF block ${stats.blocksScanned}: ${errorMessage(err)}`);
          }
          stats.blocksDecompressed += 1;
        } else {
          issues.push(`Block ${stats.blocksScanned} uses unsupported compression and was skipped`);
          continue;
        }

        if (blockType === "OSMData") {
          this.scanPrimitiveBlock(data, bbox, stats, samples);
        }
      }
    } finally {
      await handle.close();
    }

    if (stats.blocksScanned === 0) issues.push("No OSM PBF blocks were found");
    return { stats, issues, samples: samples.slice(0, 20) };
  }

  private scanPrimitiveBlock(
    data: Buffer,
    bbox: GeoBoundingBox,
    stats: GeoCoverageScanStats,
    samples: string[],
  ): void {
    const block = decodeProto(data);
    const stringTableBytes = bytesFields(block, 1)[0];
    const strings = stringTableBytes
      ? bytesFields(decodeProto(stringTableBytes), 1).map((value) => value.toString("utf8"))
      : [];
    stats.stringTableEntries += strings.length;

    for (const value of strings) {
      const lowered = value.toLowerCase();
      if (ADDIS_NAME_MARKERS.some((marker) => lowered.includes(marker))) {
        stats.addisNameHits += 1;
        if (samples.length < 20 && !samples.includes(value)) samples.push(value);
      }
    }

    const granularity = Number(varintFields(block, 3)[0] ?? 100n) || 100;
    const latOffset = Number(varintFields(block, 4)[0] ?? 0n);
    const lonOffset = Number(varintFields(block, 5)[0] ?? 0n);

    for (const groupBytes of bytesFields(block, 2)) {
      const group = decodeProto(groupBytes);
      for (const nodeBytes of bytesFields(group, 1)) {
        const node = decodeProto(nodeBytes);
        const latValues = varintFields(node, 8);
        const lonValues = varintFields(node, 9);
        if (latValues.length === 0 || lonValues.length === 0) continue;
        const lat = toDegrees(latOffset, granularity, zigzag(latValues[0]));
        const lon = toDegrees(lonOffset, granularity, zigzag(lonValues[0]));
        stats.nodesDecoded += 1;
        if (inBbox(lat, lon, bbox)) stats.nodesInBoundingBox += 1;
      }

      for (const denseBytes of bytesFields(group, 2)) {
        const dense = decodeProto(denseBytes);
        const deltaLats = packedVarints(dense, 8).map(zigzag);
        const deltaLons = packedVarints(dense, 9).map(zigzag);
        let lat = 0;
        let lon = 0;
        const count = Math.min(deltaLats.length, deltaLons.length);
        for (let index = 0; index < count; index += 1) {
          lat += deltaLats[index];
          lon += deltaLons[index];
          const latitude = toDegrees(latOffset, granularity, lat);
          const longitude = toDegrees(lonOffset, granularity, lon);
          stats.nodesDecoded += 1;
          if (inBbox(latitude, longitude, bbox)) stats.nodesInBoundingBox += 1;
        }
      }
    }
  }
}

export const ADDIS_ABABA_BBOX: GeoBoundingBox = Object.freeze({
  minLat: 8.9,
  maxLat: 9.1,
  minLon: 38.6,
  maxLon: 38.9,
});

function toDegrees(offset: number, granularity: number, value: number): number {
  return (offset + granularity * value) / NANODEGREES;
}

function inBbox(lat: number, lon: number, bbox: GeoBoundingBox): boolean {
  return lat >= bbox.minLat && lat <= bbox.maxLat && lon >= bbox.minLon && lon <= bbox.maxLon;
}

function validateBbox(bbox: GeoBoundingBox): void {
  if (
    !Number.isFinite(bbox.minLat) ||
    !Number.isFinite(bbox.maxLat) ||
    !Number.isFinite(bbox.minLon) ||
    !Number.isFinite(bbox.maxLon) ||
    bbox.minLat > bbox.maxLat ||
    bbox.minLon > bbox.maxLon ||
    Math.abs(bbox.minLat) > 90 ||
    Math.abs(bbox.maxLat) > 90 ||
    Math.abs(bbox.minLon) > 180 ||
    Math.abs(bbox.maxLon) > 180
  ) {
    throw new Error("Invalid geographic bounding box");
  }
}

async function readExact(
  handle: OpenFileHandle,
  length: number,
  position: number,
): Promise<Buffer | null> {
  const buffer = Buffer.alloc(length);
  let readBytes = 0;
  while (readBytes < length) {
    const result = await handle.read(buffer, readBytes, length - readBytes, position + readBytes);
    if (result.bytesRead === 0) {
      if (readBytes === 0) return null;
      throw new Error("Truncated OSM PBF block");
    }
    readBytes += result.bytesRead;
  }
  return buffer;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
