import { NextFunction, Request, Response } from "express";

import {
  GazetteerReportInvalidError,
  GazetteerReportNotFoundError,
  GazetteerReportUnavailableError,
  type IGazetteerReportReader,
} from "../../domain/interfaces/gazetteer-report-reader.interface";
import {
  GazetteerImportReportQuerySchema,
  GazetteerReconciliationReviewQuerySchema,
} from "../dto/gazetteer-report.dto";
import { errorResponse } from "../dto";

/**
 * Admin-only read projection of existing dry-run artifacts. There is no POST,
 * apply, import, backup, or restore surface here, and no filesystem path is
 * accepted or returned.
 */
export class GazetteerReportController {
  constructor(private readonly reader: IGazetteerReportReader) {}

  async getImportSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = GazetteerImportReportQuerySchema.parse(req.params);
      const summary = await this.reader.readImportSummary(parsed);
      res.json({ success: true, data: { report: summary } });
    } catch (err) {
      this.handleError(err, res, next, "Invalid report identifier");
    }
  }

  async getReconciliationReview(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = GazetteerReconciliationReviewQuerySchema.parse(req.query);
      const summary = await this.reader.readReconciliationReview(parsed);
      res.json({ success: true, data: { review: summary } });
    } catch (err) {
      this.handleError(err, res, next, "Invalid review query");
    }
  }

  private handleError(
    err: unknown,
    res: Response,
    next: NextFunction,
    validationMessage: string,
  ): void {
    if (err && typeof err === "object" && "issues" in err) {
      res.status(400).json(errorResponse("VALIDATION_ERROR", validationMessage));
      return;
    }
    if (err instanceof GazetteerReportNotFoundError) {
      res.status(404).json(errorResponse("NOT_FOUND", "Gazetteer report not found"));
      return;
    }
    if (err instanceof GazetteerReportUnavailableError || err instanceof GazetteerReportInvalidError) {
      res.status(503).json(errorResponse("REPORT_UNAVAILABLE", "Gazetteer report unavailable"));
      return;
    }
    next(err);
  }
}
