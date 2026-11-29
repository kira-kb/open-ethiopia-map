import type {
  GeoDatasetDescriptor,
  GeoDatasetDownloadReport,
  GeoDatasetManifest,
  GeoDownloadAdapterResult,
} from "../../../domain/entities/geo-dataset.entity";
import type { IGeoDownloadAdapter } from "../../../domain/interfaces/geo-download-adapter.interface";
import type { Logger } from "../../../domain/interfaces";
import { normalizeEtag } from "../checksum";
import type { GeoArchive } from "../geo-archive";
import { writeDownloadReport } from "../report";

export const GEOFABRIK_ETHIOPIA_DATASET_ID = "geofabrik-ethiopia-osm";
export const GEOFABRIK_ETHIOPIA_SOURCE_URL =
  "https://download.geofabrik.de/africa/ethiopia-latest.osm.pbf";

interface GeofabrikHeadMetadata {
  contentLength: number | null;
  etag: string | null;
  lastModified: string | null;
  publishedAt: string;
  version: string;
}

export interface GeofabrikEthiopiaAdapterOptions {
  archive: GeoArchive;
  sourceUrl: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  now?: () => Date;
  logger?: Logger;
}

/**
 * Phase 3 source integration: Geofabrik Ethiopia only.
 *
 * Performs HEAD metadata discovery, avoids a redundant GET for an already
 * archived and verified version, then delegates the streaming download and
 * atomic promotion to GeoArchive. No importer is invoked.
 */
export class GeofabrikEthiopiaAdapter implements IGeoDownloadAdapter {
  private readonly sourceUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly now: () => Date;

  constructor(private readonly options: GeofabrikEthiopiaAdapterOptions) {
    this.sourceUrl = assertHttpUrl(options.sourceUrl);
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 60000;
    this.now = options.now ?? (() => new Date());
  }

  async download(): Promise<GeoDownloadAdapterResult> {
    let metadata: GeofabrikHeadMetadata | null = null;
    let version = "unknown";
    const notes: string[] = [];

    try {
      metadata = await this.head();
      version = metadata.version;

      const descriptor = this.descriptor(metadata);
      const existing = await this.options.archive.getManifest(
        GEOFABRIK_ETHIOPIA_DATASET_ID,
        version,
      );

      if (existing) {
        const verification = await this.options.archive.verifyDataset(
          GEOFABRIK_ETHIOPIA_DATASET_ID,
          version,
        );
        if (!verification.valid) {
          throw new Error(`Existing archived version failed verification: ${verification.issues.join("; ")}`);
        }
        if (!this.metadataMatches(existing, metadata)) {
          throw new Error("Remote metadata no longer matches the archived version");
        }

        notes.push("Existing archived version verified; redundant GET skipped.");
        const report = this.buildReport({
          version,
          status: "duplicate",
          duplicate: true,
          metadata,
          checksum: existing.checksum,
          sizeBytes: existing.sizeBytes,
          attempts: 0,
          notes,
        });
        const reportPath = await writeDownloadReport(this.options.archive.rootPath, report);
        this.options.logger?.info("Geofabrik Ethiopia dataset already archived and verified", {
          datasetId: GEOFABRIK_ETHIOPIA_DATASET_ID,
          version,
          checksum: existing.checksum,
        });
        return { manifest: existing, report, reportPath, duplicate: true };
      }

      const manifest = await this.options.archive.ingestUrl(descriptor);
      const verification = await this.options.archive.verifyDataset(
        GEOFABRIK_ETHIOPIA_DATASET_ID,
        version,
      );
      if (!verification.valid) {
        throw new Error(`Archived download failed verification: ${verification.issues.join("; ")}`);
      }

      notes.push("Downloaded file archived and verified before any import work.");
      const report = this.buildReport({
        version,
        status: "archived",
        duplicate: false,
        metadata,
        checksum: manifest.checksum,
        sizeBytes: manifest.sizeBytes,
        attempts: this.options.archive.downloadAttempts,
        notes,
      });
      const reportPath = await writeDownloadReport(this.options.archive.rootPath, report);
      this.options.logger?.info("Geofabrik Ethiopia dataset archived", {
        datasetId: GEOFABRIK_ETHIOPIA_DATASET_ID,
        version,
        sizeBytes: manifest.sizeBytes,
        checksum: manifest.checksum,
        attempts: report.attempts,
      });
      return { manifest, report, reportPath, duplicate: false };
    } catch (err) {
      const message = errorMessage(err);
      const report = this.buildReport({
        version,
        status: "failed",
        duplicate: false,
        metadata,
        checksum: "",
        sizeBytes: 0,
        attempts: this.options.archive.downloadAttempts,
        notes: [...notes, message],
      });
      await writeDownloadReport(this.options.archive.rootPath, report).catch(() => undefined);
      this.options.logger?.error("Geofabrik Ethiopia download failed", {
        datasetId: GEOFABRIK_ETHIOPIA_DATASET_ID,
        version,
        error: message,
      });
      throw new Error(`Geofabrik Ethiopia download failed: ${message}`);
    }
  }

