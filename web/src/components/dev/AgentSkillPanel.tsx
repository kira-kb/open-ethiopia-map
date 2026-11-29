"use client";

import React, { useState } from "react";
import { CodeBlock } from "@/components/dev/CodeBlock";
import { AGENT_SKILL_MARKDOWN } from "@/lib/generated-agent-skill";

export function AgentSkillPanel() {
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(false);

  async function copySkill() {
    try {
      await navigator.clipboard.writeText(AGENT_SKILL_MARKDOWN);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="dev-section" id="agent-skill">
      <div className="dev-section-head">
        <div>
          <span className="dev-eyebrow">Integration instructions</span>
          <h2 className="dev-section-title">Copyable agent skill</h2>
        </div>
        <p className="dev-section-note">
          Generated from <code>docs/skill.md</code>, so the docs, playground, and download stay identical.
        </p>
      </div>

      <div className="dev-card dev-stack">
        <p className="dev-muted">
          Paste this into an AI coding agent before asking it to integrate a client. It uses placeholders for keys and
          describes only wired endpoints and real response shapes.
        </p>
        <div className="dev-inline">
          <button type="button" className="dev-button dev-button-secondary" onClick={() => void copySkill()}>
            {copied ? "Copied" : "Copy full skill"}
          </button>
          <a className="dev-button dev-button-quiet" href="/agent-skill.md" download="agent-skill.md">
            Download skill.md
          </a>
          <button type="button" className="dev-button dev-button-quiet" onClick={() => setExpanded((current) => !current)}>
            {expanded ? "Hide preview" : "Preview full text"}
          </button>
        </div>
        {expanded ? (
          <div style={{ maxHeight: 420, overflow: "auto" }}>
            <CodeBlock code={AGENT_SKILL_MARKDOWN} label="docs/skill.md" compact />
          </div>
        ) : (
          <div className="dev-note">
            Use copy or download for the complete canonical text. The preview is intentionally collapsed to keep this page
            readable.
          </div>
        )}
      </div>
    </section>
  );
}
