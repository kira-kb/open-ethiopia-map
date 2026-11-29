"use client";

import React, { useEffect, useMemo, useState } from "react";
import { CodeBlock } from "@/components/dev/CodeBlock";
import { ComponentPattern } from "@/lib/component-catalog";
import {
  AuthMode,
  EndpointDoc,
  PLAYGROUND_PRESETS,
  accessGuidance,
  buildEndpointBody,
  buildEndpointUrl,
  buildLiveCurl,
  buildRequestHeaders,
  defaultAuthMode,
  endpointValues,
  isFieldRequired,
} from "@/lib/developer-content";

type OutputLanguage =
  | "curl"
  | "node"
  | "nextjs"
  | "react"
  | "react-native"
  | "flutter"
  | "python"
  | "go";

interface HeaderEntry {
  name: string;
  js: string;
  python: string;
  dart: string;
  go: string;
  secret: boolean;
}

interface CodeContext {
  endpoint: EndpointDoc;
  url: string;
  body: Record<string, unknown> | null;
  headers: Record<string, string>;
  entries: HeaderEntry[];
  authMode: AuthMode;
}

const LANGUAGES: Array<{ id: OutputLanguage; label: string }> = [
  { id: "curl", label: "cURL" },
  { id: "node", label: "Node.js" },
  { id: "nextjs", label: "Next.js" },
  { id: "react", label: "React" },
  { id: "react-native", label: "React Native" },
  { id: "flutter", label: "Flutter (Dart)" },
  { id: "python", label: "Python" },
  { id: "go", label: "Go" },
];

const AUTH_OPTIONS: Array<{ id: AuthMode; label: string }> = [
  { id: "embedded-public", label: "Browser public key (pk_live_…)" },
  { id: "keyless", label: "No key (open endpoint)" },
  { id: "custom-key", label: "Service key (server only)" },
  { id: "admin-token", label: "Admin token (server only)" },
];

function availableAuthModes(endpoint: EndpointDoc): AuthMode[] {
  if (endpoint.access === "keyless") return ["keyless", "embedded-public"];
  if (endpoint.access === "public") return ["embedded-public", "keyless"];
  if (endpoint.access === "service") return ["custom-key"];
  return ["admin-token"];
}

function validateValues(endpoint: EndpointDoc, values: Record<string, string>): string[] {
  const errors: string[] = [];
  for (const field of endpoint.fields) {
    const raw = (values[field.name] ?? field.defaultValue).trim();
    if (isFieldRequired(endpoint, field) && !raw) {
      errors.push(`${field.label} is required.`);
      continue;
    }
    if (!raw) continue;

    if (field.type === "number" && !Number.isFinite(Number(raw))) {
      errors.push(`${field.label} must be a number.`);
    }

    if (["json", "stops", "points", "pairs"].includes(field.type)) {
      try {
        const parsed: unknown = JSON.parse(raw);
        if (["stops", "points", "pairs"].includes(field.type) && !Array.isArray(parsed)) {
          errors.push(`${field.label} must be a JSON array.`);
        }
      } catch {
        errors.push(`${field.label} must be valid JSON.`);
      }
    }
  }
  return errors;
}

function headerEntries(headers: Record<string, string>, mode: AuthMode): HeaderEntry[] {
  return Object.entries(headers)
    .filter(([name]) => name.toLowerCase() !== "content-type")
    .map(([name, value]) => {
      const lower = name.toLowerCase();
      if (lower === "x-api-key") {
        const variable = mode === "embedded-public" ? "NEXT_PUBLIC_MAP_PUBLIC_API_KEY" : "MAP_SERVICE_API_KEY";
        return {
          name,
          js: `process.env.${variable} ?? ""`,
          python: `os.environ.get("${variable}", "")`,
          dart: `const String.fromEnvironment('${variable}')`,
          go: `os.Getenv("${variable}")`,
          secret: mode !== "embedded-public",
        };
      }
      if (lower === "authorization") {
        return {
          name,
          js: "`Bearer ${process.env.MAP_ADMIN_TOKEN ?? \"\"}`",
          python: 'f"Bearer {os.environ.get(\'MAP_ADMIN_TOKEN\', \'\')}"',
          dart: "'Bearer ${const String.fromEnvironment(\"MAP_ADMIN_TOKEN\")}'",
          go: `"Bearer " + os.Getenv("MAP_ADMIN_TOKEN")`,
          secret: true,
        };
      }
      return {
        name,
        js: JSON.stringify(value),
        python: JSON.stringify(value),
        dart: `'${value.replace(/'/g, "\\'")}'`,
        go: JSON.stringify(value),
        secret: false,
      };
    });
}

