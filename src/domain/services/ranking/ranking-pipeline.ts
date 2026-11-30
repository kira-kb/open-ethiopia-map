import { SearchResult } from "../../entities/search-result.entity";
import { LocationIdentity } from "../../entities/location-identity.entity";

export interface RankingPipelineContext {
  query: string;
  normalizedQuery: string;
  lat?: number;
  lng?: number;
  city?: string;
  categories?: string[];
  type?: string;
  language?: string;
}

export interface WeightConfig {
  sourceScore: number;
  exactMatchBonus: number;
  prefixMatchBonus: number;
  aliasMatchBonus: number;
  distanceWeight: number;
  popularityWeight: number;
}

const DEFAULT_WEIGHTS: WeightConfig = {
  sourceScore: 1.0,
  exactMatchBonus: 0.3,
  prefixMatchBonus: 0.15,
  aliasMatchBonus: 0.1,
  distanceWeight: 0.05,
  popularityWeight: 0.1,
};

const SOURCE_PRIORITY: Record<string, number> = {
  SAVED_PLACE: 100,
  GAZETTEER: 85,
  PACKMAN: 75,
  RECOMMENDATION: 50,
  PROVIDER: 25,
};

const SAME_PLACE_RADIUS_METERS = 25;

function identityKeys(result: SearchResult): string[] {
  const keys: string[] = [];
  if (result.canonicalLocationId) keys.push(`location:${result.canonicalLocationId}`);
  if (result.providerIdentity) keys.push(`provider:${result.providerIdentity}`);
  keys.push(`hash:${LocationIdentity.fromSearchResult(result).hash}`);
  return keys;
}

function placeNameKey(value: string): string {
  const normalized = normalizeText(value);
  return normalized || value.toLowerCase().trim().replace(/\s+/g, "");
}

function placeNames(result: SearchResult): string[] {
  return Array.from(new Set([result.title, result.matchedName || ""]))
    .map(placeNameKey)
    .filter(Boolean);
}

/**
 * Coarse spatial buckets keep same-name duplicate detection linear. Neighboring
 * cells are included so a pair split by a rounding boundary is still compared.
 */
function placeCandidateKeys(result: SearchResult): string[] {
  const latCell = Math.round(result.latitude * 1000);
  const lngCell = Math.round(result.longitude * 1000);
  const keys: string[] = [];
  for (const name of placeNames(result)) {
    for (let lat = latCell - 1; lat <= latCell + 1; lat += 1) {
      for (let lng = lngCell - 1; lng <= lngCell + 1; lng += 1) {
        keys.push(`place:${name}:${lat}:${lng}`);
      }
    }
  }
  return Array.from(new Set(keys));
}

function isSamePlace(a: SearchResult, b: SearchResult): boolean {
  const namesA = new Set(placeNames(a));
  if (!placeNames(b).some((name) => namesA.has(name))) return false;
  return computeDistance(a.latitude, a.longitude, b.latitude, b.longitude) <= SAME_PLACE_RADIUS_METERS;
}

