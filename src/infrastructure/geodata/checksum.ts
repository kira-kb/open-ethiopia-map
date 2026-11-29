import { createHash } from "crypto";
import { createReadStream } from "fs";

export interface HeaderBag {
  get(name: string): string | null;
}

export async function sha256File(filePath: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(filePath)) {
    hash.update(chunk);
  }
  return hash.digest("hex");
}

/** provider ETags are commonly quoted or weak; compare only the payload. */
export function normalizeEtag(value: string | null | undefined): string | null {
  if (!value) return null;
  return value.trim().replace(/^W\//, "").replace(/^"|"$/g, "") || null;
}

export function extractProvidedSha256(headers: HeaderBag): string | null {
  const candidates = [
    headers.get("x-checksum-sha256"),
    headers.get("x-sha256"),
    headers.get("digest"),
  ];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const digest = candidate.trim().replace(/^sha256[-=]/i, "").replace(/^"|"$/g, "");
    if (/^[a-f0-9]{64}$/i.test(digest)) return digest.toLowerCase();
  }
  return null;
}
