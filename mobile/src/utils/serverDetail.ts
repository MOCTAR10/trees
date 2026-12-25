/** The reason the server gave for a refusal ("AAC 409: {\"detail\": …}"), or the fallback. */
export function serverDetail(err: unknown, fallback: string): string {
  const match = err instanceof Error ? /^[^{]*(\{.*\})\s*$/s.exec(err.message) : null;
  if (!match) return fallback;
  try {
    const detail = (JSON.parse(match[1]) as { detail?: unknown }).detail;
    return typeof detail === "string" ? detail : fallback;
  } catch {
    return fallback;
  }
}
