import type {
  AuthoringQuestion,
  QuestionDifficulty,
  QuestionStatus,
  SaveQuestionDraftBody,
  Subject,
} from '@vact/contracts';
import { isSubjectCode, type SubjectCode } from '../curriculum/topic-route';
import type {
  QuestionOptionLabel,
  QuestionPreviewItem,
  TeacherSolutionData,
} from './question-preview-types';

export const MIN_QUESTION_OPTIONS = 2;
export const MAX_QUESTION_OPTIONS = 8;

const OPTION_LABELS: readonly QuestionOptionLabel[] = [
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
];

export function optionLabelForIndex(index: number): QuestionOptionLabel {
  return OPTION_LABELS[index] ?? 'A';
}

export type DraftOptionItem = {
  id: string;
  content: string;
};

export type QuestionDraftState = {
  subjectId: string;
  difficulty: QuestionDifficulty | '';
  estimatedSecondsText: string;
  content: string;
  options: DraftOptionItem[];
  /** 1-based index into options. */
  correctOptionIndex: number;
  hint: string;
  explanation: string;
};

export const MAX_QUESTION_CONTENT_LENGTH = 20000;
export const MAX_QUESTION_OPTION_LENGTH = 4000;
export const MAX_QUESTION_HINT_LENGTH = 4000;
export const MAX_QUESTION_EXPLANATION_LENGTH = 20000;

export type QuestionDraftErrors = {
  subjectId?: string;
  estimatedSeconds?: string;
  content?: string;
  correctOptionIndex?: string;
  hint?: string;
  explanation?: string;
  options: Record<string, string>;
};

let localOptionSeq = 0;

function createLocalOptionId(): string {
  localOptionSeq += 1;
  return `draft-opt-${localOptionSeq}`;
}

export function createEmptyDraftState(
  defaultSubjectId = '',
): QuestionDraftState {
  return {
    subjectId: defaultSubjectId,
    difficulty: 'medium',
    estimatedSecondsText: '60',
    content: '',
    options: [
      { id: 'draft-opt-init-1', content: '' },
      { id: 'draft-opt-init-2', content: '' },
      { id: 'draft-opt-init-3', content: '' },
      { id: 'draft-opt-init-4', content: '' },
    ],
    correctOptionIndex: 1,
    hint: '',
    explanation: '',
  };
}

export function draftStateFromQuestion(
  question: AuthoringQuestion,
): QuestionDraftState {
  const orderedOptions = [...question.options].sort(
    (a, b) => a.sortOrder - b.sortOrder,
  );
  const options =
    orderedOptions.length >= MIN_QUESTION_OPTIONS
      ? orderedOptions.map((opt) => ({ id: opt.id, content: opt.content }))
      : [
          ...orderedOptions.map((opt) => ({
            id: opt.id,
            content: opt.content,
          })),
          ...Array.from(
            { length: MIN_QUESTION_OPTIONS - orderedOptions.length },
            (_, idx) => ({
              id: `draft-opt-pad-${idx + 1}`,
              content: '',
            }),
          ),
        ];

  const correctIdx =
    question.correctOptionIndex !== null &&
    question.correctOptionIndex >= 1 &&
    question.correctOptionIndex <= options.length
      ? question.correctOptionIndex
      : 1;

  return {
    subjectId: question.subjectId,
    difficulty: question.difficulty ?? '',
    estimatedSecondsText:
      question.estimatedSeconds !== null
        ? String(question.estimatedSeconds)
        : '',
    content: question.content,
    options,
    correctOptionIndex: correctIdx,
    hint: question.hint ?? '',
    explanation: question.explanation ?? '',
  };
}

export function addDraftOption(
  state: QuestionDraftState,
  newId: string = createLocalOptionId(),
): QuestionDraftState {
  if (state.options.length >= MAX_QUESTION_OPTIONS) return state;
  return {
    ...state,
    options: [...state.options, { id: newId, content: '' }],
  };
}

