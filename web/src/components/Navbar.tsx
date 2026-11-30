"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { getEffectiveApiUrl } from "@/lib/api-config";

export function Navbar() {
  const [apiStatus, setApiStatus] = useState<"checking" | "online" | "offline">("checking");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    async function checkHealth() {
      try {
        // The badge reports API liveness, not dependency readiness. Optional
        // dependencies such as Redis and route providers are reported by
        // /health/ready without taking the API offline.
        const res = await fetch(`${getEffectiveApiUrl()}/health/live`, {
          method: "GET",
          cache: "no-store",
        });
        if (res.ok) setApiStatus("online");
        else setApiStatus("offline");
      } catch {
        setApiStatus("offline");
      }
    }
    checkHealth();
  }, []);

  return (
    <header
      style={{
        position: "sticky",
        top: 0,
        zIndex: 50,
        height: "3.5rem",
        width: "100%",
        backgroundColor: "rgba(9, 9, 11, 0.85)",
        backdropFilter: "blur(12px)",
        WebkitBackdropFilter: "blur(12px)",
        borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
      }}
    >
      <div
        className="container-mapcn"
        style={{
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        {/* Left: Brand & Links */}
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <Link
            href="/"
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
              textDecoration: "none",
              color: "#ffffff",
              fontWeight: 600,
              fontSize: "0.95rem",
              letterSpacing: "-0.015em",
            }}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#38bdf8"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0" />
              <circle cx="12" cy="10" r="3" />
            </svg>
            <span>Open Ethiopia Map</span>
          </Link>

          {/* Vertical Separator */}
          <div
            style={{
              width: "1px",
              height: "1rem",
              backgroundColor: "rgba(255, 255, 255, 0.15)",
              margin: "0 0.65rem",
            }}
            className="hidden-mobile"
          />

          {/* Nav links */}
          <nav
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.25rem",
            }}
            className="hidden-mobile"
          >
            <Link
              href="/docs"
              className="btn-mapcn btn-mapcn-ghost"
              style={{ height: "2rem", padding: "0 0.75rem", fontSize: "0.825rem" }}
            >
              Docs &amp; API
            </Link>
            <Link
              href="/components"
              className="btn-mapcn btn-mapcn-ghost"
              style={{ height: "2rem", padding: "0 0.75rem", fontSize: "0.825rem" }}
            >
              Components
            </Link>
            <Link
              href="/playground"
              className="btn-mapcn btn-mapcn-ghost"
              style={{ height: "2rem", padding: "0 0.75rem", fontSize: "0.825rem" }}
            >
              Playground
            </Link>
            <Link
              href="/portal"
              className="btn-mapcn btn-mapcn-ghost"
              style={{ height: "2rem", padding: "0 0.75rem", fontSize: "0.825rem", color: "#10b981", fontWeight: 600 }}
            >
              Portal
            </Link>
          </nav>
        </div>

        {/* Right: Actions */}
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          {/* Service Status Badge */}
          <div
            className="badge-pill"
            title="API liveness. Optional dependency status is reported by /health/ready."
            style={{
              borderColor: apiStatus === "online" ? "rgba(16, 185, 129, 0.3)" : "rgba(239, 68, 68, 0.3)",
              color: apiStatus === "checking"
                ? "var(--muted-foreground)"
                : apiStatus === "online"
                  ? "#34d399"
                  : "#f87171",
            }}
          >
            <span
              style={{
                width: "6px",
                height: "6px",
                borderRadius: "50%",
                background:
                  apiStatus === "checking" ? "#71717a" : apiStatus === "online" ? "#10b981" : "#ef4444",
                display: "inline-block",
              }}
            />
            <span>
              {apiStatus === "checking" ? "Checking API" : apiStatus === "online" ? "API online" : "API offline"}
            </span>
          </div>

          {/* Mobile Menu Toggle */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="btn-mapcn btn-mapcn-ghost visible-mobile"
            style={{ height: "2rem", width: "2rem", padding: 0 }}
            aria-label="Toggle navigation"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              {mobileMenuOpen ? (
                <>
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </>
              ) : (
                <>
                  <line x1="4" y1="6" x2="20" y2="6" />
                  <line x1="4" y1="12" x2="20" y2="12" />
                  <line x1="4" y1="18" x2="20" y2="18" />
                </>
              )}
            </svg>
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          style={{
            position: "absolute",
            top: "3.5rem",
            left: 0,
            right: 0,
            background: "#09090b",
            borderBottom: "1px solid var(--border)",
            padding: "1rem 1.5rem",
            display: "flex",
            flexDirection: "column",
            gap: "0.5rem",
          }}
        >
          <Link
            href="/docs"
            onClick={() => setMobileMenuOpen(false)}
            className="btn-mapcn btn-mapcn-ghost"
            style={{ justifyContent: "flex-start", width: "100%" }}
          >
            Docs &amp; API
          </Link>
          <Link
            href="/components"
            onClick={() => setMobileMenuOpen(false)}
            className="btn-mapcn btn-mapcn-ghost"
            style={{ justifyContent: "flex-start", width: "100%" }}
          >
            Components
          </Link>
          <Link
            href="/playground"
            onClick={() => setMobileMenuOpen(false)}
            className="btn-mapcn btn-mapcn-ghost"
            style={{ justifyContent: "flex-start", width: "100%", color: "#38bdf8", fontWeight: 600 }}
          >
            Playground
          </Link>
          <Link
            href="/portal"
            onClick={() => setMobileMenuOpen(false)}
            className="btn-mapcn btn-mapcn-ghost"
            style={{ justifyContent: "flex-start", width: "100%", color: "#10b981", fontWeight: 600 }}
          >
            Developer Portal
          </Link>
        </div>
      )}

      <style jsx>{`
        @media (max-width: 768px) {
          .hidden-mobile {
            display: none !important;
          }
        }
        @media (min-width: 769px) {
          .visible-mobile {
            display: none !important;
          }
        }
      `}</style>
    </header>
  );
}
