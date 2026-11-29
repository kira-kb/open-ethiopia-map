import { randomUUID } from "node:crypto";

export class DeliveryCompleted {
  constructor(
    readonly placeId: string | undefined,
    readonly coordHash: string | undefined,
    readonly deliveryId: string,
    readonly userId: string | undefined,
    readonly locationId?: string,
    readonly firstAttempt?: boolean,
    readonly timestamp: Date = new Date(),
    readonly tenantId?: string,
    readonly eventId: string = randomUUID(),
    readonly occurredAt: Date = timestamp,
  ) {}
}

export class DeliveryAddressCorrected {
  constructor(
    readonly placeId: string | undefined,
    readonly coordHash: string | undefined,
    readonly deliveryId: string,
    readonly correction: string,
    readonly locationId?: string,
    readonly timestamp: Date = new Date(),
    readonly tenantId?: string,
    readonly eventId: string = randomUUID(),
    readonly occurredAt: Date = timestamp,
  ) {}
}

export class DeliveryFailedLocation {
  constructor(
    readonly placeId: string | undefined,
    readonly coordHash: string | undefined,
    readonly deliveryId: string,
    readonly reason: string,
    readonly locationId?: string,
    readonly timestamp: Date = new Date(),
    readonly tenantId?: string,
    readonly eventId: string = randomUUID(),
    readonly occurredAt: Date = timestamp,
  ) {}
}

export class DeliveryDriverRequestedHelp {
  constructor(
    readonly placeId: string | undefined,
    readonly coordHash: string | undefined,
    readonly deliveryId: string,
    readonly reason: string,
    readonly locationId?: string,
    readonly timestamp: Date = new Date(),
    readonly tenantId?: string,
    readonly eventId: string = randomUUID(),
    readonly occurredAt: Date = timestamp,
  ) {}
}
