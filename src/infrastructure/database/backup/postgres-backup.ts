import { randomUUID } from "crypto";
import fs from "fs";
import path from "path";

import type {
  PostgresBackupMetadata,
  PostgresBackupReport,
} from "../../../domain/entities/postgres-backup.entity";
import type {
  CommandRunSpec,
  PostgresConnectionSettings,
} from "../../../domain/interfaces/postgres-backup.interface";
import { sha256File } from "../../geodata/checksum";
import { safeSegment } from "../../geodata/path-utils";

const ALLOWED_SSL_MODES = new Set([
  "disable",
  "allow",
  "prefer",
  "require",
  "verify-ca",
  "verify-full",
]);

export const PG_DUMP_COMMAND = "pg_dump";
export const PG_DUMP_PUBLIC_OPTIONS = ["--format=custom", "--no-password"] as const;

export function parsePostgresUrl(value: string): PostgresConnectionSettings {
  const trimmed = value.trim();
  if (!trimmed) throw new Error("Database URL is required for PostgreSQL backup planning");

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Database URL is invalid");
  }
  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new Error("Database URL must use postgresql:// or postgres://");
  }
  if (!parsed.hostname) throw new Error("Database URL is missing a host");

  const database = decodeUrlPart(parsed.pathname.replace(/^\//, ""));
  if (!database) throw new Error("Database URL is missing a database name");

  const user = decodeUrlPart(parsed.username);
  if (!user) throw new Error("Database URL is missing a user");

  const password = parsed.password ? decodeUrlPart(parsed.password) : null;
  const rawSslMode = parsed.searchParams.get("sslmode");
  if (rawSslMode && !ALLOWED_SSL_MODES.has(rawSslMode)) {
    throw new Error("Database URL contains an unsupported sslmode");
  }

  const portValue = parsed.port || "5432";
  const port = Number(portValue);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("Database URL contains an invalid port");
  }

  return {
    host: parsed.hostname,
    port,
    database,
    user,
    password,
    sslmode: rawSslMode ?? null,
  };
}

export function buildPgEnvironment(
  settings: PostgresConnectionSettings,
  applicationName = "open-ethiopia-map-backup",
): Record<string, string> {
  const env: Record<string, string> = {
    PGHOST: settings.host,
    PGPORT: String(settings.port),
    PGDATABASE: settings.database,
    PGUSER: settings.user,
    PGPASSWORD: settings.password ?? "",
    PGAPPNAME: applicationName,
    // PGSERVICE, PGSERVICEFILE, and PGOPTIONS are intentionally omitted.
    // PostgreSQL 16 clients reject empty values, and the command runner
    // removes ambient values so service files cannot redirect the dump.
  };
  if (settings.sslmode) env.PGSSLMODE = settings.sslmode;
  return env;
}

export function buildPgDumpCommandSpec(
  settings: PostgresConnectionSettings,
  tempPath: string,
  timeoutMs: number,
): CommandRunSpec {
  return {
    command: PG_DUMP_COMMAND,
    args: [...PG_DUMP_PUBLIC_OPTIONS, `--file=${tempPath}`],
    env: buildPgEnvironment(settings),
    timeoutMs,
  };
}

export function backupDirectory(root: string, backupId: string): string {
  return path.join(path.resolve(root), "postgresql", safeSegment(backupId, "backupId"));
}

export function relativeBackupDirectory(backupId: string): string {
  return `postgresql/${safeSegment(backupId, "backupId")}`;
}

export function reportFilename(attemptId: string): string {
  return `backup-report-${safeSegment(attemptId, "attemptId")}.json`;
}

