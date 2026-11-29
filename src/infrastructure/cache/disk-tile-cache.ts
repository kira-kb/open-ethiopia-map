import { randomUUID } from "crypto";
import fs from "fs";
import path from "path";

import { Logger } from "../../domain/interfaces";

export type TileContentType = "image/png" | "image/jpeg";

export interface CachedTile {
  body: Buffer;
  contentType: TileContentType;
}

export interface DiskTileCacheOptions {
  directory: string;
  maxBytes: number;
  maxFiles: number;
  ttlMs: number;
  maxObjectBytes: number;
}

export interface TileCacheStats {
  files: number;
  bytes: number;
  directory: string;
}

interface CachedFile {
  filePath: string;
  size: number;
  accessedAt: number;
  createdAt: number;
}

const CACHE_KEY = /^([a-z]+):(\d{1,2}):(\d{1,10}):(\d{1,10})$/;

export function detectTileContentType(buffer: Buffer): TileContentType | null {
  if (buffer.length < 16) return null;
  if (
    buffer[0] === 0x89 &&
    buffer.toString("ascii", 1, 4) === "PNG" &&
    buffer.toString("ascii", 12, 16) === "IHDR"
  ) {
    return "image/png";
  }
  if (
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[buffer.length - 2] === 0xff &&
    buffer[buffer.length - 1] === 0xd9
  ) {
    return "image/jpeg";
  }
  return null;
}

function isMissing(err: unknown): boolean {
  return typeof err === "object" && err !== null && "code" in err && (err as { code?: string }).code === "ENOENT";
}

async function walkTiles(directory: string): Promise<CachedFile[]> {
  let entries: fs.Dirent[];
  try {
    entries = await fs.promises.readdir(directory, { withFileTypes: true });
  } catch (err) {
    if (isMissing(err)) return [];
    throw err;
  }

  const result: CachedFile[] = [];
  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      result.push(...(await walkTiles(entryPath)));
      continue;
    }
    if (!entry.isFile() || !entry.name.endsWith(".tile")) continue;
    const stat = await fs.promises.stat(entryPath);
    result.push({
      filePath: entryPath,
      size: stat.size,
      accessedAt: stat.atimeMs,
      createdAt: stat.mtimeMs,
    });
  }
  return result;
}

/**
 * Bounded raster tile disk cache. Metadata is derived from file stats, so a
 * corrupt or missing index file can never make the cache unbounded. Eviction
 * prefers expired files, then least-recently-accessed files.
 */
