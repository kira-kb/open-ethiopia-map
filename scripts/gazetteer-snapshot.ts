import { SnapshotGazetteerUseCase } from "../src/application/use-cases/db/snapshot-gazetteer.use-case";
import { config } from "../src/infrastructure/config";
import { DockerGazetteerSnapshotGateway } from "../src/infrastructure/database/gazetteer-sync/docker-gazetteer-snapshot.gateway";

function defaultBackupId(): string {
  return `gazetteer-${new Date().toISOString().replace(/[-:.]/g, "").replace("T", "T").replace("Z", "Z")}`;
}

async function main(): Promise<void> {
  const settings = config.gazetteerSync;
  const backupId = process.argv[2]?.trim() || defaultBackupId();
  const useCase = new SnapshotGazetteerUseCase({
    root: settings.snapshotRoot,
    gateway: new DockerGazetteerSnapshotGateway(),
    execute: settings.snapshotExecute,
    backupId,
    sourceLabel: settings.snapshotLabel,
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
        context: "gazetteer-snapshot",
        message: "Gazetteer snapshot command failed",
        error: error instanceof Error ? error.message : String(error),
      },
      null,
      2,
    ),
  );
  process.exitCode = 1;
});
