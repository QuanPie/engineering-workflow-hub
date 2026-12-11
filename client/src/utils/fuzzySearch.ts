/**
 * Normalize text for fuzzy search: lowercase, unify full-width spaces/punctuation, collapse whitespace.
 */
function normalizeText(value: string): string {
  return value
    .replace(/\u3000/g, " ")
    .replace(/[，、；;]/g, " ")
    .toLowerCase()
    .trim();
}

/**
 * Multi-token fuzzy match across any number of candidate fields (e.g. code, name, aliases, description).
 * Returns true if every whitespace-separated query token matches somewhere in the combined fields.
 */
export function matchesFuzzyQuery(
  query: string,
  fields: Array<string | null | undefined>
): boolean {
  const normalizedQuery = normalizeText(query);
  if (!normalizedQuery) return true;
  const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;

  const haystack = normalizeText(fields.filter(Boolean).join(" "));
  return tokens.every((token) => haystack.includes(token));
}
