import { Request, Response, NextFunction } from "express";
import { NearbySearchUseCase } from "../../application/use-cases";
import { NearbyQuerySchema, NearbyResponseDto } from "../dto";
import { errorResponse } from "../dto";
import { Coordinates } from "../../domain/value-objects";
import { EthiopianTranslator } from "../../domain/services/localization/ethiopian-translator";

export class NearbyController {
  constructor(private readonly nearbySearch: NearbySearchUseCase) {}

  async search(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = NearbyQuerySchema.parse(req.query);
      const lang = EthiopianTranslator.resolveLanguage(req);

      const results = await this.nearbySearch.execute({
        lat: parsed.lat,
        lng: parsed.lng,
        radius: parsed.radius,
        category: parsed.category,
        limit: parsed.limit,
      });

      const response: NearbyResponseDto = {
        success: true,
        data: {
          places: results.map((p) => ({
            id: p.id,
            name: lang === "am" ? EthiopianTranslator.translatePlaceName(p.name, "am") : p.name,
            latitude: p.latitude,
            longitude: p.longitude,
            city: p.address?.city
              ? (lang === "am" ? EthiopianTranslator.translateCity(p.address.city, "am") : p.address.city)
              : undefined,
            category: p.category
              ? (lang === "am" ? EthiopianTranslator.translateCategory(p.category, "am") : p.category)
              : undefined,
            source: p.source,
            distance: {
              value: Math.round(
                new Coordinates(parsed.lat, parsed.lng).distanceTo(new Coordinates(p.latitude, p.longitude)),
              ),
              unit: "m",
            },
          })),
        },
        meta: { total: results.length, lang },
      };
      res.json(response);
    } catch (err: unknown) {
      if (err && typeof err === "object" && "issues" in err) {
        res.status(400).json(errorResponse("VALIDATION_ERROR", "Invalid query parameters", err));
        return;
      }
      next(err);
    }
  }
}
