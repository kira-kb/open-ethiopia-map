import { PackManRoute, RouteGeometry } from "../../../../domain/entities";
import { Coordinates, Distance, Duration } from "../../../../domain/value-objects";
import { RoutingError } from "../../../../domain/errors/routing.errors";
import {
  assertFiniteNonNegative,
  assertLineStringCoordinates,
  isValidLineStringCoordinates,
} from "../../../../domain/services/routing/route-response-validation";

interface GraphHopperInstruction {
  text: string;
  distance: number;
  time: number;
  sign?: number;
  geometry?: { type: string; coordinates: [number, number][] };
}

interface GraphHopperPath {
  distance: number;
  time: number;
  points: {
    type: string;
    coordinates: [number, number][];
  };
  instructions?: GraphHopperInstruction[];
}

interface GraphHopperResponse {
  paths?: GraphHopperPath[];
  message?: string;
}

export class GraphHopperRouteMapper {
  map(raw: unknown, providerName: string): PackManRoute[] {
    const response = raw as GraphHopperResponse;

    if (!Array.isArray(response?.paths) || response.paths.length === 0) {
      throw new RoutingError(
        "PROVIDER_RESPONSE_INVALID",
        `GraphHopper routing failed: ${response?.message || "no paths returned"}`,
        502,
        { message: response?.message },
      );
    }

    return response.paths.map((path, idx) => {
      assertFiniteNonNegative(path.distance, "GraphHopper route distance");
      assertFiniteNonNegative(path.time, "GraphHopper route duration");

      if (path.points?.type && path.points.type !== "LineString") {
        throw new RoutingError(
          "PROVIDER_RESPONSE_INVALID",
          "GraphHopper response has unsupported geometry type",
          502,
          { type: path.points.type },
        );
      }

      const coords = assertLineStringCoordinates(path.points?.coordinates, "GraphHopper route geometry");

      for (const step of path.instructions || []) {
        assertFiniteNonNegative(step.distance, "GraphHopper step distance");
        assertFiniteNonNegative(step.time, "GraphHopper step duration");
        if (step.text === undefined || step.text === null) {
          throw new RoutingError(
            "PROVIDER_RESPONSE_INVALID",
            "GraphHopper response has an invalid instruction",
            502,
          );
        }
      }

      return new PackManRoute(
        `route_${providerName}_${idx}`,
        { type: "LineString", coordinates: coords },
        new Distance(path.distance, "m"),
        new Duration(path.time / 1000, "s"),
        [
          { index: 0, coordinates: new Coordinates(coords[0][1], coords[0][0]) },
          {
            index: 1,
            coordinates: new Coordinates(
              coords[coords.length - 1][1],
              coords[coords.length - 1][0],
            ),
          },
        ],
        providerName,
        (path.instructions || []).map((step) => ({
          instruction: step.text,
          distance: new Distance(step.distance, "m"),
          duration: new Duration(step.time / 1000, "s"),
          type: "turn",
          modifier: String(step.sign || 0),
          geometry: {
            type: "LineString",
            coordinates: isValidLineStringCoordinates(step.geometry?.coordinates)
              ? step.geometry.coordinates
              : coords,
          } as RouteGeometry,
        })),
      );
    });
  }
}
