import path from "path";

import { BackupPortableUseCase } from "../src/application/use-cases/db/backup-portable.use-case";
import { config } from "../src/infrastructure/config";
import { NodeCommandRunner } from "../src/infrastructure/database/backup";
import { publicBackupError } from "../src/infrastructure/database/backup/postgres-backup";

async function main(): Promise<void> {
  const settings = config.dataBackup;
  const backupId = process.argv[2]?.trim() || undefined;
  const attemptId = process.argv[3]?.trim() || undefined;
  const databaseUrl =
    settings.databaseUrl || config.dbBackup.databaseUrl || config.database.url;

  try {
    const useCase = new BackupPortableUseCase({
      workspaceRoot: process.cwd(),
      root: settings.root,
      databaseUrl,
      databaseLabel: settings.label,
      mode: settings.mode,
      execute: settings.execute,
      commandRunner: new NodeCommandRunner(),
      backupId,
      attemptId,
      timeoutMs: settings.timeoutMs,
      keep: settings.keep,
      sources: settings.sources,
      copyTo: settings.copyTo,
    });
    const result = await useCase.execute();
    console.log(
      JSON.stringify(
        {
          timestamp: new Date().toISOString(),
          mode: settings.execute ? "execute" : "dry_run",
          databaseSource: settings.mode,
          status: result.report.status,
          bundlePath: result.bundlePath ? path.basename(result.bundlePath) : null,
          reportPath: result.report.reportPath,
          report: result.report,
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
          status: "error",
          error: publicBackupError(err),
        },
        null,
        2,
      ),
    );
    process.exitCode = 1;
  }
}

void main();
