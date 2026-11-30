import { SearchResult } from "../../domain/entities/search-result.entity";
import type { IGazetteerLocationReader, ISearchSource, Logger, SearchSourceQuery } from "../../domain/interfaces";
import { GazetteerLocationRecord } from "../../domain/interfaces/gazetteer-location-reader.interface";
import { selectSourceMatchedName } from "../../domain/services/search/source-matched-name";

/** Local canonical gazetteer source for autocomplete. */
export class GazetteerLocationsSource implements ISearchSource {
  readonly priority = 85;

  constructor(
    private readonly reader: IGazetteerLocationReader,
    private readonly logger: Logger,
  ) {}

  async search(query: SearchSourceQuery): Promise<SearchResult[]> {
    try {
      const records = await this.reader.searchLocations(query);
      return records.map((record) => this.toSearchResult(record, query.query));
    } catch (err) {
      this.logger.warn("GazetteerLocationsSource search failed", { error: (err as Error).message });
      return [];
    }
  }

  private toSearchResult(record: GazetteerLocationRecord, query: string): SearchResult {
    const subtitleParts = [record.city, record.region].filter(
      (value): value is string => Boolean(value),
    );
    return {
      id: record.id,
      title: record.name,
      subtitle: record.address || (subtitleParts.length > 0 ? subtitleParts.join(", ") : undefined),
      latitude: record.latitude,
      longitude: record.longitude,
      ...(record.locationType ? { locationType: record.locationType } : {}),
      ...(record.category ? { category: record.category } : {}),
      ...(record.aliases.length > 0 ? { aliases: record.aliases } : {}),
      ...(record.language ? { language: record.language } : {}),
      matchedName: record.matchedAlias || selectSourceMatchedName(query, record.name, record.aliases),
      canonicalLocationId: record.id,
      ...(record.providerIdentity ? { providerIdentity: record.providerIdentity } : {}),
      verified: record.verified,
      source: "GAZETTEER",
      score: record.relevance,
      rawScore: record.relevance,
      ...(record.address ? { address: record.address } : {}),
      ...(record.city ? { city: record.city } : {}),
    };
  }
}