  private async head(): Promise<GeofabrikHeadMetadata> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    let response: Response;
    try {
      response = await this.fetchImpl(this.sourceUrl, {
        method: "HEAD",
        signal: controller.signal,
        redirect: "follow",
        headers: { Accept: "*/*" },
      });
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      throw new Error(`Geofabrik metadata request failed with HTTP ${response.status}`);
    }

    const rawLength = response.headers?.get("content-length");
    const parsedLength = rawLength === null || rawLength === undefined ? NaN : Number(rawLength);
    const contentLength =
      Number.isFinite(parsedLength) && parsedLength > 0 ? Math.floor(parsedLength) : null;
    const etag = normalizeEtag(response.headers?.get("etag"));
    const lastModified = response.headers?.get("last-modified") ?? null;
    const publishedAt = parseLastModified(lastModified);
    const version = publishedAt.slice(0, 10);

    return { contentLength, etag, lastModified, publishedAt, version };
  }

  private descriptor(metadata: GeofabrikHeadMetadata): GeoDatasetDescriptor {
    return {
      datasetId: GEOFABRIK_ETHIOPIA_DATASET_ID,
      version: metadata.version,
      category: "osm",
      source: "Geofabrik",
      sourceUrl: this.sourceUrl,
      originalFilename: "ethiopia-latest.osm.pbf",
      format: "osm.pbf",
      license: "ODbL-1.0",
      licenseUrl: "https://opendatacommons.org/licenses/odbl/1-0/",
      attribution: "© OpenStreetMap contributors",
      sourcePublishedAt: metadata.publishedAt,
      coverage: "Ethiopia",
      ...(metadata.contentLength ? { expectedSizeBytes: metadata.contentLength } : {}),
      ...(metadata.etag ? { expectedEtag: metadata.etag } : {}),
    };
  }

  private metadataMatches(manifest: GeoDatasetManifest, metadata: GeofabrikHeadMetadata): boolean {
    if (manifest.sourceUrl !== this.sourceUrl) return false;
    if (manifest.sourcePublishedAt && manifest.sourcePublishedAt !== metadata.publishedAt) return false;
    if (metadata.contentLength !== null && manifest.sizeBytes !== metadata.contentLength) return false;
    if (metadata.etag && manifest.providerEtag && metadata.etag !== manifest.providerEtag) return false;
    return true;
  }

  private buildReport(input: {
    version: string;
    status: GeoDatasetDownloadReport["status"];
    duplicate: boolean;
    metadata: GeofabrikHeadMetadata | null;
    checksum: string;
    sizeBytes: number;
    attempts: number;
    notes: string[];
  }): GeoDatasetDownloadReport {
    return {
      adapter: "geofabrik-ethiopia",
      datasetId: GEOFABRIK_ETHIOPIA_DATASET_ID,
      version: input.version,
      sourceUrl: this.sourceUrl,
      status: input.status,
      duplicate: input.duplicate,
      http: {
        contentLength: input.metadata?.contentLength ?? null,
        etag: input.metadata?.etag ?? null,
        lastModified: input.metadata?.lastModified ?? null,
      },
      checksum: input.checksum,
      sizeBytes: input.sizeBytes,
      generatedAt: this.now().toISOString(),
      attempts: input.attempts,
      notes: input.notes,
    };
  }
}

function assertHttpUrl(value: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error("Geofabrik source URL must be an absolute HTTP(S) URL");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Geofabrik source URL must use http or https");
  }
  return value;
}

function parseLastModified(value: string | null): string {
  if (!value) throw new Error("Geofabrik HEAD response is missing Last-Modified");
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) {
    throw new Error(`Geofabrik HEAD response has an invalid Last-Modified value: ${value}`);
  }
  return new Date(timestamp).toISOString();
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
