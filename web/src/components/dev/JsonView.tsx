import React from "react";

const TOKEN_PATTERN =
  /("(?:\\.|[^"\\])*"\s*:)|("(?:\\.|[^"\\])*")|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|\b(true|false)\b|\b(null)\b/g;

function renderLine(line: string, lineIndex: number): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;
  TOKEN_PATTERN.lastIndex = 0;

  while ((match = TOKEN_PATTERN.exec(line)) !== null) {
    if (match.index > cursor) {
      nodes.push(line.slice(cursor, match.index));
    }

    const token = match[0];
    let className = "";
    if (match[1]) className = "dev-json-key";
    else if (match[2]) className = "dev-json-string";
    else if (match[3]) className = "dev-json-number";
    else if (match[4]) className = "dev-json-boolean";
    else if (match[5]) className = "dev-json-null";

    nodes.push(
      <span className={className} key={`${lineIndex}-${match.index}`}>
        {token}
      </span>,
    );
    cursor = match.index + token.length;
  }

  if (cursor < line.length) nodes.push(line.slice(cursor));
  return nodes;
}

export function JsonView({ value }: { value: unknown }) {
  const formatted = JSON.stringify(value, null, 2) || "null";

  return (
    <pre className="dev-json">
      <code>
        {formatted.split("\n").map((line, index) => (
          <React.Fragment key={index}>
            {index > 0 ? "\n" : null}
            {renderLine(line, index)}
          </React.Fragment>
        ))}
      </code>
    </pre>
  );
}
