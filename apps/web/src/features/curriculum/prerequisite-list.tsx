import { useQuery } from '@tanstack/react-query';
import type { KnowledgeMapNode, KnowledgeMapResponse } from '@vact/contracts';
import { useState } from 'react';
import { Link } from 'react-router';
import { Icon } from '../../components/icon';
import { useAccount } from '../auth/account-context';
import { Progress } from '../workspace/workspace';
import {
  knowledgeMapFailureKind,
  knowledgeMapQueryOptions,
} from './knowledge-map-api';
import {
  buildPrerequisiteEntries,
  filterPrerequisiteEntries,
  getTopicPrerequisiteEntry,
  nodeProgressStatus,
  nodeStatusLabel,
  type NodeProgressStatus,
  type PrerequisiteFilter,
} from './knowledge-map-model';
import { knowledgeMapPath, topicPath, type SubjectCode } from './topic-route';

function StatusBadge({ status }: { status: NodeProgressStatus }) {
  const tone =
    status === 'completed'
      ? 'success'
      : status === 'in_progress'
        ? 'primary'
        : '';
  const icon =
    status === 'completed'
      ? 'check'
      : status === 'in_progress'
        ? 'play'
        : 'book';
  return (
    <span className={`badge ${tone}`.trim()}>
      <Icon name={icon} size={14} />
      {nodeStatusLabel(status)}
    </span>
  );
}

function PrerequisiteItem({
  subjectCode,
  prerequisite,
}: {
  subjectCode: SubjectCode;
  prerequisite: KnowledgeMapNode;
}) {
  const status = nodeProgressStatus(prerequisite);
  const done = status === 'completed';
  return (
    <li className="km-prereq-item">
      <div className="km-prereq-main">
        <Link
          className="text-link km-prereq-link"
          to={topicPath(subjectCode, prerequisite.id)}
        >
          {prerequisite.name}
        </Link>
        <span className="muted small km-numeric">
          {prerequisite.lessonCount > 0
            ? `${prerequisite.percent}% · ${prerequisite.completedCount}/${prerequisite.lessonCount} bài`
            : 'Chưa có bài giảng'}
        </span>
      </div>
      <div className="km-prereq-meta">
        <span className={`badge ${done ? 'success' : 'warning'}`}>
          <Icon name={done ? 'check' : 'alert'} size={14} />
          {done ? 'Đã đạt nền' : 'Cần ôn nền'}
        </span>
      </div>
    </li>
  );
}

const filterOptions: readonly { id: PrerequisiteFilter; label: string }[] = [
  { id: 'all', label: 'Tất cả chuyên đề' },
  { id: 'has-prerequisites', label: 'Có chuyên đề nền' },
  { id: 'missing-prerequisites', label: 'Cần ôn nền trước' },
  { id: 'completed', label: 'Đã hoàn thành' },
];

/**
 * Prerequisite list view for one subject (T078.4): shows every topic with its
 * foundation prerequisites, progress bar, readiness status and topic links.
 */