/**
 * Removes an option while enforcing the 2-option floor and shifting the
 * 1-based correctOptionIndex so the previously selected correct option stays
 * selected whenever possible.
 */
export function removeDraftOption(
  state: QuestionDraftState,
  indexToRemove: number,
): QuestionDraftState {
  if (state.options.length <= MIN_QUESTION_OPTIONS) return state;
  if (indexToRemove < 0 || indexToRemove >= state.options.length) return state;

  const nextOptions = state.options.filter((_, idx) => idx !== indexToRemove);
  const removedOneBased = indexToRemove + 1;

  let nextCorrect = state.correctOptionIndex;
  if (removedOneBased < state.correctOptionIndex) {
    nextCorrect = state.correctOptionIndex - 1;
  } else if (removedOneBased === state.correctOptionIndex) {
    nextCorrect = Math.min(state.correctOptionIndex, nextOptions.length);
  }

  return {
    ...state,
    options: nextOptions,
    correctOptionIndex: Math.max(1, nextCorrect),
  };
}

export function updateDraftOptionContent(
  state: QuestionDraftState,
  index: number,
  content: string,
): QuestionDraftState {
  if (index < 0 || index >= state.options.length) return state;
  return {
    ...state,
    options: state.options.map((opt, idx) =>
      idx === index ? { ...opt, content } : opt,
    ),
  };
}

export function validateQuestionDraft(
  state: QuestionDraftState,
): QuestionDraftErrors {
  const errors: QuestionDraftErrors = { options: {} };

  if (!state.subjectId.trim()) {
    errors.subjectId = 'Vui lòng chọn môn học.';
  }

  const trimmedContent = state.content.trim();
  if (!trimmedContent) {
    errors.content = 'Vui lòng nhập nội dung câu hỏi.';
  } else if (trimmedContent.length > MAX_QUESTION_CONTENT_LENGTH) {
    errors.content = `Nội dung câu hỏi tối đa ${MAX_QUESTION_CONTENT_LENGTH} ký tự.`;
  }

  state.options.forEach((option, index) => {
    const trimmedOption = option.content.trim();
    if (!trimmedOption) {
      errors.options[option.id] =
        `Vui lòng nhập nội dung phương án ${optionLabelForIndex(index)}.`;
    } else if (trimmedOption.length > MAX_QUESTION_OPTION_LENGTH) {
      errors.options[option.id] =
        `Phương án ${optionLabelForIndex(index)} tối đa ${MAX_QUESTION_OPTION_LENGTH} ký tự.`;
    }
  });

  if (state.hint.trim().length > MAX_QUESTION_HINT_LENGTH) {
    errors.hint = `Gợi ý tối đa ${MAX_QUESTION_HINT_LENGTH} ký tự.`;
  }

  if (state.explanation.trim().length > MAX_QUESTION_EXPLANATION_LENGTH) {
    errors.explanation = `Lời giải chi tiết tối đa ${MAX_QUESTION_EXPLANATION_LENGTH} ký tự.`;
  }

  if (
    state.options.length < MIN_QUESTION_OPTIONS ||
    state.options.length > MAX_QUESTION_OPTIONS ||
    state.correctOptionIndex < 1 ||
    state.correctOptionIndex > state.options.length
  ) {
    errors.correctOptionIndex = 'Vui lòng chọn một đáp án đúng hợp lệ.';
  }

  const secondsText = state.estimatedSecondsText.trim();
  if (secondsText.length > 0) {
    const parsed = Number(secondsText);
    if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 7200) {
      errors.estimatedSeconds =
        'Thời gian dự kiến phải là số nguyên từ 1 đến 7200 giây.';
    }
  }

  return errors;
}

export function hasQuestionDraftErrors(errors: QuestionDraftErrors): boolean {
  return Boolean(
    errors.subjectId ||
      errors.estimatedSeconds ||
      errors.content ||
      errors.correctOptionIndex ||
      errors.hint ||
      errors.explanation ||
      Object.keys(errors.options).length > 0,
  );
}

