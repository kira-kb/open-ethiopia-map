import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";

import {
  Location,
  LocationAlias,
  LocationGeometry,
  LocationHierarchy,
  LocationProviderRecord,
  Place,
  PlaceSource,
  SUPPORTED_LOCATION_LANGUAGES,
  isSupportedLocationLanguage,
  normalizeLocationAlias,
} from "../../src/domain/entities";

describe("Gazetteer data model", () => {
  it("preserves canonical identity, lifecycle, verification and provenance fields", () => {
    const verifiedAt = new Date("2026-11-27T00:00:00.000Z");
    const lastUpdatedAt = new Date("2026-11-26T00:00:00.000Z");

    const location = new Location({
      id: "loc-1",
      name: "አዲስ አበባ",
      normalizedName: "addis ababa",
      primaryLanguage: "am",
      latitude: 9.032,
      longitude: 38.746,
      countryCode: "ET",
      population: 3392570,
      elevationMeters: 2355,
      adminLevel: "special",
      sourceAdminClassification: "chartered city",
      verified: true,
      verifiedAt,
      verifiedBy: "admin-1",
      verificationSource: "authoritative-boundary-v1",
      importBatchId: "batch-1",
      sourceDataset: "geofabrik-ethiopia-osm",
      sourceDatasetVersion: "2026-11-26",
      licenseRef: "ODbL-1.0",
      attribution: "© OpenStreetMap contributors",
      lastUpdatedAt,
    });

    expect(location.id).toBe("loc-1");
    expect(location.name).toBe("አዲስ አበባ");
    expect(location.primaryLanguage).toBe("am");
    expect(location.countryCode).toBe("ET");
    expect(location.population).toBe(3392570);
    expect(location.elevationMeters).toBe(2355);
    expect(location.adminLevel).toBe("special");
    expect(location.sourceAdminClassification).toBe("chartered city");
    expect(location.isActive).toBe(true);
    expect(location.verifiedAt).toBe(verifiedAt);
    expect(location.verifiedBy).toBe("admin-1");
    expect(location.verificationSource).toBe("authoritative-boundary-v1");
    expect(location.importBatchId).toBe("batch-1");
    expect(location.sourceDataset).toBe("geofabrik-ethiopia-osm");
    expect(location.sourceDatasetVersion).toBe("2026-11-26");
    expect(location.licenseRef).toBe("ODbL-1.0");
    expect(location.attribution).toBe("© OpenStreetMap contributors");
    expect(location.lastUpdatedAt).toBe(lastUpdatedAt);
  });

  it("keeps original alias text while adding normalized, language and source metadata", () => {
    const verifiedAt = new Date("2026-11-27T00:00:00.000Z");
    const alias = new LocationAlias({
      locationId: "loc-1",
      alias: "Finfinne",
      normalizedAlias: "finfinne",
      language: "om",
      nameType: "alternate",
      source: "geonames",
      sourceReference: "gn:123",
      verified: true,
      verifiedAt,
    });

    expect(alias.alias).toBe("Finfinne");
    expect(alias.normalizedAlias).toBe("finfinne");
    expect(alias.language).toBe("om");
    expect(alias.nameType).toBe("alternate");
    expect(alias.sourceReference).toBe("gn:123");
    expect(alias.verified).toBe(true);
    expect(alias.verifiedAt).toBe(verifiedAt);

    const legacy = new LocationAlias({ locationId: "loc-1", alias: "Addis Ababa" });
    expect(legacy.normalizedAlias).toBe("addis ababa");
    expect(legacy.alias).toBe("Addis Ababa");
    expect(legacy.nameType).toBe("alias");
    expect(legacy.verified).toBe(false);
  });

  it("normalizes alias text without discarding non-Latin scripts", () => {
    expect(normalizeLocationAlias("  አዲስ አበባ  ")).toBe("አዲስ አበባ");
    expect(normalizeLocationAlias("  Finfinne  ")).toBe("finfinne");
    expect(isSupportedLocationLanguage(" AM ")).toBe(true);
    expect(isSupportedLocationLanguage("om")).toBe(true);
    expect(isSupportedLocationLanguage("xx")).toBe(false);
    expect(SUPPORTED_LOCATION_LANGUAGES).toEqual(
      expect.arrayContaining(["en", "am", "om", "ti", "so", "aa"]),
    );
  });

  it("stores configurable source-specific hierarchy evidence", () => {
    const validFrom = new Date("2026-01-01T00:00:00.000Z");
    const hierarchy = new LocationHierarchy({
      locationId: "kebele-1",
      parentId: "woreda-1",
      levelType: "kebele",
      sourceClassification: "Kebelle",
      confidence: 0.82,
      isAuthoritative: true,
      validFrom,
    });

    expect(hierarchy.relationType).toBe("contains");
    expect(hierarchy.levelType).toBe("kebele");
    expect(hierarchy.sourceClassification).toBe("Kebelle");
    expect(hierarchy.confidence).toBe(0.82);
    expect(hierarchy.isAuthoritative).toBe(true);
    expect(hierarchy.validFrom).toBe(validFrom);
    expect(hierarchy.validTo).toBeUndefined();

    expect(() =>
      new LocationHierarchy({ locationId: "loc-1", parentId: "loc-1" }),
    ).toThrow(/its own parent/);
  });

  it("retains provider record provenance and original source identifier", () => {
    const importedAt = new Date("2026-11-26T12:00:00.000Z");
    const record = new LocationProviderRecord({
      locationId: "loc-1",
      source: PlaceSource.OPEN_STREET_MAP,
      providerPlaceId: "way/12345",
      providerName: "Geofabrik Ethiopia",
      originalName: "Addis Ababa",
      importBatchId: "batch-1",
      datasetVersion: "2026-11-26",
      sourceUrl: "https://download.geofabrik.de/africa/ethiopia-latest.osm.pbf",
      licenseRef: "ODbL-1.0",
      attribution: "© OpenStreetMap contributors",
      providerMetadata: { version: 1 },
      importedAt,
    });

    expect(record.providerPlaceId).toBe("way/12345");
    expect(record.originalName).toBe("Addis Ababa");
    expect(record.importBatchId).toBe("batch-1");
    expect(record.datasetVersion).toBe("2026-11-26");
    expect(record.sourceUrl).toContain("geofabrik.de");
    expect(record.licenseRef).toBe("ODbL-1.0");
    expect(record.attribution).toBe("© OpenStreetMap contributors");
    expect(record.importedAt).toBe(importedAt);
  });

  it("represents polygon geometry with provenance", () => {
    const geometry = new LocationGeometry({
      locationId: "woreda-1",
      geometryType: "polygon",
      coordinates: [[[38.6, 8.9], [38.9, 8.9], [38.9, 9.1], [38.6, 9.1], [38.6, 8.9]]],
      precision: 0.0001,
      source: "authoritative-boundary-v1",
      importBatchId: "batch-2",
      datasetVersion: "2026-11-20",
      licenseRef: "source-license",
      attribution: "Source authority",
    });

    expect(geometry.geometryType).toBe("polygon");
    expect(Array.isArray(geometry.coordinates)).toBe(true);
    expect(geometry.precision).toBe(0.0001);
    expect(geometry.importBatchId).toBe("batch-2");
    expect(geometry.datasetVersion).toBe("2026-11-20");
    expect(geometry.attribution).toBe("Source authority");
  });

  it("preserves the legacy Place to canonical Location link across immutable updates", () => {
    const place = new Place({
      name: "Addis Ababa",
      normalizedName: "addis ababa",
      source: PlaceSource.PACKMAN,
      locationId: "loc-1",
    });

    expect(place.toPlain().locationId).toBe("loc-1");
    expect(place.withId("place-1").locationId).toBe("loc-1");
    expect(place.incrementSearchCount().locationId).toBe("loc-1");
  });
});

