import type { KnowledgeMapNode, KnowledgeMapResponse } from '@vact/contracts';

export type NodeProgressStatus = 'completed' | 'in_progress' | 'not_started';

export type PrerequisiteFilter =
  | 'all'
  | 'has-prerequisites'
  | 'missing-prerequisites'
  | 'completed';

export type PrerequisiteEntry = {
  node: KnowledgeMapNode;
  status: NodeProgressStatus;
  prerequisites: KnowledgeMapNode[];
  unlocks: KnowledgeMapNode[];
  missingPrerequisites: KnowledgeMapNode[];
  isReady: boolean;
};

const byOrder = (left: KnowledgeMapNode, right: KnowledgeMapNode) =>
  left.sortOrder - right.sortOrder || left.name.localeCompare(right.name, 'vi');

export function nodeProgressStatus(node: KnowledgeMapNode): NodeProgressStatus {
  if (node.lessonCount > 0 && node.percent >= 100) return 'completed';
  if (node.completedCount > 0 || node.percent > 0) return 'in_progress';
  return 'not_started';
}

export function nodeStatusLabel(status: NodeProgressStatus): string {
  if (status === 'completed') return 'Hoàn thành';
  if (status === 'in_progress') return 'Đang học';
  return 'Chưa học';
}

/**
 * Builds an ordered list of topics with their direct foundation prerequisites,
 * dependent topics, and readiness derived from the caller's own progress.
 */
export function buildPrerequisiteEntries(
  map: KnowledgeMapResponse,
): PrerequisiteEntry[] {
  const byId = new Map(map.nodes.map((node) => [node.id, node]));
  const prereqsByTopic = new Map<string, KnowledgeMapNode[]>();
  const unlocksByTopic = new Map<string, KnowledgeMapNode[]>();

  for (const edge of map.edges) {
    const foundation = byId.get(edge.prerequisiteTopicId);
    const target = byId.get(edge.topicId);
    if (!foundation || !target || foundation.id === target.id) continue;

    const targetPrereqs = prereqsByTopic.get(target.id) ?? [];
    if (!targetPrereqs.some((item) => item.id === foundation.id)) {
      targetPrereqs.push(foundation);
      prereqsByTopic.set(target.id, targetPrereqs);
    }

    const foundationUnlocks = unlocksByTopic.get(foundation.id) ?? [];
    if (!foundationUnlocks.some((item) => item.id === target.id)) {
      foundationUnlocks.push(target);
      unlocksByTopic.set(foundation.id, foundationUnlocks);
    }
  }

  return [...map.nodes].sort(byOrder).map((node) => {
    const prerequisites = (prereqsByTopic.get(node.id) ?? []).sort(byOrder);
    const unlocks = (unlocksByTopic.get(node.id) ?? []).sort(byOrder);
    const missingPrerequisites = prerequisites.filter(
      (item) => nodeProgressStatus(item) !== 'completed',
    );
    return {
      node,
      status: nodeProgressStatus(node),
      prerequisites,
      unlocks,
      missingPrerequisites,
      isReady: missingPrerequisites.length === 0,
    };
  });
}

export function filterPrerequisiteEntries(
  entries: readonly PrerequisiteEntry[],
  filter: PrerequisiteFilter,
): PrerequisiteEntry[] {
  switch (filter) {
    case 'has-prerequisites':
      return entries.filter((entry) => entry.prerequisites.length > 0);
    case 'missing-prerequisites':
      return entries.filter((entry) => entry.missingPrerequisites.length > 0);
    case 'completed':
      return entries.filter((entry) => entry.status === 'completed');
    case 'all':
    default:
      return [...entries];
  }
}

export function getTopicPrerequisiteEntry(
  map: KnowledgeMapResponse,
  topicId: string,
): PrerequisiteEntry | null {
  return (
    buildPrerequisiteEntries(map).find((entry) => entry.node.id === topicId) ??
    null
  );
}
