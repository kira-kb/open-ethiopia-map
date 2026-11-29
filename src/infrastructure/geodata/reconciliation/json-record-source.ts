import fs from "fs";
import path from "path";

import {
  GAZETTEER_RECONCILIATION_SCHEMA_VERSION,
  type GazetteerInputFailure,
  type GazetteerReconciliationRecord,
} from "../../../domain/entities/gazetteer-reconciliation.entity";

const MAX_INPUT_BYTES = 20 * 1024 * 1024;
const MAX_ALIASES_PER_RECORD = 50;

export interface GazetteerReconciliationFile {
  schemaVersion: typeof GAZETTEER_RECONCILIATION_SCHEMA_VERSION;
  existingRecords: GazetteerReconciliationRecord[];
  incomingRecords: GazetteerReconciliationRecord[];
}

export interface GazetteerReconciliationLoadResult {
  inputName: string;
  file: GazetteerReconciliationFile;
  failures: GazetteerInputFailure[];
  truncated: boolean;
}

type Section = "existingRecords" | "incomingRecords";

/** Reads an operator-supplied JSON export. No database or network call is made. */
export async function loadGazetteerReconciliationInput(
  filePath: string,
  maxRecords = 500,
): Promise<GazetteerReconciliationLoadResult> {
  const inputName = path.basename(filePath);
  const stats = await fs.promises.stat(filePath).catch(() => {
    throw new Error("Reconciliation input file is not readable");
  });
  if (stats.size > MAX_INPUT_BYTES) {
    throw new Error("Reconciliation input file exceeds the size limit");
  }

  const raw = await fs.promises.readFile(filePath, "utf8");
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Reconciliation input file is not valid JSON");
  }
  if (!isObject(parsed) || parsed.schemaVersion !== GAZETTEER_RECONCILIATION_SCHEMA_VERSION) {
    throw new Error("Reconciliation input schemaVersion must be 1");
  }

  const failures: GazetteerInputFailure[] = [];
  const existingRecords = readSection(parsed.existingRecords, "existingRecords", maxRecords, failures);
  const incomingRecords = readSection(parsed.incomingRecords, "incomingRecords", maxRecords, failures);
  const truncated =
    Array.isArray(parsed.existingRecords) &&
    Array.isArray(parsed.incomingRecords) &&
    (parsed.existingRecords.length > maxRecords || parsed.incomingRecords.length > maxRecords);

  return {
    inputName,
    file: {
      schemaVersion: GAZETTEER_RECONCILIATION_SCHEMA_VERSION,
      existingRecords,
      incomingRecords,
    },
    failures,
    truncated,
  };
}

function readSection(
  value: unknown,
  section: Section,
  maxRecords: number,
  failures: GazetteerInputFailure[],
): GazetteerReconciliationRecord[] {
  if (!Array.isArray(value)) {
    failures.push({ section, index: -1, reason: "section must be an array" });
    return [];
  }
  const records: GazetteerReconciliationRecord[] = [];
  for (let index = 0; index < Math.min(value.length, maxRecords); index += 1) {
    const record = readRecord(value[index], section, index, failures);
    if (record) records.push(record);
  }
  if (value.length > maxRecords) {
    failures.push({
      section,
      index: maxRecords,
      reason: `section truncated at ${maxRecords} records`,
    });
  }
  return records;
}

function readRecord(
  value: unknown,
  section: Section,
  index: number,
  failures: GazetteerInputFailure[],
): GazetteerReconciliationRecord | null {
  if (!isObject(value)) {
    failures.push({ section, index, reason: "record must be an object" });
    return null;
  }
  const recordId = nonEmptyString(value.recordId);
  const source = nonEmptyString(value.source);
  const name = nonEmptyString(value.name);
  const latitude = value.latitude;
  const longitude = value.longitude;
  if (
    !recordId ||
    !source ||
    !name ||
    typeof latitude !== "number" ||
    typeof longitude !== "number" ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude)
  ) {
    failures.push({
      section,
      index,
      reason: "recordId, source, name and finite latitude/longitude are required",
    });
    return null;
  }

  const aliases = Array.isArray(value.aliases)
    ? value.aliases
        .filter((entry): entry is string => typeof entry === "string" && entry.trim().length > 0)
        .slice(0, MAX_ALIASES_PER_RECORD)
        .map((entry) => entry.trim())
    : [];
  const normalizedName = nonEmptyString(value.normalizedName) || normalizeText(name);
  const sourceRecordId = nonEmptyString(value.sourceRecordId);
  const locationType = nonEmptyString(value.locationType);
  const adminParentId = nonEmptyString(value.adminParentId);
  const confidence =
    typeof value.confidence === "number" &&
    Number.isFinite(value.confidence) &&
    value.confidence >= 0 &&
    value.confidence <= 1
      ? value.confidence
      : undefined;

  return {
    recordId,
    source,
    ...(sourceRecordId ? { sourceRecordId } : {}),
    name,
    normalizedName,
    aliases,
    latitude,
    longitude,
    ...(locationType ? { locationType } : {}),
    ...(adminParentId ? { adminParentId } : {}),
    ...(typeof value.verified === "boolean" ? { verified: value.verified } : {}),
    ...(confidence !== undefined ? { confidence } : {}),
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string {
  return typeof value === "string" && value.trim() ? value.trim() : "";
}

function normalizeText(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}
