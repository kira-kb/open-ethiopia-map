import { afterEach, describe, it, expect, vi } from "vitest";
import { MapMatchUseCase } from "../../src/application/use-cases/map-match.use-case";
import { MapMatchController } from "../../src/presentation/controllers/map-match.controller";

function createMockResponse() {
  const res: any = {
    statusCode: 200,
    body: null as any,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(data: any) {
      this.body = data;
      return this;
    },
  };
  return res;
}

describe("MapMatchController (Snap-to-Roads)", () => {
  const useCase = new MapMatchUseCase();
  const controller = new MapMatchController(useCase);

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("should accept valid GPS trace and return matched coordinates", async () => {
    vi.stubGlobal("fetch", async () => ({
      ok: true,
      json: async () => ({
        code: "Ok",
        matchings: [{
          confidence: 0.92,
          distance: 420,
          duration: 90,
          geometry: { type: "LineString", coordinates: [[38.7615, 9.0102], [38.7613, 9.0109], [38.7612, 9.0115]] },
        }],
        tracepoints: [
          { matchings_index: 0 },
          { matchings_index: 0 },
          { matchings_index: 0 },
        ],
      }),
    }));

    const req: any = {
      body: {
        profile: "driving",
        coordinates: [
          [38.7615, 9.0102],
          [38.7613, 9.0109],
          [38.7612, 9.0115],
        ],
      },
    };
    const res = createMockResponse();

    await controller.match(req, res, () => {});

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.matchedCoordinates).toBeDefined();
    expect(res.body.data.matchedCoordinates.length).toBeGreaterThanOrEqual(3);
    expect(res.body.data.confidence).toBeGreaterThan(0.5);
  });

  it("does not send cycling or walking traces to the motorized OSRM graph", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const coordinates: [number, number][] = [[38.7615, 9.0102], [38.7613, 9.0109]];

    for (const profile of ["cycling", "walking", "bike", "foot"]) {
      const req: any = { body: { profile, coordinates } };
      const res = createMockResponse();

      await controller.match(req, res, () => {});

      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(false);
      expect(res.body.data.status).toBe("unavailable");
      expect(res.body.data.reason).toBe("PROFILE_NOT_SUPPORTED");
      expect(["cycling", "walking"]).toContain(res.body.data.profile);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("should reject payload with fewer than 2 points with 400", async () => {
    const req: any = {
      body: {
        profile: "driving",
        coordinates: [[38.7615, 9.0102]], // Only 1 point
      },
    };
    const res = createMockResponse();

    await controller.match(req, res, () => {});

    expect(res.statusCode).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it("should reject invalid coordinates out of range with 400", async () => {
    const req: any = {
      body: {
        profile: "driving",
        coordinates: [
          [200, 9.0102], // Invalid longitude 200
          [38.7613, 9.0109],
        ],
      },
    };
    const res = createMockResponse();

    await controller.match(req, res, () => {});

    expect(res.statusCode).toBe(400);
    expect(res.body.success).toBe(false);
  });
});
