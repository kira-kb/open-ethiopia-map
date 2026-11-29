import { IMetricsRegistry } from "../../domain/interfaces";

interface MetricLabels {
  [key: string]: string;
}

interface CounterSeries {
  labels: MetricLabels;
  value: number;
}

interface GaugeSeries {
  labels: MetricLabels;
  value: number;
}

interface HistogramSeries {
  labels: MetricLabels;
  count: number;
  sum: number;
  buckets: number[];
}

const MAX_SERIES = 500;
const MAX_LABELS = 8;
const MAX_NAME_LENGTH = 96;
const MAX_LABEL_VALUE_LENGTH = 64;
const METRIC_NAME = /^[a-zA-Z_:][a-zA-Z0-9_:]*$/;
const HISTOGRAM_BUCKETS_MS = [1, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000];

// Metric labels must stay coarse. Tenant/key/entity identifiers belong in
// structured logs, never in a shared metric series.
const HIGH_CARDINALITY_LABELS = new Set([
  "cachekey",
  "cellkey",
  "correlationid",
  "deliveryid",
  "driverid",
  "eventid",
  "keyid",
  "path",
  "placeid",
  "requestid",
  "routekey",
  "sessionid",
  "streamid",
  "tenant",
  "tenantid",
  "traceid",
  "userid",
]);

function sanitizeName(name: string): string | null {
  if (!METRIC_NAME.test(name) || name.length > MAX_NAME_LENGTH) return null;
  return name;
}

function sanitizeLabelValue(value: unknown): string {
  return String(value)
    .replace(/[^a-zA-Z0-9_.:-]/g, "_")
    .slice(0, MAX_LABEL_VALUE_LENGTH);
}

function sanitizeLabels(labels?: MetricLabels): MetricLabels {
  if (!labels) return {};
  const result: MetricLabels = {};
  for (const [rawKey, rawValue] of Object.entries(labels)) {
    const key = sanitizeLabelValue(rawKey.toLowerCase());
    if (!key || HIGH_CARDINALITY_LABELS.has(key) || key.endsWith("_id")) continue;
    result[key] = sanitizeLabelValue(rawValue);
    if (Object.keys(result).length >= MAX_LABELS) break;
  }
  return Object.fromEntries(Object.entries(result).sort(([a], [b]) => a.localeCompare(b)));
}

function seriesKey(name: string, labels: MetricLabels): string {
  return `${name}|${JSON.stringify(labels)}`;
}

function escapeLabelValue(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");
}

function formatLabels(labels: MetricLabels): string {
  const entries = Object.entries(labels);
  if (!entries.length) return "";
  return `{${entries.map(([key, value]) => `${key}="${escapeLabelValue(value)}"`).join(",")}}`;
}

/**
 * Bounded, in-process metrics registry. It is intentionally small: no label
 * may identify a tenant or entity, and unknown/oversized series are dropped
 * instead of growing without limit.
 */
export class InMemoryMetricsRegistry implements IMetricsRegistry {
  private readonly counters = new Map<string, CounterSeries>();
  private readonly gauges = new Map<string, GaugeSeries>();
  private readonly histograms = new Map<string, HistogramSeries>();
  private droppedSeries = 0;

  incrementCounter(name: string, labels?: MetricLabels, value = 1): void {
    const metricName = sanitizeName(name);
    if (!metricName || !Number.isFinite(value)) return;
    const safeLabels = sanitizeLabels(labels);
    const key = seriesKey(metricName, safeLabels);
    const existing = this.counters.get(key);
    if (existing) {
      existing.value += value;
      return;
    }
    if (this.atSeriesLimit()) return;
    this.counters.set(key, { labels: safeLabels, value });
  }

