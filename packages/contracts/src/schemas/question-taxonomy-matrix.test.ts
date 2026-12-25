import { describe, expect, it } from 'vitest';
import {
  questionDifficultySchema,
  questionFilterSchema,
  questionTagsListSchema,
  questionTopicAssignmentsSchema,
} from '../index';

const logaritTopicId = '00000000-0000-4000-8000-000000002701';
const hamSoTopicId = '00000000-0000-4000-8000-000000002702';

describe('T026.5 sample content taxonomy matrix (valid + invalid per rule)', () => {
  it('T026.1/T026.2 topic weight sum = 1: valid Q001-V1 vs invalid 0.9 / 1.2', () => {
    expect(
      questionTopicAssignmentsSchema.safeParse([
        { topicId: logaritTopicId, weight: 0.7, isPrimary: true },
        { topicId: hamSoTopicId, weight: 0.3, isPrimary: false },
      ]).success,
    ).toBe(true);

    expect(
      questionTopicAssignmentsSchema.safeParse([
        { topicId: logaritTopicId, weight: 0.6, isPrimary: true },
        { topicId: hamSoTopicId, weight: 0.3, isPrimary: false },
      ]).success,
    ).toBe(false);

    expect(
      questionTopicAssignmentsSchema.safeParse([
        { topicId: logaritTopicId, weight: 1.2, isPrimary: true },
      ]).success,
    ).toBe(false);

    expect(
      questionTopicAssignmentsSchema.safeParse([
        { topicId: logaritTopicId, weight: 0, isPrimary: true },
      ]).success,
    ).toBe(false);

    expect(
      questionTopicAssignmentsSchema.safeParse([
        { topicId: logaritTopicId, weight: 0.6, isPrimary: true },
        { topicId: logaritTopicId, weight: 0.4, isPrimary: false },
      ]).success,
    ).toBe(false);
  });

  it('T026.1/T026.2 single primary topic: valid 1 vs invalid 0 or 2', () => {
    expect(
      questionTopicAssignmentsSchema.safeParse([
        { topicId: logaritTopicId, weight: 1, isPrimary: true },
      ]).success,
    ).toBe(true);

    expect(
      questionTopicAssignmentsSchema.safeParse([
        { topicId: logaritTopicId, weight: 0.5, isPrimary: false },
        { topicId: hamSoTopicId, weight: 0.5, isPrimary: false },
      ]).success,
    ).toBe(false);

    expect(
      questionTopicAssignmentsSchema.safeParse([
        { topicId: logaritTopicId, weight: 0.5, isPrimary: true },
        { topicId: hamSoTopicId, weight: 0.5, isPrimary: true },
      ]).success,
    ).toBe(false);
  });

  it('T026.4 difficulty & tag matrix: valid sample vs invalid values', () => {
    expect(questionDifficultySchema.safeParse('medium').success).toBe(true);
    expect(questionDifficultySchema.safeParse('expert').success).toBe(false);

    expect(
      questionTagsListSchema.safeParse(['Biến đổi logarit', 'Cơ bản']).success,
    ).toBe(true);
    expect(
      questionTagsListSchema.safeParse(['Biến đổi logarit', 'biến đổi logarit'])
        .success,
    ).toBe(false);

    expect(
      questionFilterSchema.safeParse({
        difficulty: 'medium',
        tag: 'Biến đổi logarit',
      }).success,
    ).toBe(true);
    expect(
      questionFilterSchema.safeParse({
        difficulty: 'medium',
        tag: '   ',
      }).success,
    ).toBe(false);
  });
});
