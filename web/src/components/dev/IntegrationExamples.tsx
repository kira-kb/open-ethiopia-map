"use client";

import React, { useState } from "react";
import Link from "next/link";
import { CodeBlock } from "@/components/dev/CodeBlock";
import { AGENT_SKILL_EXAMPLES } from "@/lib/generated-agent-skill";

export function IntegrationExamples() {
  const [selectedId, setSelectedId] = useState(AGENT_SKILL_EXAMPLES[0]?.id ?? "js-ts");
  const selected = AGENT_SKILL_EXAMPLES.find((example) => example.id === selectedId) ?? AGENT_SKILL_EXAMPLES[0];

  return (
    <section className="dev-section" id="integration-examples">
      <div className="dev-section-head">
        <div>
          <span className="dev-eyebrow">Copyable examples</span>
          <h2 className="dev-section-title">Integration example by language</h2>
        </div>
        <p className="dev-section-note">
          The selected snippet comes from <code>docs/skill.md</code> and uses the same API contract as this portal.
        </p>
      </div>

      <div className="dev-card dev-stack">
        <div className="dev-tabs" role="tablist" aria-label="Integration examples">
          {AGENT_SKILL_EXAMPLES.map((example) => (
            <button
              key={example.id}
              type="button"
              role="tab"
              aria-selected={example.id === selectedId}
              className="dev-tab"
              data-active={example.id === selectedId}
              onClick={() => setSelectedId(example.id)}
            >
              {example.label}
            </button>
          ))}
        </div>
        {selected ? (
          <CodeBlock code={selected.code} label={`${selected.label} · ${selected.language}`} compact />
        ) : null}
        <div className="dev-note">
          Use maps for place selection, routes, and nearest-driver evidence only. Keep service and admin keys on a server;
          browser examples use placeholders.
        </div>
        <div className="dev-inline">
          <Link href="/docs#agent-skill" className="dev-button dev-button-secondary">
            Open full skill
          </Link>
          <Link href="/playground" className="dev-button dev-button-quiet">
            Test a real response
          </Link>
        </div>
      </div>
    </section>
  );
}
