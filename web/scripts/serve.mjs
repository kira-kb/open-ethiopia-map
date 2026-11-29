import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(__dirname, "..", "out");
const upstreamUrl = new URL(process.env.MAP_API_URL || "http://localhost:8084");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

function parsePort(argv) {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if ((arg === "--port" || arg === "-p") && argv[i + 1]) {
      const parsed = Number(argv[i + 1]);
      if (Number.isInteger(parsed) && parsed > 0) return parsed;
    }
    if (arg.startsWith("--port=")) {
      const parsed = Number(arg.slice("--port=".length));
      if (Number.isInteger(parsed) && parsed > 0) return parsed;
    }
  }
  const envPort = Number(process.env.PORT);
  return Number.isInteger(envPort) && envPort > 0 ? envPort : 3000;
}

function shouldProxy(pathname) {
  return (
    pathname.startsWith("/api/") ||
    pathname === "/health" ||
    pathname.startsWith("/health/") ||
    pathname === "/metrics"
  );
}

function resolveStaticFile(pathname) {
  const clean = decodeURIComponent(pathname).replace(/^\/+/, "").replace(/\/+$/, "");
  const candidates = clean
    ? [
        path.join(outDir, clean),
        path.join(outDir, `${clean}.html`),
        path.join(outDir, clean, "index.html"),
      ]
    : [path.join(outDir, "index.html")];

  for (const candidate of candidates) {
    const resolved = path.resolve(candidate);
    if (!resolved.startsWith(outDir)) continue;
    if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
      return resolved;
    }
  }
  return null;
}

function proxyRequest(req, res, urlPath) {
  const proxyReq = http.request(
    {
      hostname: upstreamUrl.hostname,
      port: upstreamUrl.port || (upstreamUrl.protocol === "https:" ? 443 : 80),
      path: urlPath,
      method: req.method,
      headers: {
        ...req.headers,
        host: upstreamUrl.host,
      },
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res);
    },
  );

  proxyReq.on("error", (err) => {
    res.writeHead(502, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        error: "Bad Gateway",
        message: `Backend API is unreachable at ${upstreamUrl.origin}: ${err.message}`,
      }),
    );
  });

  req.pipe(proxyReq);
}

if (!fs.existsSync(outDir)) {
  console.error(`Missing static build directory: ${outDir}. Run "npm run build" or "yarn build" first.`);
  process.exit(1);
}

const port = parsePort(process.argv.slice(2));

const server = http.createServer((req, res) => {
  const reqUrl = new URL(req.url || "/", `http://localhost:${port}`);
  if (shouldProxy(reqUrl.pathname)) {
    proxyRequest(req, res, `${reqUrl.pathname}${reqUrl.search}`);
    return;
  }

  const filePath = resolveStaticFile(reqUrl.pathname) || resolveStaticFile("/404.html");
  if (!filePath) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const status = filePath.endsWith("404.html") && reqUrl.pathname !== "/404" ? 404 : 200;
  res.writeHead(status, {
    "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
  });
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  fs.createReadStream(filePath).pipe(res);
});

server.listen(port, () => {
  console.log(`▲ Open Ethiopia Map Web (static export)`);
  console.log(`- Local:   http://localhost:${port}`);
  console.log(`- Proxy:   /api/*, /health*, /metrics -> ${upstreamUrl.origin}`);
});
