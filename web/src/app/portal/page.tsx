"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { CodeBlock } from "@/components/dev/CodeBlock";
import { getEffectiveApiUrl } from "@/lib/api-config";
import { PUBLIC_KEY_PERMISSIONS, SERVICE_KEY_PERMISSIONS } from "@/lib/developer-content";

const TOKEN_STORAGE_KEY = "ethiopia_map_admin_token";

type PortalRole = "service" | "public";
type KeyRole = PortalRole | "admin";
type RoleFilter = "all" | KeyRole;

interface ApiKeyItem {
  id: string;
  tenantId?: string;
  name: string;
  keyPrefix?: string;
  role: KeyRole;
  permissions?: string[];
  rateLimit: number;
  allowedOrigins?: string[];
  isActive: boolean;
  createdAt: string;
  lastUsedAt?: string | null;
  expiresAt?: string | null;
}

const DEFAULT_PERMISSIONS: Record<PortalRole, string[]> = {
  public: ["search:read", "tiles:read", "route:write", "matrix:read"],
  service: ["search:read", "tiles:read", "route:write", "matrix:read", "dispatch:write", "session:read", "session:write"],
};

const PUBLIC_PERMISSION_SET: ReadonlySet<string> = new Set<string>(PUBLIC_KEY_PERMISSIONS);
const SERVICE_PERMISSION_SET: ReadonlySet<string> = new Set<string>(SERVICE_KEY_PERMISSIONS);

const PERMISSION_GROUPS = [
  {
    title: "Browser-Safe Scopes",
    note: "Allowed for Public and Service keys.",
    values: PUBLIC_KEY_PERMISSIONS,
  },
  {
    title: "Server-Only Scopes",
    note: "Available only for Service keys.",
    values: SERVICE_KEY_PERMISSIONS.filter((permission) => !PUBLIC_PERMISSION_SET.has(permission)),
  },
] as const;

function permissionsForRole(role: PortalRole): string[] {
  return Array.from(role === "public" ? PUBLIC_PERMISSION_SET : SERVICE_PERMISSION_SET);
}

function editablePermissionSet(role: KeyRole): ReadonlySet<string> {
  if (role === "public") return PUBLIC_PERMISSION_SET;
  if (role === "service") return SERVICE_PERMISSION_SET;
  return new Set([...SERVICE_PERMISSION_SET, "admin:keys"]);
}

function keyDetailsText(item: ApiKeyItem): string {
  return JSON.stringify({
    id: item.id,
    name: item.name,
    tenantId: item.tenantId ?? "default",
    keyPrefix: item.keyPrefix ?? null,
    role: item.role,
    permissions: item.permissions ?? [],
    rateLimit: item.rateLimit,
    allowedOrigins: item.allowedOrigins ?? ["*"],
    isActive: item.isActive,
    createdAt: item.createdAt,
    lastUsedAt: item.lastUsedAt ?? null,
    expiresAt: item.expiresAt ?? null,
  }, null, 2);
}

