/** Parsed PostgreSQL connection parameters passed to pg_dump through PG* env vars. */
export interface PostgresConnectionSettings {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string | null;
  sslmode: string | null;
}

export interface CommandRunSpec {
  command: string;
  args: string[];
  env: Record<string, string>;
  timeoutMs: number;
}

export interface CommandRunResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

/** External-process boundary used by the backup use case and its tests. */
export interface ICommandRunner {
  run(spec: CommandRunSpec): Promise<CommandRunResult>;
}
