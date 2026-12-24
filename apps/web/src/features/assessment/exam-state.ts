import type { ExamQuestion } from './exam-types';

/** Map from questionId to the selected optionId (single-choice V-ACT items). */
export type ExamAnswerMap = Record<string, string>;

/** Map from questionId to optionIds struck through by the learner. */
export type ExamEliminatedMap = Record<string, readonly string[]>;

/** Selects or replaces the learner's chosen option for a question. */
export function selectAnswer(
  answers: ExamAnswerMap,
  questionId: string,
  optionId: string,
): ExamAnswerMap {
  if (answers[questionId] === optionId) return answers;
  return { ...answers, [questionId]: optionId };
}

/** Clears the learner's selection so the question returns to unanswered. */
export function clearAnswer(
  answers: ExamAnswerMap,
  questionId: string,
): ExamAnswerMap {
  if (!(questionId in answers)) return answers;
  const next = { ...answers };
  delete next[questionId];
  return next;
}

/** Removes an option from the eliminated list when the learner selects it. */
export function removeEliminatedOption(
  eliminated: ExamEliminatedMap,
  questionId: string,
  optionId: string,
): ExamEliminatedMap {
  const list = eliminated[questionId];
  if (!list || !list.includes(optionId)) return eliminated;
  const filtered = list.filter((id) => id !== optionId);
  if (filtered.length === 0) {
    const next = { ...eliminated };
    delete next[questionId];
    return next;
  }
  return { ...eliminated, [questionId]: filtered };
}

/** Toggles strikethrough elimination for an option independently of answers. */
export function toggleEliminatedOption(
  eliminated: ExamEliminatedMap,
  questionId: string,
  optionId: string,
): ExamEliminatedMap {
  const existing = eliminated[questionId] ?? [];
  if (existing.includes(optionId)) {
    return removeEliminatedOption(eliminated, questionId, optionId);
  }
  return { ...eliminated, [questionId]: [...existing, optionId] };
}

/** Toggles the review flag for a question independently of its answer state. */
export function toggleMarkedQuestion(
  markedIds: readonly string[],
  questionId: string,
): string[] {
  return markedIds.includes(questionId)
    ? markedIds.filter((id) => id !== questionId)
    : [...markedIds, questionId];
}

export type ExamAnswerDraft = {
  questionId: string;
  selectedOptionId: string | null;
  isMarked: boolean;
};

/** Returns independent answered and marked (`is_marked`) flags for a question. */
export function getQuestionMarkState(
  question: ExamQuestion,
  answers: ExamAnswerMap,
  markedIds: readonly string[],
): { isAnswered: boolean; isMarked: boolean } {
  const selectedId = answers[question.id];
  const isAnswered =
    Boolean(selectedId) &&
    question.options.some((option) => option.id === selectedId);
  return {
    isAnswered,
    isMarked: markedIds.includes(question.id),
  };
}

/**
 * Serializes active answers and independent review flags (`is_marked`) so
 * flagged unanswered questions persist `{ selectedOptionId: null, isMarked: true }`.
 */
export function buildExamAnswerDrafts(
  questions: readonly ExamQuestion[],
  answers: ExamAnswerMap,
  markedIds: readonly string[],
): ExamAnswerDraft[] {
  const markedSet = new Set(markedIds);
  const drafts: ExamAnswerDraft[] = [];

  for (const question of questions) {
    const rawSelected = answers[question.id];
    const selectedOptionId =
      rawSelected && question.options.some((opt) => opt.id === rawSelected)
        ? rawSelected
        : null;
    const isMarked = markedSet.has(question.id);

    if (selectedOptionId !== null || isMarked) {
      drafts.push({
        questionId: question.id,
        selectedOptionId,
        isMarked,
      });
    }
  }

  return drafts;
}

