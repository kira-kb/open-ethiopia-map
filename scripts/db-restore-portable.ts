import { RestorePortableUseCase } from "../src/application/use-cases/db/restore-portable.use-case";
import { config } from "../src/infrastructure/config";
import { NodeCommandRunner } from "../src/infrastructure/database/backup";
import { publicBackupError } from "../src/infrastructure/database/backup/postgres-backup";

async function main(): Promise<void> {
  const settings = config.dataRestore;
  const bundlePath = process.argv[2]?.trim() || settings.bundlePath;
  const backupId = process.argv[3]?.trim() || undefined;

  try {
    const useCase = new RestorePortableUseCase({
      workspaceRoot: process.cwd(),
      root: settings.root,
      bundlePath,
      databaseUrl: settings.databaseUrl,
      protectedUrl: config.database.url,
      databaseName: settings.databaseName,
      mode: settings.mode,
      execute: settings.execute,
      confirmFresh: settings.confirmFresh,
      allowReplace: settings.allowReplace,
      commandRunner: new NodeCommandRunner(),
      backupId,
      timeoutMs: settings.timeoutMs,
      minTables: settings.minTables,
      osrmVolume: settings.osrmVolume,
      skipOsrm: settings.skipOsrm,
    });
    const result = await useCase.execute();
    console.log(
      JSON.stringify(
        {
          timestamp: new Date().toISOString(),
          mode: settings.execute ? "execute" : "dry_run",
          status: result.report.status,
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
