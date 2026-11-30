import { execFileSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BackupPortableUseCase } from "../../src/application/use-cases/db/backup-portable.use-case";
import { RestorePortableUseCase } from "../../src/application/use-cases/db/restore-portable.use-case";
import type {
  CommandRunResult,
  CommandRunSpec,
  ICommandRunner,
} from "../../src/domain/interfaces/postgres-backup.interface";
import {
  createBundleManifest,
  parseSha256Sidecar,
  writeSha256Sidecar,
} from "../../src/infrastructure/database/backup";
import { validateArchiveMembers } from "../../src/infrastructure/database/restore";
import { sha256File } from "../../src/infrastructure/geodata/checksum";

const DUMP_BYTES = Buffer.from("PORTABLE-PG-DUMP\n", "utf8");
const SECRET = "do-not-ship-this-secret";

class FakeCommandRunner implements ICommandRunner {
  readonly calls: CommandRunSpec[] = [];

  constructor(
    private readonly implementation: (spec: CommandRunSpec) => CommandRunResult | Promise<CommandRunResult>,
  ) {}

  async run(spec: CommandRunSpec): Promise<CommandRunResult> {
    this.calls.push(spec);
    return this.implementation(spec);
  }
}

function ok(stdout = ""): CommandRunResult {
  return { exitCode: 0, stdout, stderr: "" };
}

function readJson(filePath: string): Record<string, unknown> {
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as Record<string, unknown>;
}

function runRealTar(spec: CommandRunSpec): CommandRunResult {
  execFileSync(spec.command, spec.args, { stdio: "pipe" });
  return ok();
}

