export interface GroupableQuestion {
  readonly groupVersionId?: string | null;
}

export interface ShuffleByGroupOptions {
  /**
   * Random number generator returning a finite value in [0, 1).
   * Defaults to Math.random; inject a seeded PRNG for deterministic runs.
   */
  readonly random?: () => number;
  /**
   * When true, also permutes questions inside each group block.
   * Defaults to false so shared-stimulus sub-questions retain authored order.
   */
  readonly shuffleWithinGroup?: boolean;
}

function nextRandomIndex(length: number, random: () => number): number {
  const value = random();
  if (!Number.isFinite(value) || value < 0 || value >= 1) {
    throw new RangeError(
      'random() must return a finite number in the range [0, 1)',
    );
  }
  return Math.floor(value * length);
}

function shuffleInPlace<T>(items: T[], random: () => number): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = nextRandomIndex(i + 1, random);
    const current = items[i]!;
    items[i] = items[j]!;
    items[j] = current;
  }
  return items;
}

/**
 * Shuffles questions by shared-stimulus block so items with the same non-blank
 * `groupVersionId` always remain contiguous in the returned array.
 * Items without a `groupVersionId` are treated as single-item blocks.
 */
export function shuffleQuestionsByGroup<T extends GroupableQuestion>(
  items: readonly T[],
  options: ShuffleByGroupOptions = {},
): T[] {
  if (items.length <= 1) {
    return [...items];
  }

  const random = options.random ?? Math.random;
  const shuffleWithinGroup = options.shuffleWithinGroup ?? false;

  const blocks: T[][] = [];
  const groupBlockIndex = new Map<string, number>();

  for (const item of items) {
    const rawGroupId = item.groupVersionId;
    const normalizedGroupId =
      typeof rawGroupId === 'string' && rawGroupId.trim().length > 0
        ? rawGroupId.trim()
        : null;

    if (normalizedGroupId === null) {
      blocks.push([item]);
      continue;
    }

    const existingIndex = groupBlockIndex.get(normalizedGroupId);
    if (existingIndex === undefined) {
      groupBlockIndex.set(normalizedGroupId, blocks.length);
      blocks.push([item]);
    } else {
      blocks[existingIndex]!.push(item);
    }
  }

  shuffleInPlace(blocks, random);

  const result: T[] = [];
  for (const block of blocks) {
    if (shuffleWithinGroup && block.length > 1) {
      shuffleInPlace(block, random);
    }
    for (const item of block) {
      result.push(item);
    }
  }

  return result;
}
