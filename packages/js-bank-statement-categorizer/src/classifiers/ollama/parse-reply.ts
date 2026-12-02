export type Reply = { ok: true; category: string; confident: boolean } | { ok: false };

const FENCED = /^```(?:json)?\s*([\s\S]*?)\s*```$/;

// The model's reply as {category, confident}. Surrounding whitespace and a Markdown code fence
// are tolerated; anything else is unreadable. The category is checked by the pipeline.
export function parseReply(text: string): Reply {
  const trimmed = text.trim();
  const body = FENCED.exec(trimmed)?.[1] ?? trimmed;
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    return { ok: false };
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return { ok: false };
  const { category, confident } = value as Record<string, unknown>;
  if (typeof category !== 'string' || category.trim() === '' || typeof confident !== 'boolean') {
    return { ok: false };
  }
  return { ok: true, category: category.trim(), confident };
}
