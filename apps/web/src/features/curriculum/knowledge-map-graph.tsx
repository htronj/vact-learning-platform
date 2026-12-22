import type { KnowledgeMapResponse } from '@vact/contracts';
import { useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Icon } from '../../components/icon';
import {
  computeKnowledgeGraphLayout,
  GRAPH_NODE_HEIGHT,
  GRAPH_NODE_WIDTH,
} from './knowledge-map-layout';
import { nodeStatusLabel } from './knowledge-map-model';
import { topicPath, type SubjectCode } from './topic-route';

const MIN_ZOOM = 0.7;
const MAX_ZOOM = 1.3;
const ZOOM_STEP = 0.15;
const PAN_STEP = 180;

const clampZoom = (value: number) =>
  Math.round(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value)) * 100) / 100;

/**
 * Interactive layered prerequisite graph (T078.5): renders directed foundation
 * edges with clickable topic cards, single-pointer zoom/pan controls, and
 * keyboard-accessible focus states.
 */
export function KnowledgeMapGraph({
  subjectCode,
  map,
}: {
  subjectCode: SubjectCode;
  map: KnowledgeMapResponse;
}) {
  const layout = computeKnowledgeGraphLayout(map);
  const [zoom, setZoom] = useState(1);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const markerId = useId();
  const activeMarkerId = `${markerId}-active`;

  if (layout.nodes.length === 0) {
    return (
      <section className="card" aria-labelledby="km-graph-empty">
        <h2 id="km-graph-empty">Đồ thị bản đồ kiến thức</h2>
        <p className="muted">Môn học này chưa có chuyên đề được công bố.</p>
      </section>
    );
  }

  const activeNode =
    layout.nodes.find((item) => item.node.id === focusedId) ?? null;

  const panBy = (dx: number, dy: number) => {
    viewportRef.current?.scrollBy({ left: dx, top: dy, behavior: 'smooth' });
  };

  const resetView = () => {
    setZoom(1);
    setFocusedId(null);
    viewportRef.current?.scrollTo({ left: 0, top: 0, behavior: 'smooth' });
  };

  const scaledWidth = Math.round(layout.width * zoom);
  const scaledHeight = Math.round(layout.height * zoom);

  return (
    <section className="card km-graph-card" aria-labelledby="km-graph-heading">
      <div className="between wrap km-graph-header">
        <div>
          <h2 id="km-graph-heading">Đồ thị chuyên đề · {map.subject.name}</h2>
          <p className="muted small">
            Mũi tên đi từ chuyên đề nền tới chuyên đề đích. Bấm trực tiếp vào
            một chuyên đề để mở bài học.
          </p>
        </div>

        <div
          className="row wrap km-graph-controls"
          role="group"
          aria-label="Điều khiển góc nhìn đồ thị"
        >
          <button
            type="button"
            className="button small"
            aria-label="Thu nhỏ đồ thị"
            disabled={zoom <= MIN_ZOOM}
            onClick={() => setZoom((value) => clampZoom(value - ZOOM_STEP))}
          >
            −
          </button>
          <span className="badge km-numeric" aria-live="polite">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            className="button small"
            aria-label="Phóng to đồ thị"
            disabled={zoom >= MAX_ZOOM}
            onClick={() => setZoom((value) => clampZoom(value + ZOOM_STEP))}
          >
            +
          </button>
          <button
            type="button"
            className="button small"
            aria-label="Cuộn sang trái"
            onClick={() => panBy(-PAN_STEP, 0)}
          >
            <Icon name="arrowLeft" size={16} />
          </button>
          <button
            type="button"
            className="button small"
            aria-label="Cuộn sang phải"
            onClick={() => panBy(PAN_STEP, 0)}
          >
            <Icon name="arrowRight" size={16} />
          </button>
          <button
            type="button"
            className="button small"
            aria-label="Cuộn lên"
            onClick={() => panBy(0, -PAN_STEP)}
          >
            ↑
          </button>
          <button
            type="button"
            className="button small"
            aria-label="Cuộn xuống"
            onClick={() => panBy(0, PAN_STEP)}
          >
            ↓
          </button>
          <button
            type="button"
            className="button small"
            onClick={resetView}
          >
            Đặt lại
          </button>
        </div>
      </div>

      <div className="row wrap km-graph-legend" aria-label="Chú giải trạng thái">
        <span className="badge success">
          <Icon name="check" size={14} />
          Hoàn thành
        </span>
        <span className="badge primary">
          <Icon name="play" size={14} />
          Đang học
        </span>
        <span className="badge">
          <Icon name="book" size={14} />
          Chưa học
        </span>
        <span className="muted small">
          {layout.nodes.length} chuyên đề · {layout.edges.length} liên kết tiên
          quyết
        </span>
      </div>

      <div
        ref={viewportRef}
        className="km-graph-viewport"
        role="region"
        aria-label={`Bản đồ kiến thức ${map.subject.name}`}
        tabIndex={0}
      >
        <div
          className="km-graph-sizer"
          style={{ width: `${scaledWidth}px`, height: `${scaledHeight}px` }}
        >
          <div
            className="km-graph-canvas"
            style={{
              width: `${layout.width}px`,
              height: `${layout.height}px`,
              transform: `scale(${zoom})`,
            }}
          >
            <svg
              className="km-graph-svg"
              width={layout.width}
              height={layout.height}
              viewBox={`0 0 ${layout.width} ${layout.height}`}
              aria-hidden="true"
            >
              <defs>
                <marker
                  id={markerId}
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="7"
                  markerHeight="7"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" className="km-edge-arrow" />
                </marker>
                <marker
                  id={activeMarkerId}
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="8"
                  markerHeight="8"
                  orient="auto-start-reverse"
                >
                  <path
                    d="M 0 1 L 10 5 L 0 9 z"
                    className="km-edge-arrow active"
                  />
                </marker>
              </defs>
              {layout.edges.map((edge) => {
                const isRelated =
                  focusedId !== null &&
                  (edge.fromId === focusedId || edge.toId === focusedId);
                return (
                  <path
                    key={edge.id}
                    d={edge.path}
                    className={`km-graph-edge${isRelated ? ' active' : ''}`}
                    markerEnd={`url(#${isRelated ? activeMarkerId : markerId})`}
                  />
                );
              })}
            </svg>

            {layout.nodes.map((item) => {
              const { node, status } = item;
              const isSelected = focusedId === node.id;
              const statusIcon =
                status === 'completed'
                  ? 'check'
                  : status === 'in_progress'
                    ? 'play'
                    : 'book';

              return (
                <Link
                  key={node.id}
                  to={topicPath(subjectCode, node.id)}
                  className={`km-graph-node status-${status}${isSelected ? ' selected' : ''}`}
                  style={{
                    left: `${item.x}px`,
                    top: `${item.y}px`,
                    width: `${GRAPH_NODE_WIDTH}px`,
                    height: `${GRAPH_NODE_HEIGHT}px`,
                  }}
                  aria-label={`Mở chuyên đề ${node.name}, ${nodeStatusLabel(status)}, tiến độ ${node.percent}%`}
                  onMouseEnter={() => setFocusedId(node.id)}
                  onFocus={() => setFocusedId(node.id)}
                >
                  <div className="km-graph-node-top">
                    <span className="km-graph-node-name">{node.name}</span>
                    <Icon name={statusIcon} size={16} />
                  </div>
                  <div className="km-graph-node-bar" aria-hidden="true">
                    <span style={{ width: `${node.percent}%` }} />
                  </div>
                  <div className="km-graph-node-meta">
                    <span className="km-numeric">
                      {node.lessonCount > 0
                        ? `${node.percent}% (${node.completedCount}/${node.lessonCount})`
                        : '0% (chưa có bài)'}
                    </span>
                    {item.missingPrerequisiteCount > 0 && (
                      <span className="km-graph-node-warn">
                        Thiếu {item.missingPrerequisiteCount} nền
                      </span>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </div>

      {activeNode && (
        <div className="km-graph-focus-bar" aria-live="polite">
          <div>
            <strong>{activeNode.node.name}</strong>
            <p className="muted small km-numeric">
              {nodeStatusLabel(activeNode.status)} · {activeNode.node.percent}%
              · {activeNode.prerequisiteCount} chuyên đề nền · Mở tiếp{' '}
              {activeNode.unlockCount} chuyên đề
            </p>
          </div>
          <Link
            className="button primary small"
            to={topicPath(subjectCode, activeNode.node.id)}
          >
            Mở chuyên đề
            <Icon name="arrowRight" size={16} />
          </Link>
        </div>
      )}
    </section>
  );
}
