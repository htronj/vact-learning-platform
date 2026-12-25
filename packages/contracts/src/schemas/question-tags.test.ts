import { describe, expect, it } from 'vitest';
import {
  questionFilterSchema,
  questionTagNameSchema,
  questionTagsListSchema,
} from './question-tags';

describe('T026.4 question tags and difficulty filter contracts', () => {
  it('validates tag names, trims whitespace, and rejects blank/multiline/overlong values', () => {
    expect(questionTagNameSchema.parse('  Mẹo giải nhanh  ')).toBe(
      'Mẹo giải nhanh',
    );
    expect(questionTagNameSchema.safeParse('   ').success).toBe(false);
    expect(questionTagNameSchema.safeParse('a\nb').success).toBe(false);
    expect(questionTagNameSchema.safeParse('x'.repeat(65)).success).toBe(false);
  });

  it('rejects case-insensitive duplicate tags and enforces max 15 tags', () => {
    expect(
      questionTagsListSchema.parse(['Mẹo giải nhanh', 'Bẫy đề']),
    ).toHaveLength(2);

    const dup = questionTagsListSchema.safeParse(['Logarit', '  logarit  ']);
    expect(dup.success).toBe(false);
    expect(dup.error?.issues[0]?.message).toContain('trùng tag');

    const tooMany = Array.from({ length: 16 }, (_, idx) => `tag-${idx + 1}`);
    expect(questionTagsListSchema.safeParse(tooMany).success).toBe(false);
  });

  it('parses difficulty + tag filter criteria strictly', () => {
    expect(
      questionFilterSchema.parse({
        difficulty: 'hard',
        tag: 'Mẹo giải nhanh',
      }),
    ).toEqual({ difficulty: 'hard', tag: 'Mẹo giải nhanh' });

    expect(
      questionFilterSchema.safeParse({ difficulty: 'extreme' }).success,
    ).toBe(false);
    expect(
      questionFilterSchema.safeParse({ difficulty: 'easy', extra: true })
        .success,
    ).toBe(false);
  });
});
