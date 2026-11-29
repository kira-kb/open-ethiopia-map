import { RoutingError } from "../../errors/routing.errors";

export function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function assertFiniteNonNegative(value: unknown, label: string): void {
  if (!isFiniteNonNegative(value)) {
    throw new RoutingError(
      "PROVIDER_RESPONSE_INVALID",
      `Invalid ${label} in provider response`,
      502,
      { field: label, value },
    );
  }
}

export function isValidCoordinatePair(value: unknown): value is [number, number] {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    typeof value[0] === "number" &&
    Number.isFinite(value[0]) &&
    value[0] >= -180 &&
    value[0] <= 180 &&
    typeof value[1] === "number" &&
    Number.isFinite(value[1]) &&
    value[1] >= -90 &&
    value[1] <= 90
  );
}

export function assertCoordinatePair(value: unknown, label: string): [number, number] {
  if (!isValidCoordinatePair(value)) {
    throw new RoutingError(
      "PROVIDER_RESPONSE_INVALID",
      `Invalid ${label} in provider response`,
      502,
      { field: label },
    );
  }
  return value;
}

export function isValidLineStringCoordinates(value: unknown): value is [number, number][] {
  return (
    Array.isArray(value) &&
    value.length >= 2 &&
    value.every((pair) => isValidCoordinatePair(pair))
  );
}

export function assertLineStringCoordinates(value: unknown, label: string): [number, number][] {
  if (!isValidLineStringCoordinates(value)) {
    throw new RoutingError(
      "PROVIDER_RESPONSE_INVALID",
      `Invalid ${label} in provider response`,
      502,
      { field: label },
    );
  }
  return value;
}
