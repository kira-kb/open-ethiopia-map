import { IEventBus, EventHandler, IMetricsRegistry } from "../../domain/interfaces";
import { DomainEvent } from "../../domain/events";
import { Logger } from "../../domain/interfaces";
import { incrementMetric } from "../metrics/safe-metrics";

export class InMemoryEventBus implements IEventBus {
  private subscribers = new Map<string, Set<EventHandler>>();

  constructor(private readonly logger: Logger, private readonly metrics?: IMetricsRegistry) {}

  async publish(event: DomainEvent): Promise<void> {
    const eventType = event.constructor.name;
    const handlers = this.subscribers.get(eventType);
    if (!handlers?.size) return;

    const promises: Promise<void>[] = [];
    for (const handler of handlers) {
      try {
        const result = handler(event);
        if (result instanceof Promise) {
          promises.push(result);
        }
      } catch (err) {
        this.logHandlerFailure(eventType, err);
      }
    }

    const results = await Promise.allSettled(promises);
    for (const result of results) {
      if (result.status === "rejected") this.logHandlerFailure(eventType, result.reason);
    }
  }

  subscribe(eventType: string, handler: EventHandler): void {
    if (!this.subscribers.has(eventType)) {
      this.subscribers.set(eventType, new Set());
    }
    this.subscribers.get(eventType)!.add(handler);
    this.logger.debug(`Subscribed to ${eventType}`);
  }

  unsubscribe(eventType: string, handler: EventHandler): void {
    this.subscribers.get(eventType)?.delete(handler);
  }

  private logHandlerFailure(eventType: string, err: unknown): void {
    this.logger.error("Event handler failed", {
      eventType,
      error: (err as Error)?.message ?? String(err),
    });
    incrementMetric(this.metrics, "map_inmemory_event_handler_errors", { event_type: eventType });
  }
}
