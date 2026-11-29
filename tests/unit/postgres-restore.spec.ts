import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "crypto";
import fs from "fs";
import os from "os";
import path from "path";

import {
  RehearsePostgresRestoreUseCase,
  type RehearsePostgresRestoreOptions,
} from "../../src/application/use-cases/db/rehearse-postgres-restore.use-case";
import type {
  CommandRunResult,
  CommandRunSpec,
  ICommandRunner,
} from "../../src/domain/interfaces/postgres-backup.interface";
import { createBackupMetadata } from "../../src/infrastructure/database/backup";
import { assertIsolatedRestoreTarget } from "../../src/infrastructure/database/restore";

const FIXED_NOW = new Date("2026-11-27T12:00:00.000Z");
const BACKUP_ID = "restore-backup";
const BACKUP_BYTES = Buffer.from("fake pg_dump custom-format archive\n", "utf8");
const TARGET_URL =
  "postgresql://restore_user:r%40secret@127.0.0.1:55432/packman_restore?sslmode=require";
const TARGET_SECRET = "r@secret";
const PROTECTED_URL =
  "postgresql://prod_user:prodsecret@prod.example.com:5432/packman_maps?sslmode=require";
const PROTECTED_SECRET = "prodsecret";

class FakeRestoreRunner implements ICommandRunner {
  readonly calls: CommandRunSpec[] = [];

  constructor(
    private readonly handlers: Record<string, (spec: CommandRunSpec) => CommandRunResult>,
  ) {}

  async run(spec: CommandRunSpec): Promise<CommandRunResult> {
    this.calls.push(spec);
    const handler = this.handlers[spec.command];
    if (!handler) throw new Error(`Unexpected command: ${spec.command}`);
    return handler(spec);
  }
}

