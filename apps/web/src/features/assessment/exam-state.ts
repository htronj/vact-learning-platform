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