function tarMembers(bundlePath: string): string[] {
  return execFileSync("tar", ["--list", "--gzip", `--file=${bundlePath}`], { encoding: "utf8" })
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

interface TestBundle {
  bundlePath: string;
  manifestPath: string;
  stagingRoot: string;
}

async function createTestBundle(input: {
  workspaceRoot: string;
  backupRoot: string;
  backupId: string;
}): Promise<TestBundle> {
  const stagingRoot = path.join(input.backupRoot, "portable", input.backupId, "bundle");
  const databaseDirectory = path.join(stagingRoot, "database");
  fs.mkdirSync(databaseDirectory, { recursive: true });

  const sourceFiles = [
    { relative: "data/geo-archive/archive/checksum.sha256", content: "source-checksum\n" },
    {
      relative: "data/geo-archive/archive/osm/ethiopia-latest.osm.pbf",
      content: "pbf-bytes\n",
    },
    { relative: "data/tiles/ethiopia.pmtiles", content: "pmtiles-bytes\n" },
    { relative: "assets/sprites/poi.json", content: "{}\n" },
  ];
  for (const source of sourceFiles) {
    const absolute = path.join(stagingRoot, source.relative);
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    fs.writeFileSync(absolute, source.content, "utf8");
  }

  fs.writeFileSync(path.join(databaseDirectory, "backup.dump"), DUMP_BYTES);
  fs.writeFileSync(
    path.join(databaseDirectory, "metadata.json"),
    `${JSON.stringify({ schemaVersion: 1, backupId: input.backupId, sha256: await sha256File(path.join(databaseDirectory, "backup.dump")) })}\n`,
    "utf8",
  );

  const entries = [];
  for (const relative of [...sourceFiles.map((item) => item.relative), "database/backup.dump", "database/metadata.json"]) {
    const absolute = path.join(stagingRoot, relative);
    entries.push({
      path: relative,
      sizeBytes: fs.statSync(absolute).size,
      sha256: await sha256File(absolute),
    });
  }
  const manifest = createBundleManifest({
    backupId: input.backupId,
    createdAt: "2026-11-30T00:00:00.000Z",
    bundleFilename: `${input.backupId}.tar.gz`,
    includes: ["data/geo-archive", "data/tiles", "assets/sprites"],
    files: entries,
    database: {
      sizeBytes: DUMP_BYTES.length,
      sha256: await sha256File(path.join(databaseDirectory, "backup.dump")),
    },
  });
  const manifestPath = path.join(stagingRoot, "manifest.json");
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

  const bundlePath = path.join(input.backupRoot, "bundles", `${input.backupId}.tar.gz`);
  fs.mkdirSync(path.dirname(bundlePath), { recursive: true });
  execFileSync("tar", [
    "--create",
    "--gzip",
    `--file=${bundlePath}`,
    "-C",
    stagingRoot,
    ...entries.map((entry) => entry.path),
    "manifest.json",
  ]);
  await writeSha256Sidecar(bundlePath, await sha256File(bundlePath));
  return { bundlePath, manifestPath, stagingRoot };
}

describe("portable data backup", () => {
  let workspaceRoot: string;
  let backupRoot: string;

  beforeEach(() => {
    workspaceRoot = fs.mkdtempSync(path.join(os.tmpdir(), "portable-backup-workspace-"));
    backupRoot = path.join(workspaceRoot, "data", "backups");
    fs.mkdirSync(path.join(workspaceRoot, "data", "geo-archive", "archive"), { recursive: true });
    fs.mkdirSync(path.join(workspaceRoot, "data", "geo-archive", "quarantine"), { recursive: true });
    fs.mkdirSync(path.join(workspaceRoot, "data", "tiles"), { recursive: true });
    fs.mkdirSync(path.join(workspaceRoot, "assets", "sprites"), { recursive: true });
    fs.writeFileSync(path.join(workspaceRoot, ".env"), `PGPASSWORD=${SECRET}\n`, "utf8");
    fs.writeFileSync(path.join(workspaceRoot, "data", "geo-archive", "archive", "manifest.json"), "{}\n", "utf8");
    fs.writeFileSync(path.join(workspaceRoot, "data", "geo-archive", "quarantine", "bad.part"), "junk\n", "utf8");
    fs.writeFileSync(path.join(workspaceRoot, "data", "tiles", "ethiopia.pmtiles"), "tiles\n", "utf8");
    fs.writeFileSync(path.join(workspaceRoot, "assets", "sprites", "poi.json"), "{}\n", "utf8");
  });

  afterEach(() => {
    fs.rmSync(workspaceRoot, { recursive: true, force: true });
  });

  it("is dry-run by default and does not invoke commands or write files", async () => {
    const runner = new FakeCommandRunner(() => ok());
    const result = await new BackupPortableUseCase({
      workspaceRoot,
      root: backupRoot,
      databaseUrl: "",
      databaseLabel: "packman_maps",
      mode: "docker",
      execute: false,
      commandRunner: runner,
      backupId: "dry-run-backup",
      attemptId: "attempt-1",
      now: () => new Date("2026-11-30T00:00:00.000Z"),
    }).execute();

    expect(result.report.status).toBe("dry_run");
    expect(result.report.bundlePath).toBe("bundles/dry-run-backup.tar.gz");
    expect(runner.calls).toHaveLength(0);
    expect(fs.existsSync(backupRoot)).toBe(false);
  });

  it("creates a checksummed portable bundle without secrets or excluded files", async () => {
    const containerDumps = new Map<string, Buffer>();
    const runner = new FakeCommandRunner((spec) => {
      const shell = spec.args[spec.args.length - 1] ?? "";
      if (spec.command === "docker" && shell.includes("pg_dump")) {
        const match = shell.match(/--file=(\S+)/);
        if (!match) throw new Error("Missing container dump path");
        containerDumps.set(match[1], DUMP_BYTES);
        return ok();
      }
      if (spec.command === "docker" && spec.args[1] === "cp") {
        const containerPath = spec.args[2].slice("map-postgres:".length);
        const bytes = containerDumps.get(containerPath);
        if (!bytes) throw new Error("Missing container dump");
        fs.writeFileSync(spec.args[3], bytes);
        return ok();
      }
      if (spec.command === "docker" && spec.args.includes("-f")) {
        return ok();
      }
      if (spec.command === "tar") return runRealTar(spec);
      return ok();
    });

    const result = await new BackupPortableUseCase({
      workspaceRoot,
      root: backupRoot,
      databaseUrl: "",
      databaseLabel: "packman_maps",
      mode: "docker",
      execute: true,
      commandRunner: runner,
      backupId: "backup-2026-11-30",
      attemptId: "attempt-2",
      keep: 6,
      now: () => new Date("2026-11-30T12:00:00.000Z"),
    }).execute();

    expect(result.report.status).toBe("completed");
    const bundlePath = path.join(backupRoot, "bundles", "backup-2026-11-30.tar.gz");
    expect(fs.existsSync(bundlePath)).toBe(true);
    expect(fs.existsSync(`${bundlePath}.sha256`)).toBe(true);

    const sidecar = fs.readFileSync(`${bundlePath}.sha256`, "utf8");
    expect(parseSha256Sidecar(sidecar)).toBe(await sha256File(bundlePath));

    const members = tarMembers(bundlePath);
    expect(members).toContain("manifest.json");
    expect(members).toContain("database/backup.dump");
    expect(members).toContain("data/tiles/ethiopia.pmtiles");
    expect(members).toContain("assets/sprites/poi.json");
    expect(members.some((member) => member.includes(".env"))).toBe(false);
    expect(members.some((member) => member.includes("quarantine"))).toBe(false);

    const stagingRoot = path.join(backupRoot, "portable", "backup-2026-11-30", "bundle");
    const manifest = readJson(path.join(stagingRoot, "manifest.json"));
    expect(Array.isArray(manifest.files)).toBe(true);
    expect(JSON.stringify(manifest)).not.toContain(SECRET);
    expect(JSON.stringify(result.report)).not.toContain(SECRET);
    expect(JSON.stringify(result.report)).not.toContain(workspaceRoot);

    const metadata = readJson(path.join(stagingRoot, "database", "metadata.json"));
    expect(metadata.command).toBe("pg_dump");
    expect(metadata.sha256).toBe(await sha256File(path.join(stagingRoot, "database", "backup.dump")));
  });
});

describe("portable data restore", () => {
  let workspaceRoot: string;
  let backupRoot: string;

  beforeEach(() => {
    workspaceRoot = fs.mkdtempSync(path.join(os.tmpdir(), "portable-restore-workspace-"));
    backupRoot = path.join(workspaceRoot, "data", "backups");
  });

  afterEach(() => {
    fs.rmSync(workspaceRoot, { recursive: true, force: true });
  });

  it("is dry-run without execute and fresh confirmation", async () => {
    const runner = new FakeCommandRunner(() => ok());
    const result = await new RestorePortableUseCase({
      workspaceRoot,
      root: backupRoot,
      bundlePath: "data/backups/bundles/dry-run.tar.gz",
      databaseUrl: "",
      protectedUrl: "",
      mode: "docker",
      execute: false,
      confirmFresh: false,
      allowReplace: false,
      commandRunner: runner,
      backupId: "dry-run",
      attemptId: "attempt-3",
    }).execute();

    expect(result.report.status).toBe("dry_run");
    expect(runner.calls).toHaveLength(0);
    expect(fs.existsSync(backupRoot)).toBe(false);
  });

  it("refuses a bundle whose checksum does not match the sidecar", async () => {
    const { bundlePath } = await createTestBundle({
      workspaceRoot,
      backupRoot,
      backupId: "tampered-backup",
    });
    fs.writeFileSync(bundlePath, "tampered\n", "utf8");
    const runner = new FakeCommandRunner(() => ok());

    await expect(
      new RestorePortableUseCase({
        workspaceRoot,
        root: backupRoot,
        bundlePath,
        databaseUrl: "",
        protectedUrl: "",
        mode: "docker",
        execute: true,
        confirmFresh: true,
        allowReplace: false,
        commandRunner: runner,
        attemptId: "attempt-4",
      }).execute(),
    ).rejects.toThrow(/checksum does not match/i);
    expect(runner.calls).toHaveLength(0);
  });

  it("rejects unsafe archive member names before extraction", () => {
    expect(() =>
      validateArchiveMembers(
        [
          "../etc/passwd",
          "manifest.json",
          "database/backup.dump",
          "database/metadata.json",
        ].join("\n"),
      ),
    ).toThrow(/unsafe archive member/i);
  });

  it("verifies, copies, restores, and seeds a fresh target", async () => {
    const { bundlePath } = await createTestBundle({
      workspaceRoot,
      backupRoot,
      backupId: "restore-backup",
    });
    let tableCount = 0;
    let osrmSeeded = false;
    let restoreCalled = false;
    const runner = new FakeCommandRunner((spec) => {
      const shell = spec.args[spec.args.length - 1] ?? "";
      if (spec.command === "tar") {
        const output = execFileSync(spec.command, spec.args, { encoding: "utf8" });
        return ok(output);
      }
      if (spec.command === "docker" && shell.includes("psql")) {
        return ok(`${tableCount}\n`);
      }
      if (spec.command === "docker" && shell.includes("pg_restore")) {
        restoreCalled = true;
        tableCount = 42;
        return ok();
      }
      if (spec.command === "docker" && spec.args[0] === "run") {
        osrmSeeded = true;
        return ok();
      }
      return ok();
    });

    const result = await new RestorePortableUseCase({
      workspaceRoot,
      root: backupRoot,
      bundlePath,
      databaseUrl: "",
      protectedUrl: "",
      mode: "docker",
      execute: true,
      confirmFresh: true,
      allowReplace: false,
      commandRunner: runner,
      attemptId: "attempt-5",
      minTables: 10,
      osrmVolume: "test_osrm_data",
    }).execute();

    expect(result.report.status).toBe("completed");
    expect(result.report.preRestoreTableCount).toBe(0);
    expect(result.report.postRestoreTableCount).toBe(42);
    expect(result.report.manifestFileCount).toBe(6);
    expect(result.report.copiedFileCount).toBe(6);
    expect(result.report.osrmSeeded).toBe(true);
    expect(restoreCalled).toBe(true);
    expect(osrmSeeded).toBe(true);
    expect(fs.existsSync(path.join(workspaceRoot, "data", "tiles", "ethiopia.pmtiles"))).toBe(true);
    expect(fs.existsSync(path.join(workspaceRoot, "assets", "sprites", "poi.json"))).toBe(true);
    expect(JSON.stringify(result.report)).not.toContain(workspaceRoot);
  });
});

describe("portable backup schedule configuration", () => {
  it("keeps a bi-monthly cron example and systemd timer checked in", () => {
    const cron = fs.readFileSync(
      path.join(process.cwd(), "scripts", "cron", "data-backup.cron"),
      "utf8",
    );
    expect(cron).toContain("1,3,5,7,9,11");

    const timer = fs.readFileSync(
      path.join(process.cwd(), "scripts", "systemd", "open-ethiopia-map-backup.timer"),
      "utf8",
    );
    for (const month of ["01", "03", "05", "07", "09", "11"]) {
      expect(timer).toContain(`*-${month}-01 03:15:00`);
    }

    const envExample = fs.readFileSync(path.join(process.cwd(), ".env.example"), "utf8");
    expect(envExample).toContain("MAP_DATA_BACKUP_KEEP=6");
    expect(envExample).toContain("MAP_DATA_RESTORE_CONFIRM_FRESH=false");

    vi.resetModules();
  });
});
