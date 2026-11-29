import type { GeoDownloadAdapterResult } from "../entities/geo-dataset.entity";

/** A source-specific adapter that archives and verifies one remote dataset version. */
export interface IGeoDownloadAdapter {
  download(): Promise<GeoDownloadAdapterResult>;
}
