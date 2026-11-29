import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "crypto";
import fs from "fs";
import os from "os";
import path from "path";

import {
  BackupPostgresUseCase,
  type BackupPostgresOptions,
} from "../../src/application/use-cases/db/backup-postgres.use-case";
import type {
  CommandRunResult,
  CommandRunSpec,
  ICommandRunner,
} from "../../src/domain/interfaces/postgres-backup.interface";
import { parsePostgresUrl } from "../../src/infrastructure/database/backup";
import { buildCommandEnvironment } from "../../src/infrastructure/database/backup/command-runner";

const FIXED_NOW = new Date("2026-11-27T12:00:00.000Z");
const DATABASE_URL =
  "postgresql://map_user:p%40ss%2Fword@localhost:5432/packman_maps?sslmode=require";
const SECRET = "p@ss/word";
const BACKUP_BYTES = Buffer.from("fake pg_dump custom-format archive\n", "utf8");

class FakeCommandRunner implements ICommandRunner {
  readonly calls: CommandRunSpec[] = [];

  constructor(
    private readonly implementation?: (spec: CommandRunSpec) => CommandRunResult | Promise<CommandRunResult>,
  ) {}

  async run(spec: CommandRunSpec): Promise<CommandRunResult> {
    this.calls.push(spec);
    return this.implementation ? await this.implementation(spec) : { exitCode: 0, stdout: "", stderr: "" };
  }
}

