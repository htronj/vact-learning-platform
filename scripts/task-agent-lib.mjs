import { createPrompts } from './task-agent-prompts.mjs';

/** Returns IDs marked done in a vact-task-progress file. */
export function doneIdsFrom(progress) {
  if (progress?.kind !== 'vact-task-progress') return new Set();
  return new Set(
    Object.entries(progress.items ?? {})
      .filter(([, item]) => item?.status === 'done')
      .map(([id]) => id),
  );
}

/** ASCII branch slug from a Vietnamese title. */
export function slugify(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
}

function findTask(baseline, id) {
  for (const task of baseline.tasks) {
    if (task.id === id) return { parent: task, child: null };
    const child = task.subtasks.find((subtask) => subtask.id === id);
    if (child) return { parent: task, child };
  }
  return null;
}

/**
 * Finds the next item to work on in a task: the first subtask not done, or
 * the task itself when it has no subtasks. Returns null when all are done.
 */
export function nextItem(catalog, progress, taskId) {
  const done = doneIdsFrom(progress);
  const prompts = createPrompts(catalog, done);
  const found = findTask(prompts.baseline, taskId);
  if (!found || found.child) {
    throw new Error(`${taskId} is not a task ID in docs/artifacts/tasks.json`);
  }
  const { parent } = found;
  const candidates = parent.subtasks.filter((subtask) => subtask.id);
  const item = candidates.length
    ? candidates.find((subtask) => !subtask.done)
    : done.has(parent.id)
      ? null
      : parent;
  if (!item) return null;
  const child = item === parent ? null : item;
  const tier = prompts.promptTier(parent, item);
  const secured =
    (child ? child.flags : (parent.flags ?? [])).includes('🔒') ||
    parent.title.includes('🔒');
  return {
    id: item.id,
    taskId: parent.id,
    title: item.title || item.text,
    tier,
    secured,
    effort: Number(item.effort) || null,
    branch: `feature/${item.id.replace('.', '-')}-${slugify(item.title || item.text)}`,
    remaining: candidates.filter((subtask) => !subtask.done).map((s) => s.id),
  };
}

/** Builds the implement, plan or review prompt for a task or subtask ID. */
export function promptText(catalog, progress, id, mode = 'implement') {
  const prompts = createPrompts(catalog, doneIdsFrom(progress));
  const found = findTask(prompts.baseline, id);
  if (!found) throw new Error(`${id} is not in docs/artifacts/tasks.json`);
  const { parent, child } = found;
  if (mode === 'review') return prompts.reviewPromptFor(parent, child);
  if (mode === 'plan') return prompts.promptFor(parent);
  return prompts.promptFor(parent, child);
}
