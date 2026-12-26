/**
 * Immutable hand-calculated 5-question scoring fixtures for T038.1.
 * Every `expected` block holds literal numbers verified independently by hand
 * (see `docs/T038.1-Bang-diem-mau-tinh-tay.md`) and MUST NOT be computed from
 * the scoring function under test.
 */

export type ScoringOutcome = 'correct' | 'wrong' | 'blank';

export interface ScoringFixtureQuestion {
  readonly id: string;
  readonly sortOrder: number;
  readonly points: number;
  readonly optionIds: readonly [string, string, string, string];
  readonly correctOptionId: string;
}

export interface ScoringFixtureAnswerInput {
  readonly attemptQuestionId: string;
  readonly selectedOptionId: string | null;
}

export interface ScoringFixtureExpectedItem {
  readonly attemptQuestionId: string;
  readonly selectedOptionId: string | null;
  readonly outcome: ScoringOutcome;
  readonly isCorrect: boolean;
  readonly awardedPoints: number;
}

export interface ScoringFixtureExpectedSummary {
  readonly rawScore: number;
  readonly maxScore: number;
  readonly correctCount: number;
  readonly wrongCount: number;
  readonly blankCount: number;
  readonly items: readonly ScoringFixtureExpectedItem[];
}

export interface ScoringFixtureScenario {
  readonly id: string;
  readonly description: string;
  readonly answers: readonly ScoringFixtureAnswerInput[];
  readonly expected: ScoringFixtureExpectedSummary;
}

export interface ScoringFixtureExam {
  readonly id: string;
  readonly label: string;
  readonly mode: 'EXAM' | 'TOPIC_PRACTICE';
  readonly expectedMaxScore: number;
  readonly questions: readonly ScoringFixtureQuestion[];
  readonly scenarios: readonly ScoringFixtureScenario[];
}

function makeQuestion(
  prefix: string,
  index: number,
  points: number,
  correctOptionIndex: 0 | 1 | 2 | 3,
): ScoringFixtureQuestion {
  const qHex = String(index).padStart(2, '0');
  const optionIds = [
    `00000000-0000-4000-8000-${prefix}${qHex}0001`,
    `00000000-0000-4000-8000-${prefix}${qHex}0002`,
    `00000000-0000-4000-8000-${prefix}${qHex}0003`,
    `00000000-0000-4000-8000-${prefix}${qHex}0004`,
  ] as const;

  return {
    id: `00000000-0000-4000-8000-${prefix}${qHex}0000`,
    sortOrder: index,
    points,
    optionIds,
    correctOptionId: optionIds[correctOptionIndex],
  };
}

const UQ = [
  makeQuestion('380100', 1, 10, 0), // Q1: 10 pts, key A (idx 0)
  makeQuestion('380100', 2, 10, 1), // Q2: 10 pts, key B (idx 1)
  makeQuestion('380100', 3, 10, 2), // Q3: 10 pts, key C (idx 2)
  makeQuestion('380100', 4, 10, 3), // Q4: 10 pts, key D (idx 3)
  makeQuestion('380100', 5, 10, 0), // Q5: 10 pts, key A (idx 0)
] as const;

/**
 * 5-question uniform mock exam slice: 5 x 10.00 = 50.00 max points.
 * Matches V-ACT full-mock per-question point weight (10 points each).
 */