function sha256(value: Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

function emptyRunner(): FakeRestoreRunner {
  return new FakeRestoreRunner({});
}

function successfulRunner(tableCount = 7): FakeRestoreRunner {
  return new FakeRestoreRunner({
    pg_restore: () => ({ exitCode: 0, stdout: "", stderr: "" }),
    psql: () => ({ exitCode: 0, stdout: `${tableCount}\n`, stderr: "" }),
  });
}

function writeBackupFixture(root: string, bytes: Buffer = BACKUP_BYTES): string {
  const directory = path.join(root, "postgresql", BACKUP_ID);
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(path.join(directory, "backup.dump"), bytes);
  const metadata = createBackupMetadata({
    backupId: BACKUP_ID,
    databaseLabel: "packman_maps",
    sizeBytes: bytes.length,
    sha256: sha256(bytes),
    createdAt: FIXED_NOW.toISOString(),
  });
  fs.writeFileSync(
    path.join(directory, "metadata.json"),
    `${JSON.stringify(metadata, null, 2)}\n`,
    "utf8",
  );
  return directory;
}

function options(overrides: Partial<RehearsePostgresRestoreOptions> = {}): RehearsePostgresRestoreOptions {
  return {
    root: "",
    backupId: BACKUP_ID,
    targetUrl: TARGET_URL,
    protectedUrl: PROTECTED_URL,
    execute: false,
    confirmIsolated: false,
    commandRunner: emptyRunner(),
    attemptId: "attempt-1",
    minTables: 1,
    timeoutMs: 1000,
    now: () => FIXED_NOW,
    ...overrides,
  };
}

function readJson(filePath: string): Record<string, unknown> {
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as Record<string, unknown>;
}

describe("Isolated PostgreSQL restore rehearsal", () => {
  let tempRoot: string;
  let restoreRoot: string;

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "postgres-restore-test-"));
    restoreRoot = path.join(tempRoot, "backups", "postgresql");
  });

  afterEach(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it("rejects a production target and requires explicit isolation confirmation", () => {
    expect(() =>
      assertIsolatedRestoreTarget({
        targetUrl: TARGET_URL,
        protectedUrl: PROTECTED_URL,
        confirmIsolated: true,
      }),
    ).not.toThrow();
    expect(() =>
      assertIsolatedRestoreTarget({
        targetUrl: PROTECTED_URL,
        protectedUrl: PROTECTED_URL,
        confirmIsolated: true,
      }),
    ).toThrow(/isolated/i);
    expect(() =>
      assertIsolatedRestoreTarget({
        targetUrl: TARGET_URL,
        protectedUrl: PROTECTED_URL,
        confirmIsolated: false,
      }),
    ).toThrow(/confirmation/i);
    expect(() =>
      assertIsolatedRestoreTarget({
        targetUrl: TARGET_URL,
        protectedUrl: "",
        confirmIsolated: true,
      }),
    ).toThrow(/protected/i);
  });

  it("is dry-run by default and never invokes a command or writes files", async () => {
    const runner = emptyRunner();
    const useCase = new RehearsePostgresRestoreUseCase(
      options({ root: restoreRoot, commandRunner: runner }),
    );
    const result = await useCase.execute();

    expect(result.report.status).toBe("dry_run");
    expect(result.report.restoreVerified).toBe(false);
    expect(result.reportPath).toBeNull();
    expect(result.relativeReportPath).toBeNull();
    expect(runner.calls).toHaveLength(0);
    expect(fs.existsSync(restoreRoot)).toBe(false);
    expect(JSON.stringify(result.report)).not.toContain(TARGET_SECRET);
    expect(JSON.stringify(result.report)).not.toContain(PROTECTED_SECRET);
    expect(JSON.stringify(result.report)).not.toContain(tempRoot);
  });

  it("restores to the isolated target and verifies restored tables", async () => {
    writeBackupFixture(restoreRoot);
    const runner = successfulRunner(7);
    const useCase = new RehearsePostgresRestoreUseCase(
      options({ root: restoreRoot, commandRunner: runner, execute: true, confirmIsolated: true }),
    );
    const result = await useCase.execute();

    expect(result.report.status).toBe("completed");
    expect(result.report.restoreVerified).toBe(true);
    expect(result.report.verification.tableCount).toBe(7);
    expect(result.report.sourceChecksum).toBe(sha256(BACKUP_BYTES));

    expect(runner.calls).toHaveLength(2);
    const restoreSpec = runner.calls[0];
    expect(restoreSpec.command).toBe("pg_restore");
    expect(restoreSpec.args).toContain("--format=custom");
    expect(restoreSpec.args).toContain("--clean");
    expect(restoreSpec.args).toContain("--if-exists");
    expect(restoreSpec.args).toContain("--dbname=packman_restore");
    expect(restoreSpec.args[restoreSpec.args.length - 1]).toBe(
      path.join(restoreRoot, "postgresql", BACKUP_ID, "backup.dump"),
    );
    expect(restoreSpec.args.join(" ")).not.toContain(TARGET_SECRET);
    expect(restoreSpec.env.PGPASSWORD).toBe(TARGET_SECRET);
    expect(restoreSpec.env.PGDATABASE).toBe("packman_restore");
    expect(restoreSpec.env.PGAPPNAME).toBe("open-ethiopia-map-restore-rehearsal");

    const verifySpec = runner.calls[1];
    expect(verifySpec.command).toBe("psql");
    expect(verifySpec.args).toContain(
      "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public';",
    );
    expect(verifySpec.env.PGPASSWORD).toBe(TARGET_SECRET);

    const reportPath = path.join(restoreRoot, "postgresql", BACKUP_ID, "restore-report-attempt-1.json");
    const reportRaw = fs.readFileSync(reportPath, "utf8");
    expect(readJson(reportPath).status).toBe("completed");
    expect(reportRaw).not.toContain(TARGET_SECRET);
    expect(reportRaw).not.toContain(PROTECTED_SECRET);
    expect(reportRaw).not.toContain(tempRoot);
    expect(fs.readFileSync(path.join(restoreRoot, "postgresql", BACKUP_ID, "backup.dump"))).toEqual(
      BACKUP_BYTES,
    );
  });

  it("writes a sanitized failed report when pg_restore fails", async () => {
    writeBackupFixture(restoreRoot);
    const runner = new FakeRestoreRunner({
      pg_restore: () => ({
        exitCode: 1,
        stdout: "",
        stderr: `auth failed for r@secret near /private/var/folders/rehearsal.part`,
      }),
    });
    const useCase = new RehearsePostgresRestoreUseCase(
      options({ root: restoreRoot, commandRunner: runner, execute: true, confirmIsolated: true }),
    );

    await expect(useCase.execute()).rejects.toThrow(/restore rehearsal failed/i);

    const reportPath = path.join(restoreRoot, "postgresql", BACKUP_ID, "restore-report-attempt-1.json");
    const reportRaw = fs.readFileSync(reportPath, "utf8");
    expect(readJson(reportPath).status).toBe("failed");
    expect(readJson(reportPath).restoreVerified).toBe(false);
    expect(reportRaw).not.toContain(TARGET_SECRET);
    expect(reportRaw).not.toContain(PROTECTED_SECRET);
    expect(reportRaw).not.toContain(tempRoot);
    expect(reportRaw).toContain("<redacted>");
    expect(reportRaw).toContain("<path>");
    expect(runner.calls).toHaveLength(1);
  });

  it("does not claim verification when the restored table count is below the minimum", async () => {
    writeBackupFixture(restoreRoot);
    const runner = successfulRunner(0);
    const useCase = new RehearsePostgresRestoreUseCase(
      options({
        root: restoreRoot,
        commandRunner: runner,
        execute: true,
        confirmIsolated: true,
        minTables: 1,
      }),
    );

    await expect(useCase.execute()).rejects.toThrow(/minimum is 1/i);

    const report = readJson(
      path.join(restoreRoot, "postgresql", BACKUP_ID, "restore-report-attempt-1.json"),
    );
    expect(report.status).toBe("failed");
    expect(report.restoreVerified).toBe(false);
    expect(report.verification).toMatchObject({ minTables: 1, tableCount: 0 });
  });

  it("refuses to restore a backup that no longer matches its metadata", async () => {
    const directory = writeBackupFixture(restoreRoot);
    const tampered = Buffer.from("tampered backup\n", "utf8");
    fs.writeFileSync(path.join(directory, "backup.dump"), tampered);
    const runner = emptyRunner();

    await expect(
      new RehearsePostgresRestoreUseCase(
        options({ root: restoreRoot, commandRunner: runner, execute: true, confirmIsolated: true }),
      ).execute(),
    ).rejects.toThrow(/does not match its metadata/i);

    expect(runner.calls).toHaveLength(0);
    expect(fs.readFileSync(path.join(directory, "backup.dump"))).toEqual(tampered);
    expect(readJson(path.join(directory, "restore-report-attempt-1.json")).status).toBe("failed");
  });
});

