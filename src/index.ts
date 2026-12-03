import fs from "fs";
import path from "path";
import express from "express";
import cors from "cors";
import helmet from "helmet";

import { config, validateProductionConfig } from "./infrastructure/config";
import { StructuredLogger } from "./infrastructure/logging/structured.logger";
import { InMemoryMetricsRegistry } from "./infrastructure/metrics/in-memory.metrics";
import { InMemoryEventBus } from "./infrastructure/queue/in-memory.event-bus";
import { RedisCache } from "./infrastructure/cache/redis.cache";
import { DiskTileCache } from "./infrastructure/cache/disk-tile-cache";
import { RedisTelemetryAggregator } from "./infrastructure/cache/redis-telemetry-aggregator";
import { ObservedTrafficService } from "./domain/services/traffic/observed-traffic.service";
import { RecommendationCache } from "./infrastructure/cache/recommendation.cache";
import { PrismaPlaceRepository } from "./infrastructure/database/prisma-place.repository";
import { PrismaLocationEnrichmentRepository } from "./infrastructure/database/prisma-enrichment.repository";
import { PrismaGazetteerHierarchyReader } from "./infrastructure/database/prisma-gazetteer-hierarchy.reader";
import { PgGazetteerLocationReader } from "./infrastructure/database/pg-gazetteer-location-reader";
import { FileGazetteerReportReader } from "./infrastructure/geodata/report-reader";
import {
  closeDatabase,
  configureDatabase,
  getSharedPrismaClient,
  pingDatabase,
} from "./infrastructure/database/prisma.factory";
import { OsrmRouteProvider } from "./infrastructure/providers/route/osrm.provider";
import { GraphHopperRouteProvider } from "./infrastructure/providers/route/graphhopper.provider";
import { ScraperService } from "./infrastructure/scrapers/scraper.service";
import { PhotonGeocodeProvider } from "./infrastructure/providers/geocode/photon.provider";
import { RouteProviderRegistry } from "./infrastructure/providers/registry/route-provider.registry";
import { GeocodeProviderRegistry } from "./infrastructure/providers/registry/geocode-provider.registry";
import { routeCacheNamespace } from "./infrastructure/utils/route-cache-namespace";

import { PlanRouteUseCase } from "./application/use-cases/plan-route.use-case";
import { SearchPlacesUseCase, SearchPipeline } from "./application/use-cases";
import { ReverseGeocodeUseCase } from "./application/use-cases/reverse-geocode.use-case";
import { NearbySearchUseCase } from "./application/use-cases/nearby-search.use-case";
import { SavedPlacesSource, GazetteerLocationsSource, PackManLocationsSource, RecommendationSource, ProviderSource } from "./infrastructure/search-sources";

import { RecommendationEngine } from "./domain/services/recommendation";

import { RouteController } from "./presentation/controllers/route.controller";
import { AutocompleteController } from "./presentation/controllers/autocomplete.controller";
import { ReverseGeocodeController } from "./presentation/controllers/reverse-geocode.controller";
import { NearbyController } from "./presentation/controllers/nearby.controller";
import { HealthController } from "./presentation/controllers/health.controller";
import { EnrichmentController, SavedPlacesController, RouteSessionController, LocationIngestController, TileController, ScraperController, AdminPortalController, MatrixController, DispatchController, MetricsController } from "./presentation/controllers";
import { TelemetryController } from "./presentation/controllers/telemetry.controller";
import { PlaceDetailsController, GazetteerReportController } from "./presentation/controllers";
import { MapMatchController } from "./presentation/controllers/map-match.controller";
import { IngestTelemetryUseCase } from "./application/use-cases/ingest-telemetry.use-case";
import { MapMatchUseCase } from "./application/use-cases/map-match.use-case";
import { ComputeMatrixUseCase } from "./application/use-cases/compute-matrix.use-case";
import { DispatchNearbyUseCase } from "./application/use-cases/dispatch-nearby.use-case";
import { createRouter } from "./presentation/router";
import { createErrorHandler } from "./presentation/middleware/error-handler";
import { createRequestLogger, requestRouteClass } from "./presentation/middleware/request-logger";
import { createRateLimiter } from "./presentation/middleware/rate-limiter";
import { corsOriginFor, helmetOptions } from "./presentation/middleware/security";
import {
  createApiKeyAuthMiddleware,
  createAdminAuthMiddleware,
  createAdminGuard,
  type AuthenticatedRequest,
} from "./presentation/middleware/api-key-auth";
import { PrismaApiKeyRepository } from "./infrastructure/database/prisma-api-key.repository";
import { AdminAuthService } from "./application/services/admin-auth.service";

