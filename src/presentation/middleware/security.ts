/**
 * Shared security-header and CORS policy. Exported so startup wiring and
 * security regression tests exercise the exact configuration used in production.
 */
export function helmetOptions() {
  return {
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        // MapLibre spawns its worker from a same-origin blob URL. Without an
        // explicit worker-src, CSP falls back to script-src and blocks it.
        workerSrc: ["'self'", "blob:"],
        childSrc: ["'self'", "blob:"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        fontSrc: ["'self'", "data:", "https://fonts.gstatic.com"],
        imgSrc: ["'self'", "data:", "blob:"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
      },
    },
    crossOriginResourcePolicy: { policy: "same-site" as const },
  };
}

export function corsOriginFor(
  nodeEnv: string,
  allowedOrigins: string[],
): string | string[] | false {
  if (allowedOrigins.length > 0) return allowedOrigins;
  return nodeEnv === "production" ? false : "*";
}
