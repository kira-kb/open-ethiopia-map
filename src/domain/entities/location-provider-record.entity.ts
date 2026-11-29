import { PlaceSource } from "./place.entity";

export interface LocationProviderRecordConstructor {
  id?: string;
  locationId: string;
  source: PlaceSource;
  providerPlaceId?: string;
  providerName?: string;
  originalName?: string;
  importBatchId?: string;
  datasetVersion?: string;
  sourceUrl?: string;
  licenseRef?: string;
  attribution?: string;
  providerMetadata?: Record<string, unknown>;
  importedAt?: Date;
  lastUpdatedAt?: Date;
}

export class LocationProviderRecord {
  readonly id: string;
  readonly locationId: string;
  readonly source: PlaceSource;
  readonly providerPlaceId?: string;
  readonly providerName?: string;
  readonly originalName?: string;
  readonly importBatchId?: string;
  readonly datasetVersion?: string;
  readonly sourceUrl?: string;
  readonly licenseRef?: string;
  readonly attribution?: string;
  readonly providerMetadata?: Record<string, unknown>;
  readonly importedAt: Date;
  readonly lastUpdatedAt?: Date;

  constructor(props: LocationProviderRecordConstructor) {
    this.id = props.id || "";
    this.locationId = props.locationId;
    this.source = props.source;
    this.providerPlaceId = props.providerPlaceId;
    this.providerName = props.providerName;
    this.originalName = props.originalName;
    this.importBatchId = props.importBatchId;
    this.datasetVersion = props.datasetVersion;
    this.sourceUrl = props.sourceUrl;
    this.licenseRef = props.licenseRef;
    this.attribution = props.attribution;
    this.providerMetadata = props.providerMetadata;
    this.importedAt = props.importedAt || new Date();
    this.lastUpdatedAt = props.lastUpdatedAt;
  }
}
