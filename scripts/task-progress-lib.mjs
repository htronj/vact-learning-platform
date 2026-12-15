// Pure helpers for PR task IDs and docs/artifacts/progress.json.

const idPattern = /^(?:T\d{3}(?:\.\d+)?|Z\.\d+)$/;

/** Returns task IDs from parenthesised groups such as "(T067.1)" or "(T015.4, T015.5)". */
export function extractTaskIds(title) {
  const ids = [];
  for (const [, group] of String(title ?? '').matchAll(/\(([^()]*)\)/g)) {
    const parts = group.split(/[\s,]+/).filter(Boolean);
    if (parts.length && parts.every((part) => idPattern.test(part))) {
      ids.push(...parts);
    }
  }
  return [...new Set(ids)];
}

/** Maps every task and subtask ID in a vact-task-catalog to its parent task ID. */
export function catalogIndex(catalog) {
  if (catalog?.kind !== 'vact-task-catalog' || !Array.isArray(catalog.tasks)) {
    throw new Error('Catalog is not a vact-task-catalog file');
  }
  const parents = new Map();
  const children = new Map();
  for (const task of catalog.tasks) {
    parents.set(task.id, null);
    const subtaskIds = (task.subtasks ?? [])
      .map((subtask) => subtask.id)
      .filter(Boolean);
    children.set(task.id, subtaskIds);
    for (const id of subtaskIds) parents.set(id, task.id);
  }
  return { parents, children };
}

/** Validates a PR title and returns its task IDs, or the reason it fails. */
export function checkTitle(title, catalog) {
  const ids = extractTaskIds(title);
  if (!ids.length) {
    return {
      ok: false,
      ids,
      message:
        'Tiêu đề PR thiếu Task ID trong ngoặc, ví dụ "feat: ... (T068.2)". Dùng nhãn no-task cho PR ngoài task.\n' +
        'PR title must end with a task ID in parentheses, e.g. "feat: ... (T068.2)". Use the no-task label for non-task PRs.',
    };
  }
  const { parents } = catalogIndex(catalog);
  const unknown = ids.filter((id) => !parents.has(id));
  if (unknown.length) {
    return {
      ok: false,
      ids,
      message:
        `Task ID không có trong docs/artifacts/tasks.json: ${unknown.join(', ')}.\n` +
        `Unknown task ID in docs/artifacts/tasks.json: ${unknown.join(', ')}.`,
    };
  }
  return { ok: true, ids, message: `Task ID: ${ids.join(', ')}` };
}

export function emptyProgress() {
  return {
    schemaVersion: 1,
    kind: 'vact-task-progress',
    updatedAt: null,
    items: {},
  };
}

/**
 * Marks the given IDs done for a merged PR. A parent task is marked done once
 * all of its subtasks are done. Re-running with the same PR changes nothing.
 */
export function markMerged(progress, catalog, merge) {
  if (progress?.kind !== 'vact-task-progress' || progress.schemaVersion !== 1) {
    throw new Error('Progress is not a vact-task-progress file');
  }
  const { parents, children } = catalogIndex(catalog);
  const items = { ...progress.items };
  const changed = [];
  const record = {
    status: 'done',
    pr: merge.pr,
    mergedAt: merge.mergedAt,
    mergeSha: merge.sha,
  };
  const ids = merge.ids.filter((id) => parents.has(id));

  for (const id of ids) {
    if (items[id]?.status === 'done' && items[id].pr === merge.pr) continue;
    items[id] = { ...record };
    changed.push(id);
  }

  const touchedParents = new Set(
    ids.map((id) => parents.get(id)).filter(Boolean),
  );
  for (const parent of touchedParents) {
    const subtasks = children.get(parent) ?? [];
    const complete =
      subtasks.length && subtasks.every((id) => items[id]?.status === 'done');
    if (complete && items[parent]?.status !== 'done') {
      items[parent] = { ...record, rollup: true };
      changed.push(parent);
    }
  }

  if (!changed.length) return { progress, changed };
  const sorted = Object.fromEntries(
    Object.keys(items)
      .sort(compareIds)
      .map((id) => [id, items[id]]),
  );
  return {
    progress: { ...progress, updatedAt: merge.mergedAt, items: sorted },
    changed,
  };
}

function compareIds(a, b) {
  return a.localeCompare(b, 'en', { numeric: true });
}
