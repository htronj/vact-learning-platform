import { z } from 'zod';

const WEIGHT_SUM_EPSILON = 1e-9;

export const questionTopicAssignmentSchema = z
  .object({
    topicId: z.string().uuid('Mã chuyên đề không hợp lệ.'),
    weight: z
      .number({ error: 'Trọng số phải là số hữu hạn.' })
      .gt(0, 'Trọng số phải lớn hơn 0.')
      .max(1, 'Trọng số không được vượt quá 1.'),
    isPrimary: z.boolean({
      error: 'Trạng thái chuyên đề chính phải là kiểu boolean.',
    }),
  })
  .strict();

export type QuestionTopicAssignment = z.infer<
  typeof questionTopicAssignmentSchema
>;

export const questionTopicAssignmentsSchema = z
  .array(questionTopicAssignmentSchema)
  .min(1, 'Chọn ít nhất 1 chuyên đề cho câu hỏi.')
  .max(10, 'Mỗi câu hỏi chỉ gắn tối đa 10 chuyên đề.')
  .superRefine((items, ctx) => {
    if (items.length === 0) return;

    const seenTopicIds = new Set<string>();
    let primaryCount = 0;
    let totalWeight = 0;

    items.forEach((item, index) => {
      const normalizedTopicId = item.topicId.toLowerCase();
      if (seenTopicIds.has(normalizedTopicId)) {
        ctx.addIssue({
          code: 'custom',
          path: [index, 'topicId'],
          message: 'Không được chọn trùng chuyên đề.',
        });
      } else {
        seenTopicIds.add(normalizedTopicId);
      }

      if (item.isPrimary) {
        primaryCount += 1;
      }
      totalWeight += item.weight;
    });

    if (primaryCount !== 1) {
      ctx.addIssue({
        code: 'custom',
        path: [],
        message:
          primaryCount === 0
            ? 'Phải chọn đúng 1 chuyên đề chính.'
            : 'Chỉ được chọn 1 chuyên đề chính.',
      });
    }

    if (Math.abs(totalWeight - 1) > WEIGHT_SUM_EPSILON) {
      const formattedTotal = Number(totalWeight.toFixed(6));
      ctx.addIssue({
        code: 'custom',
        path: [],
        message:
          formattedTotal === 1
            ? 'Tổng trọng số phải bằng 1.'
            : `Tổng trọng số phải bằng 1 (hiện tại: ${formattedTotal}).`,
      });
    }
  });

export type QuestionTopicAssignments = z.infer<
  typeof questionTopicAssignmentsSchema
>;
