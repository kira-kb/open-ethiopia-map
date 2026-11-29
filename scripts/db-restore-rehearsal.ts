import { RehearsePostgresRestoreUseCase } from "../src/application/use-cases/db/rehearse-postgres-restore.use-case";
import { config } from "../src/infrastructure/config";
import { NodeCommandRunner } from "../src/infrastructure/database/backup";
import { publicBackupError } from "../src/infrastructure/database/backup/postgres-backup";

async function main(): Promise<void> {
  const execute = config.dbRestore.execute;
  const backupId = process.argv[2]?.trim() || "";
  const attemptId = process.argv[3]?.trim() || undefined;
  const targetUrl = config.dbRestore.targetUrl;
  const protectedUrl = config.dbBackup.databaseUrl || config.database.url;

  try {
    const useCase = new RehearsePostgresRestoreUseCase({
      root: config.dbRestore.root,
      backupId,
      targetUrl,
      protectedUrl,
      execute,
      confirmIsolated: config.dbRestore.confirmIsolated,
      commandRunner: new NodeCommandRunner(),
      attemptId,
      minTables: config.dbRestore.minTables,
      timeoutMs: config.dbRestore.timeoutMs,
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
          restoreVerified: result.report.restoreVerified,
          tableCount: result.report.verification.tableCount,
          sourceChecksum: result.report.sourceChecksum,
          report: result.relativeReportPath,
          issues: result.report.issues,
          notes: result.report.notes,
          scope: "restore rehearsal against an explicitly configured isolated target only; no production recovery claim",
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
          context: "db-restore-rehearsal",
          message: "PostgreSQL restore rehearsal command failed",
          mode: execute ? "execute" : "dry_run",
          execute,
          backupId: backupId || null,
          error: publicBackupError(err, [targetUrl, protectedUrl]),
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
      context: "db-restore-rehearsal",
      message: "PostgreSQL restore rehearsal command failed unexpectedly",
      error: publicBackupError(err),
    }),
  );
  process.exitCode = 1;
});
