import type { AttemptAnswerChange } from './attempt-autosave-queue';
import type { ExamAnswerMap } from './exam-state';

/**
 * Computes autosave mutations for questions whose selected option changed,
 * preserving each question's current flag state.
 */
export function buildAnswerChangeMutations(
  prevAnswers: ExamAnswerMap,
  nextAnswers: ExamAnswerMap,
  markedIds: readonly string[],
): AttemptAnswerChange[] {
  const markedSet = new Set(markedIds);
  const changedIds = new Set<string>([
    ...Object.keys(prevAnswers),
    ...Object.keys(nextAnswers),
  ]);
  const mutations: AttemptAnswerChange[] = [];
  for (const attemptQuestionId of changedIds) {
    const prevOption = prevAnswers[attemptQuestionId] ?? null;
    const nextOption = nextAnswers[attemptQuestionId] ?? null;
    if (prevOption !== nextOption) {
      mutations.push({
        attemptQuestionId,
        selectedOptionId: nextOption,
        isMarked: markedSet.has(attemptQuestionId),
      });
    }
  }
  return mutations;
}

/**
 * Computes autosave mutations for questions whose flag toggled, preserving
 * each question's current selected option (or `null` when unanswered).
 */
export function buildMarkChangeMutations(
  prevMarkedIds: readonly string[],
  nextMarkedIds: readonly string[],
  answers: ExamAnswerMap,
): AttemptAnswerChange[] {
  const prevSet = new Set(prevMarkedIds);
  const nextSet = new Set(nextMarkedIds);
  const changedIds = new Set<string>([...prevSet, ...nextSet]);
  const mutations: AttemptAnswerChange[] = [];
  for (const attemptQuestionId of changedIds) {
    const wasMarked = prevSet.has(attemptQuestionId);
    const isMarked = nextSet.has(attemptQuestionId);
    if (wasMarked !== isMarked) {
      mutations.push({
        attemptQuestionId,
        selectedOptionId: answers[attemptQuestionId] ?? null,
        isMarked,
      });
    }
  }
  return mutations;
}
