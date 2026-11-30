import { describe, it, expect } from "vitest";
import { PassThrough } from "stream";
import { TileController } from "../../src/presentation/controllers/tile.controller";

function createMockResponse() {
  const res: any = {
    statusCode: 200,
    headers: {} as Record<string, string>,
    body: null as any,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    setHeader(key: string, value: string) {
      this.headers[key.toLowerCase()] = value;
      return this;
    },
    send(data: any) {
      this.body = data;
      return this;
    },
    json(data: any) {
      this.body = data;
      return this;
    },
    end(data: any) {
      this.body = typeof data === "string" ? JSON.parse(data) : data;
      return this;
    },
  };
  return res;
}

function createGlyphResponse() {
  const res: any = new PassThrough();
  res.statusCode = 200;
  res.headers = {} as Record<string, string>;
  res.status = (code: number) => {
    res.statusCode = code;
    return res;
  };
  res.setHeader = (key: string, value: string) => {
    res.headers[key.toLowerCase()] = value;
    return res;
  };
  res.send = (data: any) => {
    res.body = data;
    if (Buffer.isBuffer(data)) res.write(data);
    res.end();
    return res;
  };
  return res;
}

function parseLengthDelimitedFields(buffer: Buffer): Array<[number, Buffer]> {
  const fields: Array<[number, Buffer]> = [];
  let offset = 0;
  const readVarint = (): number => {
    let value = 0;
    let shift = 0;
    let byte = 0;
    do {
      byte = buffer[offset++];
      value += (byte & 0x7f) * 2 ** shift;
      shift += 7;
    } while (byte & 0x80);
    return value;
  };
  while (offset < buffer.length) {
    const tag = readVarint();
    const field = tag >> 3;
    const wire = tag & 7;
    if (wire !== 2) throw new Error(`Unexpected protobuf wire type ${wire}`);
    const length = readVarint();
    fields.push([field, buffer.subarray(offset, offset + length)]);
    offset += length;
  }
  return fields;
}