export function toSaveQuestionDraftBody(
  state: QuestionDraftState,
): SaveQuestionDraftBody {
  const secondsText = state.estimatedSecondsText.trim();
  return {
    subjectId: state.subjectId.trim(),
    content: state.content.trim(),
    options: state.options.map((opt) => opt.content.trim()),
    correctOptionIndex: state.correctOptionIndex,
    difficulty: state.difficulty || null,
    hint: state.hint.trim() || null,
    explanation: state.explanation.trim() || null,
    estimatedSeconds: secondsText ? Number(secondsText) : null,
  };
}

export type DraftPreviewPayload = {
  question: QuestionPreviewItem;
  solution: TeacherSolutionData;
};

export function toDraftPreviewPayload(
  state: QuestionDraftState,
  subjects: readonly Subject[],
  meta: {
    questionId?: string;
    versionNo?: number;
    status?: QuestionStatus;
  } = {},
): DraftPreviewPayload {
  const selectedSubject = subjects.find((s) => s.id === state.subjectId);
  const subjectCode: SubjectCode = isSubjectCode(selectedSubject?.code)
    ? selectedSubject.code
    : 'math';
  const sectionLabel = selectedSubject?.name ?? 'Chưa chọn môn';
  const secondsText = state.estimatedSecondsText.trim();
  const parsedSeconds = Number(secondsText);
  const estimatedMinutes =
    secondsText && Number.isFinite(parsedSeconds) && parsedSeconds > 0
      ? Math.max(1, Math.round(parsedSeconds / 60))
      : undefined;

  const previewOptions = state.options.map((opt, idx) => ({
    id: opt.id,
    label: optionLabelForIndex(idx),
    content: opt.content.trim() || `Phương án ${optionLabelForIndex(idx)} (chưa nhập nội dung)`,
  }));

  const correctOption =
    previewOptions[state.correctOptionIndex - 1] ?? previewOptions[0];

  return {
    question: {
      id: meta.questionId ?? 'draft-preview',
      versionNumber: meta.versionNo ?? 1,
      status: meta.status ?? 'draft',
      subjectCode,
      sectionLabel,
      difficulty: state.difficulty || undefined,
      // Question-level points are assigned on exams (exam_questions.points, T031).
      points: 10,
      estimatedMinutes,
      prompt: state.content.trim() || 'Nhập nội dung câu hỏi để xem trước tại đây.',
      options: previewOptions,
    },
    solution: {
      correctOptionId: correctOption?.id ?? '',
      hint: state.hint.trim() || undefined,
      explanation:
        state.explanation.trim() || 'Chưa nhập lời giải chi tiết cho câu hỏi này.',
    },
  };
}

export type ValidationSummaryItem = {
  targetId: string;
  message: string;
};

export function collectValidationSummary(
  state: QuestionDraftState,
  errors: QuestionDraftErrors,
): ValidationSummaryItem[] {
  const items: ValidationSummaryItem[] = [];
  if (errors.subjectId) {
    items.push({ targetId: 'question-subject', message: errors.subjectId });
  }
  if (errors.estimatedSeconds) {
    items.push({
      targetId: 'question-estimated-seconds',
      message: errors.estimatedSeconds,
    });
  }
  if (errors.content) {
    items.push({ targetId: 'question-content', message: errors.content });
  }
  state.options.forEach((opt, idx) => {
    const message = errors.options[opt.id];
    if (message) {
      items.push({ targetId: `question-option-${idx}`, message });
    }
  });
  if (errors.correctOptionIndex) {
    items.push({
      targetId: 'question-correct-0',
      message: errors.correctOptionIndex,
    });
  }
  if (errors.hint) {
    items.push({ targetId: 'question-hint', message: errors.hint });
  }
  if (errors.explanation) {
    items.push({
      targetId: 'question-explanation',
      message: errors.explanation,
    });
  }
  return items;
}
