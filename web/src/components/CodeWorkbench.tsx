"use client";

import React, { useState } from "react";
import Link from "next/link";
import { CodeBlock } from "@/components/dev/CodeBlock";
import { JsonView } from "@/components/dev/JsonView";
import {
  EMBEDDED_PUBLIC_KEY,
  ENDPOINTS,
  PUBLIC_KEY_PREFIX,
  RATE_LIMITS,
  docsHref,
  playgroundHref,
} from "@/lib/developer-content";

type HeaderMode = "key" | "bearer";

function endpointById(id: string) {
  const endpoint = ENDPOINTS.find((item) => item.id === id);
  if (!endpoint) throw new Error(`Missing endpoint example: ${id}`);
  return endpoint;
}

function parseExample(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return { example: value };
  }
}

const SEARCH_ENDPOINT = endpointById("autocomplete");
const ROUTE_ENDPOINT = endpointById("route");
const MATRIX_ENDPOINT = endpointById("matrix");
const ADDIS_RESPONSE = parseExample(SEARCH_ENDPOINT.response);
const SEARCH_LIMIT = RATE_LIMITS.find((item) => item.scope.startsWith("Search"))?.limit ?? "600/min class cap";
const ROUTE_LIMIT =
  RATE_LIMITS.find((item) => item.scope === "POST /api/v1/map/route")?.limit ?? "60/min hard cap per tenant and key";
const MATRIX_LIMIT =
  RATE_LIMITS.find((item) => item.scope === "POST /api/v1/map/matrix")?.limit ?? "120/min class cap";

function authCurlLine(mode: HeaderMode): string {
  return mode === "bearer"
    ? `-H "Authorization: Bearer ${PUBLIC_KEY_PREFIX}<your-public-key>"`
    : `-H "X-API-Key: ${PUBLIC_KEY_PREFIX}<your-public-key>"`;
}

function buildCurl(mode: HeaderMode): string {
  const base = SEARCH_ENDPOINT.curl.split(" \\\n  ");
  const withoutAuth = base.filter((line) => !line.startsWith("-H \"X-API-Key:") && !line.startsWith("-H \"X-Lang:"));
  return [withoutAuth[0], authCurlLine(mode), "-H \"X-Lang: en\""].join(" \\\n  ");
}

function buildFetch(mode: HeaderMode): string {
  if (mode === "key") return SEARCH_ENDPOINT.fetchExample;
  return [
    'const publicKey = "<origin-restricted-public-key>";',
    "",
    "const response = await fetch(",
    `  "${SEARCH_ENDPOINT.path}?q=Bole&limit=8&lat=8.9961&lng=38.7877&lang=en",`,
    "  {",
    "    headers: {",
    '      "Authorization": `Bearer ${publicKey}`,',
    '      "X-Lang": "en",',
    "    },",
    "  },",
    ");",
    "const payload = await response.json();",
    "const places = payload.data?.places ?? [];",
  ].join("\n");
}

export function CodeWorkbench() {
  const [headerMode, setHeaderMode] = useState<HeaderMode>("key");

  return (
    <section className="dev-section" id="quickstart">
      <div className="dev-section-head">
        <div>
          <span className="dev-eyebrow">Fast integration preview</span>
          <h2 className="dev-section-title">Make a real request in minutes</h2>
        </div>
        <div className="dev-inline">
          <button
            type="button"
            className="dev-tab"
            data-active={headerMode === "key"}
            onClick={() => setHeaderMode("key")}
          >
            X-API-Key
          </button>
          <button
            type="button"
            className="dev-tab"
            data-active={headerMode === "bearer"}
            onClick={() => setHeaderMode("bearer")}
          >
            Bearer token
          </button>
        </div>
      </div>

      <div className="dev-grid dev-grid-2">
        <div className="dev-card dev-stack">
          <div>
            <span className="dev-label">Copyable request</span>
            <p className="dev-muted">
              Search Bole with Addis Ababa coordinate bias. The playground sends the embedded public key automatically
              through <code>mapRequestHeaders()</code>; both header forms below are accepted for public keys.
            </p>
          </div>

          <CodeBlock code={buildCurl(headerMode)} label="curl" />
          <CodeBlock code={buildFetch(headerMode)} label="TypeScript fetch" />

          <div className="dev-divider" />

          <div className="dev-grid dev-grid-3">
            <div>
              <span className="dev-label">Search</span>
              <p className="dev-muted">{SEARCH_ENDPOINT.permission}</p>
              <p className="dev-muted">{SEARCH_LIMIT}</p>
              <Link href={playgroundHref("autocomplete")} className="dev-link">Try search</Link>
            </div>
            <div>
              <span className="dev-label">Route</span>
              <p className="dev-muted">{ROUTE_ENDPOINT.permission}</p>
              <p className="dev-muted">{ROUTE_LIMIT}</p>
              <Link href={playgroundHref("route")} className="dev-link">Try multi-point route</Link>
            </div>
            <div>
              <span className="dev-label">Matrix</span>
              <p className="dev-muted">{MATRIX_ENDPOINT.permission}</p>
              <p className="dev-muted">{MATRIX_LIMIT}</p>
              <Link href={playgroundHref("matrix")} className="dev-link">Try matrix search</Link>
            </div>
          </div>
        </div>

        <div className="dev-stack">
          <div className="dev-card">
            <div className="dev-inline" style={{ justifyContent: "space-between", marginBottom: "0.75rem" }}>
              <span className="dev-label" style={{ marginBottom: 0 }}>
                Addis Ababa JSON response
              </span>
              <span className="dev-tag">JSON</span>
            </div>
            <JsonView value={ADDIS_RESPONSE} />
          </div>

          <CodeBlock code={ROUTE_ENDPOINT.curl} label="Public compute-only route request" compact />

          <div className="dev-note">
            The embedded default is <code>{EMBEDDED_PUBLIC_KEY}</code>. Public keys are visible by design, must stay
            origin-restricted, and can only receive search:read, tiles:read, route:read, route:write, and matrix:read.
            Service/admin keys belong on a trusted backend; none are embedded in this browser build.
          </div>

          <div className="dev-inline">
            <Link href={docsHref("autocomplete")} className="dev-button dev-button-secondary">
              Full quickstart
            </Link>
            <Link href="/playground" className="dev-button dev-button-quiet">
              Send a live request
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
