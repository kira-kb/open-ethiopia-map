import { spawn } from "child_process";
import { createHash } from "crypto";
import fs from "fs";
import { Transform } from "stream";
import { pipeline } from "stream/promises";

import {
  GAZETTEER_SYNC_TABLES,
  type GazetteerSyncTable,
} from "../../../domain/entities/gazetteer-sync.entity";
import type {
  GazetteerExportRequest,
  GazetteerExportResult,
  IGazetteerSnapshotGateway,
} from "../../../domain/interfaces/gazetteer-sync.interface";
import { buildCountSql } from "./gazetteer-sync-sql";

interface RunResult {
  stdout: string;
  stderr: string;
  code: number | null;
}

function shellCommand(args: string[]): string {
  return [
    "exec psql",
    "-X",
    "-v ON_ERROR_STOP=1",
    "-U \"$POSTGRES_USER\"",
    "-d \"$POSTGRES_DB\"",
    "-P pager=off",
    ...args,
  ].join(" ");
}

/** Reads the local Compose database through `docker compose exec` (no published port). */
export class DockerGazetteerSnapshotGateway implements IGazetteerSnapshotGateway {
  constructor(private readonly service = "map-postgres") {}

  async exportCsv(request: GazetteerExportRequest): Promise<GazetteerExportResult> {
    const child = spawn(
      "docker",
      ["compose", "exec", "-T", this.service, "sh", "-lc", shellCommand(["-q"])],
      { stdio: ["pipe", "pipe", "pipe"] },
    );

    let stderr = "";
    child.stderr.on("data", (chunk) => {
      stderr = `${stderr}${chunk.toString()}`.slice(-8000);
    });

    let bytes = 0;
    const hash = createHash("sha256");
    const hasher = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        hash.update(chunk);
        bytes += chunk.length;
        callback(null, chunk);
      },
    });

    const exited = new Promise<number | null>((resolve, reject) => {
      child.on("error", reject);
      child.on("close", resolve);
    });

    child.stdin.on("error", () => undefined);
    child.stdin.end(`COPY (${request.selectSql}) TO STDOUT WITH (FORMAT csv, HEADER true);\n`);

    await pipeline(child.stdout, hasher, fs.createWriteStream(request.outputPath));
    const code = await exited;
    if (code !== 0) {
      throw new Error(`Local CSV export failed for ${request.table}: ${publicError(stderr)}`);
    }

    const rows = await this.count(request.table, buildCountSql(request.selectSql));
    return { rows, bytes, sha256: hash.digest("hex") };
  }

  async countAll(): Promise<Record<GazetteerSyncTable, number>> {
    const selects = GAZETTEER_SYNC_TABLES.map(
      (table) => `(SELECT count(*)::text FROM "${table}") AS "${table}"`,
    ).join(", ");
    const result = await this.run(`SELECT ${selects};`, ["-At", "-F '|'"]);
    const values = result.stdout.trim().split("|");
    if (values.length !== GAZETTEER_SYNC_TABLES.length) {
      throw new Error(`Unexpected local count result: ${publicError(result.stderr)}`);
    }
    const counts = {} as Record<GazetteerSyncTable, number>;
    GAZETTEER_SYNC_TABLES.forEach((table, index) => {
      counts[table] = parseCount(values[index], table);
    });
    return counts;
  }

  private async count(table: GazetteerSyncTable, sql: string): Promise<number> {
    const result = await this.run(sql, ["-At"]);
    return parseCount(result.stdout.trim(), table);
  }

  private async run(sql: string, args: string[]): Promise<RunResult> {
    const child = spawn(
      "docker",
      ["compose", "exec", "-T", this.service, "sh", "-lc", shellCommand(args)],
      { stdio: ["pipe", "pipe", "pipe"] },
    );
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout = `${stdout}${chunk.toString()}`;
    });
    child.stderr.on("data", (chunk) => {
      stderr = `${stderr}${chunk.toString()}`.slice(-8000);
    });
    child.stdin.on("error", () => undefined);
    child.stdin.end(`${sql.trim()}\n`);

    const code = await new Promise<number | null>((resolve, reject) => {
      child.on("error", reject);
      child.on("close", resolve);
    });
    if (code !== 0) {
      throw new Error(`Local database query failed: ${publicError(stderr)}`);
    }
    return { stdout, stderr, code };
  }
}

function parseCount(value: string, label: string): number {
  const count = Number(value.trim());
  if (!Number.isFinite(count) || count < 0) {
    throw new Error(`Invalid row count returned for ${label}`);
  }
  return count;
}

function publicError(stderr: string): string {
  const lines = stderr
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("psql:"));
  return (lines[lines.length - 1] || "unknown psql error").slice(0, 500);
}