function indentBlock(text: string, spaces: number): string {
  const prefix = " ".repeat(spaces);
  return text.replace(/\n/g, `\n${prefix}`);
}

function fullUrl(url: string): string {
  return url.startsWith("http") ? url : `https://your-map-host.example.com${url}`;
}

function buildNodeExample(context: CodeContext): string {
  const { endpoint, url, body, entries, authMode } = context;
  const lines: string[] = [];

  if (authMode === "custom-key" || authMode === "admin-token") {
    lines.push("// Server-side only (Node.js 20+). Keep service/admin keys out of browser bundles.");
  } else {
    lines.push("// Node.js 20+ native fetch");
  }
  lines.push(`const baseUrl = process.env.MAP_API_URL ?? "http://localhost:8084";`);
  lines.push(`const response = await fetch(\`\${baseUrl}${url.startsWith("/") ? url : ""}\`, {`);
  lines.push(`  method: ${JSON.stringify(endpoint.method)},`);
  lines.push("  headers: {");
  if (body) lines.push('    "Content-Type": "application/json",');
  for (const entry of entries) {
    lines.push(`    ${JSON.stringify(entry.name)}: ${entry.js},`);
  }
  lines.push("  },");
  if (body) lines.push(`  body: JSON.stringify(${indentBlock(JSON.stringify(body, null, 2), 2)}),`);
  lines.push("});");
  lines.push("");
  lines.push("if (!response.ok) throw new Error(`HTTP ${response.status}: ${await response.text()}`);");
  lines.push("const data = await response.json();");
  lines.push("console.log(data);");

  return lines.join("\n");
}

function buildNextjsExample(context: CodeContext): string {
  const { endpoint, url, body, entries, authMode } = context;
  const isServer = authMode === "custom-key" || authMode === "admin-token";
  const lines: string[] = [];

  if (isServer) {
    lines.push("// app/api/map-proxy/route.ts — Next.js App Router Route Handler (Server-only)");
    lines.push('import { NextResponse } from "next/server";');
    lines.push("");
    lines.push("export async function POST() {");
    lines.push(`  const baseUrl = process.env.MAP_API_URL ?? "http://localhost:8084";`);
    lines.push(`  const response = await fetch(\`\${baseUrl}${url.startsWith("/") ? url : ""}\`, {`);
    lines.push(`    method: ${JSON.stringify(endpoint.method)},`);
    lines.push("    headers: {");
    if (body) lines.push('      "Content-Type": "application/json",');
    for (const entry of entries) {
      lines.push(`      ${JSON.stringify(entry.name)}: ${entry.js},`);
    }
    lines.push("    },");
    if (body) lines.push(`    body: JSON.stringify(${indentBlock(JSON.stringify(body, null, 2), 4)}),`);
    lines.push('    cache: "no-store",');
    lines.push("  });");
    lines.push("");
    lines.push("  const data = await response.json();");
    lines.push("  return NextResponse.json(data, { status: response.status });");
    lines.push("}");
    return lines.join("\n");
  }

  lines.push("// Next.js Client or Server helper");
  lines.push(`export async function fetchMapData() {`);
  lines.push(`  const response = await fetch(${JSON.stringify(url)}, {`);
  lines.push(`    method: ${JSON.stringify(endpoint.method)},`);
  lines.push("    headers: {");
  if (body) lines.push('      "Content-Type": "application/json",');
  for (const entry of entries) {
    lines.push(`      ${JSON.stringify(entry.name)}: ${entry.js},`);
  }
  lines.push("    },");
  if (body) lines.push(`    body: JSON.stringify(${indentBlock(JSON.stringify(body, null, 2), 4)}),`);
  lines.push("  });");
  lines.push("  if (!response.ok) throw new Error(`Request failed: ${response.status}`);");
  lines.push("  return response.json();");
  lines.push("}");
  return lines.join("\n");
}