describe("TileController (Self-Hosted Vector & Cached Raster Tiles)", () => {
  const tileController = new TileController();

  it("should return valid MapLibre Style JSON for dark style", async () => {
    const req: any = {
      params: { style: "dark" },
      headers: {},
      get: () => "localhost:8084",
      protocol: "http",
    };
    const res = createMockResponse();

    await tileController.serveStyle(req, res, () => {});

    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.body.version).toBe(8);
    expect(res.body.name).toBe("Open Ethiopia Map - Dark");
    expect(res.body.sources).toBeDefined();
    expect(res.body.layers).toBeDefined();
    expect(res.headers["cache-control"]).toBeDefined();
  });

  it("should reject invalid tile coordinates with 400", async () => {
    const req: any = {
      params: { style: "dark", z: "invalid", x: "10", y: "20.png" },
      query: {},
    };
    const res = createMockResponse();

    await tileController.serve(req, res, () => {});

    expect(res.statusCode).toBe(400);
    expect(res.body).toContain("Invalid tile coordinates");
  });

  it("should reject zoom levels out of range with 400", async () => {
    const req: any = {
      params: { style: "dark", z: "25", x: "10", y: "20.png" },
      query: {},
    };
    const res = createMockResponse();

    await tileController.serve(req, res, () => {});

    expect(res.statusCode).toBe(400);
    expect(res.body).toContain("Zoom level out of range");
  });

  it("should return 404 for vector tiles when archive file is not yet generated", async () => {
    const req: any = {
      params: { z: "12", x: "2345", y: "1560.mvt" },
    };
    const res = createMockResponse();

    await tileController.serveVector(req, res, () => {});

    expect(res.statusCode).toBe(404);
    expect(res.body).toContain("Vector tile not found");
  });

  it("should serve decompressed MVT bytes without a gzip Content-Encoding header", async () => {
    // PMTiles.getZxy() returns already-decompressed data. Advertising gzip
    // here makes browsers fail to decode the tile and leaves the map blank.
    const rawMvt = Buffer.from([0x1a, 0x02, 0x0a, 0x00]);
    const mockReader = {
      getTile: async () => rawMvt.buffer.slice(rawMvt.byteOffset, rawMvt.byteOffset + rawMvt.byteLength),
    };
    const controller = new TileController(undefined, mockReader as any);
    const req: any = { params: { z: "12", x: "2489", y: "1945.mvt" } };
    const res = createMockResponse();

    await controller.serveVector(req, res, () => {});

    expect(res.statusCode).toBe(200);
    expect(res.headers["content-encoding"]).toBeUndefined();
    expect(res.headers["content-type"]).toBe("application/vnd.mapbox-vector-tile");
    expect(Buffer.from(res.body)).toEqual(rawMvt);
  });

  it("should reject glyph requests with an unsafe font stack", async () => {
    const req: any = {
      params: { fontstack: "../secrets", range: "0-255.pbf" },
    };
    const res = createMockResponse();

    await tileController.serveGlyphs(req, res, () => {});

    expect(res.statusCode).toBe(400);
    expect(res.body).toContain("Invalid glyph range");
  });

  it("should reject glyph requests with a malformed range", async () => {
    const req: any = {
      params: { fontstack: "Noto Sans Regular", range: "0-255;rm" },
    };
    const res = createMockResponse();

    await tileController.serveGlyphs(req, res, () => {});

    expect(res.statusCode).toBe(400);
    expect(res.body).toContain("Invalid glyph range");
  });

  it.each(["0-255", "4864-5119"])(
    "should serve the real self-hosted %s glyph range required by map labels",
    async (range) => {
      // An empty stack here still returns 200, but MapLibre has no glyphs to
      // place: POI icons render while every location name stays hidden.
      const req: any = {
        params: { fontstack: "Noto Sans Regular", range: `${range}.pbf` },
      };
      const res = createGlyphResponse();
      const chunks: Buffer[] = [];
      const finished = new Promise<void>((resolve) => res.on("finish", resolve));
      res.on("data", (chunk: Buffer) => chunks.push(chunk));

      await tileController.serveGlyphs(req, res, () => {});
      await finished;

      const body = Buffer.concat(chunks);
      expect(res.statusCode).toBe(200);
      expect(res.headers["x-glyph-source"]).toBe("self-hosted");
      expect(res.headers["content-type"]).toBe("application/x-protobuf");
      expect(body.length).toBeGreaterThan(50_000);

      const stacks = parseLengthDelimitedFields(body);
      expect(stacks).toHaveLength(1);
      const stack = parseLengthDelimitedFields(stacks[0][1]);
      expect(stack.filter(([field]) => field === 3).length).toBeGreaterThan(100);
    },
  );

  it("should serve an empty glyph stack for an unshipped range instead of 404", async () => {
    // OSM names contain CJK/Korean text and punctuation outside the bundled
    // ranges. A 404 for any of them blanks the map at POI zoom levels.
    const req: any = {
      params: { fontstack: "Noto Sans Regular", range: "8192-8447.pbf" },
    };
    const res = createGlyphResponse();
    const chunks: Buffer[] = [];
    const finished = new Promise<void>((resolve) => res.on("finish", resolve));
    res.on("data", (chunk: Buffer) => chunks.push(chunk));

    await tileController.serveGlyphs(req, res, () => {});
    await finished;

    expect(res.statusCode).toBe(200);
    expect(res.headers["x-glyph-source"]).toBe("self-hosted-empty-range");
    expect(res.headers["content-type"]).toBe("application/x-protobuf");

    const stacks = parseLengthDelimitedFields(Buffer.concat(chunks));
    expect(stacks).toHaveLength(1);
    expect(stacks[0][0]).toBe(1);
    const stack = parseLengthDelimitedFields(stacks[0][1]);
    expect(stack.map(([field]) => field)).toEqual([1, 2]);
    expect(stack[0][1].toString("utf8")).toBe("Noto Sans Regular");
    expect(stack[1][1].toString("utf8")).toBe("8192-8447");
  });

  it("should serve the self-hosted POI sprite JSON and PNG", async () => {
    for (const [file, contentType] of [
      ["poi@2x.json", "application/json; charset=utf-8"],
      ["poi@2x.png", "image/png"],
    ]) {
      const req: any = { params: { file } };
      const res = createGlyphResponse();
      const chunks: Buffer[] = [];
      const finished = new Promise<void>((resolve) => res.on("finish", resolve));
      res.on("data", (chunk: Buffer) => chunks.push(chunk));

      await tileController.serveSprite(req, res, () => {});
      await finished;

      expect(res.statusCode).toBe(200);
      expect(res.headers["content-type"]).toBe(contentType);
      expect(res.headers["x-sprite-source"]).toBe("self-hosted");
      expect(Buffer.concat(chunks).length).toBeGreaterThan(0);
    }
  });

  it("should reject path traversal in sprite asset names", async () => {
    const req: any = { params: { file: "../secret@2x.json" } };
    const res = createMockResponse();

    await tileController.serveSprite(req, res, () => {});

    expect(res.statusCode).toBe(400);
    expect(res.body).toContain("Invalid sprite asset");
  });

  function roadLayer(style: any, id: string): any {
    return style.layers.find((layer: any) => layer.id === id);
  }

  function styleRequest(query: Record<string, string> = {}): any {
    return {
      params: { style: "dark" },
      query,
      headers: {},
      get: () => "localhost:8084",
      protocol: "http",
    };
  }

  it("should use one neutral road color by default (mapcn-like)", async () => {
    const controller = new TileController(undefined, { isAvailable: () => true } as any);
    const res = createMockResponse();

    await controller.serveStyle(styleRequest(), res, () => {});

    const uniformRoadIds = [
      "road-service",
      "road-minor",
      "road-secondary-tertiary",
      "road-primary",
      "road-trunk",
      "road-motorway",
    ];
    for (const id of uniformRoadIds) {
      expect(roadLayer(res.body, id).paint["line-color"]).toBe("#414758");
      expect(roadLayer(res.body, id).paint["line-opacity"] ?? 1).toBe(1);
    }
    expect(res.body.metadata["openethiopiamap:main-roads"]).toBe("uniform");
    expect(res.headers["cache-control"]).toContain("no-store");
    // Neutral mapcn-like palette: roads stay uniform, and parks get only a
    // subtle dark-green tint so open/public areas read without bright colors.
    expect(roadLayer(res.body, "water").paint["fill-color"]).toBe("#2c353c");
    expect(roadLayer(res.body, "landuse-park").paint["fill-color"]).toBe("#14201a");
    expect(roadLayer(res.body, "background").paint["background-color"]).toBe("#0e0e0e");
    expect(roadLayer(res.body, "waterway").paint["line-color"]).toBe("#3f5a6d");
  });

  it("should keep explicit showMainRoads=false fully neutral", async () => {
    const controller = new TileController(undefined, { isAvailable: () => true } as any);
    const res = createMockResponse();

    await controller.serveStyle(styleRequest({ showMainRoads: "false" }), res, () => {});

    expect(res.body.metadata["openethiopiamap:main-roads"]).toBe("uniform");
    expect(roadLayer(res.body, "road-motorway").paint["line-color"]).toBe("#414758");
    expect(roadLayer(res.body, "road-primary").paint["line-color"]).toBe("#414758");
  });

  it("should show colored main roads only when showMainRoads=true", async () => {
    const controller = new TileController(undefined, { isAvailable: () => true } as any);
    const res = createMockResponse();

    await controller.serveStyle(styleRequest({ showMainRoads: "true" }), res, () => {});

    expect(roadLayer(res.body, "road-motorway").paint["line-color"]).toBe("#f59e0b");
    expect(roadLayer(res.body, "road-trunk").paint["line-color"]).toBe("#fbbf24");
    expect(roadLayer(res.body, "road-primary").paint["line-color"]).toBe("#38bdf8");
    expect(roadLayer(res.body, "road-secondary-tertiary").paint["line-color"]).toBe("#0284c7");
    expect(roadLayer(res.body, "road-motorway").paint["line-opacity"]).toBe(0.6);
    expect(res.body.metadata["openethiopiamap:main-roads"]).toBe("colored");
  });

  it("should accept mainRoads=true as an alias for showMainRoads", async () => {
    const controller = new TileController(undefined, { isAvailable: () => true } as any);
    const res = createMockResponse();

    await controller.serveStyle(styleRequest({ mainRoads: "true" }), res, () => {});

    expect(roadLayer(res.body, "road-motorway").paint["line-color"]).toBe("#f59e0b");
    expect(res.body.metadata["openethiopiamap:main-roads"]).toBe("colored");
  });
});
