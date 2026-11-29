import { Coordinates } from "../value-objects";
import { PackManRoute } from "../entities";

export interface RouteRequest {
  origin: Coordinates;
  destination: Coordinates;
  stops?: Coordinates[];
  profile: string;
  alternatives?: number;
  steps?: boolean;
  annotations?: boolean;
  lang?: "en" | "am";
  tenantId?: string;
  sessionId?: string;
  deliveryId?: string;
}

export interface RouteResult {
  routes: PackManRoute[];
  provider: string;
}

export interface IRouteProvider {
  readonly name: string;
  route(request: RouteRequest): Promise<RouteResult>;
  /** Providers that cannot serve a profile must declare it instead of silently remapping. */
  supportsProfile?(profile: string): boolean;
}
