export function buildQuizPrompt(text: string, tags: string[]): string {
  return `Create exactly 5 multiple-choice questions from the document below.
Rules:
- Use ONLY facts stated in the document.
- 4 options per question; exactly one is correct; never use "all of the above" or "none of the above".
- Vary difficulty: 2 recall, 2 understanding, 1 applied/scenario.
- "topic" must be one of these tags: ${tags.join(', ')}
- "explanation": 1-2 sentences saying why the answer is correct, based on the document.

Return strict JSON, no markdown fences:
{ "questions": [ { "question": string, "options": string[4], "answerIndex": 0|1|2|3, "explanation": string, "topic": string } ] }

DOCUMENT:
"""
${text}
"""`;
}
