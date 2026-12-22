import type { KnowledgeMapNode, KnowledgeMapResponse } from '@vact/contracts';
import {
  buildPrerequisiteEntries,
  type NodeProgressStatus,
} from './knowledge-map-model';

export const GRAPH_NODE_WIDTH = 224;
export const GRAPH_NODE_HEIGHT = 104;
export const GRAPH_COLUMN_GAP = 76;
export const GRAPH_ROW_GAP = 24;
export const GRAPH_PADDING = 24;

export type GraphNodeLayout = {
  node: KnowledgeMapNode;
  status: NodeProgressStatus;
  layer: number;
  row: number;
  x: number;
  y: number;
  prerequisiteCount: number;
  missingPrerequisiteCount: number;
  unlockCount: number;
};

export type GraphEdgeLayout = {
  id: string;
  fromId: string;
  toId: string;
  path: string;
};

export type KnowledgeGraphLayout = {
  width: number;
  height: number;
  layerCount: number;
  nodes: GraphNodeLayout[];
  edges: GraphEdgeLayout[];
};

/**
 * Computes a deterministic left-to-right layered DAG layout from foundation
 * prerequisites to target topics. Handles multi-branch graphs, isolated topics,
 * and falls back safely if an unexpected cycle is present in input data.
 */
export function computeKnowledgeGraphLayout(
  map: KnowledgeMapResponse,
): KnowledgeGraphLayout {
  const entries = buildPrerequisiteEntries(map);
  if (entries.length === 0) {
    return { width: 0, height: 0, layerCount: 0, nodes: [], edges: [] };
  }

  const entryById = new Map(entries.map((entry) => [entry.node.id, entry]));
  const inDegree = new Map<string, number>();
  const outgoing = new Map<string, string[]>();

  for (const entry of entries) {
    inDegree.set(entry.node.id, entry.prerequisites.length);
    outgoing.set(
      entry.node.id,
      entry.unlocks.map((target) => target.id),
    );
  }

  const layers = new Map<string, number>();
  const queue = entries
    .filter((entry) => (inDegree.get(entry.node.id) ?? 0) === 0)
    .map((entry) => entry.node.id);

  for (const id of queue) {
    layers.set(id, 0);
  }

  let head = 0;
  while (head < queue.length) {
    const currentId = queue[head++]!;
    const currentLayer = layers.get(currentId) ?? 0;
    for (const nextId of outgoing.get(currentId) ?? []) {
      const candidateLayer = currentLayer + 1;
      if (candidateLayer > (layers.get(nextId) ?? 0)) {
        layers.set(nextId, candidateLayer);
      }
      const remaining = (inDegree.get(nextId) ?? 1) - 1;
      inDegree.set(nextId, remaining);
      if (remaining === 0) {
        queue.push(nextId);
      }
    }
  }

  // Fallback for any nodes left unprocessed (e.g. defensive guard against cycles).
  for (const entry of entries) {
    if (!layers.has(entry.node.id)) {
      const maxPrereqLayer = entry.prerequisites.reduce(
        (max, prereq) => Math.max(max, layers.get(prereq.id) ?? -1),
        -1,
      );
      layers.set(entry.node.id, maxPrereqLayer + 1);
    }
  }

  const columns = new Map<number, string[]>();
  for (const entry of entries) {
    const layer = layers.get(entry.node.id) ?? 0;
    const bucket = columns.get(layer) ?? [];
    bucket.push(entry.node.id);
    columns.set(layer, bucket);
  }

  // Place connected foundations above isolated nodes inside layer 0 for clarity.
  const layer0 = columns.get(0);
  if (layer0) {
    layer0.sort((leftId, rightId) => {
      const left = entryById.get(leftId)!;
      const right = entryById.get(rightId)!;
      const leftConnected = left.unlocks.length > 0 ? 0 : 1;
      const rightConnected = right.unlocks.length > 0 ? 0 : 1;
      return (
        leftConnected - rightConnected ||
        left.node.sortOrder - right.node.sortOrder ||
        left.node.name.localeCompare(right.node.name, 'vi')
      );
    });
  }

  const layerNumbers = [...columns.keys()].sort((a, b) => a - b);
  const maxRows = Math.max(
    1,
    ...layerNumbers.map((layer) => columns.get(layer)?.length ?? 0),
  );

  const nodes: GraphNodeLayout[] = [];
  const positionById = new Map<string, GraphNodeLayout>();

  layerNumbers.forEach((layer, colIndex) => {
    const ids = columns.get(layer) ?? [];
    ids.forEach((id, row) => {
      const entry = entryById.get(id)!;
      const x = GRAPH_PADDING + colIndex * (GRAPH_NODE_WIDTH + GRAPH_COLUMN_GAP);
      const y = GRAPH_PADDING + row * (GRAPH_NODE_HEIGHT + GRAPH_ROW_GAP);
      const layoutNode: GraphNodeLayout = {
        node: entry.node,
        status: entry.status,
        layer: colIndex,
        row,
        x,
        y,
        prerequisiteCount: entry.prerequisites.length,
        missingPrerequisiteCount: entry.missingPrerequisites.length,
        unlockCount: entry.unlocks.length,
      };
      nodes.push(layoutNode);
      positionById.set(id, layoutNode);
    });
  });

  const edges: GraphEdgeLayout[] = [];
  for (const edge of map.edges) {
    const source = positionById.get(edge.prerequisiteTopicId);
    const target = positionById.get(edge.topicId);
    if (!source || !target || source.node.id === target.node.id) continue;

    const startX = source.x + GRAPH_NODE_WIDTH;
    const startY = source.y + GRAPH_NODE_HEIGHT / 2;
    const endX = target.x;
    const endY = target.y + GRAPH_NODE_HEIGHT / 2;
    const skipsIntermediateOnSameRow =
      target.layer - source.layer > 1 &&
      source.row === target.row &&
      nodes.some(
        (candidate) =>
          candidate.row === source.row &&
          candidate.layer > source.layer &&
          candidate.layer < target.layer,
      );
    const curveOffset = Math.max(32, Math.abs(endX - startX) * 0.45);
    const path = skipsIntermediateOnSameRow
      ? `M ${startX} ${startY - 12} C ${startX + curveOffset} ${startY - GRAPH_NODE_HEIGHT * 0.9}, ${endX - curveOffset} ${endY - GRAPH_NODE_HEIGHT * 0.9}, ${endX} ${endY - 12}`
      : `M ${startX} ${startY} C ${startX + curveOffset} ${startY}, ${endX - curveOffset} ${endY}, ${endX} ${endY}`;

    edges.push({
      id: `${edge.prerequisiteTopicId}->${edge.topicId}`,
      fromId: edge.prerequisiteTopicId,
      toId: edge.topicId,
      path,
    });
  }

  const layerCount = layerNumbers.length;
  const width =
    GRAPH_PADDING * 2 +
    layerCount * GRAPH_NODE_WIDTH +
    Math.max(0, layerCount - 1) * GRAPH_COLUMN_GAP;
  const height =
    GRAPH_PADDING * 2 +
    maxRows * GRAPH_NODE_HEIGHT +
    Math.max(0, maxRows - 1) * GRAPH_ROW_GAP;

  return { width, height, layerCount, nodes, edges };
}
