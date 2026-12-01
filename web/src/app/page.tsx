import type { Metadata } from "next";
import React from "react";
import Link from "next/link";
import { Navbar } from "@/components/Navbar";
import { Hero } from "@/components/Hero";
import { FeatureGrid } from "@/components/FeatureGrid";
import { LivePlaceExplorer } from "@/components/LivePlaceExplorer";
import { CodeWorkbench } from "@/components/CodeWorkbench";
import { AgentSkillPanel } from "@/components/dev/AgentSkillPanel";
import { Footer } from "@/components/Footer";
import { ENDPOINTS } from "@/lib/developer-content";
import { PAGE_SEO, pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata(PAGE_SEO.home);

const START_PATHS = [
  {
    eyebrow: "Understand the contract",
    title: "Docs & API reference",
    description: `One authoritative guide with all ${ENDPOINTS.length} documented endpoints, authentication, routing profiles, limits, error formats, and integration examples.`,
    href: "/docs",
    action: "Open the guide",
  },
  {
    eyebrow: "Build a UI",
    title: "Integration catalog",
    description:
      "Component patterns for search, maps, routing, sessions, saved places, dispatch, telemetry, and operations — with a generator for documented requests.",
    href: "/components",
    action: "Browse components",
  },
  {
    eyebrow: "Verify a request",
    title: "Playground",
    description:
      "Run guided requests against the live service and inspect the exact response body, headers, status, duration, and map evidence.",
    href: "/playground",
    action: "Send a request",
  },
  {
    eyebrow: "Control access",
    title: "Developer portal",
    description:
      "Issue origin-restricted public keys, inspect service/admin key metadata, and manage tenant access without embedding secrets in the browser.",
    href: "/portal",
    action: "Open portal",
  },
];

const PRINCIPLES = [
  {
    label: "One registry",
    text: "Docs, playground, and generated examples read the same endpoint catalog. There is no second hand-maintained endpoint list.",
  },
  {
    label: "Explicit access",
    text: "Public, service, admin, and keyless surfaces are labelled. A browser key never receives service/admin permissions.",
  },
  {
    label: "Evidence over claims",
    text: "Matrix cells, dispatch candidates, and hierarchy records expose state and source fields instead of implying certainty.",
  },
  {
    label: "Honest scope",
    text: "Addis Ababa is the validated named area used in examples. The portal does not claim nationwide coverage from local samples.",
  },
];

export default function Home() {
  return (
    <div className="dev-page" style={{ display: "flex", flexDirection: "column" }}>
      <Navbar />
      <main className="dev-main" style={{ flex: 1 }}>
        <Hero />

        <section className="dev-section" id="start-here">
          <div className="dev-section-head">
            <div>
              <span className="dev-eyebrow">Start here</span>
              <h2 className="dev-section-title">One service, four clear paths</h2>
            </div>
            <p className="dev-section-note">
              Docs is the single destination for the full API contract. The other surfaces help you build, verify, and
              control access against that same contract.
            </p>
          </div>

          <div className="dev-path-grid">
            {START_PATHS.map((path) => (
              <article key={path.href} className="dev-path-card">
                <span className="dev-eyebrow">{path.eyebrow}</span>
                <h3>{path.title}</h3>
                <p className="dev-muted">{path.description}</p>
                <Link href={path.href} className="dev-path-link">
                  {path.action} <span aria-hidden="true">→</span>
                </Link>
              </article>
            ))}
          </div>
        </section>

        <FeatureGrid />
        <LivePlaceExplorer />
        <CodeWorkbench />
        <AgentSkillPanel />

        <section className="dev-section" id="trust">
          <div className="dev-section-head">
            <div>
              <span className="dev-eyebrow">Architecture notes</span>
              <h2 className="dev-section-title">Built to stay truthful</h2>
            </div>
            <p className="dev-section-note">
              These rules are enforced in the registry and UI so examples cannot drift into invented capabilities.
            </p>
          </div>
          <div className="dev-principle-grid">
            {PRINCIPLES.map((principle) => (
              <div key={principle.label} className="dev-card dev-stack">
                <span className="dev-label">{principle.label}</span>
                <p className="dev-muted">{principle.text}</p>
              </div>
            ))}
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
