import { describe, expect, it } from 'vitest';
import {
  checkTitle,
  emptyProgress,
  extractTaskIds,
  markMerged,
} from './task-progress-lib.mjs';

const catalog = {
  kind: 'vact-task-catalog',
  tasks: [
    { id: 'Z.1', subtasks: [] },
    { id: 'T015', subtasks: [{ id: 'T015.1' }, { id: 'T015.2' }] },
    { id: 'T017', subtasks: [{ id: 'T017.1' }] },
  ],
};
const merge = (ids, pr) => ({
  ids,
  pr,
  sha: `sha${pr}`,
  mergedAt: `2026-12-15T0${pr}:00:00Z`,
});

describe('extractTaskIds', () => {
  it('reads one or several IDs from parentheses', () => {
    expect(extractTaskIds('feat: tree (T017)')).toEqual(['T017']);
    expect(extractTaskIds('feat: shells (T015.1, T015.2)')).toEqual([
      'T015.1',
      'T015.2',
    ]);
    expect(extractTaskIds('docs: git (Z.1)')).toEqual(['Z.1']);
  });

  it('ignores parentheses that are not task IDs', () => {
    expect(extractTaskIds('fix(web): layout (mobile) T015')).toEqual([]);
  });
});

describe('checkTitle', () => {
  it('accepts a known task ID', () => {
    expect(checkTitle('feat: me (T015.1)', catalog)).toMatchObject({
      ok: true,
      ids: ['T015.1'],
    });
  });

  it('rejects a title without a task ID', () => {
    const result = checkTitle('chore: tidy', catalog);
    expect(result.ok).toBe(false);
    expect(result.message).toContain('no-task');
  });

  it('rejects an unknown task ID', () => {
    const result = checkTitle('feat: x (T999.1)', catalog);
    expect(result.ok).toBe(false);
    expect(result.message).toContain('T999.1');
  });
});

describe('markMerged', () => {
  it('marks a subtask and rolls up the parent once all subtasks are done', () => {
    const first = markMerged(emptyProgress(), catalog, merge(['T015.1'], 1));
    expect(first.changed).toEqual(['T015.1']);
    expect(first.progress.items.T015).toBeUndefined();

    const second = markMerged(first.progress, catalog, merge(['T015.2'], 2));
    expect(second.changed).toEqual(['T015.2', 'T015']);
    expect(second.progress.items.T015).toMatchObject({
      status: 'done',
      pr: 2,
      rollup: true,
    });
    expect(Object.keys(second.progress.items)).toEqual([
      'T015',
      'T015.1',
      'T015.2',
    ]);
  });

  it('is idempotent for the same PR', () => {
    const once = markMerged(emptyProgress(), catalog, merge(['T017'], 3));
    const twice = markMerged(once.progress, catalog, merge(['T017'], 3));
    expect(twice.changed).toEqual([]);
    expect(twice.progress).toBe(once.progress);
  });

  it('skips unknown IDs and titles without IDs', () => {
    const result = markMerged(emptyProgress(), catalog, merge(['T999'], 4));
    expect(result.changed).toEqual([]);
    expect(result.progress.items).toEqual({});
  });
});
