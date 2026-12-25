import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  distributeEqualWeights,
  parseTopicWeight,
  QuestionTopicsEditor,
  validateQuestionTopicRows,
  type QuestionTopicDraftRow,
  type QuestionTopicOption,
} from './question-topics-editor';

const topics: readonly QuestionTopicOption[] = [
  { id: '00000000-0000-4000-8000-000000002601', name: 'Logarit' },
  { id: '00000000-0000-4000-8000-000000002602', name: 'Hàm số' },
  { id: '00000000-0000-4000-8000-000000002603', name: 'Tổ hợp' },
];

describe('T026.1 QuestionTopicsEditor', () => {
  it('validates the Q001-V1 design example (Logarit 0,7 primary; Hàm số 0,3)', () => {
    expect(parseTopicWeight('0,7')).toBeCloseTo(0.7, 6);
    expect(parseTopicWeight('0.3')).toBeCloseTo(0.3, 6);

    const rows: QuestionTopicDraftRow[] = [
      {
        rowId: 'r1',
        topicId: topics[0]!.id,
        weightText: '0,7',
        isPrimary: true,
      },
      {
        rowId: 'r2',
        topicId: topics[1]!.id,
        weightText: '0,3',
        isPrimary: false,
      },
    ];

    const result = validateQuestionTopicRows(rows);
    expect(result.errors).toEqual([]);
    expect(result.assignments).toEqual([
      { topicId: topics[0]!.id, weight: 0.7, isPrimary: true },
      { topicId: topics[1]!.id, weight: 0.3, isPrimary: false },
    ]);

    const html = renderToStaticMarkup(
      <QuestionTopicsEditor
        rows={rows}
        availableTopics={topics}
        onChange={vi.fn()}
      />,
    );
    expect(html).toContain('Logarit');
    expect(html).toContain('Hàm số');
    expect(html).toContain('Tổng trọng số: 1 / 1');
    expect(html).toContain('Chính');
    expect(html).not.toContain('Lỗi trọng số chuyên đề');
  });

  it('surfaces inline validation errors when sum != 1 or primary topic is invalid', () => {
    const badRows: QuestionTopicDraftRow[] = [
      {
        rowId: 'r1',
        topicId: topics[0]!.id,
        weightText: '0.6',
        isPrimary: false,
      },
      {
        rowId: 'r2',
        topicId: topics[1]!.id,
        weightText: '0.3',
        isPrimary: false,
      },
    ];

    const result = validateQuestionTopicRows(badRows);
    expect(result.errors.some((e) => e.includes('chuyên đề chính'))).toBe(true);
    expect(
      result.errors.some((e) => e.includes('Tổng trọng số phải bằng 1')),
    ).toBe(true);

    const html = renderToStaticMarkup(
      <QuestionTopicsEditor
        rows={badRows}
        availableTopics={topics}
        onChange={vi.fn()}
      />,
    );
    expect(html).toContain('Tổng trọng số: 0.9 / 1');
    expect(html).toContain('Lỗi trọng số chuyên đề');
    expect(html).toContain('Phải chọn đúng 1 chuyên đề chính.');
  });

  it('distributes equal weights cleanly to sum to exactly 1.0000', () => {
    const threeRows: QuestionTopicDraftRow[] = topics.map((t, idx) => ({
      rowId: `r${idx + 1}`,
      topicId: t.id,
      weightText: '0',
      isPrimary: idx === 0,
    }));
    const balanced = distributeEqualWeights(threeRows);
    const result = validateQuestionTopicRows(balanced);
    expect(result.errors).toEqual([]);
    expect(balanced[0]?.weightText).toBe('0.3334');
    expect(balanced[1]?.weightText).toBe('0.3333');
    expect(balanced[2]?.weightText).toBe('0.3333');
  });

  it('rejects malformed/empty/negative weights and renders empty/readOnly states cleanly', () => {
    expect(Number.isNaN(parseTopicWeight(''))).toBe(true);
    expect(Number.isNaN(parseTopicWeight('0.7abc'))).toBe(true);
    expect(parseTopicWeight('-0.2')).toBe(-0.2);

    const emptyHtml = renderToStaticMarkup(
      <QuestionTopicsEditor
        rows={[]}
        availableTopics={topics}
        onChange={vi.fn()}
      />,
    );
    expect(emptyHtml).toContain('Chưa gắn chuyên đề nào.');

    const readOnlyHtml = renderToStaticMarkup(
      <QuestionTopicsEditor
        rows={[
          {
            rowId: 'ro-1',
            topicId: topics[0]!.id,
            weightText: '1',
            isPrimary: true,
          },
        ]}
        availableTopics={topics}
        readOnly
        onChange={vi.fn()}
      />,
    );
    expect(readOnlyHtml).toContain('disabled=""');
    expect(readOnlyHtml).not.toContain('+ Thêm chuyên đề');
    expect(readOnlyHtml).not.toContain('>Xóa<');
  });
});
