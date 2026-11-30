import { createHash } from "crypto";
import fs from "fs";
import zlib from "zlib";

import {
  GAZETTEER_IMPORT_SCHEMA_VERSION,
  normalizeGazetteerBoundingBox,
  type GazetteerImportBatch,
  type GazetteerImportCandidate,
  type GazetteerImportDuplicate,
  type GazetteerImportFailure,
  type GazetteerImportGeometry,
  type GazetteerImportName,
  type GazetteerImportProgress,
  type GazetteerImportRepresentativePoint,
  type GazetteerRepresentativePointDerivation,
} from "../../../domain/entities/gazetteer-import.entity";
import type {
  GazetteerRecordReadOptions,
  GazetteerRecordReadResult,
  IGazetteerRecordReader,
} from "../../../domain/interfaces/gazetteer-record-reader.interface";
import {
  bytesFields,
  decodeProto,
  packedVarints,
  varintFields,
  zigzag,
} from "../coverage/protobuf";

const NANODEGREES = 1_000_000_000;
const MAX_BLOB_HEADER_BYTES = 64 * 1024;
const MAX_BLOB_BYTES = 32 * 1024 * 1024;
const MAX_FAILURES = 200;
const MAX_DUPLICATES = 100;
const MAX_OBJECT_TAGS = 64;
const DEFAULT_MAX_GEOMETRY_NODES = 2_000_000;
const MAX_WAY_REFS = 4096;
const MAX_RELATION_MEMBERS = 512;
const MAX_GEOMETRY_WAYS = 200_000;

interface Point {
  latitude: number;
  longitude: number;
}

const SUPPORTED_REQUIRED_FEATURES = new Set(["OsmSchema-V0.6", "DenseNodes"]);
// Source-provided OSM name tags that OpenMapTiles and other consumers also
// use as labels. They are preserved verbatim; no name is inferred or invented.
const POI_FEATURE_KEYS = ["amenity", "shop", "office", "tourism", "leisure", "craft"];
const PRIMARY_FALLBACK_NAME_KEYS = [
  "official_name",
  "alt_name",
  "short_name",
  "loc_name",
  "brand",
];
const ALTERNATE_NAME_KEYS = [
  ...PRIMARY_FALLBACK_NAME_KEYS,
  "old_name",
  "nat_name",
  "reg_name",
];
const TAG_KEYS_TO_KEEP = new Set([
  "place",
  "amenity",
  "building",
  "shop",
  "tourism",
  "admin_level",
  "boundary",
  "highway",
  "public_transport",
  "railway",
  "aeroway",
  "leisure",
  "office",
  "craft",
]);

type OpenFileHandle = Awaited<ReturnType<typeof fs.promises.open>>;

/**
 * Dependency-free OSM PBF extractor. It reads one archived dataset version in
 * bounded batches. Named ways and relations are extracted only when explicitly
 * enabled; their original geometry is preserved separately from the derived
 * representative point. No database call, download, or API exposure occurs.
 */