function formatDate(value?: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function parseList(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function messageFrom(payload: unknown, fallback: string): string {
  if (typeof payload !== "object" || payload === null) return fallback;
  const record = payload as Record<string, unknown>;
  if (typeof record.message === "string" && record.message.trim()) return record.message;
  if (typeof record.error === "string" && record.error.trim()) return record.error;
  if (typeof record.error === "object" && record.error !== null) {
    const nested = record.error as Record<string, unknown>;
    if (typeof nested.message === "string" && nested.message.trim()) return nested.message;
  }
  return fallback;
}

export default function PortalPage() {
  const [apiBase, setApiBase] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [keys, setKeys] = useState<ApiKeyItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [editingKey, setEditingKey] = useState<ApiKeyItem | null>(null);
  const [editName, setEditName] = useState("");
  const [editRate, setEditRate] = useState(600);
  const [editOrigins, setEditOrigins] = useState("*");
  const [editPermissions, setEditPermissions] = useState<string[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [newKeyName, setNewKeyName] = useState("");
  const [newKeyRole, setNewKeyRole] = useState<PortalRole>("public");
  const [newKeyTenant, setNewKeyTenant] = useState("default");
  const [newKeyPermissions, setNewKeyPermissions] = useState<string[]>(DEFAULT_PERMISSIONS.public);
  const [newKeyRate, setNewKeyRate] = useState(600);
  const [newKeyOrigins, setNewKeyOrigins] = useState("*");
  const [oneTimeSecret, setOneTimeSecret] = useState<string | null>(null);

  const base = apiBase.replace(/\/+$/, "");

  useEffect(() => {
    setApiBase(getEffectiveApiUrl());

    const savedToken = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!savedToken) return;
    const tokenValue = savedToken;

    setToken(tokenValue);
    const effectiveBase = getEffectiveApiUrl().replace(/\/+$/, "");

    async function restoreSession() {
      try {
        const response = await fetch(`${effectiveBase}/api/v1/admin/auth/me`, {
          headers: { Authorization: `Bearer ${tokenValue}` },
        });
        if (!response.ok) {
          localStorage.removeItem(TOKEN_STORAGE_KEY);
          setToken(null);
          return;
        }
        await fetchKeys(tokenValue, effectiveBase);
      } catch {
        localStorage.removeItem(TOKEN_STORAGE_KEY);
        setToken(null);
      }
    }

    void restoreSession();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const stats = useMemo(
    () => ({
      total: keys.length,
      active: keys.filter((item) => item.isActive).length,
      public: keys.filter((item) => item.role === "public").length,
      service: keys.filter((item) => item.role === "service").length,
    }),
    [keys],
  );

  const filteredKeys = useMemo(() => {
    const needle = searchQuery.trim().toLowerCase();
    return keys.filter((item) => {
      if (roleFilter !== "all" && item.role !== roleFilter) return false;
      if (!needle) return true;
      return `${item.name} ${item.keyPrefix ?? ""} ${item.tenantId ?? ""} ${(item.permissions ?? []).join(" ")}`
        .toLowerCase()
        .includes(needle);
    });
  }, [keys, roleFilter, searchQuery]);

  function notify(message: string) {
    setToast(message);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 4000);
  }

  function togglePermission(permission: string) {
    const allowed = permissionsForRole(newKeyRole);
    setNewKeyPermissions((current) => {
      const selected = new Set(current.filter((item) => allowed.includes(item)));
      if (selected.has(permission)) selected.delete(permission);
      else if (allowed.includes(permission)) selected.add(permission);
      return allowed.filter((item) => selected.has(item));
    });
  }

  function toggleEditPermission(permission: string) {
    if (!editingKey) return;
    const allowed = editablePermissionSet(editingKey.role);
    if (!allowed.has(permission)) return;

    setEditPermissions((current) => {
      const preserved = current.filter((item) => !allowed.has(item));
      const selected = new Set(current.filter((item) => allowed.has(item)));
      if (selected.has(permission)) selected.delete(permission);
      else selected.add(permission);
      return [...preserved, ...Array.from(allowed).filter((item) => selected.has(item))];
    });
  }

  function openEditor(item: ApiKeyItem) {
    setAuthError(null);
    setOneTimeSecret(null);
    setShowCreate(false);
    setEditingKey(item);
    setEditName(item.name);
    setEditRate(item.rateLimit);
    setEditOrigins((item.allowedOrigins ?? []).join(", ") || "*");
    setEditPermissions([...(item.permissions ?? [])]);
  }

  function signOut() {
    setToken(null);
    setKeys([]);
    setAuthError(null);
    setOneTimeSecret(null);
    setEditingKey(null);
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }

  async function fetchKeys(authToken: string, effectiveBase: string) {
    try {
      const response = await fetch(`${effectiveBase}/api/v1/admin/api-keys`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (response.status === 401) {
        signOut();
        return;
      }
      const data = await response.json();
      if (data.success && Array.isArray(data.keys)) setKeys(data.keys);
      else setAuthError(messageFrom(data, "Could not load API keys."));
    } catch {
      setAuthError("Could not reach the API server. Check the base URL and network access.");
    }
  }

  async function handleLogin(event: React.FormEvent) {
    event.preventDefault();
    setAuthError(null);
    setLoading(true);

    try {
      const response = await fetch(`${base}/api/v1/admin/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await response.json();

      if (!response.ok || !data.success || !data.token) {
        setAuthError(messageFrom(data, "Invalid email or password."));
        return;
      }

      localStorage.setItem(TOKEN_STORAGE_KEY, data.token);
      setToken(data.token);
      setPassword("");
      notify("Signed in to Developer Portal");
      await fetchKeys(data.token, base);
    } catch {
      setAuthError("Could not reach the API server. Check the base URL and network access.");
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateKey(event: React.FormEvent) {
    event.preventDefault();
    if (!token || !newKeyName.trim() || newKeyPermissions.length === 0) return;

    setLoading(true);
    setAuthError(null);

    try {
      const response = await fetch(`${base}/api/v1/admin/api-keys`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: newKeyName.trim(),
          tenantId: newKeyTenant.trim() || "default",
          role: newKeyRole,
          permissions: newKeyPermissions,
          rateLimit: Number(newKeyRate),
          allowedOrigins: parseList(newKeyOrigins).length ? parseList(newKeyOrigins) : ["*"],
        }),
      });
      const data = await response.json();

      if (!response.ok || !data.success) {
        setAuthError(messageFrom(data, "Could not create the key."));
        return;
      }

      setOneTimeSecret(typeof data.secret === "string" ? data.secret : null);
      setNewKeyName("");
      setShowCreate(false);
      notify(`Created key: ${data.key?.name || "API Key"}`);
      await fetchKeys(token, base);
    } catch {
      setAuthError("Could not reach the API server.");
    } finally {
      setLoading(false);
    }
  }

  async function handleToggleStatus(item: ApiKeyItem) {
    if (!token) return;

    try {
      const response = await fetch(`${base}/api/v1/admin/api-keys/${encodeURIComponent(item.id)}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ isActive: !item.isActive }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        setAuthError(messageFrom(data, "Could not update the key."));
        return;
      }
      notify(item.isActive ? "Key disabled" : "Key enabled");
      await fetchKeys(token, base);
    } catch {
      setAuthError("Could not reach the API server.");
    }
  }

  async function handleSaveEdit(event: React.FormEvent) {
    event.preventDefault();
    if (!token || !editingKey || !editName.trim() || editPermissions.length === 0) return;

    setLoading(true);
    setAuthError(null);

    try {
      const response = await fetch(`${base}/api/v1/admin/api-keys/${encodeURIComponent(editingKey.id)}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: editName.trim(),
          rateLimit: Number(editRate),
          allowedOrigins: parseList(editOrigins).length ? parseList(editOrigins) : ["*"],
          permissions: editPermissions,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        setAuthError(messageFrom(data, "Could not update the key."));
        return;
      }

      setEditingKey(null);
      notify(`Updated key: ${data.key?.name || editName.trim()}`);
      await fetchKeys(token, base);
    } catch {
      setAuthError("Could not reach the API server.");
    } finally {
      setLoading(false);
    }
  }

  async function handleRotateKey(item: ApiKeyItem) {
    if (!token) return;
    if (!window.confirm(`Rotate secret for "${item.name}"? The previous secret stops working immediately.`)) return;

    try {
      const response = await fetch(`${base}/api/v1/admin/api-keys/${encodeURIComponent(item.id)}/rotate`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        setAuthError(messageFrom(data, "Could not rotate the key."));
        return;
      }
      setOneTimeSecret(typeof data.secret === "string" ? data.secret : null);
      notify("Key secret rotated");
      await fetchKeys(token, base);
    } catch {
      setAuthError("Could not reach the API server.");
    }
  }

  async function handleRevokeKey(item: ApiKeyItem) {
    if (!token) return;
    if (!window.confirm(`Permanently revoke "${item.name}"? This cannot be undone.`)) return;

    try {
      const response = await fetch(`${base}/api/v1/admin/api-keys/${encodeURIComponent(item.id)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        setAuthError(messageFrom(data, "Could not revoke the key."));
        return;
      }
      notify("Key revoked");
      await fetchKeys(token, base);
    } catch {
      setAuthError("Could not reach the API server.");
    }
  }

  async function copyText(value: string, id: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(id);
      window.setTimeout(() => setCopied(null), 1400);
      return true;
    } catch {
      setCopied(null);
      return false;
    }
  }

  if (!token) {
    return (
      <div className="dev-page" style={{ display: "flex", flexDirection: "column" }}>
        <Navbar />
        <main className="dev-main" style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div className="dev-card dev-stack" style={{ width: "100%", maxWidth: 440, border: "1px solid var(--border)" }}>
            <div>
              <span className="dev-eyebrow">Admin Console</span>
              <h1 className="dev-title" style={{ fontSize: "1.75rem", marginTop: "0.25rem" }}>Developer Portal</h1>
              <p className="dev-muted" style={{ marginTop: "0.35rem" }}>
                Sign in with your admin credentials to create, rotate, and scope API keys.
              </p>
            </div>

            <form onSubmit={handleLogin} className="dev-stack">
              <div>
                <label className="dev-label" htmlFor="portal-email">Admin Email</label>
                <input
                  id="portal-email"
                  className="dev-input"
                  type="email"
                  autoComplete="username"
                  placeholder="admin@example.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
              </div>
              <div>
                <label className="dev-label" htmlFor="portal-password">Password</label>
                <input
                  id="portal-password"
                  className="dev-input"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
              </div>
              {authError ? <div className="dev-error">{authError}</div> : null}
              <button type="submit" className="dev-button" disabled={loading}>
                {loading ? "Signing in…" : "Sign in"}
              </button>
            </form>

            <div className="dev-divider" style={{ margin: "0.25rem 0" }} />
            <div className="dev-inline" style={{ justifyContent: "space-between" }}>
              <span className="dev-muted" style={{ fontSize: "0.75rem" }}>
                Server: <code>{base || "same origin"}</code>
              </span>
              <Link href="/docs#auth" className="dev-link">Auth Docs →</Link>
            </div>
          </div>
        </main>
        <Footer />
        {toast ? <div className="dev-note dev-toast" role="status">{toast}</div> : null}
      </div>
    );
  }

  return (
    <div className="dev-page" style={{ display: "flex", flexDirection: "column" }}>
      <Navbar />
      <main className="dev-main" style={{ flex: 1 }}>
        {/* Header */}
        <header className="dev-heading" style={{ marginBottom: "1.5rem" }}>
          <div className="dev-inline" style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
            <div>
              <span className="dev-eyebrow">Admin Console</span>
              <h1 className="dev-title">API Keys &amp; Access</h1>
            </div>
            <div className="dev-inline">
              <button
                type="button"
                className="dev-button"
                onClick={() => {
                  setShowCreate((prev) => !prev);
                  setEditingKey(null);
                  setOneTimeSecret(null);
                }}
              >
                {showCreate ? "Cancel" : "+ Create API Key"}
              </button>
              <button type="button" className="dev-button dev-button-secondary" onClick={signOut}>
                Sign out
              </button>
            </div>
          </div>
          <p className="dev-lede">
            Issue origin-restricted browser keys (<code>pk_live_…</code>) and server-side service keys (<code>sk_live_…</code>).
            Copy stored key details or edit name, scopes, origins, and limit at any time. Full secrets are shown once on creation or rotation.
          </p>
        </header>

        {/* Summary KPI Strip */}
        <div className="dev-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", marginBottom: "1.5rem" }}>
          <div className="dev-card">
            <div className="dev-summary-label">Total Keys</div>
            <div className="dev-summary-value" style={{ fontSize: "1.4rem" }}>{stats.total}</div>
          </div>
          <div className="dev-card">
            <div className="dev-summary-label">Active</div>
            <div className="dev-summary-value dev-status-ok" style={{ fontSize: "1.4rem" }}>{stats.active}</div>
          </div>
          <div className="dev-card">
            <div className="dev-summary-label">Public (Browser)</div>
            <div className="dev-summary-value" style={{ fontSize: "1.4rem" }}>{stats.public}</div>
          </div>
          <div className="dev-card">
            <div className="dev-summary-label">Service (Backend)</div>
            <div className="dev-summary-value" style={{ fontSize: "1.4rem" }}>{stats.service}</div>
          </div>
        </div>

        {authError ? <div className="dev-error" style={{ marginBottom: "1.25rem" }}>{authError}</div> : null}

        {/* One-Time Secret Banner */}
        {oneTimeSecret ? (
          <div className="dev-card dev-stack" style={{ marginBottom: "1.5rem", border: "1px solid rgba(16, 185, 129, 0.45)" }}>
            <div className="dev-inline" style={{ justifyContent: "space-between" }}>
              <div>
                <span className="dev-eyebrow" style={{ color: "#34d399" }}>Save This Secret Now</span>
                <p className="dev-muted" style={{ margin: "0.2rem 0 0" }}>
                  Copy this key now. For security, it will never be shown again.
                </p>
              </div>
              <div className="dev-inline">
                <button type="button" className="dev-button" onClick={() => void copyText(oneTimeSecret, "secret")}>
                  {copied === "secret" ? "Copied Secret" : "Copy Secret"}
                </button>
                <button type="button" className="dev-button dev-button-quiet" onClick={() => setOneTimeSecret(null)}>
                  Dismiss
                </button>
              </div>
            </div>
            <CodeBlock code={oneTimeSecret} label="One-Time API Key Secret" compact />
          </div>
        ) : null}

        {/* Create Key Form Drawer */}
        {showCreate ? (
          <section className="dev-card dev-stack" style={{ marginBottom: "1.5rem", border: "1px solid var(--border)" }}>
            <div className="dev-inline" style={{ justifyContent: "space-between" }}>
              <h2 className="dev-section-title">Create New API Key</h2>
              <button type="button" className="dev-copy" onClick={() => setShowCreate(false)}>Close</button>
            </div>

            <form onSubmit={handleCreateKey} className="dev-stack">
              <div className="dev-grid dev-grid-2" style={{ gap: "0.85rem" }}>
                <div>
                  <label className="dev-label" htmlFor="new-key-name">Key Name *</label>
                  <input
                    id="new-key-name"
                    className="dev-input"
                    value={newKeyName}
                    onChange={(event) => setNewKeyName(event.target.value)}
                    placeholder="e.g. Web Map Client or Dispatch Backend"
                    required
                  />
                </div>

                <div>
                  <label className="dev-label" htmlFor="new-key-role">Key Type</label>
                  <select
                    id="new-key-role"
                    className="dev-select"
                    value={newKeyRole}
                    onChange={(event) => {
                      const role = event.target.value as PortalRole;
                      setNewKeyRole(role);
                      setNewKeyPermissions([...DEFAULT_PERMISSIONS[role]]);
                    }}
                  >
                    <option value="public">Public (Browser-safe pk_live_)</option>
                    <option value="service">Service (Backend-only sk_live_)</option>
                  </select>
                </div>

                <div>
                  <label className="dev-label" htmlFor="new-key-tenant">Tenant ID</label>
                  <input
                    id="new-key-tenant"
                    className="dev-input"
                    value={newKeyTenant}
                    onChange={(event) => setNewKeyTenant(event.target.value)}
                    placeholder="default"
                  />
                </div>

                <div>
                  <label className="dev-label" htmlFor="new-key-rate">Rate Limit (req/min)</label>
                  <input
                    id="new-key-rate"
                    className="dev-input"
                    type="number"
                    min={1}
                    value={newKeyRate}
                    onChange={(event) => setNewKeyRate(Number(event.target.value))}
                  />
                </div>
              </div>

              <div>
                <label className="dev-label" htmlFor="new-key-origins">Allowed Origins (comma-separated)</label>
                <input
                  id="new-key-origins"
                  className="dev-input"
                  value={newKeyOrigins}
                  onChange={(event) => setNewKeyOrigins(event.target.value)}
                  placeholder="* or https://app.example.com, http://localhost:3000"
                />
              </div>

              <div className="dev-stack" style={{ gap: "0.5rem" }}>
                <span className="dev-label">Permissions</span>
                <div className="dev-permission-groups">
                  {PERMISSION_GROUPS.map((group) => (
                    <div key={group.title} className="dev-permission-group">
                      <span className="dev-label" style={{ marginBottom: 0 }}>{group.title}</span>
                      <span className="dev-muted" style={{ fontSize: "0.74rem" }}>{group.note}</span>
                      <div className="dev-permission-options">
                        {group.values.map((permission) => {
                          const disabled = newKeyRole === "public" && !PUBLIC_PERMISSION_SET.has(permission);
                          return (
                            <label key={permission} className="dev-permission-option" data-disabled={disabled}>
                              <input
                                type="checkbox"
                                checked={newKeyPermissions.includes(permission)}
                                disabled={disabled}
                                onChange={() => togglePermission(permission)}
                              />
                              <code>{permission}</code>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="dev-inline" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="dev-button dev-button-secondary" onClick={() => setShowCreate(false)}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className="dev-button"
                  disabled={loading || !newKeyName.trim() || newKeyPermissions.length === 0}
                >
                  {loading ? "Creating…" : "Create API Key"}
                </button>
              </div>
            </form>
          </section>
        ) : null}

        {/* Edit Key Form Drawer */}
        {editingKey ? (
          <section className="dev-card dev-stack" style={{ marginBottom: "1.5rem", border: "1px solid var(--border)" }}>
            <div className="dev-inline" style={{ justifyContent: "space-between" }}>
              <div>
                <span className="dev-eyebrow">Edit API Key</span>
                <h2 className="dev-section-title" style={{ marginTop: "0.25rem" }}>{editingKey.name}</h2>
              </div>
              <button type="button" className="dev-copy" onClick={() => setEditingKey(null)}>Close</button>
            </div>

            <div className="dev-note" style={{ fontSize: "0.78rem" }}>
              Key type and tenant are fixed after creation. The full secret is only available at creation or rotation;
              the stored prefix is <code>{editingKey.keyPrefix || "—"}</code>. Existing wildcard or admin scopes are preserved when hidden.
            </div>

            <form onSubmit={handleSaveEdit} className="dev-stack">
              <div className="dev-grid dev-grid-2" style={{ gap: "0.85rem" }}>
                <div>
                  <label className="dev-label" htmlFor="edit-key-name">Key Name *</label>
                  <input
                    id="edit-key-name"
                    className="dev-input"
                    value={editName}
                    onChange={(event) => setEditName(event.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="dev-label" htmlFor="edit-key-rate">Rate Limit (req/min)</label>
                  <input
                    id="edit-key-rate"
                    className="dev-input"
                    type="number"
                    min={1}
                    value={editRate}
                    onChange={(event) => setEditRate(Number(event.target.value))}
                  />
                </div>
                <div>
                  <label className="dev-label" htmlFor="edit-key-role">Key Type (fixed)</label>
                  <input id="edit-key-role" className="dev-input" value={editingKey.role} readOnly disabled />
                </div>
                <div>
                  <label className="dev-label" htmlFor="edit-key-tenant">Tenant ID (fixed)</label>
                  <input
                    id="edit-key-tenant"
                    className="dev-input"
                    value={editingKey.tenantId || "default"}
                    readOnly
                    disabled
                  />
                </div>
              </div>

              <div>
                <label className="dev-label" htmlFor="edit-key-origins">Allowed Origins (comma-separated)</label>
                <input
                  id="edit-key-origins"
                  className="dev-input"
                  value={editOrigins}
                  onChange={(event) => setEditOrigins(event.target.value)}
                  placeholder="* or https://app.example.com, http://localhost:3000"
                />
              </div>

              <div className="dev-stack" style={{ gap: "0.5rem" }}>
                <span className="dev-label">Scopes</span>
                <p className="dev-muted" style={{ margin: 0, fontSize: "0.74rem" }}>
                  Public keys can only use browser-safe scopes. Server-only scopes are available to service and admin keys.
                </p>
                <div className="dev-permission-groups">
                  {PERMISSION_GROUPS.map((group) => (
                    <div key={group.title} className="dev-permission-group">
                      <span className="dev-label" style={{ marginBottom: 0 }}>{group.title}</span>
                      <span className="dev-muted" style={{ fontSize: "0.74rem" }}>{group.note}</span>
                      <div className="dev-permission-options">
                        {group.values.map((permission) => {
                          const disabled = !editablePermissionSet(editingKey.role).has(permission);
                          return (
                            <label
                              key={permission}
                              className="dev-permission-option"
                              data-disabled={disabled}
                              htmlFor={`edit-permission-${permission}`}
                            >
                              <input
                                id={`edit-permission-${permission}`}
                                type="checkbox"
                                checked={editPermissions.includes(permission)}
                                disabled={disabled}
                                onChange={() => toggleEditPermission(permission)}
                              />
                              <code>{permission}</code>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="dev-inline" style={{ justifyContent: "flex-end" }}>
                <button
                  type="button"
                  className="dev-button dev-button-secondary"
                  onClick={() => setEditingKey(null)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="dev-button"
                  disabled={loading || !editName.trim() || editPermissions.length === 0}
                >
                  {loading ? "Saving…" : "Save Changes"}
                </button>
              </div>
            </form>
          </section>
        ) : null}

        {/* Filter Bar + Key Inventory */}
        <section className="dev-stack">
          <div className="dev-filter-bar" style={{ marginBottom: 0 }}>
            <label className="dev-filter-field">
              <span className="dev-label">Search keys</span>
              <input
                className="dev-input"
                type="search"
                placeholder="Search by name, prefix, tenant, or scope…"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
              />
            </label>
            <label className="dev-filter-field dev-filter-field-select">
              <span className="dev-label">Role</span>
              <select
                className="dev-select"
                value={roleFilter}
                onChange={(event) => setRoleFilter(event.target.value as RoleFilter)}
              >
                <option value="all">All roles</option>
                <option value="public">Public</option>
                <option value="service">Service</option>
                <option value="admin">Admin</option>
              </select>
            </label>
            <span className="dev-tag dev-filter-count">
              {filteredKeys.length} of {keys.length} keys
            </span>
          </div>

          <div className="dev-card" style={{ overflowX: "auto", padding: 0, border: "1px solid var(--border)" }}>
            {filteredKeys.length ? (
              <table className="dev-table">
                <thead>
                  <tr>
                    <th>Name &amp; Tenant</th>
                    <th>Key Prefix</th>
                    <th>Role</th>
                    <th>Scopes</th>
                    <th>Limit</th>
                    <th>Origins</th>
                    <th>Status</th>
                    <th>Created</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredKeys.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{item.name}</div>
                        <div className="dev-muted" style={{ fontSize: "0.72rem" }}>{item.tenantId || "default"}</div>
                      </td>
                      <td><code>{item.keyPrefix || "—"}</code></td>
                      <td>
                        <span className={`dev-access dev-access-${item.role === "public" ? "public" : item.role === "service" ? "service" : "admin"}`}>
                          {item.role}
                        </span>
                      </td>
                      <td className="dev-muted" style={{ maxWidth: 240 }}>
                        {(item.permissions ?? []).join(", ") || "—"}
                      </td>
                      <td>{item.rateLimit}/m</td>
                      <td className="dev-muted" style={{ maxWidth: 180 }}>
                        {(item.allowedOrigins ?? []).join(", ") || "*"}
                      </td>
                      <td>
                        <span className={item.isActive ? "dev-status-ok" : "dev-status-warn"}>
                          {item.isActive ? "Active" : "Disabled"}
                        </span>
                      </td>
                      <td className="dev-muted">{formatDate(item.createdAt)}</td>
                      <td>
                        <div className="dev-inline" style={{ flexWrap: "nowrap" }}>
                          <button
                            type="button"
                            className="dev-copy"
                            title="Copy stored key details; the full secret is not retained"
                            onClick={() => void copyText(keyDetailsText(item), `details-${item.id}`)}
                          >
                            {copied === `details-${item.id}` ? "Copied" : "Copy details"}
                          </button>
                          <button type="button" className="dev-copy" onClick={() => openEditor(item)}>
                            Edit
                          </button>
                          <button type="button" className="dev-copy" onClick={() => void handleToggleStatus(item)}>
                            {item.isActive ? "Disable" : "Enable"}
                          </button>
                          <button type="button" className="dev-copy" onClick={() => void handleRotateKey(item)}>
                            Rotate
                          </button>
                          <button type="button" className="dev-copy" onClick={() => void handleRevokeKey(item)}>
                            Revoke
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="dev-empty">
                {keys.length ? "No keys match your search." : "No API keys yet. Click \"+ Create API Key\" to issue one."}
              </div>
            )}
          </div>
        </section>
      </main>
      <Footer />
      {toast ? <div className="dev-note dev-toast" role="status">{toast}</div> : null}
    </div>
  );
}
