function normalize(value: string): string {
  return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

/**
 * Chooses a display label from names/aliases already supplied by a source.
 * This never translates, transliterates, or invents a name: it only selects an
 * existing alias when the query matches it, so an Amharic-primary record can be
 * labelled with its source-provided English alias for an English query.
 */
export function selectSourceMatchedName(
  query: string | undefined,
  title: string,
  aliases: readonly string[] = [],
): string {
  const queryText = text(query);
  const normalizedQuery = queryText ? normalize(queryText) : "";
  if (!normalizedQuery) return title;

  const candidates = aliases
    .map(text)
    .filter((alias): alias is string => alias !== undefined)
    .map((alias) => ({ alias, normalized: normalize(alias) }));

  const exact = candidates.find((candidate) => candidate.normalized === normalizedQuery);
  if (exact) return exact.alias;

  const prefix = candidates.find((candidate) => candidate.normalized.startsWith(normalizedQuery));
  if (prefix) return prefix.alias;

  const contains = candidates.find((candidate) => candidate.normalized.includes(normalizedQuery));
  if (contains) return contains.alias;

  return title;
}
