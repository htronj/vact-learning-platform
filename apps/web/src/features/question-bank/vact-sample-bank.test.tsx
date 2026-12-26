import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  detectQuestionImportDuplicates,
  validateQuestionImportRow,
  type QuestionImportSubjectCode,
} from '@vact/contracts';
import { describe, expect, it } from 'vitest';

type SeedTopic = {
  id: string;
  subjectCode: QuestionImportSubjectCode;
  name: string;
  sortOrder: number;
};

type SeedOption = {
  id: string;
  content: string;
};

type SeedQuestion = {
  code: string;
  questionId: string;
  versionId: string;
  subjectCode: QuestionImportSubjectCode;
  topicId: string;
  topicName: string;
  difficulty: 'easy' | 'medium' | 'hard';
  content: string;
  options: SeedOption[];
  correctOptionIndex: 1 | 2 | 3 | 4;
  hint: string;
  explanation: string;
  estimatedSeconds: number;
};

type StandaloneSeedFile = {
  schemaVersion: number;
  taskId: string;
  seedAuthorId: string;
  topics: SeedTopic[];
  questions: SeedQuestion[];
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;
const EXISTING_MATH_TOPIC_IDS = new Set([
  '00000000-0000-4000-8000-000000001701',
  '00000000-0000-4000-8000-000000001702',
  '00000000-0000-4000-8000-000000001703',
  '00000000-0000-4000-8000-000000001704',
  '00000000-0000-4000-8000-000000001705',
]);

function loadStandaloneSeed(): StandaloneSeedFile {
  const filePath = fileURLToPath(
    new URL(
      '../../../../../supabase/seed/vact-sample-standalone.json',
      import.meta.url,
    ),
  );
  return JSON.parse(readFileSync(filePath, 'utf8')) as StandaloneSeedFile;
}

describe('T030.1 standalone V-ACT sample bank', () => {
  it('contains 24 valid original questions (6 per subject, 2/2/2 difficulties) with unique UUIDs, no raw markdown bold, and zero duplicates', () => {
    const seed = loadStandaloneSeed();
    expect(seed.questions).toHaveLength(24);
    expect(UUID_PATTERN.test(seed.seedAuthorId)).toBe(true);

    const seenUuids = new Set<string>([seed.seedAuthorId]);
    const topicById = new Map<string, SeedTopic>();
    for (const topic of seed.topics) {
      expect(UUID_PATTERN.test(topic.id)).toBe(true);
      expect(seenUuids.has(topic.id)).toBe(false);
      seenUuids.add(topic.id);
      topicById.set(topic.id, topic);
      if (topic.subjectCode === 'math') {
        expect(EXISTING_MATH_TOPIC_IDS.has(topic.id)).toBe(true);
      }
    }

    const seenCodes = new Set<string>();
    const countBySubject = new Map<QuestionImportSubjectCode, number>();
    const difficultiesBySubject = new Map<
      QuestionImportSubjectCode,
      Map<string, number>
    >();

    const parsedRows = seed.questions.map((q, idx) => {
      expect(seenCodes.has(q.code)).toBe(false);
      seenCodes.add(q.code);

      for (const uuid of [
        q.questionId,
        q.versionId,
        ...q.options.map((o) => o.id),
      ]) {
        expect(UUID_PATTERN.test(uuid)).toBe(true);
        expect(seenUuids.has(uuid)).toBe(false);
        seenUuids.add(uuid);
      }

      const topic = topicById.get(q.topicId);
      expect(topic).toBeDefined();
      expect(topic?.subjectCode).toBe(q.subjectCode);
      expect(topic?.name).toBe(q.topicName);
      if (q.subjectCode === 'math') {
        expect(EXISTING_MATH_TOPIC_IDS.has(q.topicId)).toBe(true);
      }

      expect(q.options).toHaveLength(4);
      const distinctOptionTexts = new Set(
        q.options.map((o) => o.content.trim().toLowerCase()),
      );
      expect(distinctOptionTexts.size).toBe(4);
      expect(Number.isInteger(q.correctOptionIndex)).toBe(true);
      expect(q.correctOptionIndex).toBeGreaterThanOrEqual(1);
      expect(q.correctOptionIndex).toBeLessThanOrEqual(4);
      expect(q.content).not.toContain('**');
      expect(q.hint.trim().length).toBeGreaterThan(0);
      expect(q.explanation.trim().length).toBeGreaterThan(0);
      expect(q.estimatedSeconds).toBeGreaterThan(0);

      countBySubject.set(
        q.subjectCode,
        (countBySubject.get(q.subjectCode) ?? 0) + 1,
      );
      if (!difficultiesBySubject.has(q.subjectCode)) {
        difficultiesBySubject.set(q.subjectCode, new Map());
      }
      const diffMap = difficultiesBySubject.get(q.subjectCode)!;
      diffMap.set(q.difficulty, (diffMap.get(q.difficulty) ?? 0) + 1);

      const parsed = validateQuestionImportRow(idx + 1, {
        ma_cau: q.code,
        phan: q.subjectCode,
        chuyen_de: q.topicName,
        do_kho: q.difficulty,
        noi_dung: q.content,
        phuong_an_a: q.options[0]!.content,
        phuong_an_b: q.options[1]!.content,
        phuong_an_c: q.options[2]!.content,
        phuong_an_d: q.options[3]!.content,
        dap_an: OPTION_LETTERS[q.correctOptionIndex - 1]!,
        loi_giai: q.explanation,
        nhom: '',
      });
      expect(parsed.status, `${q.code}: ${JSON.stringify(parsed.issues)}`).toBe(
        'valid',
      );
      expect(parsed.issues).toEqual([]);
      return parsed;
    });

    for (const subject of ['vi', 'en', 'math', 'sci'] as const) {
      expect(countBySubject.get(subject)).toBe(6);
      const diffMap = difficultiesBySubject.get(subject)!;
      expect(diffMap.get('easy')).toBe(2);
      expect(diffMap.get('medium')).toBe(2);
      expect(diffMap.get('hard')).toBe(2);
    }

    const dupReport = detectQuestionImportDuplicates(parsedRows);
    expect(dupReport.count).toBe(0);
  });
});