export class PbfGazetteerReader implements IGazetteerRecordReader {
  async read(options: GazetteerRecordReadOptions): Promise<GazetteerRecordReadResult> {
    const extractGeometry = options.extractGeometry ?? false;
    const geometryOnly = extractGeometry && (options.geometryOnly ?? false);
    const maxGeometryNodes = clampInt(
      options.maxGeometryNodes ?? DEFAULT_MAX_GEOMETRY_NODES,
      1,
      20_000_000,
      DEFAULT_MAX_GEOMETRY_NODES,
    );
    const progress: GazetteerImportProgress = {
      blocksScanned: 0,
      blocksDecompressed: 0,
      primitiveGroupsScanned: 0,
      nodesScanned: 0,
      nodesWithNames: 0,
      candidatesQueued: 0,
      duplicatesSuppressed: 0,
      failureCount: 0,
      lastBlockNumber: 0,
      lastSourceKey: "",
      stoppedByLimit: false,
      ...(options.bbox ? { namedNodesOutsideBbox: 0 } : {}),
      resumedBatchesSkipped: 0,
      resumedCandidatesSkipped: 0,
      resumedDuplicatesSkipped: 0,
      resumedFailuresSkipped: 0,
      ...(extractGeometry
        ? {
            waysScanned: 0,
            waysWithNames: 0,
            relationsScanned: 0,
            relationsWithNames: 0,
            geometryNodesStored: 0,
            geometryNodesDropped: 0,
            geometryWaysStored: 0,
            objectsWithIncompleteGeometry: 0,
            geometryCandidatesQueued: 0,
          }
        : {}),
    };
    const failures: GazetteerImportFailure[] = [];
    const duplicates: GazetteerImportDuplicate[] = [];
    const duplicateKeys = new Map<string, string>();
    const bbox = normalizeGazetteerBoundingBox(options.bbox);

    const withinBbox = (latitude: number, longitude: number): boolean =>
      !bbox ||
      (latitude >= bbox.minLatitude &&
        latitude <= bbox.maxLatitude &&
        longitude >= bbox.minLongitude &&
        longitude <= bbox.maxLongitude);
    const recordOutsideBbox = (): void => {
      if (isReplayingRegion()) return;
      progress.namedNodesOutsideBbox = (progress.namedNodesOutsideBbox ?? 0) + 1;
    };

    // Way/relation geometry references node IDs. For a bbox-scoped run only
    // nodes inside the coordinate filter are indexed; cross-border ways are
    // then reported as incomplete rather than being silently truncated.
    const nodeCoordinates = new Map<string, Point>();
    const wayCoordinates = new Map<string, Point[]>();
    const indexNode = (objectId: string, latitude: number, longitude: number): void => {
      if (!extractGeometry || (bbox && !withinBbox(latitude, longitude))) return;
      if (nodeCoordinates.size >= maxGeometryNodes) {
        progress.geometryNodesDropped = (progress.geometryNodesDropped ?? 0) + 1;
        return;
      }
      nodeCoordinates.set(objectId, { latitude, longitude });
      progress.geometryNodesStored = (progress.geometryNodesStored ?? 0) + 1;
    };

    const completedBatches = options.resume?.completedBatches ?? 0;
    const batchCheckpoints = options.resume?.batchCheckpoints ?? [];
    if (
      !Number.isSafeInteger(completedBatches) ||
      completedBatches < 0 ||
      completedBatches > options.maxBatches ||
      batchCheckpoints.length !== completedBatches
    ) {
      throw new Error("Invalid gazetteer resume checkpoint batch evidence");
    }
    for (let index = 0; index < batchCheckpoints.length; index += 1) {
      const checkpoint = batchCheckpoints[index];
      if (
        checkpoint.batchNumber !== index + 1 ||
        checkpoint.lastSourceKey.length === 0
      ) {
        throw new Error("Invalid gazetteer resume checkpoint batch evidence");
      }
    }

    let replayBatchNumber = 0;
    let logicalBatchNumber = completedBatches;
    let lastBatchBlockNumber = 0;
    let failuresTruncated = false;

    let handle: OpenFileHandle;
    try {
      handle = await fs.promises.open(options.filePath, "r");
    } catch {
      throw new Error("Unable to open the archived OSM PBF dataset");
    }

    let position = 0;
    let currentBatch: GazetteerImportCandidate[] = [];
    let done = false;

    // A batch in progress is still replay evidence until its source keys have
    // been matched against the checkpoint.
    const isReplayingRegion = (): boolean => replayBatchNumber < completedBatches;
    const totalCandidatesInPlayback = (): number =>
      progress.candidatesQueued +
      (progress.resumedCandidatesSkipped ?? 0) +
      currentBatch.length;

    const recordFailure = (failure: GazetteerImportFailure): void => {
      if (isReplayingRegion()) {
        progress.resumedFailuresSkipped = (progress.resumedFailuresSkipped ?? 0) + 1;
        return;
      }
      progress.failureCount += 1;
      if (failures.length < MAX_FAILURES) failures.push(failure);
      else failuresTruncated = true;
    };

    const activeBatchSize = (): number =>
      isReplayingRegion()
        ? options.batchSize
        : Math.min(options.batchSize, options.maxRecords - totalCandidatesInPlayback());

    const shouldStop = (): boolean =>
      !isReplayingRegion() &&
      (logicalBatchNumber >= options.maxBatches ||
        totalCandidatesInPlayback() >= options.maxRecords);

    const emitBatch = async (): Promise<void> => {
      if (currentBatch.length === 0) return;
      replayBatchNumber += 1;
      const lastSourceKey = currentBatch[currentBatch.length - 1].sourceKey;

      if (replayBatchNumber <= completedBatches) {
        const expected = batchCheckpoints[replayBatchNumber - 1];
        if (
          expected.batchNumber !== replayBatchNumber ||
          expected.lastSourceKey !== lastSourceKey
        ) {
          throw new Error(
            "Gazetteer import resume checkpoint does not match archived dataset playback",
          );
        }
        progress.resumedBatchesSkipped = (progress.resumedBatchesSkipped ?? 0) + 1;
        progress.resumedCandidatesSkipped =
          (progress.resumedCandidatesSkipped ?? 0) + currentBatch.length;
        currentBatch = [];
        return;
      }

      logicalBatchNumber += 1;
      const batch: GazetteerImportBatch = {
        batchNumber: logicalBatchNumber,
        importBatchId: options.importBatchId,
        createdAt: new Date().toISOString(),
        candidates: currentBatch,
      };
      currentBatch = [];
      progress.candidatesQueued += batch.candidates.length;
      progress.lastBlockNumber = lastBatchBlockNumber;
      progress.lastSourceKey = lastSourceKey;
      await options.onBatch(batch);
    };

    const handleCandidate = async (
      candidateWithoutKey: Omit<GazetteerImportCandidate, "sourceKey" | "duplicateKey">,
      blockNumber: number,
    ): Promise<void> => {
      const sourceKey = stableHash(
        [
          options.provenance.datasetId,
          options.provenance.version,
          options.provenance.checksum,
          candidateWithoutKey.objectType,
          candidateWithoutKey.objectId,
        ].join("|"),
      );
      const duplicateKey = stableHash(
        [
          // Provider-scoped identity is authoritative in the sink; this key
          // only suppresses probable within-run duplicates. Including the
          // object type stops a named way from hiding a same-named node.
          candidateWithoutKey.objectType,
          candidateWithoutKey.normalizedName,
          candidateWithoutKey.latitude.toFixed(5),
          candidateWithoutKey.longitude.toFixed(5),
        ].join("|"),
      );
      const existing = duplicateKeys.get(duplicateKey);
      if (existing) {
        if (isReplayingRegion()) {
          progress.resumedDuplicatesSkipped = (progress.resumedDuplicatesSkipped ?? 0) + 1;
        } else {
          progress.duplicatesSuppressed += 1;
          if (duplicates.length < MAX_DUPLICATES) {
            duplicates.push({
              blockNumber,
              candidateSourceKey: sourceKey,
              existingSourceKey: existing,
              duplicateKey,
            });
          }
        }
        return;
      }
      duplicateKeys.set(duplicateKey, sourceKey);

      const candidate: GazetteerImportCandidate = { ...candidateWithoutKey, sourceKey, duplicateKey };
      currentBatch.push(candidate);
      lastBatchBlockNumber = blockNumber;
      if (candidate.objectType !== "node") {
        progress.geometryCandidatesQueued = (progress.geometryCandidatesQueued ?? 0) + 1;
      }

      if (currentBatch.length >= activeBatchSize()) await emitBatch();
      if (shouldStop()) {
        progress.stoppedByLimit = true;
        done = true;
      }
    };

    const candidateFromTags = (
      objectType: "node" | "way" | "relation",
      objectId: string,
      point: Point,
      derivation: GazetteerRepresentativePointDerivation,
      geometry: GazetteerImportGeometry,
      tags: Record<string, string>,
    ): Omit<GazetteerImportCandidate, "sourceKey" | "duplicateKey"> | null => {
      const name = chooseName(tags);
      if (!name) return null;
      const { latitude, longitude } = point;

      const names = buildNames(tags, name);
      const normalizedName = normalizeName(name);
      const category = tags.place || tags.amenity || tags.shop || tags.tourism || tags.building;
      const keptTags: Record<string, string> = {};
      for (const [key, value] of Object.entries(tags)) {
        if (
          key.startsWith("name:") ||
          key.startsWith("operator:") ||
          key === "name" ||
          key === "operator" ||
          ALTERNATE_NAME_KEYS.includes(key) ||
          TAG_KEYS_TO_KEEP.has(key)
        ) {
          keptTags[key] = value;
        }
      }

      return {
        schemaVersion: GAZETTEER_IMPORT_SCHEMA_VERSION,
        importBatchId: options.importBatchId,
        provider: "OPEN_STREET_MAP",
        objectType,
        objectId,
        name,
        normalizedName,
        names,
        latitude,
        longitude,
        geometry,
        representativePoint: { latitude, longitude, derivation },
        ...(category ? { category, locationType: category } : {}),
        tags: keptTags,
        provenance: { ...options.provenance },
      };
    };

    const processNode = async (
      nodeBytes: Buffer,
      blockNumber: number,
      granularity: number,
      latOffset: number,
      lonOffset: number,
      strings: string[],
    ): Promise<void> => {
      const node = decodeProto(nodeBytes);
      const idValue = varintFields(node, 1)[0];
      const latValue = varintFields(node, 8)[0];
      const lonValue = varintFields(node, 9)[0];
      if (idValue === undefined || latValue === undefined || lonValue === undefined) {
        recordFailure({ blockNumber, objectType: "node", reason: "Node is missing id or coordinates" });
        return;
      }
      const objectId = String(zigzag(idValue));
      const latitude = toDegrees(latOffset, granularity, zigzag(latValue));
      const longitude = toDegrees(lonOffset, granularity, zigzag(lonValue));
      progress.nodesScanned += 1;

      if (!validCoordinate(latitude, longitude)) {
        recordFailure({ blockNumber, objectType: "node", objectId, reason: "Node has invalid coordinates" });
        return;
      }
      indexNode(objectId, latitude, longitude);
      if (geometryOnly) return;

      const keys = [...packedVarints(node, 2), ...varintFields(node, 2)].map(Number);
      const vals = [...packedVarints(node, 3), ...varintFields(node, 3)].map(Number);
      if (keys.length !== vals.length) {
        recordFailure({ blockNumber, objectType: "node", objectId, reason: "Node key/value tag arrays differ" });
        return;
      }
      const tags = readTagPairs(keys, vals, strings);
      if (Object.keys(tags).length === 0) return;

      const candidate = candidateFromTags(
        "node",
        objectId,
        { latitude, longitude },
        "source_point",
        { type: "Point", coordinates: [longitude, latitude] },
        tags,
      );
      if (candidate) {
        if (!withinBbox(latitude, longitude)) {
          recordOutsideBbox();
          return;
        }
        progress.nodesWithNames += 1;
        await handleCandidate(candidate, blockNumber);
      }
    };

    const processDenseNodes = async (
      denseBytes: Buffer,
      blockNumber: number,
      granularity: number,
      latOffset: number,
      lonOffset: number,
      strings: string[],
    ): Promise<void> => {
      const dense = decodeProto(denseBytes);
      const idDeltas = packedVarints(dense, 1).map(zigzag);
      const latDeltas = packedVarints(dense, 8).map(zigzag);
      const lonDeltas = packedVarints(dense, 9).map(zigzag);
      const keysVals = packedVarints(dense, 10).map(Number);
      const count = Math.min(idDeltas.length, latDeltas.length, lonDeltas.length);

      let id = 0;
      let lat = 0;
      let lon = 0;
      let tagIndex = 0;
      for (let index = 0; index < count; index += 1) {
        if (done) return;
        id += idDeltas[index];
        lat += latDeltas[index];
        lon += lonDeltas[index];
        const objectId = String(id);
        const latitude = toDegrees(latOffset, granularity, lat);
        const longitude = toDegrees(lonOffset, granularity, lon);
        progress.nodesScanned += 1;

        if (!validCoordinate(latitude, longitude)) {
          recordFailure({ blockNumber, objectType: "node", objectId, reason: "Dense node has invalid coordinates" });
          continue;
        }
        indexNode(objectId, latitude, longitude);
        if (geometryOnly) continue;

        const tags: Record<string, string> = {};
        let malformed = false;
        if (keysVals.length > 0) {
          while (tagIndex < keysVals.length && keysVals[tagIndex] !== 0) {
            if (tagIndex + 1 >= keysVals.length) {
              recordFailure({
                blockNumber,
                objectType: "node",
                objectId,
                reason: "Dense node tag array ended with an unpaired key",
              });
              malformed = true;
              break;
            }
            if (Object.keys(tags).length >= MAX_OBJECT_TAGS) {
              recordFailure({
                blockNumber,
                objectType: "node",
                objectId,
                reason: "Dense node exceeded the tag limit",
              });
              malformed = true;
              break;
            }
            const key = strings[keysVals[tagIndex]];
            const value = strings[keysVals[tagIndex + 1]];
            if (key === undefined || value === undefined) {
              recordFailure({
                blockNumber,
                objectType: "node",
                objectId,
                reason: "Dense node tag index is outside the string table",
              });
              malformed = true;
              break;
            }
            tags[key] = value;
            tagIndex += 2;
          }
          if (!malformed && tagIndex < keysVals.length && keysVals[tagIndex] === 0) tagIndex += 1;
        }

        if (malformed) continue;
        const candidate = candidateFromTags(
          "node",
          objectId,
          { latitude, longitude },
          "source_point",
          { type: "Point", coordinates: [longitude, latitude] },
          tags,
        );
        if (candidate) {
          if (!withinBbox(latitude, longitude)) {
            recordOutsideBbox();
            continue;
          }
          progress.nodesWithNames += 1;
          await handleCandidate(candidate, blockNumber);
        }
      }

      if (!done && (idDeltas.length !== latDeltas.length || idDeltas.length !== lonDeltas.length)) {
        recordFailure({
          blockNumber,
          reason: "Dense node id/latitude/longitude arrays differ in length",
        });
      }
    };

    const decodeDeltaIds = (values: bigint[]): string[] => {
      let current = 0;
      const ids: string[] = [];
      for (const delta of values) {
        current += zigzag(delta);
        ids.push(String(current));
      }
      return ids;
    };

    const recordIncompleteGeometry = (
      blockNumber: number,
      objectType: string,
      objectId: string,
    ): void => {
      if (isReplayingRegion()) return;
      progress.objectsWithIncompleteGeometry =
        (progress.objectsWithIncompleteGeometry ?? 0) + 1;
      // A bounded sample is useful in reports; the counter remains authoritative.
      if (failures.length < MAX_FAILURES) {
        failures.push({
          blockNumber,
          objectType,
          objectId,
          reason: "Named object skipped because its original geometry could not be resolved",
        });
      }
    };

    const processWays = async (
      ways: Buffer[],
      blockNumber: number,
      strings: string[],
    ): Promise<void> => {
      for (const wayBytes of ways) {
        if (done) return;
        const way = decodeProto(wayBytes);
        // OSM PBF way IDs are absolute int64 varints; only refs are delta coded.
        const idValue = varintFields(way, 1)[0];
        if (idValue === undefined) {
          recordFailure({ blockNumber, objectType: "way", reason: "Way is missing an id" });
          continue;
        }
        const objectId = String(idValue);
        progress.waysScanned = (progress.waysScanned ?? 0) + 1;
        const keys = [...packedVarints(way, 2), ...varintFields(way, 2)].map(Number);
        const vals = [...packedVarints(way, 3), ...varintFields(way, 3)].map(Number);
        if (keys.length !== vals.length) {
          recordFailure({ blockNumber, objectType: "way", objectId, reason: "Way key/value tag arrays differ" });
          continue;
        }
        const tags = readTagPairs(keys, vals, strings);
        if (Object.keys(tags).length === 0 || !chooseName(tags)) continue;
        progress.waysWithNames = (progress.waysWithNames ?? 0) + 1;

        const refValues = packedVarints(way, 8);
        if (refValues.length < 2 || refValues.length > MAX_WAY_REFS) {
          recordIncompleteGeometry(blockNumber, "way", objectId);
          continue;
        }
        const refs = decodeDeltaIds(refValues);
        const points: Point[] = [];
        let unresolved = false;
        for (const ref of refs) {
          const point = nodeCoordinates.get(ref);
          if (!point) {
            unresolved = true;
            break;
          }
          points.push(point);
        }
        if (unresolved || points.length !== refs.length) {
          recordIncompleteGeometry(blockNumber, "way", objectId);
          continue;
        }
        if (wayCoordinates.size < MAX_GEOMETRY_WAYS) {
          wayCoordinates.set(objectId, points);
          progress.geometryWaysStored = (progress.geometryWaysStored ?? 0) + 1;
        }

        const closed = refs.length >= 4 && refs[0] === refs[refs.length - 1];
        const coordinates = points.map((point) => [point.longitude, point.latitude]);
        const geometry: GazetteerImportGeometry = closed
          ? { type: "Polygon", coordinates: [coordinates] }
          : { type: "LineString", coordinates };
        const point = closed ? polygonCentroid(points.slice(0, -1)) : lineMidpoint(points);
        if (!validCoordinate(point.latitude, point.longitude)) {
          recordFailure({ blockNumber, objectType: "way", objectId, reason: "Way geometry has an invalid representative point" });
          continue;
        }
        if (!withinBbox(point.latitude, point.longitude)) continue;
        const derivation: GazetteerRepresentativePointDerivation = closed
          ? "polygon_centroid"
          : "line_midpoint";
        const candidate = candidateFromTags(
          "way",
          objectId,
          point,
          derivation,
          geometry,
          tags,
        );
        if (candidate) await handleCandidate(candidate, blockNumber);
      }
    };

    const processRelations = async (
      relations: Buffer[],
      blockNumber: number,
      strings: string[],
    ): Promise<void> => {
      for (const relationBytes of relations) {
        if (done) return;
        const relation = decodeProto(relationBytes);
        const idValue = varintFields(relation, 1)[0];
        if (idValue === undefined) {
          recordFailure({ blockNumber, objectType: "relation", reason: "Relation is missing an id" });
          continue;
        }
        const objectId = String(idValue);
        progress.relationsScanned = (progress.relationsScanned ?? 0) + 1;
        const keys = [...packedVarints(relation, 2), ...varintFields(relation, 2)].map(Number);
        const vals = [...packedVarints(relation, 3), ...varintFields(relation, 3)].map(Number);
        if (keys.length !== vals.length) {
          recordFailure({ blockNumber, objectType: "relation", objectId, reason: "Relation key/value tag arrays differ" });
          continue;
        }
        const tags = readTagPairs(keys, vals, strings);
        if (Object.keys(tags).length === 0 || !chooseName(tags)) continue;
        progress.relationsWithNames = (progress.relationsWithNames ?? 0) + 1;

        const roleIds = packedVarints(relation, 8).map(Number);
        const memberIdValues = packedVarints(relation, 9);
        const memberTypes = [
          ...packedVarints(relation, 10),
          ...varintFields(relation, 10),
        ].map(Number);
        if (
          roleIds.length !== memberIdValues.length ||
          memberTypes.length !== memberIdValues.length
        ) {
          recordFailure({ blockNumber, objectType: "relation", objectId, reason: "Relation member arrays differ" });
          continue;
        }
        if (memberIdValues.length === 0 || memberIdValues.length > MAX_RELATION_MEMBERS) {
          recordIncompleteGeometry(blockNumber, "relation", objectId);
          continue;
        }
        const memberIds = decodeDeltaIds(memberIdValues);
        const geometries: GazetteerImportGeometry[] = [];
        const memberPoints: Point[] = [];
        let labelPoint: Point | undefined;
        let hasPolygonMember = false;
        let unresolved = false;
        for (let index = 0; index < memberIds.length; index += 1) {
          const memberType = memberTypes[index];
          const role = strings[roleIds[index]] ?? "";
          if (memberType === 0) {
            const point = nodeCoordinates.get(memberIds[index]);
            if (!point) {
              unresolved = true;
              break;
            }
            geometries.push({ type: "Point", coordinates: [point.longitude, point.latitude] });
            memberPoints.push(point);
            if (!labelPoint && role === "label") labelPoint = point;
          } else if (memberType === 1) {
            const points = wayCoordinates.get(memberIds[index]);
            if (!points || points.length < 2) {
              unresolved = true;
              break;
            }
            const coordinates = points.map((point) => [point.longitude, point.latitude]);
            const closed = points.length >= 4 && points[0].latitude === points[points.length - 1].latitude && points[0].longitude === points[points.length - 1].longitude;
            if (closed) {
              hasPolygonMember = true;
              geometries.push({ type: "Polygon", coordinates: [coordinates] });
            } else {
              geometries.push({ type: "LineString", coordinates });
            }
            memberPoints.push(...points);
          } else {
            // Nested relations would need recursive assembly; omit rather than
            // inventing a collapsed point.
            unresolved = true;
            break;
          }
        }
        if (unresolved || geometries.length === 0) {
          recordIncompleteGeometry(blockNumber, "relation", objectId);
          continue;
        }
        const point = labelPoint ?? averagePoint(memberPoints);
        if (!validCoordinate(point.latitude, point.longitude)) {
          recordFailure({ blockNumber, objectType: "relation", objectId, reason: "Relation geometry has an invalid representative point" });
          continue;
        }
        if (!withinBbox(point.latitude, point.longitude)) continue;
        const derivation: GazetteerRepresentativePointDerivation = labelPoint
          ? "label_node"
          : hasPolygonMember
            ? "polygon_centroid"
            : "line_midpoint";
        // A relation keeps every resolved member geometry. Multipolygon ring
        // assembly is deliberately deferred rather than dropping inner rings.
        const geometry: GazetteerImportGeometry = {
          type: "GeometryCollection",
          geometries,
        };
        const candidate = candidateFromTags(
          "relation",
          objectId,
          point,
          derivation,
          geometry,
          tags,
        );
        if (candidate) await handleCandidate(candidate, blockNumber);
      }
    };

    const processPrimitiveBlock = async (
      data: Buffer,
      blockNumber: number,
    ): Promise<void> => {
      const block = decodeProto(data);
      const stringTableBytes = bytesFields(block, 1)[0];
      const strings = stringTableBytes
        ? bytesFields(decodeProto(stringTableBytes), 1).map((value) => value.toString("utf8"))
        : [];
      const granularityValue = Number(varintFields(block, 17)[0] ?? 100n);
      const granularity = Number.isSafeInteger(granularityValue) && granularityValue > 0 ? granularityValue : 100;
      const latOffset = Number(varintFields(block, 19)[0] ?? 0n);
      const lonOffset = Number(varintFields(block, 20)[0] ?? 0n);

      for (const groupBytes of bytesFields(block, 2)) {
        if (done) return;
        progress.primitiveGroupsScanned += 1;
        const group = decodeProto(groupBytes);
        for (const nodeBytes of bytesFields(group, 1)) {
          if (done) return;
          await processNode(nodeBytes, blockNumber, granularity, latOffset, lonOffset, strings);
        }
        for (const denseBytes of bytesFields(group, 2)) {
          if (done) return;
          await processDenseNodes(denseBytes, blockNumber, granularity, latOffset, lonOffset, strings);
        }
        if (extractGeometry) {
          await processWays(bytesFields(group, 3), blockNumber, strings);
          if (done) return;
          await processRelations(bytesFields(group, 4), blockNumber, strings);
        }
      }
    };

    try {
      let firstBlock = true;
      for (;;) {
        if (done) break;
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
        if (!Number.isSafeInteger(dataSize) || dataSize <= 0 || dataSize > MAX_BLOB_BYTES) {
          throw new Error(`Invalid OSM PBF Blob size: ${dataSize}`);
        }
        const blobBytes = await readExact(handle, dataSize, position);
        if (!blobBytes) throw new Error("Truncated OSM PBF Blob");
        position += dataSize;
        progress.blocksScanned += 1;
        progress.lastBlockNumber = progress.blocksScanned;

        if (firstBlock) {
          if (blockType !== "OSMHeader") throw new Error("OSM PBF does not start with an OSMHeader block");
          const headerBlock = decodeProto(decodeBlob(blobBytes, progress));
          for (const featureBytes of bytesFields(headerBlock, 4)) {
            const feature = featureBytes.toString("utf8");
            if (!SUPPORTED_REQUIRED_FEATURES.has(feature)) {
              throw new Error(`Unsupported OSM PBF required feature: ${feature}`);
            }
          }
          firstBlock = false;
          continue;
        }

        const data = decodeBlob(blobBytes, progress);
        if (blockType === "OSMData") await processPrimitiveBlock(data, progress.blocksScanned);
      }
      if (firstBlock) throw new Error("OSM PBF is missing an OSMHeader block");
      if (!done && currentBatch.length > 0) await emitBatch();
      if (replayBatchNumber < completedBatches) {
        throw new Error(
          "Gazetteer import resume checkpoint could not be replayed against the archived dataset",
        );
      }
    } finally {
      await handle.close();
    }

    if (progress.blocksScanned === 0) {
      recordFailure({ blockNumber: 0, reason: "No OSM PBF blocks were found" });
    }
    return { progress, failures, failuresTruncated, duplicates };
  }
}

