import type { KnowledgeMapResponse } from '@vact/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { KnowledgeMapGraph } from './knowledge-map-graph';
import {
  computeKnowledgeGraphLayout,
  GRAPH_NODE_HEIGHT,
  GRAPH_NODE_WIDTH,
  type KnowledgeGraphLayout,
} from './knowledge-map-layout';
import { sampleKnowledgeMaps } from './knowledge-map-sample';

function expectBoundedWithoutOverlap(layout: KnowledgeGraphLayout) {
  for (let i = 0; i < layout.nodes.length; i++) {
    const a = layout.nodes[i]!;
    expect(a.x).toBeGreaterThanOrEqual(0);
    expect(a.y).toBeGreaterThanOrEqual(0);
    expect(a.x + GRAPH_NODE_WIDTH).toBeLessThanOrEqual(layout.width);
    expect(a.y + GRAPH_NODE_HEIGHT).toBeLessThanOrEqual(layout.height);
    for (let j = i + 1; j < layout.nodes.length; j++) {
      const b = layout.nodes[j]!;
      const overlapX =
        a.x < b.x + GRAPH_NODE_WIDTH && a.x + GRAPH_NODE_WIDTH > b.x;
      const overlapY =
        a.y < b.y + GRAPH_NODE_HEIGHT && a.y + GRAPH_NODE_HEIGHT > b.y;
      expect(overlapX && overlapY).toBe(false);
    }
  }
}

const topicOxy = '00000000-0000-4000-8000-000000001701';
const topicLine = '00000000-0000-4000-8000-000000001702';
const topicCircle = '00000000-0000-4000-8000-000000001703';
const topicLog = '00000000-0000-4000-8000-000000001704';
const topicProb = '00000000-0000-4000-8000-000000001705';

describe('T078.5 computeKnowledgeGraphLayout', () => {
  it('assigns multi-branch Math topics to left-to-right prerequisite layers', () => {
    const layout = computeKnowledgeGraphLayout(sampleKnowledgeMaps.math);
    const byId = new Map(layout.nodes.map((node) => [node.node.id, node]));

    expect(layout.layerCount).toBe(3);
    expect(byId.get(topicOxy)?.layer).toBe(0);
    expect(byId.get(topicLine)?.layer).toBe(1);
    expect(byId.get(topicCircle)?.layer).toBe(2);
    expect(byId.get(topicLog)?.layer).toBe(0);
    expect(byId.get(topicProb)?.layer).toBe(0);

    // Connected foundation comes above isolated nodes in layer 0.
    expect(byId.get(topicOxy)!.row).toBeLessThan(byId.get(topicLog)!.row);
    // Downstream topics lie strictly to the right of their prerequisites.
    expect(byId.get(topicOxy)!.x).toBeLessThan(byId.get(topicLine)!.x);
    expect(byId.get(topicLine)!.x).toBeLessThan(byId.get(topicCircle)!.x);
    expect(layout.edges).toHaveLength(3);
    expect(layout.edges.every((edge) => edge.path.startsWith('M '))).toBe(true);
    expectBoundedWithoutOverlap(layout);
  });

  it('handles an empty graph and guards against unexpected cycles without hanging', () => {
    const empty: KnowledgeMapResponse = {
      subject: sampleKnowledgeMaps.math.subject,
      nodes: [],
      edges: [],
    };
    expect(computeKnowledgeGraphLayout(empty)).toEqual({
      width: 0,
      height: 0,
      layerCount: 0,
      nodes: [],
      edges: [],
    });

    const cyclic: KnowledgeMapResponse = {
      subject: sampleKnowledgeMaps.math.subject,
      nodes: sampleKnowledgeMaps.math.nodes.slice(0, 2),
      edges: [
        { prerequisiteTopicId: topicOxy, topicId: topicLine },
        { prerequisiteTopicId: topicLine, topicId: topicOxy },
      ],
    };
    const cyclicLayout = computeKnowledgeGraphLayout(cyclic);
    expect(cyclicLayout.nodes).toHaveLength(2);
    expect(cyclicLayout.edges).toHaveLength(2);
    expectBoundedWithoutOverlap(cyclicLayout);
  });
});

describe('T078.5 KnowledgeMapGraph', () => {
  it('renders the sample Math map with directed edges, zoom/pan controls, and clickable topic links', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <KnowledgeMapGraph subjectCode="math" map={sampleKnowledgeMaps.math} />
      </MemoryRouter>,
    );

    expect(html).toContain('Đồ thị chuyên đề · Toán học');
    expect(html).toContain('aria-label="Thu nhỏ đồ thị"');
    expect(html).toContain('aria-label="Phóng to đồ thị"');
    expect(html).toContain('aria-label="Cuộn sang trái"');
    expect(html).toContain('aria-label="Cuộn sang phải"');
    expect(html).toContain('aria-label="Cuộn lên"');
    expect(html).toContain('aria-label="Cuộn xuống"');
    expect(html).toContain(`href="/learn/math/${topicOxy}"`);
    expect(html).toContain(`href="/learn/math/${topicLine}"`);
    expect(html).toContain(`href="/learn/math/${topicCircle}"`);
    expect(html).toContain(`href="/learn/math/${topicLog}"`);
    expect(html).toContain('5 chuyên đề · 3 liên kết tiên quyết');
    expect(html).toContain('Thiếu 1 nền');
    expect(html).toContain('<svg');
    expect(html).toContain('km-graph-edge');
  });

  it('shows an empty state when the subject has no published topics', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <KnowledgeMapGraph
          subjectCode="math"
          map={{
            subject: sampleKnowledgeMaps.math.subject,
            nodes: [],
            edges: [],
          }}
        />
      </MemoryRouter>,
    );
    expect(html).toContain('Môn học này chưa có chuyên đề được công bố.');
  });
});
