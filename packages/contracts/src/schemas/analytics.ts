import { z } from 'zod';
import { attemptModeSchema, attemptStatusSchema } from './attempts';

export const dashboardScoreItemSchema = z
  .object({
    attemptId: z.string().uuid(),
    examId: z.string().uuid().nullable(),
    examTitle: z.string().nullable(),
    rawScore: z.number().nonnegative(),
    maxScore: z.number().nonnegative(),
    submittedAt: z.string().datetime({ offset: true }).nullable(),
    finalizedAt: z.string().datetime({ offset: true }).nullable(),
  })
  .strict();

export const dashboardSummarySchema = z
  .object({
    totalPracticedQuestions: z.number().int().nonnegative(),
    totalCorrect: z.number().int().nonnegative(),
    totalWrong: z.number().int().nonnegative(),
    totalBlank: z.number().int().nonnegative(),
    overallAccuracy: z.number().min(0).max(100).nullable(),
    streakDays: z.number().int().nonnegative(),
    totalStudySeconds: z.number().int().nonnegative(),
  })
  .strict();

export const dashboardSettingsSchema = z
  .object({
    targetScore: z.number().nonnegative().nullable(),
    examDate: z.string().date().nullable(),
    dailyStudyMinutes: z.number().int().nonnegative().nullable(),
  })
  .strict();

export const dashboardInProgressAttemptSchema = z
  .object({
    attemptId: z.string().uuid(),
    examId: z.string().uuid().nullable(),
    examTitle: z.string().nullable(),
    mode: attemptModeSchema,
    startedAt: z.string().datetime({ offset: true }),
    expiresAt: z.string().datetime({ offset: true }).nullable(),
    answeredCount: z.number().int().nonnegative(),
    totalQuestions: z.number().int().nonnegative(),
  })
  .strict();

export const dashboardSubjectStatSchema = z
  .object({
    subjectId: z.string().uuid(),
    code: z.string().min(1),
    name: z.string().min(1),
    totalAnswered: z.number().int().nonnegative(),
    totalCorrect: z.number().int().nonnegative(),
    totalWrong: z.number().int().nonnegative(),
    totalBlank: z.number().int().nonnegative(),
    accuracy: z.number().min(0).max(100).nullable(),
  })
  .strict();

export const dashboardTopicMasteryItemSchema = z
  .object({
    topicId: z.string().uuid(),
    topicName: z.string().min(1),
    subjectCode: z.string().min(1),
    masteryScore: z.number().min(0).max(100),
    attemptsCount: z.number().int().nonnegative(),
  })
  .strict();

export const dashboardRecentActivityItemSchema = z
  .object({
    attemptId: z.string().uuid(),
    examId: z.string().uuid().nullable(),
    examTitle: z.string().nullable(),
    mode: attemptModeSchema,
    status: attemptStatusSchema,
    startedAt: z.string().datetime({ offset: true }),
    submittedAt: z.string().datetime({ offset: true }).nullable(),
    rawScore: z.number().nonnegative().nullable(),
    maxScore: z.number().nonnegative(),
  })
  .strict();

export const studentDashboardResponseSchema = z
  .object({
    hasData: z.boolean(),
    latestScore: dashboardScoreItemSchema.nullable(),
    highestScore: dashboardScoreItemSchema.nullable(),
    summary: dashboardSummarySchema,
    settings: dashboardSettingsSchema,
    inProgressAttempt: dashboardInProgressAttemptSchema.nullable(),
    subjects: z.array(dashboardSubjectStatSchema),
    strongTopics: z.array(dashboardTopicMasteryItemSchema),
    weakTopics: z.array(dashboardTopicMasteryItemSchema),
    recentActivity: z.array(dashboardRecentActivityItemSchema),
    serverNow: z.string().datetime({ offset: true }),
  })
  .strict();

export type DashboardScoreItem = z.infer<typeof dashboardScoreItemSchema>;
export type DashboardSummary = z.infer<typeof dashboardSummarySchema>;
export type DashboardSettings = z.infer<typeof dashboardSettingsSchema>;
export type DashboardInProgressAttempt = z.infer<
  typeof dashboardInProgressAttemptSchema
>;
export type DashboardSubjectStat = z.infer<typeof dashboardSubjectStatSchema>;
export type DashboardTopicMasteryItem = z.infer<
  typeof dashboardTopicMasteryItemSchema
>;
export type DashboardRecentActivityItem = z.infer<
  typeof dashboardRecentActivityItemSchema
>;
export type StudentDashboardResponse = z.infer<
  typeof studentDashboardResponseSchema
>;

export const analyticsPeriodSchema = z.enum(['day', 'week', 'month', 'all']);
export const analyticsBucketUnitSchema = z.enum(['day', 'week']);

export const analyticsScorePointSchema = z
  .object({
    attemptId: z.string().uuid(),
    examId: z.string().uuid().nullable(),
    examTitle: z.string().nullable(),
    mode: attemptModeSchema,
    rawScore: z.number().nonnegative(),
    maxScore: z.number().nonnegative(),
    recordedAt: z.string().datetime({ offset: true }),
  })
  .strict();

export const analyticsQuestionPointSchema = z
  .object({
    bucketStart: z.string().date(),
    answeredCount: z.number().int().nonnegative(),
    correctCount: z.number().int().nonnegative(),
    wrongCount: z.number().int().nonnegative(),
    blankCount: z.number().int().nonnegative(),
  })
  .strict();

export const studentAnalyticsChartsResponseSchema = z
  .object({
    period: analyticsPeriodSchema,
    bucketUnit: analyticsBucketUnitSchema,
    rangeStart: z.string().date().nullable(),
    rangeEnd: z.string().date(),
    scoreSeries: z.array(analyticsScorePointSchema),
    questionSeries: z.array(analyticsQuestionPointSchema),
    serverNow: z.string().datetime({ offset: true }),
  })
  .strict();

export type AnalyticsPeriod = z.infer<typeof analyticsPeriodSchema>;
export type AnalyticsBucketUnit = z.infer<typeof analyticsBucketUnitSchema>;
export type AnalyticsScorePoint = z.infer<typeof analyticsScorePointSchema>;
export type AnalyticsQuestionPoint = z.infer<
  typeof analyticsQuestionPointSchema
>;
export type StudentAnalyticsChartsResponse = z.infer<
  typeof studentAnalyticsChartsResponseSchema
>;
