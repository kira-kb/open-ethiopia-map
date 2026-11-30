import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import type { Writable } from "stream";

import { GAZETTEER_SYNC_TABLES } from "../../../domain/entities/gazetteer-sync.entity";
import type {
  GazetteerApplyRequest,
  GazetteerApplyResult,
  GazetteerSyncPreflight,
  IGazetteerSyncGateway,
} from "../../../domain/interfaces/gazetteer-sync.interface";
import {
  buildSyncSql,
  containsCopyTerminator,
  parseSyncReportLine,
} from "./gazetteer-sync-sql";

interface TargetConnection {
  host: string;
  database: string;
  args: string[];
  env: NodeJS.ProcessEnv;
}

function targetConnection(targetUrl: string): TargetConnection {
  const parsed = new URL(targetUrl);
  if (!parsed.hostname || !parsed.username || !parsed.pathname || parsed.pathname.length <= 1) {
    throw new Error("Target database URL must include host, user, and database name");
  }
  const password = parsed.password ? decodeURIComponent(parsed.password) : "";
  const isLocalHost = /^(localhost|127\.0\.0\.1|::1|map-postgres)$/.test(parsed.hostname);
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PGSSLMODE: isLocalHost ? "prefer" : "require",
  };
  if (password) env.PGPASSWORD = password;

  return {
    host: parsed.hostname,
    database: decodeURIComponent(parsed.pathname.slice(1)),
    args: [
      "-X",
      "-v",
      "ON_ERROR_STOP=1",
      "-At",
      "-q",
      "-h",
      parsed.hostname,
      "-p",
      parsed.port || "5432",
      "-U",
      decodeURIComponent(parsed.username),
      "-d",
      decodeURIComponent(parsed.pathname.slice(1)),
    ],
    env,
  };
}

interface PsqlResult {
  stdout: string;
  stderr: string;
  code: number | null;
}

function spawnPsql(connection: TargetConnection): ReturnType<typeof spawn> {
  return spawn("psql", connection.args, {
    env: connection.env,
    stdio: ["pipe", "pipe", "pipe"],
  });
}

async function collect(child: ReturnType<typeof spawn>): Promise<PsqlResult> {
  let stdout = "";
  let stderr = "";
  child.stdout!.on("data", (chunk) => {
    stdout = `${stdout}${chunk.toString()}`;
  });
  child.stderr!.on("data", (chunk) => {
    stderr = `${stderr}${chunk.toString()}`.slice(-8000);
  });
  const code = await new Promise<number | null>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", resolve);
  });
  return { stdout, stderr, code };
}

async function write(stream: Writable, text: string): Promise<void> {
  if (!text) return;
  if (!stream.write(text)) {
    await new Promise<void>((resolve, reject) => {
      stream.once("drain", resolve);
      stream.once("error", reject);
    });
  }
}

async function readSqlResult(sql: string, connection: TargetConnection): Promise<PsqlResult> {
  const child = spawnPsql(connection);
  child.stdin!.on("error", () => undefined);
  child.stdin!.end(`${sql.trim()}\n`);
  const result = await collect(child);
  if (result.code !== 0) {
    throw new Error(`Target database query failed: ${publicError(result.stderr)}`);
  }
  return result;
}

/** Applies a verified snapshot to the target through staging tables and one transaction. */
export class PsqlGazetteerSyncGateway implements IGazetteerSyncGateway {
  async preflight(targetUrl: string): Promise<GazetteerSyncPreflight> {
    const connection = targetConnection(targetUrl);
    const countSelects = GAZETTEER_SYNC_TABLES.map(
      (table) => `SELECT 'preflight:${table}', count(*)::text FROM "${table}";`,
    );
    const sql = [
      "SELECT 'preflight:migrations', count(*)::text FROM \"_prisma_migrations\";",
      ...countSelects,
      "SELECT 'preflight:database', current_database();",
    ].join("\n");
    const result = await readSqlResult(sql, connection);
    const values = new Map<string, string>();
    for (const line of result.stdout.split("\n")) {
      const [key, ...rest] = line.trim().split("|");
      if (key?.startsWith("preflight:")) values.set(key, rest.join("|"));
    }
    const migrations = Number(values.get("preflight:migrations"));
    const database = values.get("preflight:database");
    const counts = {} as Record<string, number>;
    for (const table of GAZETTEER_SYNC_TABLES) {
      counts[table] = Number(values.get(`preflight:${table}`));
    }
    if (!Number.isFinite(migrations) || !database) {
      throw new Error(`Target preflight returned incomplete results: ${publicError(result.stderr)}`);
    }
    for (const table of GAZETTEER_SYNC_TABLES) {
      if (!Number.isFinite(counts[table])) {
        throw new Error(`Target preflight did not report ${table}`);
      }
    }
    return { host: connection.host, database, migrations, counts };
  }

  async apply(request: GazetteerApplyRequest): Promise<GazetteerApplyResult> {
    const connection = targetConnection(request.targetUrl);
    const sql = buildSyncSql(request.manifest, request.statementTimeoutMs);
    const child = spawnPsql(connection);
    const resultPromise = collect(child);
    const stdin = child.stdin!;
    stdin.on("error", () => undefined);

    try {
      await write(stdin, sql.setupSql);
      for (const table of GAZETTEER_SYNC_TABLES) {
        const entry = request.manifest.tables.find((candidate) => candidate.table === table);
        if (!entry) throw new Error(`Manifest is missing table ${table}`);
        const csvPath = path.join(request.snapshotDirectory, entry.file);
        const content = await fs.promises.readFile(csvPath, "utf8");
        if (containsCopyTerminator(content)) {
          throw new Error(`Refusing to sync ${entry.file}: contains a COPY terminator line`);
        }
        await write(stdin, sql.copyCommand(table));
        await write(stdin, content.endsWith("\n") ? content : `${content}\n`);
        await write(stdin, sql.afterCopySql(table));
      }
      await write(stdin, sql.finalSql);
      stdin.end();
    } catch (error) {
      stdin.destroy();
      child.kill();
      await resultPromise.catch(() => undefined);
      throw error;
    }

    const result = await resultPromise;
    if (result.code !== 0) {
      throw new Error(`Target database sync failed: ${publicError(result.stderr)}`);
    }

    const stagedRows: Record<string, number> = {};
    const afterRows: Record<string, number> = {};
    for (const line of result.stdout.split("\n")) {
      const parsed = parseSyncReportLine(line);
      if (!parsed) continue;
      const table = parsed.key.split(":")[2];
      const value = Number(parsed.value);
      if (!Number.isFinite(value)) continue;
      if (parsed.key.startsWith("sync:staged:")) stagedRows[table] = value;
      if (parsed.key.startsWith("sync:after:")) afterRows[table] = value;
    }
    for (const table of GAZETTEER_SYNC_TABLES) {
      if (stagedRows[table] === undefined || afterRows[table] === undefined) {
        throw new Error(`Target database sync did not report counts for ${table}`);
      }
    }
    return { stagedRows, afterRows };
  }
}

function publicError(stderr: string): string {
  const lines = stderr
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  return (lines[lines.length - 1] || "unknown psql error").slice(0, 500);
}
