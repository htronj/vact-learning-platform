import type { StudentAttemptPayload } from '@vact/contracts';
import { isSubjectCode, type SubjectCode } from '../curriculum/topic-route';
import type { ExamAnswerMap } from './exam-state';
import type {
  ExamAttemptSnapshot,
  ExamOption,
  ExamSection,
  ExamStimulusGroup,
} from './exam-types';

const OPTION_LABELS: readonly ExamOption['label'][] = ['A', 'B', 'C', 'D'];

export interface HydratedAttemptState {
  readonly snapshot: ExamAttemptSnapshot;
  readonly initialAnswers: ExamAnswerMap;
  readonly initialMarkedIds: readonly string[];
  readonly initialRevision: number;
  readonly isLocked: boolean;
}

function normalizeSubjectCode(rawCode: string): SubjectCode {
  const lowered = rawCode.trim().toLowerCase();
  if (isSubjectCode(lowered)) {
    return lowered;
  }
  switch (lowered) {
    case 'vietnamese':
    case 'tieng-viet':
    case 'tieng_viet':
      return 'vi';
    case 'english':
    case 'tieng-anh':
    case 'tieng_anh':
      return 'en';
    case 'mathematics':
    case 'toan':
    case 'toan-hoc':
      return 'math';
    case 'science':
    case 'tu-duy-khoa-hoc':
    case 'khoa-hoc':
      return 'sci';
    default:
      return 'vi';
  }
}

function computeDurationMinutes(
  startedAt: string,
  expiresAt: string | null,
): number {
  if (expiresAt === null) {
    return 0;
  }
  const startMs = Date.parse(startedAt);
  const expiryMs = Date.parse(expiresAt);
  if (!Number.isFinite(startMs) || !Number.isFinite(expiryMs)) {
    return 0;
  }
  return Math.max(0, Math.round((expiryMs - startMs) / 60_000));
}

/**
 * Pure mapper converting a learner-safe `StudentAttemptPayload` into the
 * `ExamRoomShell` snapshot plus acknowledged answers, flags, and revision.
 */
export function hydrateAttemptPayload(
  payload: StudentAttemptPayload,
): HydratedAttemptState {
  const sortedQuestions = [...payload.questions].sort((a, b) => {
    if (a.sortOrder !== b.sortOrder) {
      return a.sortOrder - b.sortOrder;
    }
    return a.attemptQuestionId < b.attemptQuestionId
      ? -1
      : a.attemptQuestionId > b.attemptQuestionId
        ? 1
        : 0;
  });

  const sectionMap = new Map<SubjectCode, ExamSection>();
  const groupMap = new Map<
    string,
    {
      id: string;
      title: string;
      sectionCode: SubjectCode;
      questionOrders: number[];
      passage?: string;
    }
  >();
  const initialAnswers: ExamAnswerMap = {};
  const initialMarkedIds: string[] = [];

  const questions = sortedQuestions.map((question) => {
    const sectionCode = normalizeSubjectCode(question.subjectCode);
    const existingSection = sectionMap.get(sectionCode);
    if (existingSection) {
      existingSection.startOrder = Math.min(
        existingSection.startOrder,
        question.sortOrder,
      );
      existingSection.endOrder = Math.max(
        existingSection.endOrder,
        question.sortOrder,
      );
    } else {
      sectionMap.set(sectionCode, {
        code: sectionCode,
        name: question.subjectName,
        startOrder: question.sortOrder,
        endOrder: question.sortOrder,
      });
    }

    if (question.groupVersionId) {
      const existing = groupMap.get(question.groupVersionId);
      if (existing) {
        existing.questionOrders.push(question.sortOrder);
      } else {
        groupMap.set(question.groupVersionId, {
          id: question.groupVersionId,
          title: question.groupTitle ?? 'Dữ kiện chung',
          sectionCode,
          questionOrders: [question.sortOrder],
          passage: question.groupContent ?? undefined,
        });
      }
    }

    const options: ExamOption[] = question.options.map((option, index) => ({
      id: option.id,
      label: OPTION_LABELS[index] ?? 'D',
      content: option.content,
    }));

    if (
      question.selectedOptionId !== null &&
      options.some((option) => option.id === question.selectedOptionId)
    ) {
      initialAnswers[question.attemptQuestionId] = question.selectedOptionId;
    }

    if (question.isMarked) {
      initialMarkedIds.push(question.attemptQuestionId);
    }

    return {
      id: question.attemptQuestionId,
      order: question.sortOrder,
      sectionCode,
      groupId: question.groupVersionId,
      prompt: question.content,
      options,
    };
  });

  const sections: ExamSection[] = Array.from(sectionMap.values());
  const groups: ExamStimulusGroup[] = Array.from(groupMap.values());

  return {
    snapshot: {
      attemptId: payload.attemptId,
      title: payload.examTitle ?? 'Lượt làm bài V-ACT',
      mode: payload.mode === 'EXAM' ? 'exam' : 'practice',
      durationMinutes: computeDurationMinutes(
        payload.startedAt,
        payload.expiresAt,
      ),
      maxScore: payload.maxScore,
      serverNow: payload.serverNow,
      expiresAt: payload.expiresAt,
      isSample: false,
      sections,
      groups,
      questions,
    },
    initialAnswers,
    initialMarkedIds,
    initialRevision: payload.revision,
    isLocked: payload.status !== 'IN_PROGRESS',
  };
}
