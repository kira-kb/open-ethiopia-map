import {
  ConfidenceEventApplication,
  ILocationConfidenceRepository,
} from "../../domain/entities/location-enrichment-repository.interface";
import { DeliveryConfidenceEventType } from "../../domain/entities/location-confidence.entity";
import {
  DeliveryCompleted,
  DeliveryAddressCorrected,
  DeliveryFailedLocation,
  DeliveryDriverRequestedHelp,
} from "../../domain/events";
import { Logger } from "../../domain/interfaces";

type DeliveryEvent =
  | DeliveryCompleted
  | DeliveryAddressCorrected
  | DeliveryFailedLocation
  | DeliveryDriverRequestedHelp;

export class ConfidenceWorker {
  constructor(
    private readonly confidenceRepo: ILocationConfidenceRepository,
    private readonly logger: Logger,
  ) {}

  async handleDeliveryCompleted(event: DeliveryCompleted): Promise<void> {
    await this.apply("DELIVERY_COMPLETED", event, event.firstAttempt);
  }

  async handleAddressCorrected(event: DeliveryAddressCorrected): Promise<void> {
    await this.apply("ADDRESS_CORRECTED", event);
  }

  async handleDeliveryFailedLocation(event: DeliveryFailedLocation): Promise<void> {
    await this.apply("DELIVERY_FAILED_LOCATION", event);
  }

  async handleDriverRequestedHelp(event: DeliveryDriverRequestedHelp): Promise<void> {
    await this.apply("DRIVER_HELP_REQUESTED", event);
  }

  private async apply(
    type: DeliveryConfidenceEventType,
    event: DeliveryEvent,
    firstAttempt?: boolean,
  ): Promise<void> {
    const coordHash = event.coordHash;
    if (!coordHash) return;
    if (!event.eventId) {
      throw new Error("Delivery confidence event is missing eventId");
    }

    const occurredAt = event.occurredAt || event.timestamp;
    if (!(occurredAt instanceof Date) || Number.isNaN(occurredAt.getTime())) {
      throw new Error("Delivery confidence event has an invalid occurredAt timestamp");
    }

    const application: ConfidenceEventApplication = {
      tenantId: event.tenantId || "default",
      eventId: event.eventId,
      type,
      deliveryId: event.deliveryId,
      coordHash,
      occurredAt,
      locationId: event.locationId,
      placeId: event.placeId,
      firstAttempt,
    };

    const result = await this.confidenceRepo.applyDeliveryEvent(application);
    const meta = {
      tenantId: application.tenantId,
      eventId: event.eventId,
      type,
      coordHash,
      outcome: result.outcome ?? (result.duplicate ? "DUPLICATE" : "APPLIED"),
    };
    if (result.outcome === "STALE_EVENT_IGNORED") {
      this.logger.warn("Stale delivery confidence event ignored", meta);
    } else if (result.duplicate) {
      this.logger.info("Duplicate delivery confidence event ignored", meta);
    } else {
      this.logger.info("Confidence event applied", meta);
    }
  }
}

export type { DeliveryEvent };
