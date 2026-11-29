import { Request, Response, NextFunction } from "express";
import { ReverseGeocodeUseCase } from "../../application/use-cases";
import { ReverseGeocodeQuerySchema, ReverseGeocodeResponseDto } from "../dto";
import { errorResponse } from "../dto";
import { Coordinates } from "../../domain/value-objects";
import { EthiopianTranslator } from "../../domain/services/localization/ethiopian-translator";

export class ReverseGeocodeController {
  constructor(private readonly reverseGeocode: ReverseGeocodeUseCase) {}

  async lookup(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = ReverseGeocodeQuerySchema.parse(req.query);
      const lang = EthiopianTranslator.resolveLanguage(req);

      const result = await this.reverseGeocode.execute({
        lat: parsed.lat,
        lng: parsed.lng,
        radius: parsed.radius,
      });

      const street = lang === "am"
        ? EthiopianTranslator.translatePlaceName(result.address.street, "am")
        : result.address.street;
      const subcity = lang === "am"
        ? EthiopianTranslator.translateSubcity(result.address.subcity, "am")
        : result.address.subcity;
      // Missing source evidence stays missing; display translation never invents a city or level.
      const city = result.address.city
        ? (lang === "am" ? EthiopianTranslator.translateCity(result.address.city, "am") : result.address.city)
        : undefined;
      const region = result.address.region;
      const country = lang === "am" ? "ኢትዮጵያ" : (result.address.country || "Ethiopia");

      const formatted = result.address.formatted && lang === "en"
        ? result.address.formatted
        : [result.address.building, street, subcity, city, region, country].filter(Boolean).join(", ");

      const response: ReverseGeocodeResponseDto = {
        success: true,
        data: {
          address: {
            street,
            building: result.address.building,
            city,
            subcity,
            region,
            country,
            postcode: result.address.postcode,
            formatted,
          },
          nearbyPlaces: result.nearbyPlaces?.map((p) => ({
            id: p.id || undefined,
            name: lang === "am" ? EthiopianTranslator.translatePlaceName(p.name, "am") : p.name,
            distance: {
              value: Math.round(
                new Coordinates(parsed.lat, parsed.lng).distanceTo(new Coordinates(p.latitude, p.longitude)),
              ),
              unit: "m",
            },
          })),
          adminLevels: result.adminLevels,
          hierarchy: result.hierarchy,
          source: result.source,
          degraded: result.degraded,
        },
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
