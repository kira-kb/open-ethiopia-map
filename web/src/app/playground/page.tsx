import type { Metadata } from "next";
import React, { Suspense } from "react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { PAGE_SEO, pageMetadata } from "@/lib/seo";
import { PlaygroundClient } from "./playground-client";

export const metadata: Metadata = pageMetadata(PAGE_SEO.playground);

function PlaygroundFallback() {
  return (
    <div className="dev-page" style={{ display: "flex", flexDirection: "column" }}>
      <Navbar />
      <main className="dev-main" style={{ flex: 1 }}>
        <div className="dev-heading">
          <span className="dev-eyebrow">Live requests</span>
          <h1 className="dev-title">Playground</h1>
          <p className="dev-lede">Loading the endpoint catalog…</p>
        </div>
        <div className="dev-empty dev-card">Preparing the playground.</div>
      </main>
      <Footer />
    </div>
  );
}

export default function PlaygroundPage() {
  return (
    <Suspense fallback={<PlaygroundFallback />}>
      <PlaygroundClient />
    </Suspense>
  );
}