describe("Gazetteer migration consistency", () => {
  it("declares the new canonical fields in both schema and the additive migration", () => {
    const root = process.cwd();
    const schema = fs.readFileSync(path.join(root, "prisma", "schema.prisma"), "utf8");
    const migration = fs.readFileSync(
      path.join(root, "prisma", "migrations", "202611270001_gazetteer_data_model", "migration.sql"),
      "utf8",
    );

    for (const token of [
      "primaryLanguage",
      "countryCode",
      "adminLevel",
      "importBatchId",
      "normalizedAlias",
      "sourceClassification",
      "locationId",
    ]) {
      expect(schema).toContain(token);
      expect(migration).toContain(token);
    }
    expect(migration).not.toMatch(/DROP (COLUMN|TABLE)/i);
  });

  it("declares Phase 2 integrity constraints in schema and migration", () => {
    const root = process.cwd();
    const schema = fs.readFileSync(path.join(root, "prisma", "schema.prisma"), "utf8");
    const migration = fs.readFileSync(
      path.join(root, "prisma", "migrations", "202611280001_phase2_gazetteer_integrity", "migration.sql"),
      "utf8",
    );

    for (const token of [
      "LocationProviderRecord_source_providerPlaceId_key",
      "LocationHierarchy_edge_key",
    ]) {
      expect(schema).toContain(token);
      expect(migration).toContain(token);
    }
    expect(migration).toContain("LocationHierarchy_no_self_parent");
    expect(migration).toContain("RAISE EXCEPTION");
    expect(migration).not.toMatch(/DROP (COLUMN|TABLE)/i);
  });
});