function sha256(value: Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

function writingRunner(bytes: Buffer = BACKUP_BYTES): FakeCommandRunner {
  return new FakeCommandRunner((spec) => {
    const fileArg = spec.args.find((arg) => arg.startsWith("--file="));
    if (!fileArg) throw new Error("Missing file argument");
    fs.writeFileSync(fileArg.slice("--file=".length), bytes);
    return { exitCode: 0, stdout: "", stderr: "" };
  });
}

function options(overrides: Partial<BackupPostgresOptions> = {}): BackupPostgresOptions {
  return {
    root: "",
    databaseUrl: DATABASE_URL,
    databaseLabel: "packman_maps",
    execute: false,
    commandRunner: new FakeCommandRunner(),
    backupId: "backup-1",
    attemptId: "attempt-1",
    timeoutMs: 1000,
    now: () => FIXED_NOW,
    ...overrides,
  };
}

function readJson(filePath: string): Record<string, unknown> {
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as Record<string, unknown>;
}

describe("PostgreSQL backup scripts", () => {
  let tempRoot: string;
  let backupRoot: string;

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "postgres-backup-test-"));
    backupRoot = path.join(tempRoot, "backups", "postgresql");
  });

  afterEach(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it("parses PostgreSQL URLs without retaining credentials in plain text errors", () => {
    const settings = parsePostgresUrl(DATABASE_URL);
    expect(settings.host).toBe("localhost");
    expect(settings.port).toBe(5432);
    expect(settings.database).toBe("packman_maps");
    expect(settings.user).toBe("map_user");
    expect(settings.password).toBe(SECRET);
    expect(settings.sslmode).toBe("require");
    expect(parsePostgresUrl("postgres://map_user@localhost/packman_maps").port).toBe(5432);
    expect(() => parsePostgresUrl("mysql://map_user@localhost/packman_maps")).toThrow(
      /must use postgresql:\/\/ or postgres:\/\//i,
    );
    expect(() => parsePostgresUrl("not a url")).toThrow(/invalid/i);
  });

  it("removes ambient PostgreSQL service variables from child environments", () => {
    const original = {
      PGSERVICE: process.env.PGSERVICE,
      PGSERVICEFILE: process.env.PGSERVICEFILE,
      PGOPTIONS: process.env.PGOPTIONS,
    };

    try {
      process.env.PGSERVICE = "ambient-service";
      process.env.PGSERVICEFILE = "ambient-service-file";
      process.env.PGOPTIONS = "-c statement_timeout=1";

      const env = buildCommandEnvironment({
        PGHOST: "localhost",
        PGDATABASE: "packman_maps",
        PGSERVICE: "",
        PGSERVICEFILE: "",
        PGOPTIONS: "",
      });

      expect(env.PGSERVICE).toBeUndefined();
      expect(env.PGSERVICEFILE).toBeUndefined();
      expect(env.PGOPTIONS).toBeUndefined();
      expect(env.PGHOST).toBe("localhost");
      expect(env.PGDATABASE).toBe("packman_maps");
    } finally {
      for (const [key, value] of Object.entries(original)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  it("is dry-run by default and never invokes the command runner or writes files", async () => {
    const runner = new FakeCommandRunner();
    const useCase = new BackupPostgresUseCase(options({ root: backupRoot, commandRunner: runner }));
    const result = await useCase.execute();

    expect(result.report.status).toBe("dry_run");
    expect(result.report.execute).toBe(false);
    expect(result.reportPath).toBeNull();
    expect(result.relativeReportPath).toBeNull();
    expect(result.report.reportPath).toBeNull();
    expect(result.report.envKeys).toContain("PGPASSWORD");
    expect(runner.calls).toHaveLength(0);
    expect(fs.existsSync(backupRoot)).toBe(false);
    expect(JSON.stringify(result.report)).not.toContain(SECRET);
    expect(JSON.stringify(result.report)).not.toContain(tempRoot);
  });

  it("creates a checksum-verified custom dump with no-overwrite metadata and reports", async () => {
    const runner = writingRunner();
    const useCase = new BackupPostgresUseCase(options({ root: backupRoot, commandRunner: runner, execute: true }));
    const result = await useCase.execute();

    expect(result.report.status).toBe("completed");
    expect(runner.calls).toHaveLength(1);
    const spec = runner.calls[0];
    expect(spec.command).toBe("pg_dump");
    expect(spec.args.slice(0, 2)).toEqual(["--format=custom", "--no-password"]);
    expect(spec.args[2]).toMatch(/^--file=/);
    expect(spec.env.PGPASSWORD).toBe(SECRET);
    expect(spec.env.PGDATABASE).toBe("packman_maps");
    expect(spec.env.PGHOST).toBe("localhost");
    expect(spec.env.PGPORT).toBe("5432");
    expect(spec.env.PGSSLMODE).toBe("require");
    expect(spec.env).not.toHaveProperty("PGSERVICE");
    expect(spec.env).not.toHaveProperty("PGSERVICEFILE");
    expect(spec.env).not.toHaveProperty("PGOPTIONS");

    const directory = path.join(backupRoot, "postgresql", "backup-1");
    expect(fs.readFileSync(path.join(directory, "backup.dump"))).toEqual(BACKUP_BYTES);
    const metadataRaw = fs.readFileSync(path.join(directory, "metadata.json"), "utf8");
    const metadata = readJson(path.join(directory, "metadata.json"));
    expect(metadata.sha256).toBe(sha256(BACKUP_BYTES));
    expect(metadata.sizeBytes).toBe(BACKUP_BYTES.length);
    expect(metadata.recoveryVerified).toBe(false);
    expect(metadataRaw).not.toContain(SECRET);
    expect(metadataRaw).not.toContain(tempRoot);

    const reportRaw = fs.readFileSync(path.join(directory, "backup-report-attempt-1.json"), "utf8");
    const report = readJson(path.join(directory, "backup-report-attempt-1.json"));
    expect(report.status).toBe("completed");
    expect(report.recoveryVerified).toBe(false);
    expect(report.reportPath).toBe("postgresql/backup-1/backup-report-attempt-1.json");
    expect(reportRaw).not.toContain(SECRET);
    expect(reportRaw).not.toContain(tempRoot);
    expect(fs.readdirSync(directory).some((name) => name.endsWith(".part"))).toBe(false);
  });

  it("reuses a verified existing backup without invoking pg_dump again", async () => {
    const firstRunner = writingRunner();
    await new BackupPostgresUseCase(
      options({ root: backupRoot, commandRunner: firstRunner, execute: true }),
    ).execute();

    const secondRunner = new FakeCommandRunner(() => ({
      exitCode: 99,
      stdout: "",
      stderr: "should not be called",
    }));
    const result = await new BackupPostgresUseCase(
      options({
        root: backupRoot,
        commandRunner: secondRunner,
        execute: true,
        attemptId: "attempt-2",
      }),
    ).execute();

    expect(result.report.status).toBe("verified_existing");
    expect(secondRunner.calls).toHaveLength(0);
    expect(fs.readFileSync(path.join(backupRoot, "postgresql", "backup-1", "backup.dump"))).toEqual(
      BACKUP_BYTES,
    );
    expect(
      fs.existsSync(path.join(backupRoot, "postgresql", "backup-1", "backup-report-attempt-2.json")),
    ).toBe(true);
  });

  it("writes a sanitized failed report and leaves no partial or final backup", async () => {
    const runner = new FakeCommandRunner(() => ({
      exitCode: 1,
      stdout: "",
      stderr: `authentication failed for ${SECRET} in ${path.join(tempRoot, "backup.dump.part")}`,
    }));
    const useCase = new BackupPostgresUseCase(
      options({
        root: backupRoot,
        commandRunner: runner,
        execute: true,
        backupId: "failed-backup",
        attemptId: "attempt-fail",
      }),
    );

    await expect(useCase.execute()).rejects.toThrow(/PostgreSQL backup failed/i);

    const directory = path.join(backupRoot, "postgresql", "failed-backup");
    const reportRaw = fs.readFileSync(path.join(directory, "backup-report-attempt-fail.json"), "utf8");
    const report = readJson(path.join(directory, "backup-report-attempt-fail.json"));
    expect(report.status).toBe("failed");
    expect(reportRaw).not.toContain(SECRET);
    expect(reportRaw).not.toContain(tempRoot);
    expect(reportRaw).toContain("<redacted>");
    expect(reportRaw).toContain("<path>");
    expect(fs.existsSync(path.join(directory, "backup.dump"))).toBe(false);
    expect(fs.existsSync(path.join(directory, "metadata.json"))).toBe(false);
  });

  it("refuses to overwrite an existing backup whose checksum does not match metadata", async () => {
    const directory = path.join(backupRoot, "postgresql", "mismatch-backup");
    fs.mkdirSync(directory, { recursive: true });
    const tampered = Buffer.from("tampered backup\n", "utf8");
    fs.writeFileSync(path.join(directory, "backup.dump"), tampered);
    fs.writeFileSync(
      path.join(directory, "metadata.json"),
      `${JSON.stringify({
        schemaVersion: 1,
        backupId: "mismatch-backup",
        databaseLabel: "packman_maps",
        format: "custom",
        filename: "backup.dump",
        sizeBytes: 1,
        sha256: "0".repeat(64),
        createdAt: FIXED_NOW.toISOString(),
        command: "pg_dump",
        options: [],
        recoveryVerified: false,
        notes: [],
      })}\n`,
      "utf8",
    );

    const runner = new FakeCommandRunner(() => ({
      exitCode: 0,
      stdout: "",
      stderr: "should not be called",
    }));
    const useCase = new BackupPostgresUseCase(
      options({
        root: backupRoot,
        commandRunner: runner,
        execute: true,
        backupId: "mismatch-backup",
        attemptId: "attempt-mismatch",
      }),
    );

    await expect(useCase.execute()).rejects.toThrow(/does not match its metadata/i);
    expect(runner.calls).toHaveLength(0);
    expect(fs.readFileSync(path.join(directory, "backup.dump"))).toEqual(tampered);
    expect(readJson(path.join(directory, "backup-report-attempt-mismatch.json")).status).toBe("failed");
  });
});

describe("PostgreSQL backup configuration and command wiring", () => {
  const EXECUTE_KEY = "MAP_DB_BACKUP_EXECUTE";
  const URL_KEY = "MAP_DB_BACKUP_DATABASE_URL";
  const ROOT_KEY = "MAP_DB_BACKUP_ROOT";
  let executeBefore: string | undefined;
  let urlBefore: string | undefined;
  let rootBefore: string | undefined;

  beforeEach(() => {
    executeBefore = process.env[EXECUTE_KEY];
    urlBefore = process.env[URL_KEY];
    rootBefore = process.env[ROOT_KEY];
    vi.resetModules();
  });

  afterEach(() => {
    if (executeBefore === undefined) delete process.env[EXECUTE_KEY];
    else process.env[EXECUTE_KEY] = executeBefore;
    if (urlBefore === undefined) delete process.env[URL_KEY];
    else process.env[URL_KEY] = urlBefore;
    if (rootBefore === undefined) delete process.env[ROOT_KEY];
    else process.env[ROOT_KEY] = rootBefore;
    vi.resetModules();
  });

  it("keeps execution disabled by default and registers the documented CLI", async () => {
    delete process.env[EXECUTE_KEY];
    delete process.env[URL_KEY];
    // config reloads .env, so an empty value is required to exercise the default.
    process.env[ROOT_KEY] = "";
    vi.resetModules();
    const { config: freshConfig } = await import("../../src/infrastructure/config");

    expect(freshConfig.dbBackup.execute).toBe(false);
    expect(freshConfig.dbBackup.root).toBe(path.resolve(process.cwd(), "data", "backups"));

    const packageJson = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "package.json"), "utf8"),
    ) as { scripts: Record<string, string> };
    expect(packageJson.scripts["geo:backup:postgres"]).toContain("scripts/db-backup-postgres.ts");

    const envExample = fs.readFileSync(path.join(process.cwd(), ".env.example"), "utf8");
    expect(envExample).toContain("MAP_DB_BACKUP_EXECUTE=false");
    expect(envExample).toContain("MAP_DB_BACKUP_DATABASE_URL=");
  });
});
