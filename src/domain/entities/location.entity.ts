export enum LocationType {
  APARTMENT = "APARTMENT",
  CONDOMINIUM = "CONDOMINIUM",
  OFFICE = "OFFICE",
  OFFICE_BUILDING = "OFFICE_BUILDING",
  SHOPPING_MALL = "SHOPPING_MALL",
  HOTEL = "HOTEL",
  HOSPITAL = "HOSPITAL",
  SCHOOL = "SCHOOL",
  UNIVERSITY = "UNIVERSITY",
  RESTAURANT = "RESTAURANT",
  WAREHOUSE = "WAREHOUSE",
  FACTORY = "FACTORY",
  GOVERNMENT_OFFICE = "GOVERNMENT_OFFICE",
  BANK = "BANK",
  PHARMACY = "PHARMACY",
  FUEL_STATION = "FUEL_STATION",
  PARKING = "PARKING",
  HOUSE = "HOUSE",
  VILLA = "VILLA",
  ROAD = "ROAD",
  STREET = "STREET",
  INTERSECTION = "INTERSECTION",
  LANDMARK = "LANDMARK",
  BUS_STATION = "BUS_STATION",
  AIRPORT = "AIRPORT",
  SMART_LOCKER = "SMART_LOCKER",
  DORMITORY = "DORMITORY",
  SHOP = "SHOP",
  POLICE = "POLICE",
  FIRE_STATION = "FIRE_STATION",
  TAXI_STAND = "TAXI_STAND",
  PARK = "PARK",
  CONSTRUCTION_SITE = "CONSTRUCTION_SITE",
  OTHER = "OTHER",
}

export interface LocationConstructor {
  id?: string;
  name: string;
  normalizedName: string;
  primaryLanguage?: string;
  latitude: number;
  longitude: number;
  locationType?: LocationType;
  category?: string;
  subcategory?: string;
  countryCode?: string;
  population?: number;
  elevationMeters?: number;
  adminLevel?: string;
  sourceAdminClassification?: string;
  isActive?: boolean;
  verified?: boolean;
  verifiedAt?: Date;
  verifiedBy?: string;
  verificationSource?: string;
  importBatchId?: string;
  sourceDataset?: string;
  sourceDatasetVersion?: string;
  licenseRef?: string;
  attribution?: string;
  lastUpdatedAt?: Date;
  formattedAddress?: string;
  street?: string;
  houseNumber?: string;
  district?: string;
  subcity?: string;
  city?: string;
  region?: string;
  country?: string;
  postalCode?: string;
}

export class Location {
  readonly id: string;
  readonly name: string;
  readonly normalizedName: string;
  readonly primaryLanguage?: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly locationType?: LocationType;
  readonly category?: string;
  readonly subcategory?: string;
  readonly countryCode: string;
  readonly population?: number;
  readonly elevationMeters?: number;
  readonly adminLevel?: string;
  readonly sourceAdminClassification?: string;
  readonly isActive: boolean;
  readonly verified: boolean;
  readonly verifiedAt?: Date;
  readonly verifiedBy?: string;
  readonly verificationSource?: string;
  readonly importBatchId?: string;
  readonly sourceDataset?: string;
  readonly sourceDatasetVersion?: string;
  readonly licenseRef?: string;
  readonly attribution?: string;
  readonly lastUpdatedAt?: Date;
  readonly formattedAddress?: string;
  readonly street?: string;
  readonly houseNumber?: string;
  readonly district?: string;
  readonly subcity?: string;
  readonly city?: string;
  readonly region?: string;
  readonly country: string;
  readonly postalCode?: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;

  constructor(props: LocationConstructor) {
    this.id = props.id || "";
    this.name = props.name;
    this.normalizedName = props.normalizedName;
    this.primaryLanguage = props.primaryLanguage;
    this.latitude = props.latitude;
    this.longitude = props.longitude;
    this.locationType = props.locationType;
    this.category = props.category;
    this.subcategory = props.subcategory;
    this.countryCode = props.countryCode || "ET";
    this.population = props.population;
    this.elevationMeters = props.elevationMeters;
    this.adminLevel = props.adminLevel;
    this.sourceAdminClassification = props.sourceAdminClassification;
    this.isActive = props.isActive ?? true;
    this.verified = props.verified || false;
    this.verifiedAt = props.verifiedAt;
    this.verifiedBy = props.verifiedBy;
    this.verificationSource = props.verificationSource;
    this.importBatchId = props.importBatchId;
    this.sourceDataset = props.sourceDataset;
    this.sourceDatasetVersion = props.sourceDatasetVersion;
    this.licenseRef = props.licenseRef;
    this.attribution = props.attribution;
    this.lastUpdatedAt = props.lastUpdatedAt;
    this.formattedAddress = props.formattedAddress;
    this.street = props.street;
    this.houseNumber = props.houseNumber;
    this.district = props.district;
    this.subcity = props.subcity;
    this.city = props.city;
    this.region = props.region;
    this.country = props.country || "Ethiopia";
    this.postalCode = props.postalCode;
    this.createdAt = new Date();
    this.updatedAt = new Date();
  }

  get address(): string {
    return this.formattedAddress || [this.street, this.subcity, this.city, this.region, this.country].filter(Boolean).join(", ");
  }
}
