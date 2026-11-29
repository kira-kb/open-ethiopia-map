import { BackupPostgresUseCase } from "../src/application/use-cases/db/backup-postgres.use-case";
import { config } from "../src/infrastructure/config";
import { NodeCommandRunner } from "../src/infrastructure/database/backup";
import { publicBackupError } from "../src/infrastructure/database/backup/postgres-backup";

async function main(): Promise<void> {
  const execute = config.dbBackup.execute;
  const backupId = process.argv[2]?.trim() || undefined;
  const attemptId = process.argv[3]?.trim() || undefined;
  const databaseUrl = config.dbBackup.databaseUrl || config.database.url;

  try {
    const useCase = new BackupPostgresUseCase({
      root: config.dbBackup.root,
      databaseUrl,
      databaseLabel: config.dbBackup.label,
      execute,
      commandRunner: new NodeCommandRunner(),
      backupId,
      attemptId,
      timeoutMs: config.dbBackup.timeoutMs,
    });
    const result = await useCase.execute();

    console.log(
      JSON.stringify(
        {
          timestamp: new Date().toISOString(),
          mode: execute ? "execute" : "dry_run",
          execute,
          status: result.report.status,
          backupId: result.report.backupId,
          attemptId: result.report.attemptId,
          databaseLabel: result.report.databaseLabel,
          sizeBytes: result.report.sizeBytes,
          sha256: result.report.sha256,
          report: result.relativeReportPath,
          issues: result.report.issues,
          notes: result.report.notes,
          scope: "pg_dump custom-format backup only; no restore or recovery verification performed",
        },
        null,
        2,
      ),
    );
  } catch (err) {
    console.error(
      JSON.stringify(
        {
          timestamp: new Date().toISOString(),
          level: "error",
          context: "db-backup-postgres",
          message: "PostgreSQL backup command failed",
          mode: execute ? "execute" : "dry_run",
          execute,
          backupId: backupId ?? null,
          attemptId: attemptId ?? null,
          error: publicBackupError(err, [databaseUrl]),
        },
        null,
        2,
      ),
    );
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level: "error",
      context: "db-backup-postgres",
      message: "PostgreSQL backup command failed unexpectedly",
      error: publicBackupError(err),
    }),
  );
  process.exitCode = 1;
});
