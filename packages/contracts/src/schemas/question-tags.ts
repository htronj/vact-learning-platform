import { z } from 'zod';
import { questionDifficultySchema } from './questions';

export const questionTagNameSchema = z
  .string({ error: 'Tên tag phải là chuỗi.' })
  .trim()
  .min(1, 'Tên tag không được để trống.')
  .max(64, 'Tên tag tối đa 64 ký tự.')
  .refine((value) => !/[\r\n]/.test(value), {
    message: 'Tên tag không được chứa ký tự xuống dòng.',
  });

export type QuestionTagName = z.infer<typeof questionTagNameSchema>;

export const questionTagsListSchema = z
  .array(questionTagNameSchema)
  .max(15, 'Mỗi câu hỏi gắn tối đa 15 tag.')
  .superRefine((tags, ctx) => {
    const seen = new Set<string>();
    tags.forEach((tag, index) => {
      const normalized = tag.toLocaleLowerCase('vi');
      if (seen.has(normalized)) {
        ctx.addIssue({
          code: 'custom',
          path: [index],
          message: 'Không được gắn trùng tag.',
        });
      } else {
        seen.add(normalized);
      }
    });
  });

export type QuestionTagsList = z.infer<typeof questionTagsListSchema>;

export const questionFilterSchema = z
  .object({
    difficulty: questionDifficultySchema.optional(),
    tag: questionTagNameSchema.optional(),
  })
  .strict();

export type QuestionFilter = z.infer<typeof questionFilterSchema>;
