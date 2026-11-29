import { Request, Response } from "express";
import { DispatchNearbyUseCase } from "../../application/use-cases/dispatch-nearby.use-case";
import { DispatchNearbyRequestSchema } from "../dto/dispatch.dto";
import { Logger } from "../../domain/interfaces";
import { RoutingError } from "../../domain/errors/routing.errors";
import { EthiopianTranslator } from "../../domain/services/localization/ethiopian-translator";
import { AuthenticatedRequest } from "../middleware/api-key-auth";

export class DispatchController {
  constructor(
    private readonly dispatchNearbyUseCase: DispatchNearbyUseCase,
    private readonly logger?: Logger
  ) {}

  public async findNearby(req: Request, res: Response): Promise<void> {
    const incomingTraceId =
      typeof req.body?.traceId === "string" && req.body.traceId.length > 0
        ? req.body.traceId
        : undefined;

    try {
      const parsed = DispatchNearbyRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: "Invalid dispatch request",
          details: parsed.error.issues,
          traceId: incomingTraceId,
        });
        return;
      }

      const lang = EthiopianTranslator.resolveLanguage(req);
      const result = await this.dispatchNearbyUseCase.execute({
        ...parsed.data,
        tenantId: (req as AuthenticatedRequest).tenantId,
      });

      this.logger?.debug("Dispatch controller response", {
        traceId: result.traceId,
        mode: result.mode,
        rankingSource: result.rankingSource,
        confidence: result.confidence,
        count: result.count,
      });

      const localizedCandidates = result.candidates.map((c) => ({
        ...c,
        vehicleLabel: EthiopianTranslator.translateVehicle(c.vehicleType, lang),
        etaText: EthiopianTranslator.formatDuration(c.roadDurationSeconds, lang),
        roadDistanceText: EthiopianTranslator.formatDistance(c.roadDistanceMeters, lang),
      }));

      res.json({
        ...result,
        lang,
        candidates: localizedCandidates,
      });
    } catch (err) {
      const status = err instanceof RoutingError ? err.status : 500;
      this.logger?.error("Failed to find nearby dispatch candidates", {
        traceId: incomingTraceId,
        error: (err as Error).message,
      });
      res.status(status).json({
        error: err instanceof RoutingError ? err.code : "Failed to dispatch nearby drivers",
        message: (err as Error).message,
        traceId: incomingTraceId,
      });
    }
  }
}
