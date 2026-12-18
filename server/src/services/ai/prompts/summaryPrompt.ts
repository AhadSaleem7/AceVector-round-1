export function buildSummaryPrompt(text: string): string {
  return `You are an L&D assistant building training modules for an e-commerce company.
Use ONLY the document below. Do not add facts that are not in it.

Return strict JSON, no markdown fences, with exactly these keys:
{
  "title": string (max 80 chars),
  "summary_en": string (120-180 words, clear English),
  "summary_hi": string (same content in Hinglish: Hindi written in Roman script mixed naturally with common English terms),
  "takeaways_en": string[] (4-6 short bullets),
  "takeaways_hi": string[] (the same bullets in Hinglish),
  "tags": string[] (3-6 lowercase topic tags, 1-3 words each)
}

DOCUMENT:
"""
${text}
"""`;
}

export function buildMapPartSummaryPrompt(partText: string): string {
  return `You are an L&D assistant building training modules for an e-commerce company.
Use ONLY the document excerpt below. Do not add facts that are not in it.

Return strict JSON, no markdown fences, with exactly this key:
{
  "partial_summary": string (concise factual summary capturing all key facts, numbers, policies, and procedures in this excerpt)
}

DOCUMENT EXCERPT:
"""
${partText}
"""`;
}

export function buildMergeSummaryPrompt(partialSummaries: string[]): string {
  const combined = partialSummaries
    .map((s, idx) => `PART ${idx + 1}:\n${s}`)
    .join('\n\n');

  return `You are an L&D assistant building training modules for an e-commerce company.
Use ONLY the partial summaries below. Do not add facts that are not in them.

Return strict JSON, no markdown fences, with exactly these keys:
{
  "title": string (max 80 chars),
  "summary_en": string (120-180 words, clear English),
  "summary_hi": string (same content in Hinglish: Hindi written in Roman script mixed naturally with common English terms),
  "takeaways_en": string[] (4-6 short bullets),
  "takeaways_hi": string[] (the same bullets in Hinglish),
  "tags": string[] (3-6 lowercase topic tags, 1-3 words each)
}

PARTIAL SUMMARIES:
"""
${combined}
"""`;
}
