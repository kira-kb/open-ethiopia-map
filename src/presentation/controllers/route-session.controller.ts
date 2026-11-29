import { Request, Response, NextFunction } from "express";
import { CreateRouteSessionUseCase, GetRouteSessionUseCase, ReplanRouteSessionUseCase, GetRouteHistoryUseCase, CloseRouteSessionUseCase, CheckDeviationUseCase } from "../../application/use-cases";
import { CreateRouteSessionSchema, ReplanRouteSessionSchema } from "../dto/route-session.dto";
import { errorResponse, PaginationQuerySchema } from "../dto";
import { EthiopianTranslator, SupportedLanguage } from "../../domain/services/localization/ethiopian-translator";

export class RouteSessionController {
  constructor(
    private readonly createUseCase: CreateRouteSessionUseCase,
    private readonly getUseCase: GetRouteSessionUseCase,
    private readonly replanUseCase: ReplanRouteSessionUseCase,
    private readonly historyUseCase: GetRouteHistoryUseCase,
    private readonly closeUseCase: CloseRouteSessionUseCase,
    private readonly deviationUseCase: CheckDeviationUseCase,
  ) {}

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = CreateRouteSessionSchema.parse(req.body);
      const start = Date.now();
      const lang = EthiopianTranslator.resolveLanguage(req);

      const { session, cached } = await this.createUseCase.execute({
        tenantId: this.tenantOf(req),
        deliveryId: parsed.deliveryId,
        origin: parsed.origin,
        destination: parsed.destination,
        stops: parsed.stops,
        profile: parsed.profile,
      });