function computeDistance(lat1: number, lng1: number, lat2?: number, lng2?: number): number {
  if (lat2 === undefined || lng2 === undefined) return 0;
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function normalizeText(value: string): string {
  return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
}

function computeWeightedScore(
  r: SearchResult,
  context: RankingPipelineContext,
  weights: WeightConfig = DEFAULT_WEIGHTS,
): number {
  const q = normalizeText(context.normalizedQuery);
  const title = normalizeText(r.matchedName || r.title);
  const label = normalizeText(r.savedLabel || "");
  const aliases = (r.aliases || []).map(normalizeText).filter(Boolean);

  let score = r.score * weights.sourceScore;

  const exactMatch = title === q || label === q;
  const prefixMatch = title.startsWith(q);
  const aliasMatch =
    aliases.some((alias) => alias === q || alias.includes(q)) ||
    (!exactMatch &&
      !prefixMatch &&
      (normalizeText(r.address || "").includes(q) ||
        normalizeText(r.subtitle || "").includes(q)));

  if (exactMatch) score += weights.exactMatchBonus;
  else if (prefixMatch) score += weights.prefixMatchBonus;
  else if (aliasMatch) score += weights.aliasMatchBonus;

  // Language is source evidence, never a reason to fabricate a translated name.
  if (context.language && r.language && normalizeText(r.language) === normalizeText(context.language)) {
    score += 0.05;
  }

  if (context.lat !== undefined && context.lng !== undefined) {
    const dist = computeDistance(context.lat, context.lng, r.latitude, r.longitude);
    const proximity = Math.max(0, 1 - dist / 20);
    score += proximity * weights.distanceWeight;
  }

  score += r.rawScore ? r.rawScore * weights.popularityWeight : 0;

  return score;
}

function normalize(results: SearchResult[]): SearchResult[] {
  const maxScore = Math.max(...results.map((r) => r.score), 0.001);
  return results.map((r) => ({
    ...r,
    score: +(r.score / maxScore).toFixed(4),
  }));
}

export class RankingPipeline {
  merge(allResults: SearchResult[][]): SearchResult[] {
    const slots: Array<SearchResult | undefined> = [];
    const identityIndex = new Map<string, Set<number>>();
    const placeIndex = new Map<string, Set<number>>();

    const addToIndex = (
      index: Map<string, Set<number>>,
      keys: string[],
      slot: number,
    ): void => {
      for (const key of keys) {
        const entries = index.get(key) ?? new Set<number>();
        entries.add(slot);
        index.set(key, entries);
      }
    };

    const removeFromIndex = (
      index: Map<string, Set<number>>,
      keys: string[],
      slot: number,
    ): void => {
      for (const key of keys) {
        const entries = index.get(key);
        if (!entries) continue;
        entries.delete(slot);
        if (entries.size === 0) index.delete(key);
      }
    };

    for (const batch of allResults) {
      for (const result of batch) {
        const matchedIndices = new Set<number>();

        for (const key of identityKeys(result)) {
          for (const slot of identityIndex.get(key) ?? []) matchedIndices.add(slot);
        }
        for (const key of placeCandidateKeys(result)) {
          for (const slot of placeIndex.get(key) ?? []) {
            const existing = slots[slot];
            if (existing && isSamePlace(existing, result)) matchedIndices.add(slot);
          }
        }

        if (matchedIndices.size === 0) {
          const slot = slots.length;
          slots.push(result);
          addToIndex(identityIndex, identityKeys(result), slot);
          addToIndex(placeIndex, placeCandidateKeys(result), slot);
          continue;
        }

        const indices = Array.from(matchedIndices).sort((a, b) => a - b);
        const lowestPriority = Math.min(
          ...indices.map((slot) => SOURCE_PRIORITY[slots[slot]!.source] ?? 0),
        );
        if ((SOURCE_PRIORITY[result.source] ?? 0) <= lowestPriority) continue;

        // Replace all matched duplicates with the higher-authority result.
        // Slots stay stable so the index never needs a full rebuild.
        for (const slot of indices) {
          const existing = slots[slot]!;
          removeFromIndex(identityIndex, identityKeys(existing), slot);
          removeFromIndex(placeIndex, placeCandidateKeys(existing), slot);
          slots[slot] = undefined;
        }
        const target = indices[0];
        slots[target] = result;
        addToIndex(identityIndex, identityKeys(result), target);
        addToIndex(placeIndex, placeCandidateKeys(result), target);
      }
    }

    return slots.filter((result): result is SearchResult => result !== undefined);
  }

  rank(results: SearchResult[], context: RankingPipelineContext): SearchResult[] {
    return results
      .map((r) => ({
        ...r,
        score: computeWeightedScore(r, context),
      }))
      .sort((a, b) => {
        const scoreDiff = b.score - a.score;
        if (Math.abs(scoreDiff) > 0.001) return scoreDiff;

        const aPrefix = a.title.toLowerCase().startsWith(context.normalizedQuery);
        const bPrefix = b.title.toLowerCase().startsWith(context.normalizedQuery);
        if (aPrefix && !bPrefix) return -1;
        if (!aPrefix && bPrefix) return 1;

        return (b.rawScore || 0) - (a.rawScore || 0) || a.title.localeCompare(b.title);
      });
  }

  filter(results: SearchResult[], context: RankingPipelineContext): SearchResult[] {
    const categories = (context.categories || []).map(normalizeText).filter(Boolean);
    const type = normalizeText(context.type || "");
    if (categories.length === 0 && (!type || type === "all")) return results;

    return results.filter((result) => {
      if (categories.length > 0 && !categories.includes(normalizeText(result.category || ""))) {
        return false;
      }
      return matchesCoarseType(result, type);
    });
  }

  limit(results: SearchResult[], max: number): SearchResult[] {
    return results.slice(0, max);
  }

  execute(
    allResults: SearchResult[][],
    context: RankingPipelineContext,
    maxResults: number,
  ): SearchResult[] {
    const merged = this.merge(allResults);
    const filtered = this.filter(merged, context);
    const ranked = this.rank(filtered, context);
    const normalized = normalize(ranked);
    return this.limit(normalized, maxResults);
  }
}

const CITY_TYPES = new Set(["CITY", "TOWN", "VILLAGE", "ADDIS ABABA"]);
const ADDRESS_TYPES = new Set([
  "STREET", "ROAD", "INTERSECTION", "APARTMENT", "HOUSE", "CONDOMINIUM",
]);

function matchesCoarseType(result: SearchResult, type: string): boolean {
  if (!type || type === "all") return true;
  const actual = normalizeText(result.locationType || result.category || "").toUpperCase();
  // Missing source evidence stays neutral rather than being inferred from a filter.
  if (!actual) return true;
  const isCity = CITY_TYPES.has(actual) || actual.includes("CITY");
  const isAddress = ADDRESS_TYPES.has(actual) || actual.includes("STREET") || actual.includes("ADDRESS");
  if (type === "city") return isCity;
  if (type === "address") return isAddress;
  if (type === "place") return !isCity && !isAddress;
  return true;
}
