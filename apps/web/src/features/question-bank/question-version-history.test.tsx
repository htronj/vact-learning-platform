import type { QuestionVersion, Subject } from '@vact/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { QuestionDraftForm } from './question-draft-form';
import { createEmptyDraftState } from './question-draft-state';
import { QuestionVersionHistory } from './question-version-history';

const subjects: Subject[] = [
  {
    id: '00000000-0000-4000-8000-000000000103',
    name: 'Toán',
    code: 'math',
    sortOrder: 3,
  },
];

const sampleVersions: QuestionVersion[] = [
  {
    questionVersionId: '00000000-0000-4000-8000-000000002412',
    versionNo: 2,
    versionStatus: 'draft',
    subjectId: subjects[0]!.id,
    content: 'Phiên bản V2: Tính $3 + 3$.',
    difficulty: 'medium',
    explanation: 'V2: $3 + 3 = 6$.',
    hint: 'Cộng 3 với 3.',
    estimatedSeconds: 60,
    createdAt: '2026-12-25T10:00:00Z',
    options: [
      { id: 'v2-opt-1', content: '$5$', sortOrder: 1 },
      { id: 'v2-opt-2', content: '$6$', sortOrder: 2 },
    ],
    correctOptionIndex: 2,
  },
  {
    questionVersionId: '00000000-0000-4000-8000-000000002411',
    versionNo: 1,
    versionStatus: 'published',
    subjectId: subjects[0]!.id,
    content: 'Phiên bản V1: Tính $2 + 2$.',
    difficulty: 'easy',
    explanation: 'V1: $2 + 2 = 4$.',
    hint: 'Cộng 2 với 2.',
    estimatedSeconds: 45,
    createdAt: '2026-12-24T10:00:00Z',
    options: [
      { id: 'v1-opt-1', content: '$4$', sortOrder: 1 },
      { id: 'v1-opt-2', content: '$5$', sortOrder: 2 },
    ],
    correctOptionIndex: 1,
  },
];

describe('T024.3 question version history and comparison UI', () => {
  it('renders V1 and V2 side by side with independent teacher answer keys', () => {
    const html = renderToStaticMarkup(
      <QuestionVersionHistory versions={sampleVersions} subjects={subjects} />,
    );

    expect(html).toContain('Lịch sử phiên bản (2)');
    expect(html).toContain('data-compare-versions="v1-vs-v2"');
    expect(html).toContain('Phiên bản v1 · Đã xuất bản');
    expect(html).toContain('Phiên bản v2 · Bản nháp');
    expect(html).toContain('Phiên bản V1');
    expect(html).toContain('Phiên bản V2');
    expect(html).toContain('Phương án A');
    expect(html).toContain('Phương án B');
    expect(html).toContain('V1: ');
    expect(html).toContain('V2: ');
  });

  it('offers creating a new draft version directly from a published read-only question form', () => {
    const state = createEmptyDraftState(subjects[0]!.id);
    const html = renderToStaticMarkup(
      <QuestionDraftForm
        state={{ ...state, content: 'Câu hỏi đã xuất bản' }}
        subjects={subjects}
        questionId="00000000-0000-4000-8000-000000002401"
        versionNo={1}
        status="published"
        readOnly
        onChange={() => {}}
        onSubmit={() => {}}
        onCreateVersion={() => {}}
      />,
    );

    expect(html).toContain('Sửa (Tạo bản nháp phiên bản mới)');
    expect(html).not.toContain('Lưu thay đổi bản nháp');
  });
});
