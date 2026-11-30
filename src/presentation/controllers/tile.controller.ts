import fs from "fs";
import path from "path";
import { Request, Response, NextFunction } from "express";
import { IMetricsRegistry, Logger } from "../../domain/interfaces";
import { config } from "../../infrastructure/config";
import {
  CachedTile,
  detectTileContentType,
} from "../../infrastructure/cache/disk-tile-cache";
import { incrementMetric } from "../../infrastructure/metrics/safe-metrics";
import { PmTilesReader } from "../../infrastructure/tiles/pmtiles.reader";
import { generateVectorStyle } from "./vector-styles";

const TILE_SERVERS: Record<string, (z: string, x: string, y: string) => string> = {
  dark: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/${z}/${y}/${x}`,
  light: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/${z}/${y}/${x}`,
  voyager: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`,
  street: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`,
  osm: (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`,
  standard: (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`,
  satellite: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
  topo: (z, x, y) => `https://a.tile.opentopomap.org/${z}/${x}/${y}.png`,
};

/**
 * Explicit paths let Vercel's Node File Trace bundle the generated sprite
 * atlas. Dynamic names resolved inside serveSprite are not discoverable.
 */
const SPRITE_ASSET_PATHS = [
  path.join(process.cwd(), "assets", "sprites", "poi.json"),
  path.join(process.cwd(), "assets", "sprites", "poi.png"),
  path.resolve(__dirname, "../../../assets", "sprites", "poi.json"),
  path.resolve(__dirname, "../../../assets", "sprites", "poi.png"),
];

/**
 * Explicit glyph paths let Vercel's Node File Trace bundle the checked-in
 * font ranges. serveGlyphs builds its lookup path from request input, so the
 * dynamic path alone is not discoverable by the bundler. Without these static
 * paths the endpoint serves an empty glyph stack and MapLibre skips every
 * text label while still drawing POI icons.
 */
const GLYPH_ASSET_PATHS = [
  path.join(process.cwd(), "assets", "fonts", "Noto Sans Regular", "0-255.pbf"),
  path.join(process.cwd(), "assets", "fonts", "Noto Sans Regular", "256-511.pbf"),
  path.join(process.cwd(), "assets", "fonts", "Noto Sans Regular", "512-767.pbf"),
  path.join(process.cwd(), "assets", "fonts", "Noto Sans Regular", "768-1023.pbf"),
  path.join(process.cwd(), "assets", "fonts", "Noto Sans Regular", "1024-1279.pbf"),
  path.join(process.cwd(), "assets", "fonts", "Noto Sans Regular", "1280-1535.pbf"),
  path.join(process.cwd(), "assets", "fonts", "Noto Sans Regular", "1536-1791.pbf"),
  path.join(process.cwd(), "assets", "fonts", "Noto Sans Regular", "1792-2047.pbf"),
  path.join(process.cwd(), "assets", "fonts", "Noto Sans Regular", "2048-2303.pbf"),
  path.join(process.cwd(), "assets", "fonts", "Noto Sans Regular", "2304-2559.pbf"),
  path.join(process.cwd(), "assets", "fonts", "Noto Sans Regular", "2560-2815.pbf"),
  path.join(process.cwd(), "assets", "fonts", "Noto Sans Regular", "2816-3071.pbf"),
  path.join(process.cwd(), "assets", "fonts", "Noto Sans Regular", "3072-3327.pbf"),
  path.join(process.cwd(), "assets", "fonts", "Noto Sans Regular", "3328-3583.pbf"),
  path.join(process.cwd(), "assets", "fonts", "Noto Sans Regular", "3584-3839.pbf"),
  path.join(process.cwd(), "assets", "fonts", "Noto Sans Regular", "3840-4095.pbf"),
  path.join(process.cwd(), "assets", "fonts", "Noto Sans Regular", "4096-4351.pbf"),
  path.join(process.cwd(), "assets", "fonts", "Noto Sans Regular", "4352-4607.pbf"),
  path.join(process.cwd(), "assets", "fonts", "Noto Sans Regular", "4608-4863.pbf"),
  path.join(process.cwd(), "assets", "fonts", "Noto Sans Regular", "4864-5119.pbf"),
  path.resolve(__dirname, "../../../assets", "fonts", "Noto Sans Regular", "0-255.pbf"),
  path.resolve(__dirname, "../../../assets", "fonts", "Noto Sans Regular", "256-511.pbf"),
  path.resolve(__dirname, "../../../assets", "fonts", "Noto Sans Regular", "512-767.pbf"),
  path.resolve(__dirname, "../../../assets", "fonts", "Noto Sans Regular", "768-1023.pbf"),
  path.resolve(__dirname, "../../../assets", "fonts", "Noto Sans Regular", "1024-1279.pbf"),
  path.resolve(__dirname, "../../../assets", "fonts", "Noto Sans Regular", "1280-1535.pbf"),
  path.resolve(__dirname, "../../../assets", "fonts", "Noto Sans Regular", "1536-1791.pbf"),
  path.resolve(__dirname, "../../../assets", "fonts", "Noto Sans Regular", "1792-2047.pbf"),
  path.resolve(__dirname, "../../../assets", "fonts", "Noto Sans Regular", "2048-2303.pbf"),
  path.resolve(__dirname, "../../../assets", "fonts", "Noto Sans Regular", "2304-2559.pbf"),
  path.resolve(__dirname, "../../../assets", "fonts", "Noto Sans Regular", "2560-2815.pbf"),
  path.resolve(__dirname, "../../../assets", "fonts", "Noto Sans Regular", "2816-3071.pbf"),
  path.resolve(__dirname, "../../../assets", "fonts", "Noto Sans Regular", "3072-3327.pbf"),
  path.resolve(__dirname, "../../../assets", "fonts", "Noto Sans Regular", "3328-3583.pbf"),
  path.resolve(__dirname, "../../../assets", "fonts", "Noto Sans Regular", "3584-3839.pbf"),
  path.resolve(__dirname, "../../../assets", "fonts", "Noto Sans Regular", "3840-4095.pbf"),
  path.resolve(__dirname, "../../../assets", "fonts", "Noto Sans Regular", "4096-4351.pbf"),
  path.resolve(__dirname, "../../../assets", "fonts", "Noto Sans Regular", "4352-4607.pbf"),
  path.resolve(__dirname, "../../../assets", "fonts", "Noto Sans Regular", "4608-4863.pbf"),
  path.resolve(__dirname, "../../../assets", "fonts", "Noto Sans Regular", "4864-5119.pbf"),
];

function parseBooleanParam(value: unknown): boolean {
  const raw = Array.isArray(value) ? value[0] : value;
  return String(raw ?? "").toLowerCase() === "true";
}

function encodeProtobufVarint(value: number): Buffer {
  const bytes: number[] = [];
  let remaining = value;
  while (remaining >= 0x80) {
    bytes.push((remaining & 0x7f) | 0x80);
    remaining = Math.floor(remaining / 128);
  }
  bytes.push(remaining);
  return Buffer.from(bytes);
}

function encodeLengthDelimitedField(field: number, payload: Buffer): Buffer {
  return Buffer.concat([
    encodeProtobufVarint((field << 3) | 2),
    encodeProtobufVarint(payload.length),
    payload,
  ]);
}

/**
 * MapLibre aborts symbol placement for an entire vector tile when a requested
 * glyph range returns 404. The bundled font covers Latin, Amharic and common
 * ranges, but OSM names also contain CJK/Korean text and punctuation outside
 * that set. Returning a valid empty glyph stack makes those labels get skipped
 * instead of blanking every layer on the map.
 */
export function buildEmptyGlyphPbf(fontstack: string, range: string): Buffer {
  const stack = Buffer.concat([
    encodeLengthDelimitedField(1, Buffer.from(fontstack, "utf8")),
    encodeLengthDelimitedField(2, Buffer.from(range, "utf8")),
  ]);
  return encodeLengthDelimitedField(1, stack);
}

export interface RasterTileCache {
  get(key: string): Promise<CachedTile | null>;
  set(key: string, body: Buffer): Promise<void>;
}

export class TileController {
  private readonly pmTilesReader: PmTilesReader;

  constructor(
    private readonly logger?: Logger,
    pmTilesReader?: PmTilesReader,
    private readonly metrics?: IMetricsRegistry,
    private readonly tileCache?: RasterTileCache,
  ) {
    this.pmTilesReader = pmTilesReader || new PmTilesReader(undefined, logger);
  }

  private recordCacheResult(result: "hit" | "miss" | "unavailable", style: string): void {
    incrementMetric(this.metrics, "map_raster_tile_cache", { result, style });
  }

  /**
   * Serve Self-Hosted Vector Tiles (MVT) from local PMTiles archive
   * GET /api/v1/map/tiles/vector/:z/:x/:y.(mvt|pbf)
   */
  async serveVector(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const z = String(req.params.z || "");
      const x = String(req.params.x || "");
      const y = String(req.params.y || "").replace(/\.(mvt|pbf)$/i, "");

      if (!/^\d+$/.test(z) || !/^\d+$/.test(x) || !/^\d+$/.test(y)) {
        res.status(400).send("Invalid vector tile coordinates");
        return;
      }

      const zNum = parseInt(z, 10);
      const xNum = parseInt(x, 10);
      const yNum = parseInt(y, 10);

      if (zNum < 0 || zNum > 20) {
        res.status(400).send("Zoom level out of range");
        return;
      }

      const tile = await this.pmTilesReader.getTile(zNum, xNum, yNum);
      if (!tile) {
        res.status(404).send("Vector tile not found");
        return;
      }

      // PmTilesReader returns already-decompressed MVT bytes. Setting
      // Content-Encoding: gzip here makes the browser try to gunzip raw
      // protobuf data, which fails silently and leaves the map blank.
      res.setHeader("Content-Type", "application/vnd.mapbox-vector-tile");
      res.setHeader("Cache-Control", "public, max-age=2592000, immutable");
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("X-Tile-Source", "self-hosted-pmtiles");
      res.send(Buffer.from(tile));
    } catch (err) {
      next(err);
    }
  }

  /**
   * Serve Raster Tiles with a bounded write-through disk cache.
   * GET /api/v1/map/tiles/:style/:z/:x/:y.png
   */
  async serve(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const z = String(req.params.z || "");
      const x = String(req.params.x || "");
      const y = String(req.params.y || "").replace(/\.(png|jpg|jpeg)$/i, "");
      const style = String(req.params.style || req.query.style || "dark").toLowerCase();

      if (!/^\d+$/.test(z) || !/^\d+$/.test(x) || !/^\d+$/.test(y)) {
        res.status(400).send("Invalid tile coordinates");
        return;
      }

      const zNum = parseInt(z, 10);
      if (zNum < 0 || zNum > 20) {
        res.status(400).send("Zoom level out of range");
        return;
      }
      const maxCoordinate = 2 ** zNum - 1;
      const xNum = parseInt(x, 10);
      const yNum = parseInt(y, 10);
      if (xNum > maxCoordinate || yNum > maxCoordinate) {
        res.status(400).send("Tile coordinates out of range");
        return;
      }
      if (!Object.prototype.hasOwnProperty.call(TILE_SERVERS, style)) {
        res.status(400).send("Unknown tile style");
        return;
      }

      // Priority 1: operator-managed local tiles are never evicted by the cache.
      const localCustomTile = path.join(process.cwd(), "data", "tiles", style, z, x, `${y}.png`);
      if (fs.existsSync(localCustomTile)) {
        res.setHeader("Content-Type", "image/png");
        res.setHeader("Cache-Control", "public, max-age=2592000, immutable");
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("X-Tile-Source", "self-hosted-disk-cache");
        fs.createReadStream(localCustomTile).pipe(res);
        return;
      }

      // Priority 2: bounded cache. Cache failures degrade to upstream fetch.
      const cacheKey = `${style}:${zNum}:${xNum}:${yNum}`;
      if (this.tileCache) {
        try {
          const cached = await this.tileCache.get(cacheKey);
          if (cached) {
            this.recordCacheResult("hit", style);
            res.setHeader("Content-Type", cached.contentType);
            res.setHeader("Cache-Control", "public, max-age=2592000, immutable");
            res.setHeader("Access-Control-Allow-Origin", "*");
            res.setHeader("X-Tile-Source", "write-through-cache");
            res.setHeader("X-Tile-Cache-Status", "hit");
            res.send(cached.body);
            return;
          }
        } catch (err) {
          this.logger?.warn("Raster tile cache read failed", { error: (err as Error).message });
        }
      }

      // Priority 3: validated upstream fetch with explicit timeout and failure states.
      const targetUrl = TILE_SERVERS[style](z, x, y);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), config.tiles.upstreamTimeoutMs);

      try {
        let response: globalThis.Response;
        try {
          response = await fetch(targetUrl, {
            signal: controller.signal,
            headers: {
              "User-Agent": "OpenEthiopiaMap/1.0 (https://open-ethiopia-map-isf6.vercel.app)",
              Accept: "image/png,image/jpeg",
            },
          });
        } catch (err) {
          const aborted = controller.signal.aborted;
          this.logger?.warn("Raster tile upstream request failed", {
            style,
            error: (err as Error).message,
            aborted,
          });
          this.recordCacheResult("unavailable", style);
          res.status(aborted ? 504 : 502).send(aborted ? "Tile upstream timeout" : "Tile upstream unavailable");
          return;
        }

        if (!response.ok) {
          this.recordCacheResult("unavailable", style);
          res.status(response.status).send("Tile not available");
          return;
        }

        const declaredLength = Number(response.headers.get("content-length"));
        if (Number.isFinite(declaredLength) && declaredLength > config.tiles.cache.maxObjectBytes) {
          await response.body?.cancel();
          this.recordCacheResult("unavailable", style);
          res.status(502).send("Tile upstream payload too large");
          return;
        }

        const body = Buffer.from(await response.arrayBuffer());
        const contentType = detectTileContentType(body);
        if (!contentType || body.length > config.tiles.cache.maxObjectBytes) {
          this.recordCacheResult("unavailable", style);
          res.status(502).send("Invalid tile response from upstream");
          return;
        }

        if (this.tileCache) {
          try {
            await this.tileCache.set(cacheKey, body);
          } catch (err) {
            this.logger?.warn("Raster tile cache write failed", { error: (err as Error).message });
          }
        }

        this.recordCacheResult(this.tileCache ? "miss" : "unavailable", style);
        res.setHeader("Content-Type", contentType);
        res.setHeader("Cache-Control", "public, max-age=2592000, immutable");
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("X-Tile-Source", "write-through-cache");
        res.setHeader("X-Tile-Cache-Status", this.tileCache ? "miss" : "unavailable");
        res.send(body);
      } finally {
        clearTimeout(timeout);
      }
    } catch (err) {
      next(err);
    }
  }

  /**
   * Serve self-hosted font glyph PBFs used by MapLibre symbol layers.
   * GET /api/v1/map/fonts/:fontstack/:range.pbf
   */
  async serveGlyphs(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const fontstack = String(req.params.fontstack || "");
      const range = String(req.params.range || "").replace(/\.pbf$/i, "");

      // Glyph paths are built from request input: allow only plain font names
      // and numeric ranges so path traversal cannot escape the font directory.
      if (!/^[A-Za-z0-9 _-]+$/.test(fontstack) || !/^\d+-\d+$/.test(range)) {
        res.status(400).send("Invalid glyph range");
        return;
      }

      const relative = path.join("fonts", fontstack, `${range}.pbf`);
      const glyphPath = [
        ...GLYPH_ASSET_PATHS.filter((candidate) => candidate.endsWith(relative)),
        path.join(process.cwd(), "assets", relative),
        path.join("/app", "assets", relative),
        path.resolve(__dirname, "../../../assets", relative),
      ].find((candidate) => fs.existsSync(candidate));

      if (!glyphPath) {
        // Never 404: unsupported scripts and punctuation must not take down
        // the whole vector tile. Serve an empty stack so MapLibre simply
        // omits those labels while every other layer keeps rendering.
        res.setHeader("Content-Type", "application/x-protobuf");
        res.setHeader("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("X-Glyph-Source", "self-hosted-empty-range");
        res.send(buildEmptyGlyphPbf(fontstack, range));
        return;
      }

      res.setHeader("Content-Type", "application/x-protobuf");
      res.setHeader("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("X-Glyph-Source", "self-hosted");
      fs.createReadStream(glyphPath).pipe(res);
    } catch (err) {
      next(err);
    }
  }

  /**
   * Serve the self-hosted POI sprite used by MapLibre symbol layers.
   * MapLibre adds `@2x` for high-DPI screens; the generated sheet is already
   * a 2x atlas, so both names resolve to the same local files.
   * GET /api/v1/map/sprites/:file
   */
  async serveSprite(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const requested = String(req.params.file || "");
      const match = /^([A-Za-z0-9_-]+)(?:@2x)?\.(json|png)$/.exec(requested);
      if (!match) {
        res.status(400).send("Invalid sprite asset");
        return;
      }

      const [, name, extension] = match;
      const fileName = `${name}.${extension}`;
      const spritePath = [
        ...SPRITE_ASSET_PATHS.filter((candidate) => candidate.endsWith(fileName)),
        path.join(process.cwd(), "assets", "sprites", fileName),
        path.join("/app", "assets", "sprites", fileName),
        path.resolve(__dirname, "../../../assets", "sprites", fileName),
      ].find((candidate) => fs.existsSync(candidate));

      if (!spritePath) {
        res.status(404).send("Sprite asset not found");
        return;
      }

      res.setHeader("Content-Type", extension === "json" ? "application/json; charset=utf-8" : "image/png");
      res.setHeader("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("X-Sprite-Source", "self-hosted");
      fs.createReadStream(spritePath).pipe(res);
    } catch (err) {
      next(err);
    }
  }

  /**
   * Send a style document without Express' automatic ETag/freshness handling.
   * Styles vary by lang and showMainRoads; a conditional 304 can reuse a stale
   * variant and leave the browser showing the wrong (or blank) style.
   */
  private sendStyleDocument(res: Response, style: any): void {
    res.end(JSON.stringify(style));
  }

  async serveStyle(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const rawStyle = String(req.params.style || "dark").replace(/\.json$/i, "").toLowerCase();
      const style = TILE_SERVERS[rawStyle] ? rawStyle : "dark";
      const lang = (String(req.query?.lang || "default").toLowerCase() as "en" | "am" | "default");
      // Road hierarchy colors are opt-in. Accepted aliases keep older links working.
      const showMainRoads =
        parseBooleanParam(req.query?.showMainRoads) ||
        parseBooleanParam(req.query?.mainRoads) ||
        parseBooleanParam(req.query?.roadColors);

      const protocol = (req.headers["x-forwarded-proto"] as string) || req.protocol || "http";
      const host = req.get("host") || "localhost:8084";
      const baseUrl = `${protocol}://${host}`;

      const hasVectorTiles = this.pmTilesReader.isAvailable();

      res.setHeader("Content-Type", "application/json; charset=utf-8");
      // Style output depends on query params (lang + road variant). Browsers
      // must not reuse or revalidate a previous variant, otherwise toggling
      // showMainRoads can leave a stale/blank style in the client.
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
      res.setHeader("Pragma", "no-cache");
      res.setHeader("Access-Control-Allow-Origin", "*");

      if (hasVectorTiles) {
        const vectorStyle = generateVectorStyle({ baseUrl, style, lang, showMainRoads });
        this.sendStyleDocument(res, vectorStyle);
        return;
      }

      const backgroundColors: Record<string, string> = {
        dark: "#0f172a",
        light: "#f8fafc",
        voyager: "#e2e8f0",
        osm: "#e5e7eb",
        standard: "#e5e7eb",
      };

      const styleSpec = {
        version: 8,
        name: `Open Ethiopia Map - ${style.charAt(0).toUpperCase() + style.slice(1)}`,
        metadata: {
          "openethiopiamap:version": "1.0.0",
          "openethiopiamap:style": style,
          "openethiopiamap:source-type": "raster",
        },
        sources: {
          "ethiopia-raster-tiles": {
            type: "raster",
            tiles: [`${baseUrl}/api/v1/map/tiles/${style}/{z}/{x}/{y}.png`],
            tileSize: 256,
            attribution: "Open Ethiopia Map",
            minzoom: 0,
            maxzoom: 19,
          },
        },
        layers: [
          {
            id: "background",
            type: "background",
            paint: { "background-color": backgroundColors[style] || "#0f172a" },
          },
          {
            id: "ethiopia-base-tiles",
            type: "raster",
            source: "ethiopia-raster-tiles",
            minzoom: 0,
            maxzoom: 19,
          },
        ],
      };

      this.sendStyleDocument(res, styleSpec);
    } catch (err) {
      next(err);
    }
  }
}
