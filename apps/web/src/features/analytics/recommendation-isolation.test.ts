import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { recommend } from '@vact/shared/recommendation';
import { describe, expect, it } from 'vitest';

describe('T046.3 recommendation module AI/network/DB independence', () => {
  it('contains zero imports or AI/network/DB references and runs with AI env disabled', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const sourcePath = resolve(
      here,
      '../../../../../packages/shared/src/recommendation.ts',
    );
    const source = readFileSync(sourcePath, 'utf8');

    expect(source).not.toMatch(/^\s*import\s/m);
    expect(source).not.toMatch(
      /\b(openai|anthropic|gemini|langchain|supabase|fetch|XMLHttpRequest|axios|pgvector)\b/i,
    );

    const prevAiEnabled = process.env.AI_ENABLED;
    const prevOpenAi = process.env.OPENAI_API_KEY;
    const prevGemini = process.env.GEMINI_API_KEY;
    try {
      process.env.AI_ENABLED = 'false';
      delete process.env.OPENAI_API_KEY;
      delete process.env.GEMINI_API_KEY;

      const result = recommend({
        topics: [
          {
            topicId: 'topic-1',
            sortOrder: 1,
            masteryScore: 30,
            importanceScore: 90,
            forgettingScore: 40,
          },
        ],
      });
      expect(result.aiEnabled).toBe(false);
      expect(result.topics[0].priorityScore).toBe(70);
    } finally {
      if (prevAiEnabled === undefined) delete process.env.AI_ENABLED;
      else process.env.AI_ENABLED = prevAiEnabled;
      if (prevOpenAi === undefined) delete process.env.OPENAI_API_KEY;
      else process.env.OPENAI_API_KEY = prevOpenAi;
      if (prevGemini === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevGemini;
    }
  });
});