export const UNIFORM_FIVE_QUESTION_EXAM: ScoringFixtureExam = {
  id: 'uniform-5q-mock',
  label: 'Đề mẫu 5 câu đồng điểm (10 điểm/câu)',
  mode: 'EXAM',
  expectedMaxScore: 50,
  questions: UQ,
  scenarios: [
    {
      id: 'mixed_2c_2w_1b',
      description: '2 đúng (Q1, Q3), 2 sai (Q2, Q4), 1 bỏ trống (Q5)',
      answers: [
        { attemptQuestionId: UQ[0].id, selectedOptionId: UQ[0].optionIds[0] },
        { attemptQuestionId: UQ[1].id, selectedOptionId: UQ[1].optionIds[0] },
        { attemptQuestionId: UQ[2].id, selectedOptionId: UQ[2].optionIds[2] },
        { attemptQuestionId: UQ[3].id, selectedOptionId: UQ[3].optionIds[1] },
        { attemptQuestionId: UQ[4].id, selectedOptionId: null },
      ],
      expected: {
        rawScore: 20,
        maxScore: 50,
        correctCount: 2,
        wrongCount: 2,
        blankCount: 1,
        items: [
          {
            attemptQuestionId: UQ[0].id,
            selectedOptionId: UQ[0].optionIds[0],
            outcome: 'correct',
            isCorrect: true,
            awardedPoints: 10,
          },
          {
            attemptQuestionId: UQ[1].id,
            selectedOptionId: UQ[1].optionIds[0],
            outcome: 'wrong',
            isCorrect: false,
            awardedPoints: 0,
          },
          {
            attemptQuestionId: UQ[2].id,
            selectedOptionId: UQ[2].optionIds[2],
            outcome: 'correct',
            isCorrect: true,
            awardedPoints: 10,
          },
          {
            attemptQuestionId: UQ[3].id,
            selectedOptionId: UQ[3].optionIds[1],
            outcome: 'wrong',
            isCorrect: false,
            awardedPoints: 0,
          },
          {
            attemptQuestionId: UQ[4].id,
            selectedOptionId: null,
            outcome: 'blank',
            isCorrect: false,
            awardedPoints: 0,
          },
        ],
      },
    },
    {
      id: 'all_correct',
      description: '5 đúng, 0 sai, 0 bỏ trống',
      answers: [
        { attemptQuestionId: UQ[0].id, selectedOptionId: UQ[0].optionIds[0] },
        { attemptQuestionId: UQ[1].id, selectedOptionId: UQ[1].optionIds[1] },
        { attemptQuestionId: UQ[2].id, selectedOptionId: UQ[2].optionIds[2] },
        { attemptQuestionId: UQ[3].id, selectedOptionId: UQ[3].optionIds[3] },
        { attemptQuestionId: UQ[4].id, selectedOptionId: UQ[4].optionIds[0] },
      ],
      expected: {
        rawScore: 50,
        maxScore: 50,
        correctCount: 5,
        wrongCount: 0,
        blankCount: 0,
        items: [
          {
            attemptQuestionId: UQ[0].id,
            selectedOptionId: UQ[0].optionIds[0],
            outcome: 'correct',
            isCorrect: true,
            awardedPoints: 10,
          },
          {
            attemptQuestionId: UQ[1].id,
            selectedOptionId: UQ[1].optionIds[1],
            outcome: 'correct',
            isCorrect: true,
            awardedPoints: 10,
          },
          {
            attemptQuestionId: UQ[2].id,
            selectedOptionId: UQ[2].optionIds[2],
            outcome: 'correct',
            isCorrect: true,
            awardedPoints: 10,
          },
          {
            attemptQuestionId: UQ[3].id,
            selectedOptionId: UQ[3].optionIds[3],
            outcome: 'correct',
            isCorrect: true,
            awardedPoints: 10,
          },
          {
            attemptQuestionId: UQ[4].id,
            selectedOptionId: UQ[4].optionIds[0],
            outcome: 'correct',
            isCorrect: true,
            awardedPoints: 10,
          },
        ],
      },
    },
    {
      id: 'all_wrong',
      description: '0 đúng, 5 sai, 0 bỏ trống',
      answers: [
        { attemptQuestionId: UQ[0].id, selectedOptionId: UQ[0].optionIds[1] },
        { attemptQuestionId: UQ[1].id, selectedOptionId: UQ[1].optionIds[2] },
        { attemptQuestionId: UQ[2].id, selectedOptionId: UQ[2].optionIds[3] },
        { attemptQuestionId: UQ[3].id, selectedOptionId: UQ[3].optionIds[0] },
        { attemptQuestionId: UQ[4].id, selectedOptionId: UQ[4].optionIds[2] },
      ],
      expected: {
        rawScore: 0,
        maxScore: 50,
        correctCount: 0,
        wrongCount: 5,
        blankCount: 0,
        items: [
          {
            attemptQuestionId: UQ[0].id,
            selectedOptionId: UQ[0].optionIds[1],
            outcome: 'wrong',
            isCorrect: false,
            awardedPoints: 0,
          },
          {
            attemptQuestionId: UQ[1].id,
            selectedOptionId: UQ[1].optionIds[2],
            outcome: 'wrong',
            isCorrect: false,
            awardedPoints: 0,
          },
          {
            attemptQuestionId: UQ[2].id,
            selectedOptionId: UQ[2].optionIds[3],
            outcome: 'wrong',
            isCorrect: false,
            awardedPoints: 0,
          },
          {
            attemptQuestionId: UQ[3].id,
            selectedOptionId: UQ[3].optionIds[0],
            outcome: 'wrong',
            isCorrect: false,
            awardedPoints: 0,
          },
          {
            attemptQuestionId: UQ[4].id,
            selectedOptionId: UQ[4].optionIds[2],
            outcome: 'wrong',
            isCorrect: false,
            awardedPoints: 0,
          },
        ],
      },
    },
    {
      id: 'all_blank',
      description: '0 đúng, 0 sai, 5 bỏ trống',
      answers: [
        { attemptQuestionId: UQ[0].id, selectedOptionId: null },
        { attemptQuestionId: UQ[1].id, selectedOptionId: null },
        { attemptQuestionId: UQ[2].id, selectedOptionId: null },
        { attemptQuestionId: UQ[3].id, selectedOptionId: null },
        { attemptQuestionId: UQ[4].id, selectedOptionId: null },
      ],
      expected: {
        rawScore: 0,
        maxScore: 50,
        correctCount: 0,
        wrongCount: 0,
        blankCount: 5,
        items: [
          {
            attemptQuestionId: UQ[0].id,
            selectedOptionId: null,
            outcome: 'blank',
            isCorrect: false,
            awardedPoints: 0,
          },
          {
            attemptQuestionId: UQ[1].id,
            selectedOptionId: null,
            outcome: 'blank',
            isCorrect: false,
            awardedPoints: 0,
          },
          {
            attemptQuestionId: UQ[2].id,
            selectedOptionId: null,
            outcome: 'blank',
            isCorrect: false,
            awardedPoints: 0,
          },
          {
            attemptQuestionId: UQ[3].id,
            selectedOptionId: null,
            outcome: 'blank',
            isCorrect: false,
            awardedPoints: 0,
          },
          {
            attemptQuestionId: UQ[4].id,
            selectedOptionId: null,
            outcome: 'blank',
            isCorrect: false,
            awardedPoints: 0,
          },
        ],
      },
    },
  ],
};

