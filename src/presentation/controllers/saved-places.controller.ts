import { Request, Response, NextFunction } from "express";
import { z } from "zod";
import { IPlaceRepository } from "../../domain/interfaces";
import { Logger } from "../../domain/interfaces";
import { errorResponse, PaginationQuerySchema } from "../dto";

export const CreateSavedPlaceSchema = z.object({
  label: z.string().min(1),
  name: z.string().optional(),
  address: z.string().optional(),
  locationType: z.string().optional(),
  extraDetails: z.record(z.string(), z.unknown()).optional(),
  city: z.string().optional(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  isDefault: z.boolean().optional().default(false),
});

export const UpdateSavedPlaceSchema = z.object({
  label: z.string().min(1).optional(),
  name: z.string().optional(),
  address: z.string().optional(),
  locationType: z.string().optional(),
  extraDetails: z.record(z.string(), z.unknown()).optional(),
  city: z.string().optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
});

interface OwnerContext {
  tenantId: string;
  userId: string;
}

export class SavedPlacesController {
  constructor(
    private readonly placeRepo: IPlaceRepository,
    private readonly logger?: Logger,
    private readonly invalidateUserCache?: (tenantId: string, userId: string) => Promise<number>,
  ) {}

  private ownerOf(req: Request): OwnerContext | null {
    const tenantId = (req as any).tenantId;
    const userId = (req as any).userId;
    if (typeof tenantId !== "string" || !tenantId) return null;
    if (typeof userId !== "string" || !userId) return null;
    return { tenantId, userId };
  }

  private unauthorized(res: Response): void {
    res.status(401).json(
      errorResponse("UNAUTHORIZED", "Saved places require an authenticated API key and X-User-Id header"),
    );
  }

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const owner = this.ownerOf(req);
      if (!owner) {
        this.unauthorized(res);
        return;
      }

      const parsed = CreateSavedPlaceSchema.parse(req.body);
      const created = await this.placeRepo.saveSavedPlace({
        ...parsed,
        tenantId: owner.tenantId,
        userId: owner.userId,
        locationType: parsed.locationType as any,
      });
      this.logger?.info("Saved place created", { placeId: created.id, userId: owner.userId });

      if (this.invalidateUserCache) {
        await this.invalidateUserCache(owner.tenantId, owner.userId).catch(() => {});
      }

      res.status(201).json({ success: true, data: { place: created } });
    } catch (err: unknown) {
      if (err && typeof err === "object" && "issues" in err) {
        res.status(400).json(errorResponse("VALIDATION_ERROR", "Invalid saved place data", err));
        return;
      }
      next(err);
    }
  }

  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const owner = this.ownerOf(req);
      if (!owner) {
        this.unauthorized(res);
        return;
      }

      const pagination = PaginationQuerySchema.parse(req.query ?? {});
      const savedPlaces = await this.placeRepo.findSavedPlaces(
        owner.tenantId,
        owner.userId,
        pagination,
      );
      const count = (this.placeRepo as any).countSavedPlaces;
      const total = typeof count === "function"
        ? await count.call(this.placeRepo, owner.tenantId, owner.userId)
        : savedPlaces.length;
      res.json({
        success: true,
        data: { places: savedPlaces },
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

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const owner = this.ownerOf(req);
      if (!owner) {
        this.unauthorized(res);
        return;
      }

      const id = String(req.params.id || "");
      const parsed = UpdateSavedPlaceSchema.parse(req.body);

      const updated = await this.placeRepo.updateSavedPlace(owner.tenantId, owner.userId, id, {
        ...parsed,
        locationType: parsed.locationType as any,
      });
      if (!updated) {
        res.status(404).json(errorResponse("NOT_FOUND", "Saved place not found"));
        return;
      }

      this.logger?.info("Saved place updated", { placeId: id, userId: owner.userId });

      if (this.invalidateUserCache) {
        await this.invalidateUserCache(owner.tenantId, owner.userId).catch(() => {});
      }

      res.json({ success: true, data: { place: updated } });
    } catch (err: unknown) {
      if (err && typeof err === "object" && "issues" in err) {
        res.status(400).json(errorResponse("VALIDATION_ERROR", "Invalid saved place data", err));
        return;
      }
      next(err);
    }
  }

  async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const owner = this.ownerOf(req);
      if (!owner) {
        this.unauthorized(res);
        return;
      }

      const id = String(req.params.id || "");
      await this.placeRepo.deleteSavedPlace(owner.tenantId, owner.userId, id);
      this.logger?.info("Saved place deleted", { placeId: id, userId: owner.userId });

      if (this.invalidateUserCache) {
        await this.invalidateUserCache(owner.tenantId, owner.userId).catch(() => {});
      }

      res.json({ success: true, data: { message: "Saved place deleted" } });
    } catch (err) {
      next(err);
    }
  }
}