function decodeBlob(blobBytes: Buffer, progress: GazetteerImportProgress): Buffer {
  const blob = decodeProto(blobBytes);
  const raw = bytesFields(blob, 1)[0];
  const zlibData = bytesFields(blob, 3)[0];
  if (raw) return raw;
  if (zlibData) {
    try {
      const data = zlib.inflateSync(zlibData, { maxOutputLength: MAX_BLOB_BYTES });
      progress.blocksDecompressed += 1;
      return data;
    } catch (err) {
      throw new Error(`Failed to inflate OSM PBF block: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  throw new Error("OSM PBF block uses unsupported compression");
}

function readTagPairs(keys: number[], vals: number[], strings: string[]): Record<string, string> {
  const tags: Record<string, string> = {};
  const count = Math.min(keys.length, vals.length, MAX_OBJECT_TAGS);
  for (let index = 0; index < count; index += 1) {
    const key = strings[keys[index]];
    const value = strings[vals[index]];
    if (key !== undefined && value !== undefined) tags[key] = value;
  }
  return tags;
}

function chooseName(tags: Record<string, string>): string | undefined {
  const direct =
    tags.name ||
    tags["name:en"] ||
    tags["name:am"] ||
    tags["name:om"] ||
    Object.entries(tags).find(([key, value]) => key.startsWith("name:") && value.trim())?.[1];
  if (direct?.trim()) return direct;
  // OSM POIs are often labelled only by `operator` (ATMs, fuel stations,
  // branches). Keep that source-provided label instead of dropping the point.
  // Power/utility objects have no POI feature key and stay excluded.
  if (POI_FEATURE_KEYS.some((key) => tags[key]?.trim()) && tags.operator?.trim()) {
    return tags.operator;
  }
  return PRIMARY_FALLBACK_NAME_KEYS.map((key) => tags[key]).find((value) => value?.trim());
}

function buildNames(
  tags: Record<string, string>,
  primaryName: string,
): GazetteerImportName[] {
  const names: GazetteerImportName[] = [
    {
      value: primaryName,
      normalizedValue: normalizeName(primaryName),
      nameType: "primary",
    },
  ];
  const addAlternate = (value: string | undefined, language?: string): void => {
    if (!value?.trim() || names.some((entry) => entry.value === value)) return;
    names.push({
      value,
      normalizedValue: normalizeName(value),
      ...(language ? { language } : {}),
      nameType: "alternate",
    });
  };
  for (const [key, value] of Object.entries(tags)) {
    if (key.startsWith("name:") || key.startsWith("operator:")) {
      addAlternate(value, key.slice(key.indexOf(":") + 1));
    }
  }
  if (tags.operator !== primaryName) addAlternate(tags.operator);
  for (const key of ALTERNATE_NAME_KEYS) addAlternate(tags[key]);
  return names;
}

function normalizeName(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}

function toDegrees(offset: number, granularity: number, value: number): number {
  return (offset + granularity * value) / NANODEGREES;
}

function validCoordinate(latitude: number, longitude: number): boolean {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180
  );
}

function averagePoint(points: Point[]): Point {
  if (points.length === 0) return { latitude: Number.NaN, longitude: Number.NaN };
  let latitude = 0;
  let longitude = 0;
  for (const point of points) {
    latitude += point.latitude;
    longitude += point.longitude;
  }
  return { latitude: latitude / points.length, longitude: longitude / points.length };
}

/** Area-weighted polygon centroid, computed relative to the first vertex for stability. */
function polygonCentroid(points: Point[]): Point {
  if (points.length < 3) return averagePoint(points);
  const origin = points[0];
  let twiceArea = 0;
  let sumLatitude = 0;
  let sumLongitude = 0;
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index];
    const next = points[(index + 1) % points.length];
    const ax = current.longitude - origin.longitude;
    const ay = current.latitude - origin.latitude;
    const bx = next.longitude - origin.longitude;
    const by = next.latitude - origin.latitude;
    const cross = ax * by - bx * ay;
    twiceArea += cross;
    sumLatitude += (ay + by) * cross;
    sumLongitude += (ax + bx) * cross;
  }
  if (Math.abs(twiceArea) < 1e-12) return averagePoint(points);
  const latitude = origin.latitude + sumLatitude / (3 * twiceArea);
  const longitude = origin.longitude + sumLongitude / (3 * twiceArea);
  return validCoordinate(latitude, longitude)
    ? { latitude, longitude }
    : averagePoint(points);
}

/** Point at half the geodesic-approximate length of a LineString. */
function lineMidpoint(points: Point[]): Point {
  if (points.length === 0) return { latitude: Number.NaN, longitude: Number.NaN };
  if (points.length === 1) return points[0];
  const lengths: number[] = [];
  let total = 0;
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const current = points[index];
    const dx = (current.longitude - previous.longitude) *
      Math.cos(((previous.latitude + current.latitude) / 2) * (Math.PI / 180));
    const dy = current.latitude - previous.latitude;
    const length = Math.hypot(dx, dy);
    lengths.push(length);
    total += length;
  }
  if (!Number.isFinite(total) || total === 0) return averagePoint(points);
  let remaining = total / 2;
  for (let index = 0; index < lengths.length; index += 1) {
    if (remaining <= lengths[index]) {
      const ratio = lengths[index] === 0 ? 0 : remaining / lengths[index];
      const from = points[index];
      const to = points[index + 1];
      return {
        latitude: from.latitude + (to.latitude - from.latitude) * ratio,
        longitude: from.longitude + (to.longitude - from.longitude) * ratio,
      };
    }
    remaining -= lengths[index];
  }
  return points[points.length - 1];
}

function clampInt(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(value)));
}

function stableHash(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 24);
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