export function formatUtcTimestamp(now: Date): string {
  return now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

export async function writeJsonOnce(filePath: string, value: unknown): Promise<void> {
  await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = path.join(
    path.dirname(filePath),
    `.${path.basename(filePath)}.${process.pid}.${randomUUID()}.tmp`,
  );
  try {
    await fs.promises.writeFile(tempPath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
    await fs.promises.link(tempPath, filePath);
  } catch (err) {
    if (isPathExists(err)) {
      throw new Error("Refusing to overwrite an existing backup artifact");
    }
    throw err;
  } finally {
    await fs.promises.rm(tempPath, { force: true }).catch(() => undefined);
  }
}

export async function linkOnce(sourcePath: string, destinationPath: string): Promise<void> {
  try {
    await fs.promises.link(sourcePath, destinationPath);
  } catch (err) {
    if (isPathExists(err)) {
      throw new Error("Refusing to overwrite an existing backup artifact");
    }
    throw err;
  }
}

export async function backupFileFingerprint(
  filePath: string,
): Promise<{ sizeBytes: number; sha256: string }> {
  const stat = await fs.promises.stat(filePath);
  if (!stat.isFile()) throw new Error("Backup artifact is not a regular file");
  if (stat.size === 0) throw new Error("Backup artifact is empty");
  return { sizeBytes: stat.size, sha256: await sha256File(filePath) };
}

export function createBackupMetadata(input: {
  backupId: string;
  databaseLabel: string;
  sizeBytes: number;
  sha256: string;
  createdAt: string;
}): PostgresBackupMetadata {
  return {
    schemaVersion: 1,
    backupId: input.backupId,
    databaseLabel: input.databaseLabel,
    format: "custom",
    filename: "backup.dump",
    sizeBytes: input.sizeBytes,
    sha256: input.sha256,
    createdAt: input.createdAt,
    command: PG_DUMP_COMMAND,
    options: [...PG_DUMP_PUBLIC_OPTIONS],
    recoveryVerified: false,
    notes: [
      "Created with pg_dump custom format.",
      "Credentials and absolute filesystem paths are excluded from this metadata.",
      "No restore or recovery verification was performed.",
    ],
  };
}

export function createBackupReport(input: {
  backupId: string;
  attemptId: string;
  status: PostgresBackupReport["status"];
  execute: boolean;
  databaseLabel: string;
  envKeys: string[];
  sizeBytes?: number | null;
  sha256?: string | null;
  outputPath?: string | null;
  metadataPath?: string | null;
  reportPath?: string | null;
  issues?: string[];
  notes?: string[];
  generatedAt: string;
}): PostgresBackupReport {
  return {
    schemaVersion: 1,
    backupId: safeSegment(input.backupId, "backupId"),
    attemptId: safeSegment(input.attemptId, "attemptId"),
    status: input.status,
    execute: input.execute,
    databaseLabel: input.databaseLabel,
    format: "custom",
    command: PG_DUMP_COMMAND,
    options: [...PG_DUMP_PUBLIC_OPTIONS],
    envKeys: [...input.envKeys].sort(),
    sizeBytes: input.sizeBytes ?? null,
    sha256: input.sha256 ?? null,
    outputPath: input.outputPath ?? null,
    metadataPath: input.metadataPath ?? null,
    reportPath: input.reportPath ?? null,
    issues: input.issues ?? [],
    notes: input.notes ?? backupNotes(input.execute),
    recoveryVerified: false,
    generatedAt: input.generatedAt,
  };
}

export function redactBackupOutput(text: string, secrets: string[]): string {
  let redacted = text;
  const uniqueSecrets = [...new Set(secrets.filter((secret) => secret.length > 0))].sort(
    (a, b) => b.length - a.length,
  );
  for (const secret of uniqueSecrets) {
    redacted = redacted.split(secret).join("<redacted>");
  }
  return redacted.replace(
    /\/Users\/\S+|\/private\/var\/\S+|\/var\/\S+|\/tmp\/\S+|\/home\/\S+|\/data\/\S+|[A-Za-z]:\\[^\s]+/g,
    "<path>",
  );
}

export function publicBackupError(err: unknown, secrets: string[] = []): string {
  const code =
    typeof err === "object" && err !== null && "code" in err && typeof err.code === "string"
      ? err.code
      : null;
  const message = err instanceof Error ? err.message : String(err);
  return redactBackupOutput(code ? `${message} (${code})` : message, secrets);
}

function decodeUrlPart(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    throw new Error("Database URL contains invalid escaping");
  }
}

function isPathExists(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: string }).code === "EEXIST"
  );
}

function backupNotes(execute: boolean): string[] {
  return [
    execute
      ? "pg_dump was invoked only because execute opt-in was enabled."
      : "Dry-run mode: no database command was executed and no backup files were written.",
    "Credentials and absolute filesystem paths are excluded from this report.",
    "This is a database backup only. No restore or recovery verification was performed.",
  ];
}