export function PrerequisiteListView({
  subjectCode,
  map,
  initialFilter = 'all',
}: {
  subjectCode: SubjectCode;
  map: KnowledgeMapResponse;
  initialFilter?: PrerequisiteFilter;
}) {
  const [filter, setFilter] = useState<PrerequisiteFilter>(initialFilter);
  const entries = buildPrerequisiteEntries(map);
  const visible = filterPrerequisiteEntries(entries, filter);
  const completedTopics = entries.filter(
    (entry) => entry.status === 'completed',
  ).length;
  const overallPercent = entries.length
    ? Math.round((completedTopics * 100) / entries.length)
    : 0;

  if (entries.length === 0) {
    return (
      <section className="card" aria-labelledby="km-empty-heading">
        <h2 id="km-empty-heading">Danh sách chuyên đề tiên quyết</h2>
        <p className="muted">Môn học này chưa có chuyên đề được công bố.</p>
      </section>
    );
  }

  return (
    <div className="stack">
      <section className="card km-summary" aria-label="Tổng quan tiến độ môn">
        <div className="between wrap">
          <div>
            <h2>Tổng quan {map.subject.name}</h2>
            <p className="muted small">
              Hoàn thành các chuyên đề nền trước giúp tiếp thu chuyên đề đích
              vững hơn.
            </p>
          </div>
          <span className="badge primary km-numeric">
            {completedTopics}/{entries.length} chuyên đề hoàn thành (
            {overallPercent}%)
          </span>
        </div>
        <Progress
          value={overallPercent}
          tone={overallPercent === 100 ? 'success' : 'primary'}
          label={`Tiến độ hoàn thành chuyên đề ${map.subject.name}`}
        />
        <div
          className="row wrap km-filters"
          role="group"
          aria-label="Lọc danh sách chuyên đề"
        >
          {filterOptions.map((option) => (
            <button
              key={option.id}
              type="button"
              className="button small"
              aria-pressed={filter === option.id}
              onClick={() => setFilter(option.id)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </section>

      {visible.length === 0 ? (
        <section className="card">
          <p className="muted" role="status">
            Không có chuyên đề nào khớp bộ lọc đang chọn.
          </p>
        </section>
      ) : (
        <ol className="km-topic-list" aria-label="Danh sách chuyên đề và tiên quyết">
          {visible.map((entry) => {
            const { node, status, prerequisites, unlocks, missingPrerequisites } =
              entry;
            const progressTone =
              status === 'completed'
                ? 'success'
                : status === 'in_progress'
                  ? 'primary'
                  : 'warning';
            return (
              <li key={node.id} className="card km-topic-card">
                <div className="km-topic-head">
                  <div className="km-topic-title-wrap">
                    <h3>
                      <Link
                        className="text-link km-topic-link"
                        to={topicPath(subjectCode, node.id)}
                      >
                        {node.name}
                      </Link>
                    </h3>
                    {node.description && (
                      <p className="muted small">{node.description}</p>
                    )}
                  </div>
                  <div className="row wrap">
                    <StatusBadge status={status} />
                    {prerequisites.length > 0 && (
                      <span
                        className={`badge ${missingPrerequisites.length === 0 ? 'success' : 'warning'}`}
                      >
                        <Icon
                          name={
                            missingPrerequisites.length === 0
                              ? 'check'
                              : 'alert'
                          }
                          size={14}
                        />
                        {missingPrerequisites.length === 0
                          ? 'Đủ kiến thức nền'
                          : `Thiếu ${missingPrerequisites.length}/${prerequisites.length} chuyên đề nền`}
                      </span>
                    )}
                  </div>
                </div>

                <div className="km-progress-block">
                  <div className="between small">
                    <span className="muted">Tiến độ chuyên đề</span>
                    <strong className="km-numeric">
                      {node.lessonCount > 0
                        ? `${node.percent}% (${node.completedCount}/${node.lessonCount} bài)`
                        : 'Chưa có bài giảng'}
                    </strong>
                  </div>
                  <Progress
                    value={node.percent}
                    tone={progressTone}
                    label={`Tiến độ ${node.name}: ${node.percent}%`}
                  />
                </div>

                <div className="km-prereq-section">
                  <p className="km-section-label">
                    Chuyên đề nền tiên quyết ({prerequisites.length})
                  </p>
                  {prerequisites.length === 0 ? (
                    <p className="muted small">
                      Không yêu cầu chuyên đề nền — có thể bắt đầu học ngay.
                    </p>
                  ) : (
                    <ul className="km-prereq-list">
                      {prerequisites.map((prereq) => (
                        <PrerequisiteItem
                          key={prereq.id}
                          subjectCode={subjectCode}
                          prerequisite={prereq}
                        />
                      ))}
                    </ul>
                  )}
                </div>

                {unlocks.length > 0 && (
                  <div className="km-unlocks">
                    <span className="muted small">Mở tiếp:</span>
                    <div className="row wrap">
                      {unlocks.map((nextTopic) => (
                        <Link
                          key={nextTopic.id}
                          className="km-chip-link"
                          to={topicPath(subjectCode, nextTopic.id)}
                        >
                          {nextTopic.name}
                          <Icon name="arrowRight" size={14} />
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

/**
 * Embedded prerequisite panel rendered on /learn/:subjectCode/:topicId so a
 * learner can check foundation topics and jump to the full knowledge map.
 */
export function TopicPrerequisitesSection({
  subjectCode,
  subjectId,
  topicId,
}: {
  subjectCode: SubjectCode;
  subjectId: string;
  topicId: string;
}) {
  const userId = useAccount()?.userId;
  const map = useQuery(knowledgeMapQueryOptions(subjectId, userId));
  const entry = map.data ? getTopicPrerequisiteEntry(map.data, topicId) : null;

  return (
    <section className="card" aria-labelledby="topic-prerequisites-heading">
      <div className="between wrap">
        <h2 id="topic-prerequisites-heading">Kiến thức nền tiên quyết</h2>
        <Link className="text-link small" to={knowledgeMapPath(subjectCode)}>
          <Icon name="map" size={16} />
          Xem bản đồ kiến thức
        </Link>
      </div>

      {map.isPending ? (
        <p className="muted" role="status">
          Đang tải chuyên đề nền…
        </p>
      ) : map.isError && !map.data ? (
        <div className="stack" role="status">
          <p className="muted">
            {knowledgeMapFailureKind(map.error) === 'unauthorized'
              ? 'Đăng nhập để xem chuyên đề nền và tiến độ cá nhân.'
              : 'Không tải được danh sách chuyên đề nền lúc này.'}
          </p>
          {knowledgeMapFailureKind(map.error) === 'unavailable' && (
            <div>
              <button
                type="button"
                className="button small"
                disabled={map.isFetching}
                onClick={() => void map.refetch()}
              >
                Thử lại
              </button>
            </div>
          )}
        </div>
      ) : !entry || entry.prerequisites.length === 0 ? (
        <p className="muted">
          Chuyên đề này không yêu cầu kiến thức nền tiên quyết.
        </p>
      ) : (
        <ul className="km-prereq-list">
          {entry.prerequisites.map((prereq) => (
            <PrerequisiteItem
              key={prereq.id}
              subjectCode={subjectCode}
              prerequisite={prereq}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