/** Counts how many questions in the snapshot have a valid selected option. */
export function countAnsweredQuestions(
  questions: readonly ExamQuestion[],
  answers: ExamAnswerMap,
): number {
  let count = 0;
  for (const question of questions) {
    const selectedId = answers[question.id];
    if (
      selectedId &&
      question.options.some((option) => option.id === selectedId)
    ) {
      count += 1;
    }
  }
  return count;
}

export type ExamProgressSummary = {
  answeredCount: number;
  unansweredCount: number;
  totalCount: number;
  percent: number;
};

/** Computes answered/unanswered counts and completion percentage for an attempt. */
export function getExamProgress(
  questions: readonly ExamQuestion[],
  answers: ExamAnswerMap,
): ExamProgressSummary {
  const totalCount = questions.length;
  const answeredCount = countAnsweredQuestions(questions, answers);
  const unansweredCount = totalCount - answeredCount;
  const percent =
    totalCount > 0 ? Math.round((answeredCount * 100) / totalCount) : 0;
  return { answeredCount, unansweredCount, totalCount, percent };
}

/** Returns the previous or next question order in snapshot sequence, or null at bounds. */
export function getAdjacentQuestionOrder(
  questions: readonly ExamQuestion[],
  currentOrder: number,
  direction: 'prev' | 'next',
): number | null {
  const index = questions.findIndex((item) => item.order === currentOrder);
  if (index === -1) return questions[0]?.order ?? null;
  const targetIndex = direction === 'next' ? index + 1 : index - 1;
  return questions[targetIndex]?.order ?? null;
}

/** Finds the next unanswered question after currentOrder, wrapping to the start. */
export function getNextUnansweredOrder(
  questions: readonly ExamQuestion[],
  answers: ExamAnswerMap,
  currentOrder: number,
): number | null {
  if (questions.length === 0) return null;
  const currentIndex = questions.findIndex((item) => item.order === currentOrder);
  const startIndex = currentIndex >= 0 ? currentIndex + 1 : 0;

  for (let offset = 0; offset < questions.length; offset += 1) {
    const candidate = questions[(startIndex + offset) % questions.length]!;
    const selected = answers[candidate.id];
    const hasValidAnswer =
      Boolean(selected) &&
      candidate.options.some((option) => option.id === selected);
    if (!hasValidAnswer && candidate.order !== currentOrder) {
      return candidate.order;
    }
  }
  return null;
}

export type ShortcutKeyEvent = {
  key: string;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  repeat?: boolean;
  targetTagName?: string;
  targetEditable?: boolean;
};

/**
 * Resolves safe exam question navigation shortcuts (`[` previous, `]` next).
 * Ignores modifier combinations, editable targets, and open modal dialogs so
 * shortcuts never collide with browser history or radio-group arrow keys.
 */
export function resolveExamNavShortcut(
  event: ShortcutKeyEvent,
  options: { dialogOpen?: boolean } = {},
): 'prev' | 'next' | null {
  if (options.dialogOpen) return null;
  if (event.altKey || event.ctrlKey || event.metaKey) return null;
  const tag = event.targetTagName?.toUpperCase();
  if (
    event.targetEditable ||
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT'
  ) {
    return null;
  }
  if (event.key === '[') return 'prev';
  if (event.key === ']') return 'next';
  return null;
}

/**
 * Resolves the keyboard shortcut (`F`) to toggle `is_marked` on the active
 * question. Ignores Ctrl/Alt/Meta so browser find (`Ctrl+F`) is untouched.
 */
export function resolveExamMarkShortcut(
  event: ShortcutKeyEvent,
  options: { dialogOpen?: boolean; locked?: boolean } = {},
): boolean {
  if (options.dialogOpen || options.locked || event.repeat) return false;
  if (event.altKey || event.ctrlKey || event.metaKey) return false;
  const tag = event.targetTagName?.toUpperCase();
  if (
    event.targetEditable ||
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT'
  ) {
    return false;
  }
  return event.key === 'f' || event.key === 'F';
}