function buildReactHook(context: CodeContext): string {
  const { endpoint, url, body, entries, authMode } = context;
  const needsInjectedAuth = authMode === "custom-key" || authMode === "admin-token";
  const reactEntries = needsInjectedAuth ? entries.filter((entry) => !entry.secret) : entries;
  const lines: string[] = [];

  lines.push('"use client";');
  lines.push("");
  lines.push('import { useCallback, useState } from "react";');
  lines.push("");
  if (needsInjectedAuth) {
    lines.push("// Pass auth headers from your own backend proxy; never embed service/admin keys in React.");
  }
  const params = needsInjectedAuth ? "getAuthHeaders: () => Promise<Record<string, string>>" : "";
  lines.push(`export function useMapRequest(${params}) {`);
  lines.push("  const [data, setData] = useState<unknown>(null);");
  lines.push("  const [error, setError] = useState<string | null>(null);");
  lines.push("  const [loading, setLoading] = useState(false);");
  lines.push("");
  lines.push("  const run = useCallback(async (signal?: AbortSignal) => {");
  lines.push("    setLoading(true);");
  lines.push("    setError(null);");
  lines.push("    try {");
  if (needsInjectedAuth) lines.push("      const authHeaders = await getAuthHeaders();");
  lines.push(`      const response = await fetch(${JSON.stringify(url)}, {`);
  lines.push(`        method: ${JSON.stringify(endpoint.method)},`);
  lines.push("        headers: {");
  if (body) lines.push('          "Content-Type": "application/json",');
  for (const entry of reactEntries) {
    lines.push(`          ${JSON.stringify(entry.name)}: ${entry.js},`);
  }
  if (needsInjectedAuth) lines.push("          ...authHeaders,");
  lines.push("        },");
  if (body) lines.push(`        body: JSON.stringify(${indentBlock(JSON.stringify(body, null, 2), 8)}),`);
  lines.push("        signal,");
  lines.push("      });");
  lines.push("      if (!response.ok) throw new Error(`Request failed: ${response.status}`);");
  lines.push("      const payload = await response.json();");
  lines.push("      setData(payload);");
  lines.push("      return payload;");
  lines.push("    } catch (err) {");
  lines.push('      if (err instanceof DOMException && err.name === "AbortError") return null;');
  lines.push('      setError(err instanceof Error ? err.message : "Request failed");');
  lines.push("      return null;");
  lines.push("    } finally {");
  lines.push("      setLoading(false);");
  lines.push("    }");
  lines.push(`  }, [${needsInjectedAuth ? "getAuthHeaders" : ""}]);`);
  lines.push("");
  lines.push("  return { data, error, loading, run };");
  lines.push("}");

  return lines.join("\n");
}

function buildReactNativeExample(context: CodeContext): string {
  const { endpoint, url, body, entries, authMode } = context;
  const target = fullUrl(url);
  const lines: string[] = [];

  if (authMode === "custom-key" || authMode === "admin-token") {
    lines.push("// Call this endpoint from your backend API, not directly from a mobile client.");
  }
  lines.push("export async function callEthiopiaMap(apiBaseUrl: string, apiKey: string) {");
  lines.push("  const controller = new AbortController();");
  lines.push("  const timeout = setTimeout(() => controller.abort(), 15000);");
  lines.push("");
  lines.push("  try {");
  lines.push(`    const response = await fetch(\`\${apiBaseUrl.replace(/\\/+$/, "")}${url.startsWith("/") ? url : new URL(target).pathname}\`, {`);
  lines.push(`      method: ${JSON.stringify(endpoint.method)},`);
  lines.push("      headers: {");
  if (body) lines.push('        "Content-Type": "application/json",');
  for (const entry of entries) {
    const val = entry.name.toLowerCase() === "x-api-key" ? "apiKey" : entry.js;
    lines.push(`        ${JSON.stringify(entry.name)}: ${val},`);
  }
  lines.push("      },");
  if (body) lines.push(`      body: JSON.stringify(${indentBlock(JSON.stringify(body, null, 2), 6)}),`);
  lines.push("      signal: controller.signal,");
  lines.push("    });");
  lines.push("    if (!response.ok) throw new Error(`HTTP ${response.status}`);");
  lines.push("    return await response.json();");
  lines.push("  } finally {");
  lines.push("    clearTimeout(timeout);");
  lines.push("  }");
  lines.push("}");

  return lines.join("\n");
}

