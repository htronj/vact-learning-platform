import { useQuery } from '@tanstack/react-query';
import type { KnowledgeMapResponse } from '@vact/contracts';
import { useState } from 'react';
import { Link, NavLink, useParams } from 'react-router';
import { Icon } from '../../components/icon';
import { useAccount } from '../auth/account-context';
import { EmptyPage, isDemo, subjects } from '../workspace/workspace';
import {
  curriculumSubjectsQueryOptions,
  knowledgeMapFailureKind,
  knowledgeMapQueryOptions,
} from './knowledge-map-api';
import { KnowledgeMapGraph } from './knowledge-map-graph';
import { sampleKnowledgeMaps } from './knowledge-map-sample';
import { PrerequisiteListView } from './prerequisite-list';
import {
  isSubjectCode,
  knowledgeMapPath,
  type SubjectCode,
} from './topic-route';

export type KnowledgeMapDisplayMode = 'graph' | 'list';

function KnowledgeMapContent({
  subjectCode,
  map,
  initialMode = 'graph',
}: {
  subjectCode: SubjectCode;
  map: KnowledgeMapResponse;
  initialMode?: KnowledgeMapDisplayMode;
}) {
  const [mode, setMode] = useState<KnowledgeMapDisplayMode>(initialMode);
  return (
    <div className="stack">
      <div
        className="row wrap km-view-switch"
        role="group"
        aria-label="Chế độ hiển thị bản đồ kiến thức"
      >
        <button
          type="button"
          className="button small"
          aria-pressed={mode === 'graph'}
          onClick={() => setMode('graph')}
        >
          <Icon name="map" size={16} />
          Đồ thị bản đồ
        </button>
        <button
          type="button"
          className="button small"
          aria-pressed={mode === 'list'}
          onClick={() => setMode('list')}
        >
          <Icon name="grid" size={16} />
          Danh sách tiên quyết
        </button>
      </div>
      {mode === 'graph' ? (
        <KnowledgeMapGraph subjectCode={subjectCode} map={map} />
      ) : (
        <PrerequisiteListView subjectCode={subjectCode} map={map} />
      )}
    </div>
  );
}

/** Route target for /learn/:subjectCode/map (T078.4 list + T078.5 graph). */
export function KnowledgeMapPage({
  demo = isDemo,
  initialMode = 'graph',
}: {
  demo?: boolean;
  initialMode?: KnowledgeMapDisplayMode;
}) {
  const { subjectCode } = useParams();
  const userId = useAccount()?.userId;

  const validCode: SubjectCode | null = isSubjectCode(subjectCode)
    ? subjectCode
    : null;

  const subjectsQuery = useQuery({
    ...curriculumSubjectsQueryOptions(userId),
    enabled: validCode !== null,
  });

  const matchedSubject = validCode
    ? subjectsQuery.data?.items.find((item) => item.code === validCode)
    : undefined;

  const mapQuery = useQuery({
    ...knowledgeMapQueryOptions(matchedSubject?.id ?? '', userId),
    enabled: Boolean(matchedSubject?.id),
  });

  if (!validCode) {
    return (
      <EmptyPage title="Không tìm thấy bản đồ kiến thức">
        Phần thi không hợp lệ. Chọn một trong bốn phần thi để xem bản đồ chuyên
        đề.
      </EmptyPage>
    );
  }

  const subjectMeta = subjects.find((item) => item.id === validCode)!;
  const activeError =
    (!subjectsQuery.data && subjectsQuery.isError && subjectsQuery.error) ||
    (!mapQuery.data && mapQuery.isError && mapQuery.error) ||
    null;
  const failure = activeError ? knowledgeMapFailureKind(activeError) : null;
  const useSample = demo && failure === 'unauthorized';
  const liveMap = mapQuery.data;
  const isLoading =
    !useSample &&
    !liveMap &&
    !failure &&
    (subjectsQuery.isPending ||
      (Boolean(matchedSubject) && mapQuery.isPending));

  return (
    <div className="page learn-page" aria-busy={isLoading}>
      <header className="learn-topbar">
        <div className="learn-topbar-left">
          <h1>Bản đồ kiến thức · {subjectMeta.name}</h1>
          <nav
            className="learn-subject-tabs"
            aria-label="Phần thi bản đồ kiến thức"
          >
            {subjects.map((item) => (
              <NavLink key={item.id} to={knowledgeMapPath(item.id)}>
                <span className={`subject-dot ${item.id}`} />
                {item.name}
              </NavLink>
            ))}
          </nav>
        </div>
        <Link className="button small" to={`/learn/${validCode}`}>
          <Icon name="arrowLeft" size={16} />
          <span>Về học theo chuyên đề</span>
        </Link>
      </header>

      {isLoading ? (
        <section className="card">
          <p role="status">Đang tải bản đồ kiến thức…</p>
        </section>
      ) : useSample ? (
        <div className="stack">
          <section className="card km-demo-banner" role="status">
            <div className="between wrap">
              <div>
                <strong>Đang hiển thị dữ liệu mẫu</strong>
                <p className="muted small">
                  Đăng nhập để xem tiến độ học tập thực tế của bạn theo từng
                  chuyên đề.
                </p>
              </div>
              <Link className="button primary small" to="/login">
                Đăng nhập
              </Link>
            </div>
          </section>
          <KnowledgeMapContent
            key={validCode}
            subjectCode={validCode}
            map={sampleKnowledgeMaps[validCode]}
            initialMode={initialMode}
          />
        </div>
      ) : failure === 'unauthorized' ? (
        <section className="card">
          <p role="status">
            Bạn cần đăng nhập để xem bản đồ kiến thức và tiến độ cá nhân.
          </p>
          <Link className="button primary" to="/login">
            Đăng nhập
          </Link>
        </section>
      ) : failure === 'not-found' ||
        (subjectsQuery.data && !matchedSubject) ? (
        <section className="card">
          <p className="muted">
            Chưa có dữ liệu môn học này trong hệ thống. Kiểm tra lại sau.
          </p>
        </section>
      ) : failure === 'unavailable' ? (
        <section className="card">
          <p role="alert">
            Không tải được bản đồ kiến thức lúc này. Kiểm tra kết nối mạng rồi
            thử lại.
          </p>
          <div className="row wrap">
            <button
              type="button"
              className="button primary"
              disabled={subjectsQuery.isFetching || mapQuery.isFetching}
              onClick={() => {
                if (!subjectsQuery.data) void subjectsQuery.refetch();
                else void mapQuery.refetch();
              }}
            >
              {subjectsQuery.isFetching || mapQuery.isFetching
                ? 'Đang thử lại…'
                : 'Thử lại'}
            </button>
          </div>
        </section>
      ) : liveMap ? (
        <KnowledgeMapContent
          key={validCode}
          subjectCode={validCode}
          map={liveMap}
          initialMode={initialMode}
        />
      ) : null}
    </div>
  );
}
