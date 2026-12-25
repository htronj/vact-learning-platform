import type { AuthoringQuestion } from '@vact/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { QuestionGroupForm } from './question-group-form';
import {
  buildPreviewStimulusGroup,
  createEmptyGroupDraftState,
  groupDraftFromSerializedContent,
  isSafeFigureUrl,
  parseStimulusTable,
  serializeStimulusContent,
  validateGroupDraft,
} from './question-group-stimulus';

const sampleQuestions: AuthoringQuestion[] = [
  {
    questionId: '00000000-0000-4000-8000-000000002581',
    questionVersionId: '00000000-0000-4000-8000-000000002591',
    versionNo: 1,
    subjectId: '00000000-0000-4000-8000-000000001700',
    content: 'Dựa vào bảng số liệu, tháng nào có sản lượng cao nhất?',
    difficulty: 'easy',
    explanation: null,
    hint: null,
    estimatedSeconds: 45,
    status: 'draft',
    createdBy: '00000000-0000-4000-8000-000000000003',
    createdAt: '2026-12-26T00:00:00Z',
    updatedAt: '2026-12-26T00:00:00Z',
    options: [],
    correctOptionIndex: 1,
  },
  {
    questionId: '00000000-0000-4000-8000-000000002582',
    questionVersionId: '00000000-0000-4000-8000-000000002592',
    versionNo: 1,
    subjectId: '00000000-0000-4000-8000-000000001700',
    content: 'Tính tốc độ tăng trưởng trung bình từ tháng 1 đến tháng 2.',
    difficulty: 'medium',
    explanation: null,
    hint: null,
    estimatedSeconds: 60,
    status: 'draft',
    createdBy: '00000000-0000-4000-8000-000000000003',
    createdAt: '2026-12-26T00:00:00Z',
    updatedAt: '2026-12-26T00:00:00Z',
    options: [],
    correctOptionIndex: 2,
  },
];

describe('T025.3 question group stimulus helpers', () => {
  it('parses valid tables and reports malformed column counts', () => {
    const ok = parseStimulusTable(
      'Tháng | Sản lượng\n1 | 120\n2 | 150',
      'Số liệu quý I',
    );
    expect(ok.error).toBeUndefined();
    expect(ok.table).toEqual({
      caption: 'Số liệu quý I',
      headers: ['Tháng', 'Sản lượng'],
      rows: [
        ['1', '120'],
        ['2', '150'],
      ],
    });

    const headerOnly = parseStimulusTable('Tháng | Sản lượng');
    expect(headerOnly.error).toBeDefined();

    const mismatch = parseStimulusTable('Tháng | Sản lượng\n1 | 120 | thừa');
    expect(mismatch.error).toContain('không khớp');
  });

  it('validates content presence, safe figure URLs, and required alt text', () => {
    const emptyErrors = validateGroupDraft(createEmptyGroupDraftState());
    expect(emptyErrors.content).toBeDefined();

    expect(isSafeFigureUrl('https://cdn.example.test/chart.png')).toBe(true);
    expect(isSafeFigureUrl('/assets/diagram.svg')).toBe(true);
    expect(isSafeFigureUrl('http://cdn.example.test/chart.png')).toBe(false);
    expect(isSafeFigureUrl('//evil.example/a.png')).toBe(false);
    expect(isSafeFigureUrl('/\\evil.example/a.png')).toBe(false);
    expect(isSafeFigureUrl('https://cdn.example.test/a.png)oops')).toBe(false);
    expect(isSafeFigureUrl('https://cdn.example.test/a.png\noops')).toBe(false);
    expect(isSafeFigureUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeFigureUrl('data:text/html,hi')).toBe(false);

    const badFigure = validateGroupDraft({
      ...createEmptyGroupDraftState(),
      figureSrc: 'javascript:alert(1)',
      figureAlt: '',
    });
    expect(badFigure.figureSrc).toBeDefined();
    expect(badFigure.figureAlt).toBeDefined();
  });

  it('serializes and parses passage, table, and figure round-trip', () => {
    const state = {
      title: 'Dữ kiện sản lượng',
      passage: 'Đọc thông tin sau và trả lời các câu hỏi từ 1 đến 2.',
      tableCaption: 'Bảng 1',
      tableRowsText: 'Tháng | Giá trị\n1 | 120\n2 | 150',
      figureSrc: 'https://cdn.example.test/output.png',
      figureAlt: 'Biểu đồ cột sản lượng',
      figureCaption: 'Nguồn: Minh họa',
      attachedQuestionIds: [sampleQuestions[0]!.questionId],
    };
    const serialized = serializeStimulusContent(state);
    expect(serialized).toContain('Đọc thông tin sau');
    expect(serialized).toContain('| Tháng | Giá trị |');
    expect(serialized).toContain(
      '![Biểu đồ cột sản lượng](https://cdn.example.test/output.png)',
    );

    const restored = groupDraftFromSerializedContent(state.title, serialized);
    expect(restored.title).toBe(state.title);
    expect(restored.passage).toBe(state.passage);
    expect(restored.tableCaption).toBe('Bảng 1');
    expect(restored.figureSrc).toBe(state.figureSrc);
    expect(restored.figureAlt).toBe(state.figureAlt);
    expect(restored.figureCaption).toBe(state.figureCaption);

    const preview = buildPreviewStimulusGroup(state, 'g1', 2);
    expect(preview.questionOrders).toEqual([1, 2]);
    expect(preview.table?.rows).toHaveLength(2);
    expect(preview.figure?.alt).toBe('Biểu đồ cột sản lượng');
  });
});