describe("Restore rehearsal configuration and command wiring", () => {
  const EXECUTE_KEY = "MAP_DB_RESTORE_EXECUTE";
  const CONFIRM_KEY = "MAP_DB_RESTORE_CONFIRM_ISOLATED";
  const TARGET_KEY = "MAP_DB_RESTORE_DATABASE_URL";
  const ROOT_KEY = "MAP_DB_RESTORE_ROOT";
  const BACKUP_ROOT_KEY = "MAP_DB_BACKUP_ROOT";
  const before: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const key of [EXECUTE_KEY, CONFIRM_KEY, TARGET_KEY, ROOT_KEY, BACKUP_ROOT_KEY]) {
      before[key] = process.env[key];
    }
    vi.resetModules();
  });

  afterEach(() => {
    for (const key of [EXECUTE_KEY, CONFIRM_KEY, TARGET_KEY, ROOT_KEY, BACKUP_ROOT_KEY]) {
      if (before[key] === undefined) delete process.env[key];
      else process.env[key] = before[key];
    }
    vi.resetModules();
  });

  it("keeps execution and isolation confirmation disabled by default and registers the CLI", async () => {
    delete process.env[EXECUTE_KEY];
    delete process.env[CONFIRM_KEY];
    delete process.env[TARGET_KEY];
    // config reloads .env, so empty values are required to exercise the defaults.
    process.env[ROOT_KEY] = "";
    process.env[BACKUP_ROOT_KEY] = "";
    vi.resetModules();
    const { config: freshConfig } = await import("../../src/infrastructure/config");

    expect(freshConfig.dbRestore.execute).toBe(false);
    expect(freshConfig.dbRestore.confirmIsolated).toBe(false);
    expect(freshConfig.dbRestore.targetUrl).toBe("");
    expect(freshConfig.dbRestore.root).toBe(path.resolve(process.cwd(), "data", "backups"));

    const packageJson = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "package.json"), "utf8"),
    ) as { scripts: Record<string, string> };
    expect(packageJson.scripts["geo:restore:rehearse"]).toContain("scripts/db-restore-rehearsal.ts");

    const envExample = fs.readFileSync(path.join(process.cwd(), ".env.example"), "utf8");
    expect(envExample).toContain("MAP_DB_RESTORE_EXECUTE=false");
    expect(envExample).toContain("MAP_DB_RESTORE_CONFIRM_ISOLATED=false");
    expect(envExample).toContain("MAP_DB_RESTORE_DATABASE_URL=");
  });
});
