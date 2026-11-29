import { parsePostgresUrl } from "../backup";

export type PerformanceTargetKind = "postgres" | "redis";

export interface PerformanceTargetCheck {
  kind: PerformanceTargetKind;
  label: string;
  targetUrl: string;
  protectedUrl: string;
  confirmIsolated: boolean;
}

function assertRedisUrl(value: string, label: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${label} URL is invalid`);
  }
  if (parsed.protocol !== "redis:" && parsed.protocol !== "rediss:") {
    throw new Error(`${label} URL must use redis:// or rediss://`);
  }
  if (!parsed.hostname) throw new Error(`${label} URL is missing a host`);
  return parsed;
}

/**
 * Opt-in performance and EXPLAIN tooling may only connect to an explicitly
 * confirmed isolated target. It never falls back to the service's own URLs.
 */
export function assertIsolatedPerformanceTarget(input: PerformanceTargetCheck): void {
  if (!input.confirmIsolated) {
    throw new Error(`${input.label} requires explicit isolated-target confirmation`);
  }
  if (!input.targetUrl.trim()) {
    throw new Error(`${input.label} requires a dedicated target URL`);
  }
  if (!input.protectedUrl.trim()) {
    throw new Error(`A protected ${input.kind} URL is required to verify isolation`);
  }

  if (input.kind === "postgres") {
    let target;
    let protectedTarget;
    try {
      target = parsePostgresUrl(input.targetUrl);
      protectedTarget = parsePostgresUrl(input.protectedUrl);
    } catch {
      throw new Error(`${input.label} or protected PostgreSQL URL is invalid`);
    }
    if (
      target.host === protectedTarget.host &&
      target.port === protectedTarget.port &&
      target.database === protectedTarget.database
    ) {
      throw new Error(`${input.label} must be isolated from the service database`);
    }
    return;
  }

  let target;
  let protectedTarget;
  try {
    target = assertRedisUrl(input.targetUrl, input.label);
    protectedTarget = assertRedisUrl(input.protectedUrl, "Protected Redis");
  } catch {
    throw new Error(`${input.label} or protected Redis URL is invalid`);
  }
  const sameEndpoint =
    target.hostname === protectedTarget.hostname &&
    (target.port || "6379") === (protectedTarget.port || "6379") &&
    target.pathname === protectedTarget.pathname;
  if (sameEndpoint) {
    throw new Error(`${input.label} must be isolated from the service cache`);
  }
}
