import fs from "fs";
import path from "path";
import { PMTiles, Source, RangeResponse } from "pmtiles";
import { Logger } from "../../domain/interfaces";

export class NodeFsSource implements Source {
  constructor(private readonly filePath: string) {}

  getKey(): string {
    return this.filePath;
  }

  async getBytes(offset: number, length: number): Promise<RangeResponse> {
    const handle = await fs.promises.open(this.filePath, "r");
    try {
      const buffer = Buffer.alloc(length);
      await handle.read(buffer, 0, length, offset);
      const arrayBuffer = buffer.buffer.slice(
        buffer.byteOffset,
        buffer.byteOffset + buffer.byteLength,
      );
      return {
        data: arrayBuffer,
      };
    } finally {
      await handle.close();
    }
  }
}

/**
 * Reads a PMTiles archive that was split into fixed-size deployment chunks.
 * The chunks are byte-for-byte slices of the original archive; this source
 * presents the same contiguous byte ranges to the PMTiles library.
 */
export class ChunkedFileSource implements Source {
  constructor(
    private readonly files: string[],
    private readonly chunkSizes: number[],
  ) {
    if (files.length === 0) throw new Error("At least one PMTiles chunk is required.");
    if (files.length !== chunkSizes.length) {
      throw new Error("PMTiles chunk sizes must match the chunk files.");
    }
    if (chunkSizes.some((size) => size <= 0)) {
      throw new Error("PMTiles chunk sizes must be positive.");
    }
  }

  getKey(): string {
    return this.files.join(",");
  }

  async getBytes(offset: number, length: number): Promise<RangeResponse> {
    if (length === 0) return { data: new ArrayBuffer(0) };

    const buffer = Buffer.alloc(length);
    let written = 0;
    let absoluteOffset = offset;

    while (written < length) {
      let index = 0;
      let chunkStart = 0;
      while (
        index < this.chunkSizes.length &&
        absoluteOffset >= chunkStart + this.chunkSizes[index]
      ) {
        chunkStart += this.chunkSizes[index];
        index += 1;
      }

      const filePath = this.files[index];
      if (!filePath) {
        throw new RangeError(`PMTiles chunk ${index} is missing from the archive.`);
      }

      const localOffset = absoluteOffset - chunkStart;
      const bytesToRead = Math.min(length - written, this.chunkSizes[index] - localOffset);
      const handle = await fs.promises.open(filePath, "r");
      try {
        let read = 0;
        while (read < bytesToRead) {
          const result = await handle.read(
            buffer,
            written + read,
            bytesToRead - read,
            localOffset + read,
          );
          if (result.bytesRead === 0) {
            throw new RangeError(`PMTiles archive ended unexpectedly in ${filePath}.`);
          }
          read += result.bytesRead;
        }
      } finally {
        await handle.close();
      }

      written += bytesToRead;
      absoluteOffset += bytesToRead;
    }

    return {
      data: buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength),
    };
  }
}

interface ArchiveSource {
  filePath: string;
  source: Source;
}

function archiveCandidates(customPath?: string): string[] {
  return [
    customPath,
    process.env.MAP_TILES_PATH,
    "/data/tiles/ethiopia.pmtiles",
    path.join(process.cwd(), "data", "tiles", "ethiopia.pmtiles"),
    path.resolve(__dirname, "../../../data/tiles/ethiopia.pmtiles"),
  ].filter(Boolean) as string[];
}

/**
 * Explicit paths let Vercel's Node File Trace see the deployment chunks.
 * Dynamic readdir results are not statically discoverable during bundling.
 */
const DEPLOYED_CHUNK_PATHS = [
  path.join(process.cwd(), "data", "tiles", "ethiopia.pmtiles.part-01"),
  path.join(process.cwd(), "data", "tiles", "ethiopia.pmtiles.part-02"),
  path.resolve(__dirname, "../../../data/tiles/ethiopia.pmtiles.part-01"),
  path.resolve(__dirname, "../../../data/tiles/ethiopia.pmtiles.part-02"),
];