function buildFlutterExample(context: CodeContext): string {
  const { endpoint, url, body, entries, authMode } = context;
  const target = fullUrl(url);
  const methodLower = endpoint.method.toLowerCase();
  const lines: string[] = [];

  if (authMode === "custom-key" || authMode === "admin-token") {
    lines.push("// Proxy service/admin requests through your backend rather than embedding secrets in Flutter.");
  }
  lines.push("import 'dart:convert';");
  lines.push("import 'package:http/http.dart' as http;");
  lines.push("");
  lines.push("Future<Map<String, dynamic>> fetchMapEndpoint() async {");
  lines.push(`  final uri = Uri.parse('${target}');`);
  lines.push("  final headers = <String, String>{");
  if (body) lines.push("    'Content-Type': 'application/json',");
  for (const entry of entries) {
    lines.push(`    '${entry.name}': ${entry.dart},`);
  }
  lines.push("  };");
  lines.push("");

  if (body) {
    lines.push(`  final payload = jsonEncode(${indentBlock(JSON.stringify(body, null, 2), 2)});`);
    lines.push(`  final response = await http.${methodLower}(uri, headers: headers, body: payload);`);
  } else {
    lines.push(`  final response = await http.${methodLower}(uri, headers: headers);`);
  }

  lines.push("");
  lines.push("  if (response.statusCode < 200 || response.statusCode >= 300) {");
  lines.push("    throw Exception('Request failed (${response.statusCode}): ${response.body}');");
  lines.push("  }");
  lines.push("  return jsonDecode(response.body) as Map<String, dynamic>;");
  lines.push("}");

  return lines.join("\n");
}

function pythonLiteral(value: unknown): string {
  if (value === null || value === undefined) return "None";
  if (typeof value === "boolean") return value ? "True" : "False";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "None";
  if (typeof value === "string") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(pythonLiteral).join(", ")}]`;
  if (typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>)
      .map(([key, item]) => `${JSON.stringify(key)}: ${pythonLiteral(item)}`)
      .join(", ")}}`;
  }
  return "None";
}

function buildPythonExample(context: CodeContext): string {
  const { endpoint, url, body, entries, authMode } = context;
  const target = fullUrl(url);
  const lines: string[] = [];

  if (authMode === "custom-key" || authMode === "admin-token") {
    lines.push("# Server-side only. Keep service/admin keys out of browser code.");
  }
  lines.push("import os");
  lines.push("import requests");
  lines.push("");
  lines.push(`url = ${JSON.stringify(target)}`);
  lines.push("headers = {");
  if (body) lines.push('    "Content-Type": "application/json",');
  for (const entry of entries) {
    lines.push(`    ${JSON.stringify(entry.name)}: ${entry.python},`);
  }
  lines.push("}");
  if (body) {
    lines.push(`payload = ${pythonLiteral(body)}`);
    lines.push(`response = requests.request(${JSON.stringify(endpoint.method)}, url, headers=headers, json=payload, timeout=15)`);
  } else {
    lines.push(`response = requests.request(${JSON.stringify(endpoint.method)}, url, headers=headers, timeout=15)`);
  }
  lines.push("response.raise_for_status()");
  lines.push("print(response.json())");

  return lines.join("\n");
}

