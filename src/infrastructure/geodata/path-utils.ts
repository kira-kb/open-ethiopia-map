import path from "path";

const SAFE_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** Reject path traversal instead of silently rewriting an operator-supplied identifier. */
export function safeSegment(value: string, label: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${label} is required`);
  }
  const cleaned = value.trim();
  if (
    cleaned === "." ||
    cleaned === ".." ||
    cleaned.includes("..") ||
    cleaned.includes("/") ||
    cleaned.includes("\\") ||
    !SAFE_SEGMENT.test(cleaned)
  ) {
    throw new Error(`Invalid ${label}: ${cleaned}`);
  }
  return cleaned;
}

export function safeFilename(value: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error("originalFilename is required");
  }
  const base = path.basename(value.replace(/\\/g, "/"));
  if (base !== value.replace(/\\/g, "/") || base === "." || base === "..") {
    throw new Error(`Invalid originalFilename: ${value}`);
  }
  return safeSegment(base, "originalFilename");
}

export function assertWithinRoot(root: string, target: string): void {
  const relative = path.relative(path.resolve(root), path.resolve(target));
  if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error("Archive path escapes the configured root");
  }
}
