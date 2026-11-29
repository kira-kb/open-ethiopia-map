import React from "react";
import Link from "next/link";
import { API_BASE_URL } from "@/lib/api-config";

const REPOSITORY_URL = "https://github.com/kira-kb/open-ethiopia-map";

export function Footer() {
  return (
    <footer style={{ borderTop: "1px solid var(--border)", marginTop: "4rem" }}>
      <div className="dev-main" style={{ paddingTop: "2rem", paddingBottom: "2rem" }}>
        <div className="dev-grid dev-grid-2">
          <div className="dev-stack">
            <Link
              href="/"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.5rem",
                textDecoration: "none",
                color: "var(--foreground)",
                fontWeight: 600,
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--ring)" strokeWidth="2.2">
                <path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0" />
                <circle cx="12" cy="10" r="3" />
              </svg>
              Open Ethiopia Map
            </Link>
            <p className="dev-muted" style={{ maxWidth: "420px" }}>
              A developer-facing map and routing service. Examples use Addis Ababa, the validated named area for this
              site.
            </p>
          </div>

          <div className="dev-grid dev-grid-2">
            <div>
              <span className="dev-label">Developer surface</span>
              <div className="dev-stack" style={{ gap: "0.4rem" }}>
                <Link href="/docs" className="dev-muted">
                  Docs &amp; API
                </Link>
                <Link href="/components" className="dev-muted">
                  Components
                </Link>
                <Link href="/playground" className="dev-muted">
                  Playground
                </Link>
                <Link href="/portal" className="dev-muted">
                  Developer portal
                </Link>
              </div>
            </div>
            <div>
              <span className="dev-label">Reference</span>
              <div className="dev-stack" style={{ gap: "0.4rem" }}>
                <Link href="/docs#api-reference" className="dev-muted">
                  Endpoint catalog
                </Link>
                <a href={`${API_BASE_URL}/health/ready`} className="dev-muted" rel="noreferrer">
                  Health readiness
                </a>
                <a href={REPOSITORY_URL} className="dev-muted" target="_blank" rel="noreferrer">
                  Source repository
                </a>
              </div>
            </div>
          </div>
        </div>

        <div
          style={{
            borderTop: "1px solid var(--border)",
            marginTop: "2rem",
            paddingTop: "1.25rem",
            display: "flex",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "0.75rem",
          }}
        >
          <span className="dev-muted">
            © {new Date().getFullYear()} Open Ethiopia Map. Released under the MIT License.
          </span>
          <span className="dev-muted">Keys are managed in the portal. No service keys are embedded in browser builds.</span>
        </div>
      </div>
    </footer>
  );
}
