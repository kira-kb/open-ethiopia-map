export type LocationCoordinates = number[] | Record<string, unknown>;

export interface LocationGeometryConstructor {
  id?: string;
  locationId: string;
  geometryType?: string;
  coordinates: LocationCoordinates;
  precision?: number;
  source?: string;
  importBatchId?: string;
  datasetVersion?: string;
  licenseRef?: string;
  attribution?: string;
}

/** Source-preserving point/polygon geometry for a canonical location. */
export class LocationGeometry {
  readonly id: string;
  readonly locationId: string;
  readonly geometryType: string;
  readonly coordinates: LocationCoordinates;
  readonly precision?: number;
  readonly source?: string;
  readonly importBatchId?: string;
  readonly datasetVersion?: string;
  readonly licenseRef?: string;
  readonly attribution?: string;
  readonly createdAt: Date;

  constructor(props: LocationGeometryConstructor) {
    this.id = props.id || "";
    this.locationId = props.locationId;
    this.geometryType = props.geometryType || "point";
    this.coordinates = props.coordinates;
    this.precision = props.precision;
    this.source = props.source;
    this.importBatchId = props.importBatchId;
    this.datasetVersion = props.datasetVersion;
    this.licenseRef = props.licenseRef;
    this.attribution = props.attribution;
    this.createdAt = new Date();
  }
}