function findExplicitChunkArchive(candidates: string[]): ArchiveSource | null {
  const groups = new Map<string, string[]>();
  const resolvedCandidates = new Set(candidates.map((candidate) => path.resolve(candidate)));

  for (const file of DEPLOYED_CHUNK_PATHS) {
    const match = file.match(/^(.*)\.part-\d+$/);
    if (!match || !fs.existsSync(file)) continue;
    const base = match[1];
    if (!resolvedCandidates.has(path.resolve(base))) continue;
    const files = groups.get(base) || [];
    files.push(file);
    groups.set(base, files);
  }

  for (const [base, files] of groups) {
    const sorted = files.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const sizes = sorted.map((file) => fs.statSync(file).size);
    if (sizes.some((size) => size <= 0)) continue;
    return {
      filePath: `${base} [${sorted.length} chunks]`,
      source: new ChunkedFileSource(sorted, sizes),
    };
  }
  return null;
}

function findChunkedArchive(candidates: string[]): ArchiveSource | null {
  for (const candidate of candidates) {
    const directory = path.dirname(candidate);
    const prefix = `${path.basename(candidate)}.part-`;
    let entries: string[];
    try {
      entries = fs.readdirSync(directory);
    } catch {
      continue;
    }

    const files = entries
      .filter((name) => name.startsWith(prefix))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      .map((name) => path.join(directory, name));
    if (files.length === 0) continue;

    const sizes = files.map((file) => fs.statSync(file).size);
    if (sizes.some((size) => size <= 0)) continue;

    return {
      filePath: files.join(","),
      source: new ChunkedFileSource(files, sizes),
    };
  }
  return null;
}

function findArchive(candidates: string[]): ArchiveSource | null {
  const exactPath = candidates.find((candidate) => fs.existsSync(candidate));
  if (exactPath) {
    return { filePath: exactPath, source: new NodeFsSource(exactPath) };
  }
  return findExplicitChunkArchive(candidates) || findChunkedArchive(candidates);
}

export class PmTilesReader {
  private source: Source | null = null;
  private pmtilesInstance: PMTiles | null = null;
  private isLoaded = false;
  private filePath: string;
  private readonly candidatePaths: string[];

  constructor(
    customPath?: string,
    private readonly logger?: Logger,
  ) {
    this.candidatePaths = archiveCandidates(customPath);
    this.filePath = this.candidatePaths[0] || "";
    this.init();
  }

  private init(): void {
    try {
      const archive = findArchive(this.candidatePaths);
      if (!archive) {
        this.source = null;
        this.pmtilesInstance = null;
        this.isLoaded = false;
        this.logger?.debug("Local PMTiles archive not present", { path: this.filePath });
        return;
      }

      this.source = archive.source;
      this.pmtilesInstance = new PMTiles(archive.source);
      this.filePath = archive.filePath;
      this.isLoaded = true;
      this.logger?.info("Loaded local PMTiles vector archive", { path: archive.filePath });
    } catch (err) {
      this.source = null;
      this.pmtilesInstance = null;
      this.isLoaded = false;
      this.logger?.warn("Failed to initialize PMTiles reader", { error: (err as Error).message });
    }
  }

  isAvailable(): boolean {
    if (!this.isLoaded) {
      this.init();
    }
    return this.isLoaded && this.source !== null;
  }

  async getTile(z: number, x: number, y: number): Promise<ArrayBuffer | null> {
    if (!this.isAvailable() || !this.pmtilesInstance) {
      return null;
    }

    try {
      // PMTiles.getZxy() already decompresses the tile according to the
      // archive's tileCompression setting. The returned bytes are raw MVT,
      // so callers must NOT set Content-Encoding: gzip on the HTTP response.
      const response = await this.pmtilesInstance.getZxy(z, x, y);
      if (!response || !response.data) {
        return null;
      }

      return response.data;
    } catch (err) {
      this.logger?.warn("Error reading vector tile from PMTiles", { z, x, y, error: (err as Error).message });
      return null;
    }
  }
}
