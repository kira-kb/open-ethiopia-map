import { once } from "events";
import fs from "fs";
import path from "path";
import { finished } from "stream/promises";

import { extractProvidedSha256, normalizeEtag } from "./checksum";

export interface GeoDownloadOptions {
  url: string;
  destinationPath: string;
  maxBytes: number;
  timeoutMs: number;
  expectedSizeBytes?: number;
  expectedEtag?: string;
  fetchImpl?: typeof fetch;
  maxAttempts?: number;
  retryDelayMs?: number;
  sleepImpl?: (ms: number) => Promise<void>;
  onAttempt?: (attempt: number) => void;
}

export interface GeoDownloadResult {
  sizeBytes: number;
  providerEtag: string | null;
  providerSha256: string | null;
  attempts: number;
}

function parseUrl(url: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("sourceUrl must be an absolute HTTP(S) URL");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("sourceUrl must use http or https");
  }
  return parsed;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Streams HTTP bytes into a caller-owned .part path; promotion is handled by GeoArchive. */
export async function downloadToFile(options: GeoDownloadOptions): Promise<GeoDownloadResult> {
  parseUrl(options.url);
  const attempts = Number(options.maxAttempts ?? 1);
  const delay = Number(options.retryDelayMs ?? 0);
  const maxAttempts = Number.isFinite(attempts) ? Math.max(1, Math.floor(attempts)) : 1;
  const retryDelayMs = Number.isFinite(delay) ? Math.max(0, Math.floor(delay)) : 0;
  const sleep = options.sleepImpl ?? defaultSleep;
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    options.onAttempt?.(attempt);
    try {
      const result = await downloadOnce(options);
      return { ...result, attempts: attempt };
    } catch (err) {
      lastError = err;
      // A retry must start from a clean .part file; GeoArchive quarantines only
      // after all attempts are exhausted.
      await fs.promises.rm(options.destinationPath, { force: true }).catch(() => undefined);
      if (attempt < maxAttempts && retryDelayMs > 0) {
        await sleep(retryDelayMs);
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

async function downloadOnce(options: GeoDownloadOptions): Promise<Omit<GeoDownloadResult, "attempts">> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs);

  let response: Response;
  try {
    response = await fetchImpl(options.url, {
      signal: controller.signal,
      headers: { Accept: "*/*" },
    });
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    throw new Error(`Dataset download failed with HTTP ${response.status}`);
  }

  const etag = normalizeEtag(response.headers?.get("etag"));
  const expectedEtag = normalizeEtag(options.expectedEtag);
  if (expectedEtag && etag && expectedEtag !== etag) {
    throw new Error("Provider ETag mismatch");
  }

  const contentLengthHeader = response.headers?.get("content-length");
  const contentLength = contentLengthHeader ? Number(contentLengthHeader) : NaN;
  if (
    Number.isFinite(contentLength) &&
    contentLength > 0 &&
    options.expectedSizeBytes &&
    contentLength !== options.expectedSizeBytes
  ) {
    throw new Error("Provider Content-Length does not match expectedSizeBytes");
  }

  await fs.promises.mkdir(path.dirname(options.destinationPath), { recursive: true });
  const handle = await fs.promises.open(options.destinationPath, "wx");
  const writable = handle.createWriteStream();
  let sizeBytes = 0;

  try {
    if (response.body) {
      for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
        const buffer = Buffer.from(chunk);
        sizeBytes += buffer.length;
        if (sizeBytes > options.maxBytes) {
          throw new Error("Dataset download exceeded maxDatasetBytes");
        }
        if (options.expectedSizeBytes && sizeBytes > options.expectedSizeBytes) {
          throw new Error("Dataset download exceeded expectedSizeBytes");
        }
        if (!writable.write(buffer)) {
          await once(writable, "drain");
        }
      }
    }
    writable.end();
    await finished(writable);
  } catch (err) {
    writable.destroy();
    throw err;
  } finally {
    await handle.close().catch(() => undefined);
  }

  if (options.expectedSizeBytes && sizeBytes !== options.expectedSizeBytes) {
    throw new Error("Dataset download size mismatch");
  }
  if (sizeBytes === 0) {
    throw new Error("Dataset download produced an empty file");
  }

  return {
    sizeBytes,
    providerEtag: etag,
    providerSha256: response.headers ? extractProvidedSha256(response.headers) : null,
  };
}