      res.status(201).json({
        success: true,
        data: { session: this.sessionToDto(session, lang) },
        meta: { cached, processingTime: Date.now() - start },
      });
    } catch (err: unknown) {
      if (err && typeof err === "object" && "issues" in err) {
        res.status(400).json(errorResponse("VALIDATION_ERROR", "Invalid request", err));
        return;
      }
      next(err);
    }
  }

  async get(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const sessionId = req.params.id as string;
      const lang = EthiopianTranslator.resolveLanguage(req);
      const session = await this.getUseCase.execute(sessionId, this.tenantOf(req));
      if (!session) {
        res.status(404).json(errorResponse("NOT_FOUND", "Route session not found"));
        return;
      }
      res.json({
        success: true,
        data: { session: this.sessionToDto(session, lang) },
      });
    } catch (err) {
      next(err);
    }
  }

  async getByDelivery(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const deliveryId = req.params.deliveryId as string;
      const lang = EthiopianTranslator.resolveLanguage(req);
      const session = await this.getUseCase.executeByDeliveryId(deliveryId, this.tenantOf(req));
      if (!session) {
        res.status(404).json(errorResponse("NOT_FOUND", "Route session not found for delivery"));
        return;
      }
      res.json({
        success: true,
        data: { session: this.sessionToDto(session, lang) },
      });
    } catch (err) {
      next(err);
    }
  }

  async replan(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = ReplanRouteSessionSchema.parse(req.body);
      const start = Date.now();
      const lang = EthiopianTranslator.resolveLanguage(req);

      const { session, revision } = await this.replanUseCase.execute({
        tenantId: this.tenantOf(req),
        sessionId: req.params.id as string,
        origin: parsed.origin,
        destination: parsed.destination,
        stops: parsed.stops,
        profile: parsed.profile,
        reason: parsed.reason as any,
      });

      res.json({
        success: true,
        data: {
          session: this.sessionToDto(session, lang),
          revision: this.revisionToDto(revision, lang),
        },
        meta: { processingTime: Date.now() - start },
      });
    } catch (err: unknown) {
      if (err && typeof err === "object" && "issues" in err) {
        res.status(400).json(errorResponse("VALIDATION_ERROR", "Invalid request", err));
        return;
      }
      if (err instanceof Error && err.message.includes("Cannot replan")) {
        res.status(409).json(errorResponse("CONFLICT", err.message));
        return;
      }
      next(err);
    }
  }

  async getHistory(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const pagination = PaginationQuerySchema.parse(req.query ?? {});
      const lang = EthiopianTranslator.resolveLanguage(req);
      const executePage = (this.historyUseCase as any).executePage;
      const page = typeof executePage === "function"
        ? await executePage.call(
            this.historyUseCase,
            req.params.id as string,
            this.tenantOf(req),
            pagination,
          )
        : {
            revisions: await this.historyUseCase.execute(req.params.id as string, this.tenantOf(req)),
            total: undefined as number | undefined,
          };
      const total = page.total ?? page.revisions.length;
      res.json({
        success: true,
        data: { revisions: page.revisions.map((r: any) => this.revisionToDto(r, lang)) },
        meta: { total, limit: pagination.limit, offset: pagination.offset },
      });
    } catch (err: unknown) {
      if (err && typeof err === "object" && "issues" in err) {
        res.status(400).json(errorResponse("VALIDATION_ERROR", "Invalid pagination query", err));
        return;
      }
      next(err);
    }
  }

  async close(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await this.closeUseCase.execute({
        tenantId: this.tenantOf(req),
        sessionId: req.params.id as string,
        reason: req.body?.reason === "cancelled" ? "cancelled" : "completed",
      });
      res.json({ success: true, message: "Route session closed" });
    } catch (err) {
      next(err);
    }
  }

  async checkDeviation(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const rawLatitude = req.body?.latitude ?? req.body?.lat;
      const rawLongitude = req.body?.longitude ?? req.body?.lng;
      const latitude = Number(rawLatitude);
      const longitude = Number(rawLongitude);
      if (
        rawLatitude == null ||
        rawLongitude == null ||
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        Math.abs(latitude) > 90 ||
        Math.abs(longitude) > 180
      ) {
        res.status(400).json({
          success: false,
          message: "valid finite latitude and longitude (or lat and lng) required",
        });
        return;
      }

      let thresholdMeters: number | undefined;
      if (req.body?.thresholdMeters != null) {
        thresholdMeters = Number(req.body.thresholdMeters);
        if (!Number.isFinite(thresholdMeters) || thresholdMeters < 0) {
          res.status(400).json({ success: false, message: "thresholdMeters must be non-negative" });
          return;
        }
      }

      const lang = EthiopianTranslator.resolveLanguage(req);
      const result = await this.deviationUseCase.execute({
        tenantId: this.tenantOf(req),
        sessionId: req.params.id as string,
        latitude,
        longitude,
        thresholdMeters,
      });

      const message = lang === "am"
        ? (result.status === "on_route"
            ? "አሽከርካሪው በትክክለኛው መንገድ ላይ ነው"
            : result.status === "off_route"
            ? `አሽከርካሪው ከተመደበው መንገድ ${EthiopianTranslator.formatDistance(result.deviationMeters, "am")} ወጥቷል`
            : result.status === "unavailable"
            ? "የመንገድ ጂኦሜትሪ አልተገኘም"
            : "የመንገድ ክፍለ ጊዜ አልተገኘም")
        : (result.status === "on_route"
            ? "Driver is on route"
            : result.status === "off_route"
            ? `Driver is off route by ${EthiopianTranslator.formatDistance(result.deviationMeters, "en")}`
            : result.status === "unavailable"
            ? "Route geometry unavailable"
            : "Route session not found");

      res.json({
        success: result.status === "on_route" || result.status === "off_route",
        data: {
          ...result,
          message,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  private tenantOf(req: Request): string {
    return (req as any).tenantId || "default";
  }

  private sessionToDto(session: any, lang: SupportedLanguage = "en"): any {
    return {
      id: session.id,
      deliveryId: session.deliveryId,
      provider: session.provider,
      profile: session.profile,
      origin: { lat: session.origin.latitude, lng: session.origin.longitude },
      destination: { lat: session.destination.latitude, lng: session.destination.longitude },
      distanceMeters: session.distanceMeters,
      durationSeconds: session.durationSeconds,
      distanceText: EthiopianTranslator.formatDistance(session.distanceMeters, lang),
      durationText: EthiopianTranslator.formatDuration(session.durationSeconds, lang),
      geometry: session.geometry,
      instructions: session.instructions,
      currentRevision: session.currentRevision,
      status: session.status,
      createdAt: session.createdAt.toISOString(),
      updatedAt: session.updatedAt.toISOString(),
    };
  }

  private revisionToDto(revision: any, lang: SupportedLanguage = "en"): any {
    return {
      id: revision.id,
      previousRevisionId: revision.previousRevisionId ?? null,
      version: revision.version,
      provider: revision.provider,
      profile: revision.profile,
      geometry: revision.geometry,
      distanceMeters: revision.distanceMeters,
      durationSeconds: revision.durationSeconds,
      distanceText: EthiopianTranslator.formatDistance(revision.distanceMeters, lang),
      durationText: EthiopianTranslator.formatDuration(revision.durationSeconds, lang),
      instructions: revision.instructions,
      reason: revision.reason,
      cacheHit: revision.cacheHit,
      createdAt: revision.createdAt.toISOString(),
    };
  }
}
