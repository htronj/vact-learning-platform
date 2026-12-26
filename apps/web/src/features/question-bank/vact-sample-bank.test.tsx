import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  detectQuestionImportDuplicates,
  QUESTION_IMPORT_SUBJECT_LABELS,
  validateQuestionImportRow,
  type QuestionImportSubjectCode,
} from '@vact/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  buildPreviewStimulusGroup,
  groupDraftFromSerializedContent,
  validateGroupDraft,
} from './question-group-stimulus';
import { QuestionPreview } from './question-preview';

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

type SeedGroup = {
  code: string;
  groupId: string;
  groupVersionId: string;
  subjectCode: QuestionImportSubjectCode;
  title: string;
  content: string;
  questions: SeedQuestion[];
};

type GroupsSeedFile = {
  schemaVersion: number;
  taskId: string;
  seedAuthorId: string;
  groups: SeedGroup[];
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

function loadJson<T>(relativePath: string): T {
  const filePath = fileURLToPath(new URL(relativePath, import.meta.url));
  return JSON.parse(readFileSync(filePath, 'utf8')) as T;
}

function loadStandaloneSeed(): StandaloneSeedFile {
  return loadJson<StandaloneSeedFile>(
    '../../../../../supabase/seed/vact-sample-standalone.json',
  );
}

function loadGroupsSeed(): GroupsSeedFile {
  return loadJson<GroupsSeedFile>(
    '../../../../../supabase/seed/vact-sample-groups.json',
  );
}

function assertQuestionValid(
  q: SeedQuestion,
  rowNumber: number,
  groupCode: string,
  topicById: Map<string, SeedTopic>,
  seenCodes: Set<string>,
  seenUuids: Set<string>,
) {
  expect(seenCodes.has(q.code), `Duplicate code: ${q.code}`).toBe(false);
  seenCodes.add(q.code);

  for (const uuid of [
    q.questionId,
    q.versionId,
    ...q.options.map((o) => o.id),
  ]) {
    expect(UUID_PATTERN.test(uuid), `Invalid UUID for ${q.code}: ${uuid}`).toBe(
      true,
    );
    expect(seenUuids.has(uuid), `Duplicate UUID for ${q.code}: ${uuid}`).toBe(
      false,
    );
    seenUuids.add(uuid);
  }

  const topic = topicById.get(q.topicId);
  expect(topic, `Missing topic ${q.topicId} for ${q.code}`).toBeDefined();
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
  expect(q.hint).not.toContain('**');
  expect(q.explanation).not.toContain('**');
  for (const option of q.options) {
    expect(option.content).not.toContain('**');
  }
  expect(q.hint.trim().length).toBeGreaterThan(0);
  expect(q.explanation.trim().length).toBeGreaterThan(0);
  expect(q.estimatedSeconds).toBeGreaterThan(0);

  const parsed = validateQuestionImportRow(rowNumber, {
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
    nhom: groupCode,
  });
  expect(parsed.status, `${q.code}: ${JSON.stringify(parsed.issues)}`).toBe(
    'valid',
  );
  expect(parsed.issues).toEqual([]);
  return parsed;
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
      countBySubject.set(
        q.subjectCode,
        (countBySubject.get(q.subjectCode) ?? 0) + 1,
      );
      if (!difficultiesBySubject.has(q.subjectCode)) {
        difficultiesBySubject.set(q.subjectCode, new Map());
      }
      const diffMap = difficultiesBySubject.get(q.subjectCode)!;
      diffMap.set(q.difficulty, (diffMap.get(q.difficulty) ?? 0) + 1);

      return assertQuestionValid(
        q,
        idx + 1,
        '',
        topicById,
        seenCodes,
        seenUuids,
      );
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

describe('T030.2 shared-stimulus V-ACT sample groups', () => {
  it('contains 3 valid stimulus groups (4 questions each), unique across all 36 sample questions, and renders cleanly in QuestionPreview', () => {
    const standalone = loadStandaloneSeed();
    const groupsSeed = loadGroupsSeed();

    expect(groupsSeed.seedAuthorId).toBe(standalone.seedAuthorId);
    expect(groupsSeed.groups).toHaveLength(3);

    const seenUuids = new Set<string>([standalone.seedAuthorId]);
    const topicById = new Map<string, SeedTopic>();
    for (const topic of standalone.topics) {
      seenUuids.add(topic.id);
      topicById.set(topic.id, topic);
    }

    const seenCodes = new Set<string>();
    const allParsedRows = standalone.questions.map((q, idx) =>
      assertQuestionValid(q, idx + 1, '', topicById, seenCodes, seenUuids),
    );

    let nextRow = allParsedRows.length + 1;
    for (const group of groupsSeed.groups) {
      expect(UUID_PATTERN.test(group.groupId)).toBe(true);
      expect(UUID_PATTERN.test(group.groupVersionId)).toBe(true);
      expect(seenUuids.has(group.groupId)).toBe(false);
      expect(seenUuids.has(group.groupVersionId)).toBe(false);
      seenUuids.add(group.groupId);
      seenUuids.add(group.groupVersionId);

      expect(group.title).not.toContain('**');
      expect(group.content).not.toContain('**');
      expect(group.questions).toHaveLength(4);

      const draft = groupDraftFromSerializedContent(group.title, group.content);
      expect(validateGroupDraft(draft)).toEqual({});

      const stimulusGroup = buildPreviewStimulusGroup(
        draft,
        group.groupId,
        group.questions.length,
        group.subjectCode,
      );

      if (group.code === 'GRP-SCI-01') {
        expect(stimulusGroup.table).toBeDefined();
        expect(stimulusGroup.table?.caption).toBe(
          'Sản lượng điện trạm thí điểm (MWh)',
        );
        expect(stimulusGroup.table?.headers).toHaveLength(4);
        expect(stimulusGroup.table?.rows).toHaveLength(4);
      }

      group.questions.forEach((q, qIdx) => {
        expect(q.subjectCode).toBe(group.subjectCode);
        allParsedRows.push(
          assertQuestionValid(
            q,
            nextRow++,
            group.code,
            topicById,
            seenCodes,
            seenUuids,
          ),
        );

        const correctOption = q.options[q.correctOptionIndex - 1]!;
        const previewItem = {
          id: q.questionId,
          versionNumber: 1,
          status: 'published' as const,
          subjectCode: q.subjectCode,
          sectionLabel: QUESTION_IMPORT_SUBJECT_LABELS[q.subjectCode],
          topicName: q.topicName,
          difficulty: q.difficulty,
          points: 10,
          order: qIdx + 1,
          prompt: q.content,
          stimulusGroup,
          options: q.options.map((o, optIdx) => ({
            id: o.id,
            label: OPTION_LETTERS[optIdx]!,
            content: o.content,
          })),
        };

        const teacherHtml = renderToStaticMarkup(
          <QuestionPreview
            question={previewItem}
            audience="teacher"
            teacherSolution={{
              correctOptionId: correctOption.id,
              hint: q.hint,
              explanation: q.explanation,
            }}
          />,
        );
        expect(
          teacherHtml.match(/class="card exam-stimulus-card"/g)?.length,
        ).toBe(1);
        expect(teacherHtml).toContain(group.title);
        expect(teacherHtml).toContain(
          `data-option-label="${OPTION_LETTERS[q.correctOptionIndex - 1]}" data-correct-option="true"`,
        );
        expect(teacherHtml).toContain('class="exam-passage"');
        if (group.code === 'GRP-VI-01') {
          expect(teacherHtml).toContain('đảo nhiệt đô thị');
        }
        if (group.code === 'GRP-EN-01') {
          expect(teacherHtml).toContain('rooftop gardening');
        }
        if (group.code === 'GRP-SCI-01') {
          expect(teacherHtml).toContain(
            '<table class="exam-data-table exam-numeric">',
          );
          expect(teacherHtml).toContain(
            '<caption>Sản lượng điện trạm thí điểm (MWh)</caption>',
          );
          expect(teacherHtml).toContain('scope="col"');
          expect(teacherHtml).toContain('scope="row"');
          expect(teacherHtml).toContain('<td><span>175</span></td>');
        }

        const studentHtml = renderToStaticMarkup(
          <QuestionPreview question={previewItem} audience="student" />,
        );
        expect(
          studentHtml.match(/class="card exam-stimulus-card"/g)?.length,
        ).toBe(1);
        expect(studentHtml).toContain(group.title);
        expect(studentHtml).toContain('class="exam-passage"');
        if (group.code === 'GRP-SCI-01') {
          expect(studentHtml).toContain(
            '<table class="exam-data-table exam-numeric">',
          );
          expect(studentHtml).toContain(
            '<caption>Sản lượng điện trạm thí điểm (MWh)</caption>',
          );
          expect(studentHtml).toContain('<td><span>175</span></td>');
        }
        expect(studentHtml).not.toContain('data-correct-option="true"');
        expect(studentHtml).not.toContain('data-teacher-solution="true"');
        expect(studentHtml).not.toContain('Đáp án đúng');
        expect(studentHtml).not.toContain('Gợi ý làm bài');
        expect(studentHtml).not.toContain('Lời giải chi tiết');
        expect(studentHtml).not.toContain(q.hint);
        expect(studentHtml).not.toContain(q.explanation);
      });
    }

    expect(allParsedRows).toHaveLength(36);
    expect(detectQuestionImportDuplicates(allParsedRows).count).toBe(0);
  });
});

describe('T030.3 docs/seed-answers.md parity and exposure guard', () => {
  it('matches all 36 sample questions exactly and is excluded from apps/web/public/', () => {
    const publicDir = fileURLToPath(
      new URL('../../../public', import.meta.url),
    );
    const publicEntries = readdirSync(publicDir, { recursive: true }).map(
      (entry) => String(entry).toLowerCase(),
    );
    expect(
      publicEntries.filter((entry) => entry.includes('seed-answers')),
    ).toEqual([]);

    const standalone = loadStandaloneSeed();
    const groupsSeed = loadGroupsSeed();
    const expected = [
      ...standalone.questions.map((q) => ({ ...q, groupCode: '' })),
      ...groupsSeed.groups.flatMap((g) =>
        g.questions.map((q) => ({ ...q, groupCode: g.code })),
      ),
    ];
    expect(expected).toHaveLength(36);

    const mdPath = fileURLToPath(
      new URL('../../../../../docs/seed-answers.md', import.meta.url),
    );
    const md = readFileSync(mdPath, 'utf8');
    const rowPattern =
      /^\|\s*`(VACT-[A-Z0-9-]+)`\s*\|\s*`([^`]+)`\s*\|\s*`([^`]+)`\s*\|\s*`([^`]+)`\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*`([^`]+)`\s*\|\s*\*\*([A-D])\s*\(([1-4])\)\*\*\s*\|\s*`([^`]+)`\s*\|\s*([^|]+?)\s*\|$/gm;

    const parsedRows = Array.from(md.matchAll(rowPattern)).map((match) => ({
      code: match[1]!,
      questionId: match[2]!,
      versionId: match[3]!,
      subjectCode: match[4]!,
      groupCode:
        match[5]!.trim() === '—' ? '' : match[5]!.trim().replace(/^`|`$/g, ''),
      topicName: match[6]!.trim(),
      difficulty: match[7]!,
      correctOptionLetter: match[8]!,
      correctOptionIndex: Number(match[9]!),
      correctOptionId: match[10]!,
    }));

    expect(parsedRows).toHaveLength(36);

    const byCode = new Map(parsedRows.map((r) => [r.code, r]));
    expect(byCode.size).toBe(36);

    for (const q of expected) {
      const row = byCode.get(q.code);
      expect(
        row,
        `Missing row for ${q.code} in docs/seed-answers.md`,
      ).toBeDefined();
      const expectedOpt = q.options[q.correctOptionIndex - 1]!;
      expect(row).toEqual({
        code: q.code,
        questionId: q.questionId,
        versionId: q.versionId,
        subjectCode: q.subjectCode,
        groupCode: q.groupCode,
        topicName: q.topicName,
        difficulty: q.difficulty,
        correctOptionLetter: OPTION_LETTERS[q.correctOptionIndex - 1]!,
        correctOptionIndex: q.correctOptionIndex,
        correctOptionId: expectedOpt.id,
      });
    }
  });
});

describe('T030.4 supabase/seed.sql UUID parity', () => {
  it('references every sample author, non-math topic, group, question, version, option, and answer key UUID in seed.sql', () => {
    const standalone = loadStandaloneSeed();
    const groupsSeed = loadGroupsSeed();
    const seedSql = readFileSync(
      fileURLToPath(
        new URL('../../../../../supabase/seed.sql', import.meta.url),
      ),
      'utf8',
    ).toLowerCase();

    expect(seedSql).toContain(standalone.seedAuthorId.toLowerCase());
    expect(seedSql).toContain('api.publish_question(');

    for (const topic of standalone.topics) {
      expect(
        seedSql.includes(topic.id.toLowerCase()),
        `Missing topic ${topic.id} in seed.sql`,
      ).toBe(true);
    }

    for (const group of groupsSeed.groups) {
      expect(
        seedSql.includes(group.groupId.toLowerCase()),
        `Missing groupId ${group.groupId} in seed.sql`,
      ).toBe(true);
      expect(
        seedSql.includes(group.groupVersionId.toLowerCase()),
        `Missing groupVersionId ${group.groupVersionId} in seed.sql`,
      ).toBe(true);
    }

    const allQuestions = [
      ...standalone.questions,
      ...groupsSeed.groups.flatMap((g) => g.questions),
    ];
    expect(allQuestions).toHaveLength(36);

    for (const q of allQuestions) {
      for (const uuid of [
        q.questionId,
        q.versionId,
        ...q.options.map((o) => o.id),
      ]) {
        expect(
          seedSql.includes(uuid.toLowerCase()),
          `Missing UUID ${uuid} (${q.code}) in seed.sql`,
        ).toBe(true);
      }
      const correctOpt = q.options[q.correctOptionIndex - 1]!;
      expect(
        seedSql.includes(
          `('${q.versionId}'::uuid, '${correctOpt.id}'::uuid, 'v1')`.toLowerCase(),
        ),
        `Missing answer key mapping for ${q.code} in seed.sql`,
      ).toBe(true);
    }
  });
});
