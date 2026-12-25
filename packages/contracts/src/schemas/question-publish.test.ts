import { describe, expect, it } from 'vitest';
import {
  publishQuestionResponseSchema,
  QUESTION_PUBLISH_ERRORS,
  questionPublishErrorCodeSchema,
  resolveQuestionPublishError,
} from './question-publish';

describe('T029.3 question publish error codes', () => {
  it('defines a unique Vietnamese title for every business error code', () => {
    const codes = questionPublishErrorCodeSchema.options;
    const titles = new Set<string>();

    for (const code of codes) {
      const entry = QUESTION_PUBLISH_ERRORS[code];
      expect(entry.title.trim().length).toBeGreaterThan(0);
      expect(titles.has(entry.title)).toBe(false);
      titles.add(entry.title);
    }

    expect(titles.size).toBe(codes.length);
  });

  it('maps every api.publish_question SQL error to its stable business code', () => {
    expect(resolveQuestionPublishError('42501', 'anything')).toBe(
      'QUESTION_FORBIDDEN',
    );
    expect(resolveQuestionPublishError('P0002', 'question not found')).toBe(
      'QUESTION_NOT_FOUND',
    );
    expect(
      resolveQuestionPublishError(
        '55000',
        'archived questions cannot be published',
      ),
    ).toBe('QUESTION_ARCHIVED');
    expect(
      resolveQuestionPublishError('55000', 'no draft version to publish'),
    ).toBe('QUESTION_NO_DRAFT_VERSION');
    expect(
      resolveQuestionPublishError('55000', 'question content is required'),
    ).toBe('QUESTION_CONTENT_EMPTY');
    expect(
      resolveQuestionPublishError(
        '55000',
        'question must have at least 2 options',
      ),
    ).toBe('QUESTION_OPTIONS_INSUFFICIENT');
    expect(
      resolveQuestionPublishError(
        '55000',
        'question version is missing answer key',
      ),
    ).toBe('QUESTION_ANSWER_KEY_MISSING');
    expect(
      resolveQuestionPublishError(
        '55000',
        'question version must have exactly one answer key',
      ),
    ).toBe('QUESTION_ANSWER_KEY_INVALID');
    expect(
      resolveQuestionPublishError(
        '55000',
        'answer key option does not belong to this question version',
      ),
    ).toBe('QUESTION_ANSWER_KEY_INVALID');
    expect(
      resolveQuestionPublishError('55000', 'invalid scoring rule version'),
    ).toBe('QUESTION_SCORING_RULE_INVALID');
    expect(
      resolveQuestionPublishError(
        '55000',
        'question version must have at least one topic',
      ),
    ).toBe('QUESTION_TOPIC_MISSING');
    expect(
      resolveQuestionPublishError(
        '55000',
        'question version must have exactly one primary topic',
      ),
    ).toBe('QUESTION_PRIMARY_TOPIC_INVALID');
    expect(
      resolveQuestionPublishError(
        '55000',
        'question topic weights must sum to 1',
      ),
    ).toBe('QUESTION_TOPIC_WEIGHT_INVALID');
    expect(
      resolveQuestionPublishError(
        '55000',
        'question topic must belong to question subject',
      ),
    ).toBe('QUESTION_TOPIC_SUBJECT_MISMATCH');
  });

  it('falls back to QUESTION_PUBLISH_CONFLICT on unknown 55000 and null on infra errors', () => {
    expect(resolveQuestionPublishError('55000', 'some new db message')).toBe(
      'QUESTION_PUBLISH_CONFLICT',
    );
    expect(resolveQuestionPublishError('08006', 'connection failure')).toBe(
      null,
    );
    expect(resolveQuestionPublishError(undefined, undefined)).toBe(null);
  });

  it('parses valid publish response payloads', () => {
    const parsed = publishQuestionResponseSchema.parse({
      questionId: '00000000-0000-4000-8000-000000002901',
      questionVersionId: '00000000-0000-4000-8000-000000002911',
      versionNo: 1,
      versionStatus: 'published',
      questionStatus: 'published',
    });
    expect(parsed.versionStatus).toBe('published');
  });
});
