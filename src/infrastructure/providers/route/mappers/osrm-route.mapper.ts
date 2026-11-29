import { PackManRoute, RouteGeometry } from "../../../../domain/entities";
import { Coordinates, Distance, Duration } from "../../../../domain/value-objects";
import { ManeuverLocalizer } from "../../../../domain/services/routing/maneuver-localizer";
import { RoutingError } from "../../../../domain/errors/routing.errors";
import {
  assertCoordinatePair,
  assertFiniteNonNegative,
  assertLineStringCoordinates,
  isValidLineStringCoordinates,
} from "../../../../domain/services/routing/route-response-validation";

interface OsrmResponse {
  code: string;
  routes?: Array<{
    geometry: {
      type: string;
      coordinates: [number, number][];
    };
    legs: Array<{
      steps: Array<{
        driving_side: string;
        geometry: { type: string; coordinates: [number, number][] };
        mode: string;
        duration: number;
        maneuver: {
          bearing_after: number;
          bearing_before: number;
          location: [number, number];
          modifier: string;
          type: string;
        };
        weight: number;
        distance: number;
        name: string;
      }>;
      summary: string;
      weight: number;
      duration: number;
      distance: number;
    }>;
    weight_name: string;
    weight: number;
    duration: number;
    distance: number;
  }>;
  waypoints: Array<{
    hint: string;
    location: [number, number];
    name: string;
    distance: number;
  }>;
}

export class OsrmRouteMapper {
  map(raw: unknown, providerName: string, lang: "en" | "am" = "en"): PackManRoute[] {
    const response = raw as OsrmResponse;

    if (response?.code !== "Ok") {
      throw new RoutingError(
        "PROVIDER_RESPONSE_INVALID",
        `OSRM routing failed with code "${response?.code || "unknown"}"`,
        502,
        { code: response?.code },
      );
    }

    if (!Array.isArray(response.routes) || response.routes.length === 0) {
      throw new RoutingError("NO_ROUTE", "OSRM found no route", 404);
    }

    if (!Array.isArray(response.waypoints) || response.waypoints.length < 2) {
      throw new RoutingError(
        "PROVIDER_RESPONSE_INVALID",
        "OSRM response has invalid waypoints",
        502,
      );
    }

    return response.routes.map((route, idx) => {
      assertFiniteNonNegative(route.distance, "OSRM route distance");
      assertFiniteNonNegative(route.duration, "OSRM route duration");

      const coords = assertLineStringCoordinates(route.geometry?.coordinates, "OSRM route geometry");
      if (route.geometry.type !== "LineString") {
        throw new RoutingError(
          "PROVIDER_RESPONSE_INVALID",
          "OSRM response has unsupported geometry type",
          502,
          { type: route.geometry.type },
        );
      }

      const waypoints = response.waypoints.map((wp, i) => {
        const loc = assertCoordinatePair(wp.location, `OSRM waypoint ${i}`);
        if (wp.distance !== undefined && wp.distance !== null) {
          assertFiniteNonNegative(wp.distance, `OSRM waypoint ${i} snap distance`);
        }
        return {
          index: i,
          coordinates: new Coordinates(loc[1], loc[0]),
          snapDistance: typeof wp.distance === "number" ? wp.distance : undefined,
        };
      });

      const steps = (route.legs?.[0]?.steps || []).map((step) => {
        assertFiniteNonNegative(step.distance, "OSRM step distance");
        assertFiniteNonNegative(step.duration, "OSRM step duration");
        if (!isValidLineStringCoordinates(step.geometry?.coordinates)) {
          throw new RoutingError(
            "PROVIDER_RESPONSE_INVALID",
            "OSRM response has invalid step geometry",
            502,
          );
        }

        return {
          instruction: ManeuverLocalizer.format(
            {
              type: step.maneuver?.type || "",
              modifier: step.maneuver?.modifier || "",
              name: step.name || "",
            },
            lang,
          ),
          distance: new Distance(step.distance, "m"),
          duration: new Duration(step.duration, "s"),
          type: step.maneuver?.type || "",
          modifier: step.maneuver?.modifier || "",
          geometry: step.geometry as RouteGeometry,
        };
      });

      return new PackManRoute(
        `route_${providerName}_${idx}`,
        { type: "LineString", coordinates: coords },
        new Distance(route.distance, "m"),
        new Duration(route.duration, "s"),
        waypoints,
        providerName,
        steps,
      );
    });
  }
}
