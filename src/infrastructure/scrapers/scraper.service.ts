import { randomUUID } from "crypto";
import { IScraper, ScraperOptions } from "./interfaces/scraper.interface";
import { IPlaceRepository, Logger } from "../../domain/interfaces";
import { Place, PlaceSource } from "../../domain/entities";
import { EthiopiaPoiScraper } from "./ethiopia-poi.scraper";
import { ShoppingMallScraper } from "./shopping-mall.scraper";

const ETHIOPIA_BOUNDS = {
  minLat: 3.3,
  maxLat: 15.0,
  minLng: 32.9,
  maxLng: 48.0,
};

const ALLOWED_POI_SOURCES = new Set<PlaceSource>([
  PlaceSource.SCRAPER,
  PlaceSource.OPEN_STREET_MAP,
  PlaceSource.IMPORTED_DATASET,
]);

function validateScrapedPlace(place: Place, scraperName: string): void {
  const name = place.displayName || place.name;
  if (!name || name.trim().length === 0) {
    throw new Error(`Scraper ${scraperName} yielded a POI without a name`);
  }
  if (!Number.isFinite(place.latitude) || !Number.isFinite(place.longitude)) {
    throw new Error(`Scraper ${scraperName} yielded a POI without finite coordinates`);
  }
  if (place.country.trim().toLowerCase() !== "ethiopia") {
    throw new Error(`Scraper ${scraperName} yielded a non-Ethiopian POI`);
  }
  if (
    place.latitude < ETHIOPIA_BOUNDS.minLat ||
    place.latitude > ETHIOPIA_BOUNDS.maxLat ||
    place.longitude < ETHIOPIA_BOUNDS.minLng ||
    place.longitude > ETHIOPIA_BOUNDS.maxLng
  ) {
    throw new Error(`Scraper ${scraperName} yielded a POI outside Ethiopia`);
  }
  if (!ALLOWED_POI_SOURCES.has(place.source)) {
    throw new Error(`Scraper ${scraperName} yielded a POI from a disallowed source`);
  }
}

function stampSourceMetadata(
  place: Place,
  scraperName: string,
  runId: string,
): Place {
  const metadata: Record<string, unknown> = {
    ...(place.metadata || {}),
    source: "scraper",
    scraper: scraperName,
    importRunId: runId,
    country: "Ethiopia",
    ingestedAt: new Date().toISOString(),
  };

  return new Place({
    ...place.toPlain(),
    country: "Ethiopia",
    sourceProvider: place.sourceProvider || scraperName,
    metadata,
  });
}

export interface ScraperRunResult {
  id: string;
  scraperName: string;
  category?: string;
  city?: string;
  placesFound: number;
  placesSaved: number;
  placesUpdated: number;
  durationMs: number;
  startedAt: string;
  finishedAt: string;
  status: "completed" | "failed";
  error?: string;
}

export class ScraperService {
  private scrapers = new Map<string, IScraper>();
  private runHistory: ScraperRunResult[] = [];

  constructor(
    private readonly placeRepo: IPlaceRepository,
    private readonly logger: Logger,
  ) {
    this.register(new EthiopiaPoiScraper(logger));
    this.register(new ShoppingMallScraper(logger));
  }

  register(scraper: IScraper): void {
    this.scrapers.set(scraper.name, scraper);
    this.logger.info(`Registered scraper: ${scraper.name}`);
  }

  list(): Array<{
    name: string;
    description: string;
    supportedCategories: string[];
    supportedCities: string[];
  }> {
    const list: Array<{
      name: string;
      description: string;
      supportedCategories: string[];
      supportedCities: string[];
    }> = [];

    for (const [name, scraper] of this.scrapers) {
      list.push({
        name,
        description: scraper.description,
        supportedCategories: [
          "hospital",
          "pharmacy",
          "bank",
          "mall",
          "hotel",
          "restaurant",
          "fuel",
          "transit",
          "university",
          "landmark",
        ],
        supportedCities: [
          "Addis Ababa",
          "Hawassa",
          "Dire Dawa",
          "Bahir Dar",
          "Adama",
          "Bishoftu",
        ],
      });
    }

    return list;
  }

  async run(options?: ScraperOptions & { scraper?: string }): Promise<ScraperRunResult> {
    const scraperName = options?.scraper || "ethiopia-poi";
    const scraper = this.scrapers.get(scraperName);
    if (!scraper) {
      throw new Error(`Scraper not found: ${scraperName}. Available: ${[...this.scrapers.keys()].join(", ")}`);
    }

    const runId = randomUUID();
    const startedAt = new Date().toISOString();
    const startTime = Date.now();

    this.logger.info(`Starting scraper run ${runId} for ${scraperName}`, {
      category: options?.category,
      city: options?.city,
      limit: options?.limit,
    });

    let placesFound = 0;
    let placesSaved = 0;
    let placesUpdated = 0;

    try {
      for await (const place of scraper.scrape(options)) {
        placesFound++;

        try {
          validateScrapedPlace(place, scraperName);
          const imported = stampSourceMetadata(place, scraperName, runId);

          // Check for nearby duplicate within 25 meters
          const existing = await this.placeRepo.findByCoordinates(
            imported.latitude,
            imported.longitude,
            25,
          );

          if (existing) {
            // Merge aliases and augment missing fields
            const combinedAliases = [
              ...new Set([...existing.aliases, ...imported.aliases]),
            ];

            const updated = new Place({
              ...existing.toPlain(),
              aliases: combinedAliases,
              formattedAddress: existing.formattedAddress || imported.formattedAddress,
              subcity: existing.subcity || imported.subcity,
              city: existing.city || imported.city,
              category: existing.category || imported.category,
              locationType: existing.locationType || imported.locationType,
              verified: existing.verified || imported.verified,
              confidence: Math.max(existing.confidence, imported.confidence),
              sourceProvider: existing.sourceProvider || imported.sourceProvider,
              metadata: {
                ...((existing.metadata as Record<string, unknown>) || {}),
                ...(imported.metadata as Record<string, unknown>),
                lastScrapedAt: new Date().toISOString(),
              },
            });

            await this.placeRepo.save(updated);
            placesUpdated++;
          } else {
            await this.placeRepo.save(imported);
            placesSaved++;
          }
        } catch (err) {
          this.logger.warn(`Failed to store scraped place "${place.name}"`, {
            error: (err as Error).message,
          });
        }
      }

      const finishedAt = new Date().toISOString();
      const durationMs = Date.now() - startTime;

      const result: ScraperRunResult = {
        id: runId,
        scraperName,
        category: options?.category,
        city: options?.city,
        placesFound,
        placesSaved,
        placesUpdated,
        durationMs,
        startedAt,
        finishedAt,
        status: "completed",
      };

      this.runHistory.unshift(result);
      if (this.runHistory.length > 50) this.runHistory.pop();

      this.logger.info(`Scraper run ${runId} completed successfully`, {
        placesFound,
        placesSaved,
        placesUpdated,
        durationMs,
      });

      return result;
    } catch (err) {
      const finishedAt = new Date().toISOString();
      const durationMs = Date.now() - startTime;

      const failedResult: ScraperRunResult = {
        id: runId,
        scraperName,
        category: options?.category,
        city: options?.city,
        placesFound,
        placesSaved,
        placesUpdated,
        durationMs,
        startedAt,
        finishedAt,
        status: "failed",
        error: (err as Error).message,
      };

      this.runHistory.unshift(failedResult);
      if (this.runHistory.length > 50) this.runHistory.pop();

      throw err;
    }
  }

  getHistory(): ScraperRunResult[] {
    return this.runHistory;
  }
}
