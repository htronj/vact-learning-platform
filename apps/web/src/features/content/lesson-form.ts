import type { CreateLesson, Lesson } from '@vact/contracts';
import { z } from 'zod';

const noNul = (value: string) => !value.includes('\u0000');

/** Form values are strings so inputs stay controlled; toLessonInput converts them. */
export const lessonFormSchema = z.object({
  subjectId: z.string().min(1, 'Chọn môn học.'),
  topicId: z.string().min(1, 'Chọn chuyên đề.'),
  title: z
    .string()
    .trim()
    .min(1, 'Nhập tiêu đề bài giảng.')
    .max(300, 'Tiêu đề tối đa 300 ký tự.')
    .refine(noNul, 'Tiêu đề có ký tự không hợp lệ.'),
  lessonType: z
    .string()
    .trim()
    .max(50, 'Loại bài tối đa 50 ký tự.')
    .refine(noNul, 'Loại bài có ký tự không hợp lệ.'),
  sortOrder: z
    .string()
    .trim()
    .regex(/^[1-9]\d{0,8}$/, 'Thứ tự là số nguyên dương.'),
  content: z
    .string()
    .max(200_000, 'Nội dung tối đa 200.000 ký tự.')
    .refine(noNul, 'Nội dung có ký tự không hợp lệ.'),
});

export type LessonFormValues = z.infer<typeof lessonFormSchema>;

export const emptyLessonForm: LessonFormValues = {
  subjectId: '',
  topicId: '',
  title: '',
  lessonType: '',
  sortOrder: '1',
  content: '',
};

export function toLessonInput(values: LessonFormValues): CreateLesson {
  const content = values.content.trim() ? values.content : null;
  const lessonType = values.lessonType.trim() || null;
  return {
    topicId: values.topicId,
    title: values.title.trim(),
    content,
    lessonType,
    sortOrder: Number(values.sortOrder),
  };
}

export function toFormValues(
  lesson: Lesson,
  subjectId: string,
): LessonFormValues {
  return {
    subjectId,
    topicId: lesson.topicId,
    title: lesson.title,
    lessonType: lesson.lessonType ?? '',
    sortOrder: String(lesson.sortOrder),
    content: lesson.content ?? '',
  };
}

/** Markdown and LaTeX snippets the editor toolbar can insert. */
export const snippets = {
  heading: { label: 'Tiêu đề mục', before: '## ', after: '' },
  bold: { label: 'In đậm', before: '**', after: '**' },
  list: { label: 'Danh sách', before: '- ', after: '' },
  inlineMath: { label: 'Công thức trong dòng', before: '$', after: '$' },
  blockMath: {
    label: 'Công thức riêng dòng',
    before: '\n$$\n',
    after: '\n$$\n',
  },
} as const;

export type SnippetName = keyof typeof snippets;

/** Wraps the selection (or inserts at the caret) and returns the new caret range. */
export function applySnippet(
  text: string,
  start: number,
  end: number,
  name: SnippetName,
) {
  const { before, after } = snippets[name];
  const selected = text.slice(start, end);
  const next =
    text.slice(0, start) + before + selected + after + text.slice(end);
  const caret = start + before.length;
  return { text: next, start: caret, end: caret + selected.length };
}