import { PlaceImportWorker, CacheWarmWorker, ConfidenceWorker, RedisEventBridge } from "./infrastructure/workers";
import { PrismaLocationConfidenceRepository } from "./infrastructure/database/prisma-confidence.repository";
import { PrismaRouteSessionRepository } from "./infrastructure/database/prisma-route-session.repository";
import { SessionCache } from "./infrastructure/cache/session.cache";
import { CreateRouteSessionUseCase, GetRouteSessionUseCase, ReplanRouteSessionUseCase, GetRouteHistoryUseCase, CloseRouteSessionUseCase, CheckDeviationUseCase } from "./application/use-cases";

export async function createApp(): Promise<express.Express> {
  validateProductionConfig();
  const logger = new StructuredLogger("map-service", config.server.nodeEnv === "development" ? "debug" : "info");
  const metrics = new InMemoryMetricsRegistry();
  const eventBus = new InMemoryEventBus(logger, metrics);

  logger.info("Starting PackMan Map Service", { version: "1.0.0", port: config.server.port });

  configureDatabase(logger);
  const prisma = getSharedPrismaClient();
  logger.info("PostgreSQL pool initialized", {
    maxConnections: config.database.pool.maxConnections,
  });

  // ── Infrastructure ────────────────────────────────────────────
  const configuredRedisUrl = process.env.MAP_REDIS_URL || process.env.REDIS_URL || "";
  const isLocalRedisHost = /(?:^|\/\/)(localhost|127\.0\.0\.1|map-redis)(?:[:/]|$)/i.test(configuredRedisUrl);
  const skipRedisOnVercel = Boolean(process.env.VERCEL) && (!configuredRedisUrl || isLocalRedisHost);
  const cache = new RedisCache(logger, "map:", undefined, metrics);
  if (skipRedisOnVercel) {
    logger.info("Skipping Redis on Vercel (no external Redis configured); running without cache");
  } else {
    try {
      await cache.connect();
      logger.info("Connected to Redis");
    } catch (err) {
      logger.warn("Redis unavailable, running without cache", { error: (err as Error).message });
    }
  }

  const telemetryAggregator = new RedisTelemetryAggregator(
    cache,
    config.telemetry.retentionSeconds,
    logger,
  );
  const observedTraffic = new ObservedTrafficService(
    telemetryAggregator, config.telemetry, metrics,
  );

  const placeRepo = new PrismaPlaceRepository(logger, prisma);
  const hierarchyReader = new PrismaGazetteerHierarchyReader(placeRepo, prisma);
  logger.info("PostgreSQL repository initialized");

  // ── Recommendation Engine ─────────────────────────────────────
  const recommendationEngine = new RecommendationEngine();
  const recommendationCache = new RecommendationCache(cache, logger);
  logger.info("Recommendation engine initialized");

  // ── Providers ─────────────────────────────────────────────────
  const osrmProvider = new OsrmRouteProvider();
  const graphhopperProvider = new GraphHopperRouteProvider();
  const routeRegistry = new RouteProviderRegistry(logger, metrics, eventBus);
  routeRegistry.register(osrmProvider);
  routeRegistry.register(graphhopperProvider);
  // Synthetic fallback is intentionally not registered: it is not a road route.

  const photonProvider = new PhotonGeocodeProvider();
  const geocodeRegistry = new GeocodeProviderRegistry(logger);
  geocodeRegistry.register(photonProvider);

  // ── Search Pipeline ─────────────────────────────────────────
  const gazetteerLocationReader = new PgGazetteerLocationReader();
  const searchSources = [
    new SavedPlacesSource(placeRepo, logger),
    new GazetteerLocationsSource(gazetteerLocationReader, logger),
    new PackManLocationsSource(placeRepo, logger),
    new RecommendationSource(recommendationCache, logger),
    new ProviderSource(geocodeRegistry, logger),
  ];
  const pipeline = new SearchPipeline(searchSources, cache, logger, metrics);

  // ── Application ──────────────────────────────────────────────
  const cacheNamespace = routeCacheNamespace();
  const planRoute = new PlanRouteUseCase(
    routeRegistry, cache, logger, metrics, eventBus,
    undefined, undefined, undefined, cacheNamespace, undefined, observedTraffic,
  );
  const searchPlaces = new SearchPlacesUseCase(pipeline, logger, metrics, eventBus);
  const reverseGeocode = new ReverseGeocodeUseCase(placeRepo, geocodeRegistry, cache, logger, metrics, eventBus, hierarchyReader);
  const nearbySearch = new NearbySearchUseCase(placeRepo, cache, logger);

  // ── Route Session ──────────────────────────────────────────────
  const routeSessionRepo = new PrismaRouteSessionRepository(prisma);
  const sessionCache = new SessionCache(cache, logger);
  const createRouteSession = new CreateRouteSessionUseCase(
    routeSessionRepo, planRoute, cache, sessionCache, logger, metrics, eventBus, cacheNamespace,
  );
  const getRouteSession = new GetRouteSessionUseCase(routeSessionRepo, sessionCache, logger);
  const replanRouteSession = new ReplanRouteSessionUseCase(routeSessionRepo, planRoute, sessionCache, logger, eventBus);
  const closeRouteSession = new CloseRouteSessionUseCase(routeSessionRepo, sessionCache, eventBus, logger);
  const checkDeviation = new CheckDeviationUseCase(routeSessionRepo, logger);
  const getRouteHistory = new GetRouteHistoryUseCase(routeSessionRepo);
  const routeSessionController = new RouteSessionController(
    createRouteSession, getRouteSession, replanRouteSession, getRouteHistory, closeRouteSession, checkDeviation,
  );

  // ── Workers ───────────────────────────────────────────────────
  const placeImportWorker = new PlaceImportWorker(placeRepo, logger);
  const cacheWarmWorker = new CacheWarmWorker(cache, logger);

  eventBus.subscribe("PlaceImported", (event) => placeImportWorker.handle(event));
  eventBus.subscribe("SearchPerformed", (event) => cacheWarmWorker.handle(event));

  // ── Confidence & Redis Event Bridge ───────────────────────────
  const confidenceRepo = new PrismaLocationConfidenceRepository(logger, prisma);
  const confidenceWorker = new ConfidenceWorker(confidenceRepo, logger);

  const redisEventBridge = new RedisEventBridge(
    createRouteSession,
    closeRouteSession,
    confidenceWorker,
    logger,
    metrics,
  );
  if (!process.env.VERCEL) {
    redisEventBridge.start();
  }

  // ── Presentation ──────────────────────────────────────────────
  const routeController = new RouteController(planRoute);
  const autocompleteController = new AutocompleteController(searchPlaces);
  const reverseGeocodeController = new ReverseGeocodeController(reverseGeocode);
  const nearbyController = new NearbyController(nearbySearch);
  const placeDetailsController = new PlaceDetailsController(placeRepo, hierarchyReader);
  const gazetteerReportReader = new FileGazetteerReportReader(config.geoArchive.root);
  const gazetteerReportController = new GazetteerReportController(gazetteerReportReader);
  const healthController = new HealthController(routeRegistry, {
    cache,
    eventBridge: redisEventBridge,
    database: { ping: pingDatabase },
  });
  // ── Location Enrichment ────────────────────────────────────────
  const enrichmentRepo = new PrismaLocationEnrichmentRepository(logger, prisma);

  const invalidateUserCache = (tenantId: string, userId: string) =>
    searchPlaces.invalidateUserCache(tenantId, userId);

  const enrichmentController = new EnrichmentController(placeRepo, enrichmentRepo, recommendationCache, eventBus, logger, invalidateUserCache);
  const savedPlacesController = new SavedPlacesController(placeRepo, logger, invalidateUserCache);
  const locationIngestController = new LocationIngestController(prisma, logger, recommendationCache);
  const tileCache = config.tiles.cache.enabled
    ? new DiskTileCache(
        {
          directory: config.tiles.cache.directory,
          maxBytes: config.tiles.cache.maxBytes,
          maxFiles: config.tiles.cache.maxFiles,
          ttlMs: config.tiles.cache.ttlSeconds * 1000,
          maxObjectBytes: config.tiles.cache.maxObjectBytes,
        },
        logger,
      )
    : undefined;
  const tileController = new TileController(logger, undefined, metrics, tileCache);
  if (tileCache) {
    logger.info("Bounded raster tile cache enabled", {
      maxFiles: config.tiles.cache.maxFiles,
      maxBytes: config.tiles.cache.maxBytes,
      ttlSeconds: config.tiles.cache.ttlSeconds,
    });
  }
  const scraperService = new ScraperService(placeRepo, logger);
  const scraperController = new ScraperController(scraperService, logger);
  const ingestTelemetry = new IngestTelemetryUseCase(
    telemetryAggregator, logger, undefined, config.telemetry, metrics,
  );
  const telemetryController = new TelemetryController(ingestTelemetry, logger);
  const mapMatchUseCase = new MapMatchUseCase(logger);
  const mapMatchController = new MapMatchController(mapMatchUseCase, logger);
  const computeMatrixUseCase = new ComputeMatrixUseCase(logger, observedTraffic, metrics);
  const matrixController = new MatrixController(computeMatrixUseCase, logger);
  const dispatchNearbyUseCase = new DispatchNearbyUseCase(
    computeMatrixUseCase, cache, logger, metrics,
  );
  const dispatchController = new DispatchController(dispatchNearbyUseCase, logger);

  // ── API Key & Developer Portal Auth ──────────────────────────
  const apiKeyRepository = new PrismaApiKeyRepository(logger, prisma);
  if (config.auth.bootstrapApiKey) {
    const bootstrapped = await apiKeyRepository.ensureSecret(config.auth.bootstrapApiKey, {
      name: config.auth.bootstrapApiKeyName,
      tenantId: config.auth.bootstrapTenantId,
      role: "service",
    });
    logger.info("Service API key is provisioned", {
      keyPrefix: bootstrapped.keyPrefix,
      tenantId: bootstrapped.tenantId,
    });
  }
  if (config.auth.bootstrapPublicKey) {
    const bootstrappedPublic = await apiKeyRepository.ensureSecret(config.auth.bootstrapPublicKey, {
      name: config.auth.bootstrapPublicKeyName,
      tenantId: config.auth.bootstrapTenantId,
      role: "public",
    });
    logger.info("Public API key is provisioned", {
      keyPrefix: bootstrappedPublic.keyPrefix,
      tenantId: bootstrappedPublic.tenantId,
    });
  }
  if (config.auth.bootstrapAppKey) {
    const bootstrappedApp = await apiKeyRepository.ensureSecret(config.auth.bootstrapAppKey, {
      name: config.auth.bootstrapAppKeyName,
      tenantId: config.auth.bootstrapTenantId,
      role: "app",
    });
    logger.info("App API key is provisioned", {
      keyPrefix: bootstrappedApp.keyPrefix,
      tenantId: bootstrappedApp.tenantId,
    });
  }
  const adminAuthService = new AdminAuthService();
  const adminPortalController = new AdminPortalController(apiKeyRepository, adminAuthService, logger);
  const apiKeyAuthMiddleware = createApiKeyAuthMiddleware(apiKeyRepository, logger);
  const adminAuthMiddleware = createAdminAuthMiddleware(adminAuthService);
  const poiAdminGuard = createAdminGuard();

  const app = express();
  if (config.server.trustProxyHops > 0) {
    app.set("trust proxy", config.server.trustProxyHops);
  }
  app.use(helmet(helmetOptions()));

  app.use(
    cors({
      origin: corsOriginFor(config.server.nodeEnv, config.auth.allowedOrigins),
      credentials: false,
      methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "X-API-Key", "X-User-Id", "Authorization", "X-Admin-Token"],
    }),
  );

  const classLimits: Record<string, number> = {
    route: 60,
    matrix: 120,
    assets: 1200,
    dispatch: 120,
    sessions: 300,
    default: 600,
  };
  const routeClassOf = (req: AuthenticatedRequest): string =>
    requestRouteClass(req.originalUrl || req.url || "");
  const requestRateLimiter = createRateLimiter(cache, {
    windowMs: 60000,
    max: (req) => Math.min(req.apiKey?.rateLimit ?? 60, classLimits[routeClassOf(req)] ?? 600),
    keyFn: (req) => {
      const cls = routeClassOf(req);
      const tenant = req.tenantId || "anonymous";
      const role = req.apiKey?.role;
      if (role === "public" || role === "app") {
        // Client keys are shipped in every installed app. Bucket by end user
        // (or client IP) so one busy app cannot exhaust the limit for everyone.
        const subject = req.userId ? `user:${req.userId}` : `ip:${req.ip || "unknown"}`;
        return `${cls}:tenant:${tenant}:${subject}`;
      }
      return `${cls}:tenant:${tenant}:key:${req.apiKey?.id || "none"}`;
    },
    message: "API key or route-class rate limit exceeded",
    logger,
    metrics,
  });

  app.use(express.json({ limit: "10mb" }));
  app.use(createRequestLogger(logger, metrics));

  const metricsController = new MetricsController(metrics);
  app.get("/metrics", metricsController.expose.bind(metricsController));

  // Serve static web app assets if available (from Next.js export in web/out),
  // except on Vercel where `web` is deployed as its own service.
  const webOutDir = path.resolve(process.cwd(), "web", "out");
  if (!process.env.VERCEL && fs.existsSync(webOutDir)) {
    logger.info(`Mounting static web frontend from ${webOutDir}`);
    app.use(express.static(webOutDir));
  }

  const router = createRouter(
    routeController,
    autocompleteController,
    reverseGeocodeController,
    nearbyController,
    healthController,
    enrichmentController,
    savedPlacesController,
    routeSessionController,
    locationIngestController,
    tileController,
    scraperController,
    telemetryController,
    mapMatchController,
    matrixController,
    dispatchController,
    adminPortalController,
    apiKeyAuthMiddleware,
    adminAuthMiddleware,
    requestRateLimiter,
    poiAdminGuard,
    placeDetailsController,
    gazetteerReportController,
  );
  app.use(router);
  app.use(createErrorHandler(logger));
  app.locals.stopWorkers = () => redisEventBridge.stop();

  return app;
}

