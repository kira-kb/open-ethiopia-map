import { IMetricsRegistry } from "../../domain/interfaces";

/**
 * Small call guards for optional injected metrics. Existing use cases accept a
 * metrics registry but some callers intentionally supply a lightweight stub;
 * instrumentation must never change the primary request outcome.
 */
export function incrementMetric(
  metrics: IMetricsRegistry | undefined,
  name: string,
  labels?: Record<string, string>,
  value = 1,
): void {
  if (typeof metrics?.incrementCounter === "function") {
    metrics.incrementCounter(name, labels, value);
  }
}

export function observeMetric(
  metrics: IMetricsRegistry | undefined,
  name: string,
  value: number,
  labels?: Record<string, string>,
): void {
  if (typeof metrics?.observeHistogram === "function") {
    metrics.observeHistogram(name, value, labels);
  }
}

export function setMetricGauge(
  metrics: IMetricsRegistry | undefined,
  name: string,
  value: number,
  labels?: Record<string, string>,
): void {
  if (typeof metrics?.setGauge === "function") {
    metrics.setGauge(name, value, labels);
  }
}

export async function timeMetric<T>(
  metrics: IMetricsRegistry | undefined,
  name: string,
  fn: () => Promise<T>,
  labels?: Record<string, string>,
): Promise<T> {
  if (typeof metrics?.timing === "function") return metrics.timing(name, fn, labels);
  const startedAt = Date.now();
  try {
    return await fn();
  } finally {
    observeMetric(metrics, name, Date.now() - startedAt, labels);
  }
}