function buildGoExample(context: CodeContext): string {
  const { endpoint, url, body, entries, authMode } = context;
  const target = fullUrl(url);
  const lines: string[] = [];

  if (authMode === "custom-key" || authMode === "admin-token") {
    lines.push("// Server-side Go client. Store credentials in environment variables.");
  }
  lines.push("package main");
  lines.push("");
  lines.push("import (");
  if (body) lines.push('\t"bytes"');
  lines.push('\t"context"');
  lines.push('\t"fmt"');
  lines.push('\t"io"');
  lines.push('\t"net/http"');
  lines.push('\t"os"');
  lines.push('\t"time"');
  lines.push(")");
  lines.push("");
  lines.push("func main() {");
  lines.push("\tctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)");
  lines.push("\tdefer cancel()");
  lines.push("");

  if (body) {
    lines.push(`\tpayload := []byte(${JSON.stringify(JSON.stringify(body))})`);
    lines.push(`\treq, err := http.NewRequestWithContext(ctx, ${JSON.stringify(endpoint.method)}, ${JSON.stringify(target)}, bytes.NewReader(payload))`);
  } else {
    lines.push(`\treq, err := http.NewRequestWithContext(ctx, ${JSON.stringify(endpoint.method)}, ${JSON.stringify(target)}, nil)`);
  }
  lines.push("\tif err != nil {");
  lines.push("\t\tpanic(err)");
  lines.push("\t}");
  if (body) lines.push('\treq.Header.Set("Content-Type", "application/json")');
  for (const entry of entries) {
    lines.push(`\treq.Header.Set(${JSON.stringify(entry.name)}, ${entry.go})`);
  }
  lines.push("");
  lines.push("\tresp, err := http.DefaultClient.Do(req)");
  lines.push("\tif err != nil {");
  lines.push("\t\tpanic(err)");
  lines.push("\t}");
  lines.push("\tdefer resp.Body.Close()");
  lines.push("");
  lines.push("\tbody, _ := io.ReadAll(resp.Body)");
  lines.push('\tfmt.Printf("Status %d:\\n%s\\n", resp.StatusCode, string(body))');
  lines.push("}");

  return lines.join("\n");
}

interface ComponentCodeGeneratorProps {
  endpoint: EndpointDoc;
  endpoints: EndpointDoc[];
  onEndpointChange: (endpointId: string) => void;
  pattern: ComponentPattern;
}

