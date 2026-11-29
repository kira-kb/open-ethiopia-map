import { IRouteSessionRepository } from "../../domain/interfaces/route-session-repository.interface";
import type { PaginationOptions } from "../../domain/interfaces/pagination.interface";
import { RouteRevision } from "../../domain/entities/route-session.entity";

export class GetRouteHistoryUseCase {
  constructor(private readonly sessionRepo: IRouteSessionRepository) {}

  async execute(
    sessionId: string,
    tenantId: string = "default",
    pagination?: PaginationOptions,
  ): Promise<RouteRevision[]> {
    return this.sessionRepo.findRevisionsBySessionId(sessionId, tenantId, pagination);
  }

  /** Counts are read separately so paginated responses can report a stable total. */
  async executePage(
    sessionId: string,
    tenantId: string = "default",
    pagination: PaginationOptions,
  ): Promise<{ revisions: RouteRevision[]; total: number }> {
    const revisions = await this.sessionRepo.findRevisionsBySessionId(
      sessionId,
      tenantId,
      pagination,
    );
    const count = (this.sessionRepo as any).countRevisionsBySessionId;
    const total = typeof count === "function"
      ? await count.call(this.sessionRepo, sessionId, tenantId)
      : revisions.length;
    return { revisions, total };
  }
}
