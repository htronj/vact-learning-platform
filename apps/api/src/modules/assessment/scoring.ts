/**
 * Pure assessment scoring domain rules (independent of Hono and Supabase).
 * Sums points in integer hundredths to avoid IEEE-754 floating-point drift on
 * decimal weights (matching PostgreSQL `numeric(6,2)` / `numeric(8,2)`).
 */

export type GradedOutcome = 'correct' | 'wrong' | 'blank';

export interface ScorableQuestion {
  readonly id: string;
  readonly points: number;
  readonly optionIds: readonly string[];
  readonly correctOptionId: string | null | undefined;
}

export interface ScorableAnswer {
  readonly attemptQuestionId: string;
  readonly selectedOptionId: string | null;
}

export interface GradedAttemptItem {
  readonly attemptQuestionId: string;
  readonly selectedOptionId: string | null;
  readonly outcome: GradedOutcome;
  readonly isCorrect: boolean;
  readonly awardedPoints: number;
}

export interface GradedAttemptSummary {
  readonly rawScore: number;
  readonly maxScore: number;
  readonly correctCount: number;
  readonly wrongCount: number;
  readonly blankCount: number;
  readonly items: readonly GradedAttemptItem[];
}

export class AttemptScoringError extends Error {
  constructor(
    readonly code:
      | 'EMPTY_ATTEMPT'
      | 'MISSING_ANSWER_KEY'
      | 'DUPLICATE_QUESTION'
      | 'DUPLICATE_ANSWER'
      | 'UNKNOWN_QUESTION'
      | 'INVALID_POINTS'
      | 'INVALID_OPTION',
    message: string,
  ) {
    super(message);
    this.name = 'AttemptScoringError';
  }
}

function toHundredths(points: number, questionId: string): number {
  if (!Number.isFinite(points) || points <= 0) {
    throw new AttemptScoringError(
      'INVALID_POINTS',
      `Question ${questionId} has invalid points: ${points}`,
    );
  }
  const rounded = Math.round(points * 100);
  if (
    !Number.isSafeInteger(rounded) ||
    rounded <= 0 ||
    rounded / 100 !== points
  ) {
    throw new AttemptScoringError(
      'INVALID_POINTS',
      `Question ${questionId} points must be positive with at most 2 decimal places: ${points}`,
    );
  }
  return rounded;
}

/**
 * Grades a snapshot of questions against submitted answers using integer-scaled
 * hundredths. Untouched questions (absent from `answers`) count as `blank`
 * with `isCorrect: false` and `awardedPoints: 0`, matching `api.submit_attempt`.
 */
export function gradeAttemptAnswers(
  questions: readonly ScorableQuestion[],
  answers: readonly ScorableAnswer[],
): GradedAttemptSummary {
  if (questions.length === 0) {
    throw new AttemptScoringError(
      'EMPTY_ATTEMPT',
      'Attempt snapshot contains no questions',
    );
  }

  const questionMap = new Map<string, ScorableQuestion>();
  for (const question of questions) {
    if (questionMap.has(question.id)) {
      throw new AttemptScoringError(
        'DUPLICATE_QUESTION',
        `Duplicate question in snapshot: ${question.id}`,
      );
    }
    questionMap.set(question.id, question);
  }

  const answerMap = new Map<string, string | null>();
  for (const answer of answers) {
    if (!questionMap.has(answer.attemptQuestionId)) {
      throw new AttemptScoringError(
        'UNKNOWN_QUESTION',
        `Answer references unknown attempt question: ${answer.attemptQuestionId}`,
      );
    }
    if (answerMap.has(answer.attemptQuestionId)) {
      throw new AttemptScoringError(
        'DUPLICATE_ANSWER',
        `Duplicate answer for attempt question: ${answer.attemptQuestionId}`,
      );
    }
    answerMap.set(answer.attemptQuestionId, answer.selectedOptionId);
  }

  let maxHundredths = 0;
  let rawHundredths = 0;
  let correctCount = 0;
  let wrongCount = 0;
  let blankCount = 0;
  const items: GradedAttemptItem[] = [];

  for (const question of questions) {
    const pointHundredths = toHundredths(question.points, question.id);
    maxHundredths += pointHundredths;

    const validOptions = new Set(question.optionIds);
    if (
      !question.correctOptionId ||
      !validOptions.has(question.correctOptionId)
    ) {
      throw new AttemptScoringError(
        'MISSING_ANSWER_KEY',
        `Question ${question.id} is missing a valid answer key`,
      );
    }

    const selectedOptionId = answerMap.get(question.id) ?? null;
    if (selectedOptionId === null) {
      blankCount += 1;
      items.push({
        attemptQuestionId: question.id,
        selectedOptionId: null,
        outcome: 'blank',
        isCorrect: false,
        awardedPoints: 0,
      });
      continue;
    }

    if (!validOptions.has(selectedOptionId)) {
      throw new AttemptScoringError(
        'INVALID_OPTION',
        `Selected option ${selectedOptionId} does not belong to question ${question.id}`,
      );
    }

    if (selectedOptionId === question.correctOptionId) {
      correctCount += 1;
      rawHundredths += pointHundredths;
      items.push({
        attemptQuestionId: question.id,
        selectedOptionId,
        outcome: 'correct',
        isCorrect: true,
        awardedPoints: pointHundredths / 100,
      });
    } else {
      wrongCount += 1;
      items.push({
        attemptQuestionId: question.id,
        selectedOptionId,
        outcome: 'wrong',
        isCorrect: false,
        awardedPoints: 0,
      });
    }
  }

  return {
    rawScore: rawHundredths / 100,
    maxScore: maxHundredths / 100,
    correctCount,
    wrongCount,
    blankCount,
    items,
  };
}