export function ComponentCodeGenerator({
  endpoint,
  endpoints,
  onEndpointChange,
  pattern,
}: ComponentCodeGeneratorProps) {
  const [language, setLanguage] = useState<OutputLanguage>("node");
  const [authMode, setAuthMode] = useState<AuthMode>(() => defaultAuthMode(endpoint));
  const [values, setValues] = useState<Record<string, string>>(() => endpointValues(endpoint));

  useEffect(() => {
    setAuthMode(defaultAuthMode(endpoint));
    setValues(endpointValues(endpoint));
  }, [endpoint]);

  const guidance = useMemo(() => accessGuidance(endpoint), [endpoint]);
  const errors = useMemo(() => validateValues(endpoint, values), [endpoint, values]);
  const url = useMemo(() => buildEndpointUrl(endpoint, values), [endpoint, values]);
  const body = useMemo(() => buildEndpointBody(endpoint, values), [endpoint, values]);
  const requestHeaders = useMemo(
    () =>
      buildRequestHeaders(endpoint, values, authMode, {
        key: authMode === "custom-key" ? "<your-service-key>" : undefined,
        token: authMode === "admin-token" ? "<admin-token>" : undefined,
      }),
    [endpoint, values, authMode],
  );
  const entries = useMemo(() => headerEntries(requestHeaders, authMode), [requestHeaders, authMode]);

  const code = useMemo(() => {
    if (errors.length > 0) return "";
    const context: CodeContext = { endpoint, url, body, headers: requestHeaders, entries, authMode };
    switch (language) {
      case "curl":
        return buildLiveCurl({ endpoint, url, body, headers: requestHeaders, mode: authMode });
      case "node":
        return buildNodeExample(context);
      case "nextjs":
        return buildNextjsExample(context);
      case "react":
        return buildReactHook(context);
      case "react-native":
        return buildReactNativeExample(context);
      case "flutter":
        return buildFlutterExample(context);
      case "python":
        return buildPythonExample(context);
      case "go":
        return buildGoExample(context);
    }
  }, [authMode, body, endpoint, entries, errors.length, language, requestHeaders, url]);

  const presets = PLAYGROUND_PRESETS[endpoint.id] ?? [];
  const modes = availableAuthModes(endpoint);

  return (
    <section className="dev-card dev-stack" id="code-generator">
      <div className="dev-inline" style={{ justifyContent: "space-between" }}>
        <div>
          <span className="dev-eyebrow">Multi-Language Code Generator</span>
          <h3 className="dev-section-title" style={{ marginTop: "0.2rem" }}>
            Generate Integration Code ({pattern.title})
          </h3>
        </div>
        <span className="dev-tag">{endpoint.method} {endpoint.path}</span>
      </div>

      <div className="dev-grid dev-grid-2" style={{ gap: "1.25rem", alignItems: "start" }}>
        <div className="dev-stack">
          <div className="dev-grid dev-grid-2" style={{ gap: "0.75rem" }}>
            <label className="dev-filter-field">
              <span className="dev-label">Endpoint</span>
              <select
                className="dev-select"
                value={endpoint.id}
                onChange={(event) => onEndpointChange(event.target.value)}
              >
                {endpoints.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.method} {item.path} — {item.title}
                  </option>
                ))}
              </select>
            </label>

            <label className="dev-filter-field">
              <span className="dev-label">Authentication</span>
              <select
                className="dev-select"
                value={authMode}
                onChange={(event) => setAuthMode(event.target.value as AuthMode)}
              >
                {AUTH_OPTIONS.filter((option) => modes.includes(option.id)).map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className={`dev-note ${endpoint.access === "service" || endpoint.access === "admin" ? "dev-note-warn" : ""}`}>
            <strong>{guidance.title}.</strong> {guidance.detail}
          </div>

          {presets.length ? (
            <div className="dev-inline">
              <span className="dev-label" style={{ marginBottom: 0 }}>Presets:</span>
              {presets.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  className="dev-chip"
                  onClick={() => setValues({ ...endpointValues(endpoint), ...preset.values })}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          ) : null}

          {endpoint.fields.length ? (
            <div className="dev-generator-fields">
              {endpoint.fields.map((field) => (
                <label key={field.name} className="dev-preview-field">
                  <span className="dev-label">
                    {field.label}
                    {isFieldRequired(endpoint, field) ? <span className="dev-required">*</span> : null}
                  </span>
                  {field.type === "select" && field.options ? (
                    <select
                      className="dev-select"
                      value={values[field.name] ?? field.defaultValue}
                      onChange={(event) => setValues({ ...values, [field.name]: event.target.value })}
                    >
                      {field.options.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      className="dev-input"
                      value={values[field.name] ?? field.defaultValue}
                      placeholder={field.placeholder}
                      onChange={(event) => setValues({ ...values, [field.name]: event.target.value })}
                    />
                  )}
                </label>
              ))}
            </div>
          ) : (
            <div className="dev-muted">No input fields required for this endpoint.</div>
          )}
        </div>

        <div className="dev-stack">
          <div className="dev-tabs" role="tablist" aria-label="Target programming language" style={{ marginBottom: 0 }}>
            {LANGUAGES.map((item) => (
              <button
                key={item.id}
                type="button"
                className="dev-tab"
                data-active={language === item.id}
                role="tab"
                aria-selected={language === item.id}
                onClick={() => setLanguage(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>

          {errors.length ? (
            <div className="dev-error">
              <strong>Fix before copying:</strong>
              <ul className="dev-list">
                {errors.map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
            </div>
          ) : (
            <CodeBlock
              code={code}
              label={`${LANGUAGES.find((l) => l.id === language)?.label ?? language} · ${endpoint.method} ${endpoint.path}`}
            />
          )}

          <div className="dev-card-quiet">
            <span className="dev-label">Resolved Endpoint URL</span>
            <code className="dev-code-inline">{url}</code>
          </div>
        </div>
      </div>
    </section>
  );
}