const PQ = [
  makeQuestion('380200', 1, 1, 1), // Q1: 1 pt, key B
  makeQuestion('380200', 2, 1, 0), // Q2: 1 pt, key A
  makeQuestion('380200', 3, 1, 3), // Q3: 1 pt, key D
  makeQuestion('380200', 4, 1, 2), // Q4: 1 pt, key C
  makeQuestion('380200', 5, 1, 1), // Q5: 1 pt, key B
] as const;

/**
 * 5-question topic practice set: 5 x 1.00 = 5.00 max points.
 */
export const PRACTICE_FIVE_QUESTION_EXAM: ScoringFixtureExam = {
  id: 'practice-5q',
  label: 'Bộ luyện tập chuyên đề 5 câu (1 điểm/câu)',
  mode: 'TOPIC_PRACTICE',
  expectedMaxScore: 5,
  questions: PQ,
  scenarios: [
    {
      id: 'practice_3c_1w_1b',
      description: '3 đúng (Q1, Q2, Q4), 1 sai (Q3), 1 bỏ trống (Q5)',
      answers: [
        { attemptQuestionId: PQ[0].id, selectedOptionId: PQ[0].optionIds[1] },
        { attemptQuestionId: PQ[1].id, selectedOptionId: PQ[1].optionIds[0] },
        { attemptQuestionId: PQ[2].id, selectedOptionId: PQ[2].optionIds[0] },
        { attemptQuestionId: PQ[3].id, selectedOptionId: PQ[3].optionIds[2] },
        { attemptQuestionId: PQ[4].id, selectedOptionId: null },
      ],
      expected: {
        rawScore: 3,
        maxScore: 5,
        correctCount: 3,
        wrongCount: 1,
        blankCount: 1,
        items: [
          {
            attemptQuestionId: PQ[0].id,
            selectedOptionId: PQ[0].optionIds[1],
            outcome: 'correct',
            isCorrect: true,
            awardedPoints: 1,
          },
          {
            attemptQuestionId: PQ[1].id,
            selectedOptionId: PQ[1].optionIds[0],
            outcome: 'correct',
            isCorrect: true,
            awardedPoints: 1,
          },
          {
            attemptQuestionId: PQ[2].id,
            selectedOptionId: PQ[2].optionIds[0],
            outcome: 'wrong',
            isCorrect: false,
            awardedPoints: 0,
          },
          {
            attemptQuestionId: PQ[3].id,
            selectedOptionId: PQ[3].optionIds[2],
            outcome: 'correct',
            isCorrect: true,
            awardedPoints: 1,
          },
          {
            attemptQuestionId: PQ[4].id,
            selectedOptionId: null,
            outcome: 'blank',
            isCorrect: false,
            awardedPoints: 0,
          },
        ],
      },
    },
  ],
};

const WQ = [
  makeQuestion('380300', 1, 10, 0), // Q1: 10.00 pts, key A
  makeQuestion('380300', 2, 15, 1), // Q2: 15.00 pts, key B
  makeQuestion('380300', 3, 20, 2), // Q3: 20.00 pts, key C
  makeQuestion('380300', 4, 12.5, 3), // Q4: 12.50 pts, key D
  makeQuestion('380300', 5, 7.5, 0), // Q5: 7.50 pts, key A
] as const;

