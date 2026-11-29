import { execFile } from "child_process";

import type {
  CommandRunResult,
  CommandRunSpec,
  ICommandRunner,
} from "../../../domain/interfaces/postgres-backup.interface";

export const AMBIENT_PG_ENVIRONMENT_KEYS = [
  "PGSERVICE",
  "PGSERVICEFILE",
  "PGOPTIONS",
] as const;

/**
 * Builds the child-process environment for PostgreSQL commands.
 *
 * Empty PG* service variables are rejected by PostgreSQL 16 clients, so the
 * variables are removed rather than set to empty strings. Ambient values are
 * removed too, preserving the original service-file isolation intent.
 */
export function buildCommandEnvironment(specEnv: Record<string, string>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of AMBIENT_PG_ENVIRONMENT_KEYS) delete env[key];
  for (const [key, value] of Object.entries(specEnv)) env[key] = value;
  for (const key of AMBIENT_PG_ENVIRONMENT_KEYS) delete env[key];
  return env;
}

/** Runs pg_dump/pg_restore/psql as a separate process. Credentials are supplied only in env. */
export class NodeCommandRunner implements ICommandRunner {
  run(spec: CommandRunSpec): Promise<CommandRunResult> {
    return new Promise((resolve) => {
      execFile(
        spec.command,
        spec.args,
        {
          env: buildCommandEnvironment(spec.env),
          timeout: spec.timeoutMs,
          maxBuffer: 1024 * 1024,
          windowsHide: true,
        },
        (error, stdout, stderr) => {
          const stdoutText = safeProcessOutput(stdout);
          const stderrText = safeProcessOutput(stderr);
          if (!error) {
            resolve({ exitCode: 0, stdout: stdoutText, stderr: stderrText });
            return;
          }
          const code =
            typeof error.code === "number" ? error.code : typeof error.signal === "string" ? 1 : 127;
          const message =
            typeof error.code === "string" && error.code === "ENOENT"
              ? "Backup command executable was not found"
              : typeof error.signal === "string"
                ? "Backup command terminated by signal"
                : "Backup command failed";
          resolve({
            exitCode: code,
            stdout: stdoutText,
            stderr: stderrText.trim().length > 0 ? stderrText : message,
          });
        },
      );
    });
  }
}

function safeProcessOutput(value: string | Buffer): string {
  return value.toString("utf8").slice(0, 8192);
}