describe('T025.3 QuestionGroupForm rendering', () => {
  it('renders shared stimulus preview alongside a multi-question cluster', () => {
    const state = {
      title: 'Phân tích sản lượng quý I',
      passage: 'Cho sản lượng theo tháng với tăng trưởng $r = 25\\%$.',
      tableCaption: 'Bảng sản lượng',
      tableRowsText: 'Tháng | Sản lượng\n1 | 120\n2 | 150',
      figureSrc: 'https://cdn.example.test/q1.png',
      figureAlt: 'Biểu đồ sản lượng quý I',
      figureCaption: 'Số liệu minh họa',
      attachedQuestionIds: sampleQuestions.map((q) => q.questionId),
    };

    const html = renderToStaticMarkup(
      <QuestionGroupForm
        state={state}
        questions={sampleQuestions}
        status="draft"
        onChange={vi.fn()}
        onSubmit={vi.fn()}
        onReset={vi.fn()}
      />,
    );

    expect(html).toContain('Phân tích sản lượng quý I');
    expect(html).toContain('Dùng chung cho 2 câu hỏi');
    expect(html).toContain('Bảng sản lượng');
    expect(html).toContain('Biểu đồ sản lượng quý I');
    expect(html).toContain('Câu 1');
    expect(html).toContain('Câu 2');
  });

  it('displays validation error summary and field errors clearly', () => {
    const html = renderToStaticMarkup(
      <QuestionGroupForm
        state={{
          ...createEmptyGroupDraftState(),
          tableRowsText: 'Chỉ có 1 dòng',
          figureSrc: 'javascript:alert(1)',
        }}
        questions={sampleQuestions}
        status="draft"
        initialErrors={{
          table: 'Bảng số liệu cần ít nhất 1 dòng tiêu đề và 1 dòng dữ liệu.',
          figureSrc: 'Đường dẫn hình không hợp lệ.',
          figureAlt: 'Thiếu alt text.',
        }}
        onChange={vi.fn()}
        onSubmit={vi.fn()}
        onReset={vi.fn()}
      />,
    );

    expect(html).toContain('Vui lòng kiểm tra lại dữ kiện trước khi lưu:');
    expect(html).toContain('Bảng số liệu cần ít nhất 1 dòng tiêu đề');
    expect(html).toContain('Đường dẫn hình không hợp lệ.');
    expect(html).toContain('Thiếu alt text.');
  });
});
