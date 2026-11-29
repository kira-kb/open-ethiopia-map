"use client";

import React, { useState } from "react";

interface CodeBlockProps {
  code: string;
  label?: string;
  compact?: boolean;
}

export function CodeBlock({ code, label, compact = false }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div>
      <div className="dev-code-head">
        <span className="dev-code-label">{label || "Code"}</span>
        <button type="button" className="dev-copy" onClick={copy} aria-label="Copy code">
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="dev-code" style={compact ? { fontSize: "0.74rem" } : undefined}>
        <code>{code}</code>
      </pre>
    </div>
  );
}