const serverlessApp = express();
let appPromise: Promise<express.Express> | null = null;
serverlessApp.use(async (req, res, next) => {
  try {
    if (!appPromise) {
      appPromise = createApp();
    }
    const inner = await appPromise;
    inner(req, res, next);
  } catch (err) {
    next(err);
  }
});

export default serverlessApp;

async function main(): Promise<void> {
  const logger = new StructuredLogger("map-service", config.server.nodeEnv === "development" ? "debug" : "info");
  const app = await createApp();

  const server = app.listen(config.server.port, () => {
    logger.info(`Map service listening on port ${config.server.port}`);
  });

  let shuttingDown = false;
  const shutdown = (signal: string): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.warn("Shutdown requested", { signal });
    if (typeof app.locals.stopWorkers === "function") {
      (app.locals.stopWorkers as () => void)();
    }
    server.close(() => {
      void closeDatabase()
        .catch((err) => logger.error("Database shutdown failed", { error: (err as Error).message }))
        .finally(() => process.exit(0));
    });
    setTimeout(() => {
      logger.error("Graceful shutdown timed out");
      process.exit(1);
    }, 10_000).unref();
  };
  process.once("SIGTERM", () => shutdown("SIGTERM"));
  process.once("SIGINT", () => shutdown("SIGINT"));
}

if (!process.env.VERCEL) {
  main().catch((err) => {
    console.error("Failed to start map service:", err);
    process.exit(1);
  });
}
