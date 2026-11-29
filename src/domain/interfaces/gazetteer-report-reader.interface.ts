import type {
  GazetteerImportReportSummary,
  GazetteerReconciliationReviewSummary,
} from "../entities/gazetteer-report-view.entity";
import type { PaginationOptions } from "./pagination.interface";

export interface GazetteerImportReportQuery {
  datasetId: string;
  version: string;
}

export interface GazetteerReconciliationReviewQuery extends PaginationOptions {
  inputName: string;
  decision?: "linked" | "review" | "separate";
}

export class GazetteerReportNotFoundError extends Error {
  override readonly name = "GazetteerReportNotFoundError";

  constructor() {
    super("Gazetteer report not found");
  }
}

export class GazetteerReportUnavailableError extends Error {
  override readonly name = "GazetteerReportUnavailableError";

  constructor() {
    super("Gazetteer report unavailable");
  }
}

export class GazetteerReportInvalidError extends Error {
  override readonly name = "GazetteerReportInvalidError";

  constructor() {
    super("Invalid gazetteer report");
  }
}

/** Read-only projection of already-written dry-run artifacts. No writes or apply path. */
export interface IGazetteerReportReader {
  readImportSummary(query: GazetteerImportReportQuery): Promise<GazetteerImportReportSummary>;
  readReconciliationReview(query: GazetteerReconciliationReviewQuery): Promise<GazetteerReconciliationReviewSummary>;
}
