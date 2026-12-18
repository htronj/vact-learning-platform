import { createLessonSchema } from '@vact/contracts';
import { describe, expect, it } from 'vitest';
import {
  applySnippet,
  emptyLessonForm,
  lessonFormSchema,
  toFormValues,
  toLessonInput,
} from './lesson-form';

const topicId = '00000000-0000-4000-8000-000000001702';
const valid = {
  ...emptyLessonForm,
  subjectId: '00000000-0000-4000-8000-000000000103',
  topicId,
  title: '  Khoảng cách  ',
  content: 'Cho $f(x) = x^2 - 4x + 3$.',
};

const messages = (values: unknown) => {
  const result = lessonFormSchema.safeParse(values);
  return result.success
    ? {}
    : Object.fromEntries(
        result.error.issues.map((issue) => [issue.path[0], issue.message]),
      );
};

describe('T019.4 lesson form schema', () => {
  it('reports Vietnamese messages for each invalid field', () => {
    expect(messages(emptyLessonForm)).toEqual({
      subjectId: 'Chọn môn học.',
      topicId: 'Chọn chuyên đề.',
      title: 'Nhập tiêu đề bài giảng.',
    });
    expect(messages({ ...valid, title: '   ' }).title).toBe(
      'Nhập tiêu đề bài giảng.',
    );
    expect(messages({ ...valid, title: 'x'.repeat(301) }).title).toMatch(/300/);
    for (const sortOrder of ['0', '-1', '1.5', 'abc', '', '1234567890']) {
      expect(messages({ ...valid, sortOrder }).sortOrder).toBe(
        'Thứ tự là số nguyên dương.',
      );
    }
    expect(messages({ ...valid, content: 'a\u0000b' }).content).toMatch(
      /không hợp lệ/,
    );
  });

  it('turns form values into the API input the contract accepts', () => {
    const input = toLessonInput(lessonFormSchema.parse(valid));
    expect(input).toEqual({
      topicId,
      title: 'Khoảng cách',
      content: 'Cho $f(x) = x^2 - 4x + 3$.',
      lessonType: null,
      sortOrder: 1,
    });
    expect(createLessonSchema.safeParse(input).success).toBe(true);
    expect(
      toLessonInput({ ...valid, content: '  \n', lessonType: ' Lý thuyết ' }),
    ).toMatchObject({ content: null, lessonType: 'Lý thuyết' });
  });

  it('round-trips a saved lesson into the form', () => {
    const values = toFormValues(
      {
        id: '00000000-0000-4000-8000-000000001901',
        topicId,
        title: 'Bài 1',
        content: null,
        lessonType: null,
        sortOrder: 3,
        status: 'draft',
        createdBy: '00000000-0000-4000-8000-000000000003',
        createdAt: '2026-12-18T00:00:00Z',
        updatedAt: '2026-12-18T00:00:00Z',
      },
      valid.subjectId,
    );
    expect(values).toEqual({
      subjectId: valid.subjectId,
      topicId,
      title: 'Bài 1',
      lessonType: '',
      sortOrder: '3',
      content: '',
    });
  });

  it('wraps the selection with Markdown and LaTeX snippets', () => {
    expect(applySnippet('a x b', 2, 3, 'inlineMath')).toEqual({
      text: 'a $x$ b',
      start: 3,
      end: 4,
    });
    expect(applySnippet('', 0, 0, 'blockMath').text).toBe('\n$$\n\n$$\n');
    expect(applySnippet('ab', 2, 2, 'bold')).toEqual({
      text: 'ab****',
      start: 4,
      end: 4,
    });
  });
});