/**
 * 5-question weighted exam: [10, 15, 20, 12.5, 7.5] -> maxScore = 65.00.
 */
export const WEIGHTED_FIVE_QUESTION_EXAM: ScoringFixtureExam = {
  id: 'weighted-5q',
  label: 'Đề mẫu 5 câu có trọng số điểm khác nhau',
  mode: 'EXAM',
  expectedMaxScore: 65,
  questions: WQ,
  scenarios: [
    {
      id: 'weighted_mixed',
      description:
        'Q1 đúng (10), Q2 sai (0), Q3 đúng (20), Q4 bỏ trống (0), Q5 đúng (7.5) → 37.5 / 65',
      answers: [
        { attemptQuestionId: WQ[0].id, selectedOptionId: WQ[0].optionIds[0] },
        { attemptQuestionId: WQ[1].id, selectedOptionId: WQ[1].optionIds[3] },
        { attemptQuestionId: WQ[2].id, selectedOptionId: WQ[2].optionIds[2] },
        { attemptQuestionId: WQ[3].id, selectedOptionId: null },
        { attemptQuestionId: WQ[4].id, selectedOptionId: WQ[4].optionIds[0] },
      ],
      expected: {
        rawScore: 37.5,
        maxScore: 65,
        correctCount: 3,
        wrongCount: 1,
        blankCount: 1,
        items: [
          {
            attemptQuestionId: WQ[0].id,
            selectedOptionId: WQ[0].optionIds[0],
            outcome: 'correct',
            isCorrect: true,
            awardedPoints: 10,
          },
          {
            attemptQuestionId: WQ[1].id,
            selectedOptionId: WQ[1].optionIds[3],
            outcome: 'wrong',
            isCorrect: false,
            awardedPoints: 0,
          },
          {
            attemptQuestionId: WQ[2].id,
            selectedOptionId: WQ[2].optionIds[2],
            outcome: 'correct',
            isCorrect: true,
            awardedPoints: 20,
          },
          {
            attemptQuestionId: WQ[3].id,
            selectedOptionId: null,
            outcome: 'blank',
            isCorrect: false,
            awardedPoints: 0,
          },
          {
            attemptQuestionId: WQ[4].id,
            selectedOptionId: WQ[4].optionIds[0],
            outcome: 'correct',
            isCorrect: true,
            awardedPoints: 7.5,
          },
        ],
      },
    },
    {
      id: 'weighted_decimal_edges',
      description:
        'Q1 sai (0), Q2 đúng (15), Q3 sai (0), Q4 đúng (12.5), Q5 bỏ trống (0) → 27.5 / 65',
      answers: [
        { attemptQuestionId: WQ[0].id, selectedOptionId: WQ[0].optionIds[2] },
        { attemptQuestionId: WQ[1].id, selectedOptionId: WQ[1].optionIds[1] },
        { attemptQuestionId: WQ[2].id, selectedOptionId: WQ[2].optionIds[0] },
        { attemptQuestionId: WQ[3].id, selectedOptionId: WQ[3].optionIds[3] },
        { attemptQuestionId: WQ[4].id, selectedOptionId: null },
      ],
      expected: {
        rawScore: 27.5,
        maxScore: 65,
        correctCount: 2,
        wrongCount: 2,
        blankCount: 1,
        items: [
          {
            attemptQuestionId: WQ[0].id,
            selectedOptionId: WQ[0].optionIds[2],
            outcome: 'wrong',
            isCorrect: false,
            awardedPoints: 0,
          },
          {
            attemptQuestionId: WQ[1].id,
            selectedOptionId: WQ[1].optionIds[1],
            outcome: 'correct',
            isCorrect: true,
            awardedPoints: 15,
          },
          {
            attemptQuestionId: WQ[2].id,
            selectedOptionId: WQ[2].optionIds[0],
            outcome: 'wrong',
            isCorrect: false,
            awardedPoints: 0,
          },
          {
            attemptQuestionId: WQ[3].id,
            selectedOptionId: WQ[3].optionIds[3],
            outcome: 'correct',
            isCorrect: true,
            awardedPoints: 12.5,
          },
          {
            attemptQuestionId: WQ[4].id,
            selectedOptionId: null,
            outcome: 'blank',
            isCorrect: false,
            awardedPoints: 0,
          },
        ],
      },
    },
  ],
};

export const ALL_SCORING_FIXTURE_EXAMS = [
  UNIFORM_FIVE_QUESTION_EXAM,
  PRACTICE_FIVE_QUESTION_EXAM,
  WEIGHTED_FIVE_QUESTION_EXAM,
] as const;