  observeHistogram(name: string, value: number, labels?: MetricLabels): void {
    const metricName = sanitizeName(name);
    if (!metricName || !Number.isFinite(value) || value < 0) return;
    const safeLabels = sanitizeLabels(labels);
    const key = seriesKey(metricName, safeLabels);
    let series = this.histograms.get(key);
    if (!series) {
      if (this.atSeriesLimit()) return;
      series = { labels: safeLabels, count: 0, sum: 0, buckets: HISTOGRAM_BUCKETS_MS.map(() => 0) };
      this.histograms.set(key, series);
    }
    series.count += 1;
    series.sum += value;
    HISTOGRAM_BUCKETS_MS.forEach((upperBound, index) => {
      if (value <= upperBound) series!.buckets[index] += 1;
    });
  }

  setGauge(name: string, value: number, labels?: MetricLabels): void {
    const metricName = sanitizeName(name);
    if (!metricName || !Number.isFinite(value)) return;
    const safeLabels = sanitizeLabels(labels);
    const key = seriesKey(metricName, safeLabels);
    const existing = this.gauges.get(key);
    if (existing) {
      existing.value = value;
      return;
    }
    if (this.atSeriesLimit()) return;
    this.gauges.set(key, { labels: safeLabels, value });
  }

  async timing<T>(name: string, fn: () => Promise<T>, labels?: MetricLabels): Promise<T> {
    const startedAt = process.hrtime.bigint();
    try {
      return await fn();
    } finally {
      this.observeHistogram(name, Number(process.hrtime.bigint() - startedAt) / 1_000_000, labels);
    }
  }

  /** Renders a read-only Prometheus-style text exposition. */
  render(): string {
    const lines: string[] = [
      "# HELP map_metrics_registry_dropped_series Series rejected by the bounded registry.",
      "# TYPE map_metrics_registry_dropped_series counter",
      `map_metrics_registry_dropped_series ${this.droppedSeries}`,
    ];

    this.renderSimple("counter", this.counters, lines);
    this.renderSimple("gauge", this.gauges, lines);

    const histogramNames = new Set(
      Array.from(this.histograms.keys()).map((key) => key.split("|", 1)[0]),
    );
    for (const name of Array.from(histogramNames).sort()) {
      lines.push(`# HELP ${name} Observed duration in milliseconds.`);
      lines.push(`# TYPE ${name} histogram`);
      for (const [key, series] of this.histograms) {
        if (!key.startsWith(`${name}|`)) continue;
        const baseLabels = formatLabels(series.labels);
        HISTOGRAM_BUCKETS_MS.forEach((upperBound, index) => {
          const labelText = this.appendLabel(baseLabels, "le", String(upperBound));
          lines.push(`${name}_bucket${labelText} ${series.buckets[index]}`);
        });
        lines.push(
          `${name}_bucket${this.appendLabel(baseLabels, "le", "+Inf")} ${series.count}`,
        );
        lines.push(`${name}_sum${baseLabels} ${this.formatNumber(series.sum)}`);
        lines.push(`${name}_count${baseLabels} ${series.count}`);
      }
    }

    return `${lines.join("\n")}\n`;
  }

  private atSeriesLimit(): boolean {
    const total = this.counters.size + this.gauges.size + this.histograms.size;
    if (total < MAX_SERIES) return false;
    this.droppedSeries += 1;
    return true;
  }

  private renderSimple(
    type: "counter" | "gauge",
    seriesMap: Map<string, { labels: MetricLabels; value: number }>,
    lines: string[],
  ): void {
    const names = new Set(
      Array.from(seriesMap.keys()).map((key) => key.split("|", 1)[0]),
    );
    for (const name of Array.from(names).sort()) {
      lines.push(`# HELP ${name} Exported by map-service.`);
      lines.push(`# TYPE ${name} ${type}`);
      for (const [key, series] of seriesMap) {
        if (!key.startsWith(`${name}|`)) continue;
        lines.push(`${name}${formatLabels(series.labels)} ${this.formatNumber(series.value)}`);
      }
    }
  }

  private appendLabel(formattedLabels: string, key: string, value: string): string {
    const pair = `${key}="${escapeLabelValue(value)}"`;
    return formattedLabels ? `{${formattedLabels.slice(1, -1)},${pair}}` : `{${pair}}`;
  }

  private formatNumber(value: number): string {
    return Number.isInteger(value) ? String(value) : value.toFixed(3);
  }
}
