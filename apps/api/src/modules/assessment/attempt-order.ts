import { shuffleQuestionsByGroup } from '@vact/shared/shuffle';

export interface SnapshotOrderQuestionInput {
  readonly examQuestionId: string;
  readonly groupVersionId?: string | null;
  readonly optionIds: readonly string[];
}

export interface SnapshotOrderSectionInput {
  readonly sortOrder: number;
  readonly questions: readonly SnapshotOrderQuestionInput[];
}

export interface AttemptSnapshotOrderEntry {
  exam_question_id: string;
  option_order: string[];
}

export interface BuildAttemptSnapshotOrderOptions {
  /**
   * Optional PRNG returning a finite value in [0, 1).
   * Defaults to CSPRNG (`crypto.getRandomValues`).
   */
  readonly random?: () => number;
}

function cryptoRandom(): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0]! / 0x100000000;
}

function shuffleIds(ids: readonly string[], random: () => number): string[] {
  const copy = [...ids];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const value = random();
    if (!Number.isFinite(value) || value < 0 || value >= 1) {
      throw new RangeError(
        'random() must return a finite number in the range [0, 1)',
      );
    }
    const j = Math.floor(value * (i + 1));
    const current = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = current;
  }
  return copy;
}

/**
 * Builds the persisted snapshot order for an exam attempt:
 * - Preserves section order (`sortOrder` ascending).
 * - Within each section, shuffles questions using `shuffleQuestionsByGroup`
 *   (T025) with `shuffleWithinGroup: false` so shared-stimulus sub-questions
 *   stay contiguous in authored order.
 * - Shuffles each question's `optionIds` independently with Fisher-Yates.
 */
export function buildAttemptSnapshotOrder(
  sections: readonly SnapshotOrderSectionInput[],
  options: BuildAttemptSnapshotOrderOptions = {},
): AttemptSnapshotOrderEntry[] {
  const random = options.random ?? cryptoRandom;
  const orderedSections = [...sections].sort(
    (a, b) => a.sortOrder - b.sortOrder,
  );

  const entries: AttemptSnapshotOrderEntry[] = [];
  for (const section of orderedSections) {
    const shuffledQuestions = shuffleQuestionsByGroup(section.questions, {
      random,
      shuffleWithinGroup: false,
    });
    for (const question of shuffledQuestions) {
      entries.push({
        exam_question_id: question.examQuestionId,
        option_order: shuffleIds(question.optionIds, random),
      });
    }
  }
  return entries;
}