export class DiskTileCache {
  private readonly directory: string;
  private initialized = false;
  private files = 0;
  private bytes = 0;
  private chain: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly options: DiskTileCacheOptions,
    private readonly logger?: Logger,
  ) {
    this.directory = path.resolve(options.directory);
  }

  private serialize<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.chain.then(operation, operation);
    this.chain = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  private fileFor(key: string): string {
    const match = CACHE_KEY.exec(key);
    if (!match) throw new Error("Invalid tile cache key");
    const [, style, z, x, y] = match;
    return path.resolve(this.directory, style, z, x, `${y}.tile`);
  }

  private async ensureInitialized(): Promise<void> {
    if (this.initialized) return;
    const files = await walkTiles(this.directory);
    this.files = files.length;
    this.bytes = files.reduce((sum, file) => sum + file.size, 0);
    this.initialized = true;
  }

  private async removeFile(file: CachedFile): Promise<void> {
    try {
      await fs.promises.unlink(file.filePath);
      this.files = Math.max(0, this.files - 1);
      this.bytes = Math.max(0, this.bytes - file.size);
    } catch (err) {
      if (!isMissing(err)) {
        this.logger?.warn("Failed to evict cached tile", { error: (err as Error).message });
      }
    }
  }

  private async evictIfNeeded(): Promise<void> {
    const now = Date.now();
    const overLimit = this.files > this.options.maxFiles || this.bytes > this.options.maxBytes;
    if (!overLimit) return;

    const files = await walkTiles(this.directory);
    files.sort((a, b) => {
      const aExpired = a.createdAt + this.options.ttlMs <= now ? 0 : 1;
      const bExpired = b.createdAt + this.options.ttlMs <= now ? 0 : 1;
      return aExpired - bExpired || a.accessedAt - b.accessedAt;
    });

    let filesCount = files.length;
    let bytes = files.reduce((sum, file) => sum + file.size, 0);
    let index = 0;
    for (; index < files.length; index += 1) {
      const expired = files[index].createdAt + this.options.ttlMs <= now;
      if (!expired && filesCount <= this.options.maxFiles && bytes <= this.options.maxBytes) break;
      try {
        await fs.promises.unlink(files[index].filePath);
      } catch (err) {
        if (!isMissing(err)) {
          this.logger?.warn("Failed to evict cached tile", { error: (err as Error).message });
        }
      }
      filesCount -= 1;
      bytes -= files[index].size;
    }

    this.files = Math.max(0, filesCount);
    this.bytes = Math.max(0, bytes);
  }

  async get(key: string): Promise<CachedTile | null> {
    return this.serialize(async () => {
      await this.ensureInitialized();
      const filePath = this.fileFor(key);
      let stat: fs.Stats;
      try {
        stat = await fs.promises.stat(filePath);
      } catch (err) {
        if (isMissing(err)) return null;
        throw err;
      }

      if (stat.mtimeMs + this.options.ttlMs <= Date.now()) {
        await this.removeFile({ filePath, size: stat.size, accessedAt: stat.atimeMs, createdAt: stat.mtimeMs });
        return null;
      }

      let body: Buffer;
      try {
        body = await fs.promises.readFile(filePath);
      } catch (err) {
        if (!isMissing(err)) {
          this.logger?.warn("Failed to read cached tile", { error: (err as Error).message });
        }
        await this.removeFile({ filePath, size: stat.size, accessedAt: stat.atimeMs, createdAt: stat.mtimeMs });
        return null;
      }

      const contentType = detectTileContentType(body);
      if (!contentType || body.length > this.options.maxObjectBytes) {
        await this.removeFile({ filePath, size: stat.size, accessedAt: stat.atimeMs, createdAt: stat.mtimeMs });
        return null;
      }

      try {
        const now = new Date();
        await fs.promises.utimes(filePath, now, now);
      } catch (err) {
        this.logger?.debug("Failed to refresh cached tile access time", { error: (err as Error).message });
      }

      return { body, contentType };
    });
  }

  async set(key: string, body: Buffer): Promise<void> {
    return this.serialize(async () => {
      await this.ensureInitialized();
      if (!detectTileContentType(body) || body.length === 0 || body.length > this.options.maxObjectBytes || body.length > this.options.maxBytes) {
        throw new Error("Invalid tile payload");
      }

      const filePath = this.fileFor(key);
      await fs.promises.mkdir(path.dirname(filePath), { recursive: true });

      let existed = true;
      let previousSize = 0;
      try {
        previousSize = (await fs.promises.stat(filePath)).size;
      } catch (err) {
        if (!isMissing(err)) throw err;
        existed = false;
      }

      const tempPath = `${filePath}.${randomUUID()}.tmp`;
      try {
        await fs.promises.writeFile(tempPath, body);
        await fs.promises.rename(tempPath, filePath);
      } catch (err) {
        await fs.promises.rm(tempPath, { force: true }).catch(() => undefined);
        throw err;
      }

      if (!existed) this.files += 1;
      this.bytes = Math.max(0, this.bytes - previousSize + body.length);
      await this.evictIfNeeded();
    });
  }

  async stats(): Promise<TileCacheStats> {
    return this.serialize(async () => {
      await this.ensureInitialized();
      return { files: this.files, bytes: this.bytes, directory: this.directory };
    });
  }
}
