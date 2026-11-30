import { SyncGazetteerUseCase } from "../src/application/use-cases/db/sync-gazetteer.use-case";
import { config } from "../src/infrastructure/config";
import { PsqlGazetteerSyncGateway } from "../src/infrastructure/database/gazetteer-sync/psql-gazetteer-sync.gateway";

async function main(): Promise<void> {
  const settings = config.gazetteerSync;
  const backupId =
    process.argv[2]?.trim() ||
    process.env.MAP_GAZETTEER_SNAPSHOT_ID?.trim() ||
    "";
  if (!backupId) {
    throw new Error("Provide a snapshot id as the first argument or set MAP_GAZETTEER_SNAPSHOT_ID");
  }

  const useCase = new SyncGazetteerUseCase({
    root: settings.snapshotRoot,
    gateway: new PsqlGazetteerSyncGateway(),
    backupId,
    execute: settings.syncExecute,
    confirmRemote: settings.syncConfirmRemote,
    targetUrl: settings.syncTargetUrl,
    localDatabaseUrl: config.database.url,
    allowLocalTarget: settings.syncAllowLocalTarget,
    statementTimeoutMs: settings.syncStatementTimeoutMs,
    sourceLabel: settings.syncTargetLabel,
  });
  const result = await useCase.execute();
  console.log(JSON.stringify(result, null, 2));
}

main().catch((error) => {
  console.error(
    JSON.stringify(
      {
        timestamp: new Date().toISOString(),
        level: "error",
        context: "gazetteer-sync",
        message: "Gazetteer sync command failed",
        error: error instanceof Error ? error.message : String(error),
      },
      null,
      2,
    ),
  );
  process.exitCode = 1;
});
