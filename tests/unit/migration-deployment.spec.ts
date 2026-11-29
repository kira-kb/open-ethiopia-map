import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { spawnSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";

const ROOT = process.cwd();
const MIGRATE_SCRIPT = path.join(ROOT, "scripts", "migrate.sh");
const START_SCRIPT = path.join(ROOT, "scripts", "start.sh");
const PACKAGE_JSON = path.join(ROOT, "package.json");
const BASELINE_MIGRATION = "202611260001_phase1_security_tenant";

interface MigrationRun {
  status: number | null;
  stdout: string;
  stderr: string;
  commands: string[];
}

describe("Batch 7 — fail-closed migration deployment", () => {
  let tempDir: string;
  let fakeBinDir: string;
  let commandLog: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "map-migration-test-"));
    fakeBinDir = path.join(tempDir, "bin");
    commandLog = path.join(tempDir, "npx.log");
    fs.mkdirSync(fakeBinDir);
    const fakeNpx = path.join(fakeBinDir, "npx");
    fs.writeFileSync(
      fakeNpx,
      [
        "#!/bin/sh",
        `printf '%s\\n' "$*" >> "${commandLog}"`,
        'exit "${FAKE_NPX_EXIT:-0}"',
        "",
      ].join("\n"),
      { mode: 0o755 },
    );
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  function runMigration(
    args: string[] = [],
    overrides: Record<string, string | undefined> = {},
  ): MigrationRun {
    const env: Record<string, string | undefined> = {
      ...process.env,
      PATH: `${fakeBinDir}:${process.env.PATH ?? ""}`,
      MAP_DATABASE_URL: "postgresql://test:test@localhost:5432/test?schema=public",
      DATABASE_URL: "",
      MAP_DATABASE_MIGRATION_MODE: "",
      MAP_DATABASE_BASELINE_CONFIRMED: undefined,
      FAKE_NPX_LOG: commandLog,
      FAKE_NPX_EXIT: "0",
      ...overrides,
    };
    for (const [key, value] of Object.entries(env)) {
      if (value === undefined) delete env[key];
    }

    const result = spawnSync("sh", [MIGRATE_SCRIPT, ...args], {
      cwd: ROOT,
      env,
      encoding: "utf8",
    });
    const commands = fs.existsSync(commandLog)
      ? fs.readFileSync(commandLog, "utf8").trim().split("\n").filter(Boolean)
      : [];

    return {
      status: result.status,
      stdout: result.stdout ?? "",
      stderr: result.stderr ?? "",
      commands,
    };
  }

  it("applies checked-in migrations with prisma migrate deploy", () => {
    const result = runMigration();

    expect(result.status).toBe(0);
    expect(result.commands).toEqual(["prisma migrate deploy"]);
    expect(result.stdout).toContain("Database migrations are up to date.");
    expect(result.stdout).not.toContain("postgresql://");
  });

  it("propagates a migration failure so startup cannot continue", () => {
    const result = runMigration([], { FAKE_NPX_EXIT: "7" });

    expect(result.status).toBe(7);
    expect(result.commands).toEqual(["prisma migrate deploy"]);
    expect(result.stdout).not.toContain("up to date");
  });

  it("requires a database URL before invoking Prisma", () => {
    const result = runMigration([], {
      MAP_DATABASE_URL: "",
      DATABASE_URL: "",
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("MAP_DATABASE_URL is required");
    expect(result.commands).toEqual([]);
  });

  it("rejects unknown migration modes", () => {
    const result = runMigration(["reset"]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("unknown migration mode");
    expect(result.commands).toEqual([]);
  });

  it("requires explicit confirmation before baselining a legacy database", () => {
    const result = runMigration(["baseline"]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("MAP_DATABASE_BASELINE_CONFIRMED=true");
    expect(result.commands).toEqual([]);
  });

  it("baselines the checked-in migration once, then deploys pending migrations", () => {
    const result = runMigration(["baseline"], {
      MAP_DATABASE_BASELINE_CONFIRMED: "true",
    });

    expect(result.status).toBe(0);
    expect(result.commands).toEqual([
      `prisma migrate resolve --applied ${BASELINE_MIGRATION}`,
      "prisma migrate deploy",
    ]);
  });

  it("keeps the standalone startup path free of db push and swallowed failures", () => {
    const startScript = fs.readFileSync(START_SCRIPT, "utf8");

    expect(startScript).toContain('"${SCRIPT_DIR}/migrate.sh"');
    expect(startScript).not.toContain("prisma db push");
    expect(startScript).not.toMatch(/"\$\{SCRIPT_DIR\}\/migrate\.sh"\s*\|\|/);
    expect(startScript).toContain("trap cleanup_osrm 0 1 2 15");
    expect(startScript.indexOf("migrate.sh")).toBeLessThan(
      startScript.indexOf("Starting Open Ethiopia Map API Service"),
    );
  });

  it("exposes deploy, baseline, and status npm scripts without db push", () => {
    const packageJson = JSON.parse(fs.readFileSync(PACKAGE_JSON, "utf8")) as {
      scripts: Record<string, string>;
    };

    expect(packageJson.scripts["db:migrate:deploy"]).toBe("sh scripts/migrate.sh");
    expect(packageJson.scripts["db:migrate:baseline"]).toBe("sh scripts/migrate.sh baseline");
    expect(packageJson.scripts["db:migrate:status"]).toBe("prisma migrate status");
    expect(packageJson.scripts["db:push"]).toBeUndefined();
  });
});
