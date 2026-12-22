import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { KnowledgeMapResponse } from '@vact/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccountProvider } from '../auth/account-context';
import {
  curriculumSubjectsQueryKey,
  fetchCurriculumSubjects,
  fetchKnowledgeMap,
  knowledgeMapQueryKey,
  KnowledgeMapRequestError,
} from './knowledge-map-api';
import {
  buildPrerequisiteEntries,
  filterPrerequisiteEntries,
  getTopicPrerequisiteEntry,
} from './knowledge-map-model';
import { KnowledgeMapPage } from './knowledge-map-page';
import { sampleKnowledgeMaps } from './knowledge-map-sample';
import {
  PrerequisiteListView,
  TopicPrerequisitesSection,
} from './prerequisite-list';

const mathSubjectId = '00000000-0000-4000-8000-000000000103';
const topicOxy = '00000000-0000-4000-8000-000000001701';
const topicLine = '00000000-0000-4000-8000-000000001702';
const topicCircle = '00000000-0000-4000-8000-000000001703';
const topicLog = '00000000-0000-4000-8000-000000001704';
const userId = '00000000-0000-4000-8000-000000000001';

const studentAccount = {
  userId,
  name: 'Học sinh mẫu',
  roles: ['Student' as const],
  profileStatus: 'success' as const,
  retryProfile: () => {},
};

const mathMap: KnowledgeMapResponse = sampleKnowledgeMaps.math;

describe('T078.4 knowledge map model', () => {
  it('links prerequisites, dependent topics, and missing foundation counts', () => {
    const entries = buildPrerequisiteEntries(mathMap);
    const oxy = entries.find((entry) => entry.node.id === topicOxy)!;
    const line = entries.find((entry) => entry.node.id === topicLine)!;
    const circle = entries.find((entry) => entry.node.id === topicCircle)!;
    const log = entries.find((entry) => entry.node.id === topicLog)!;

    expect(oxy.prerequisites).toHaveLength(0);
    expect(oxy.isReady).toBe(true);
    expect(oxy.unlocks.map((node) => node.id)).toEqual([topicLine, topicCircle]);

    expect(line.prerequisites.map((node) => node.id)).toEqual([topicOxy]);
    expect(line.missingPrerequisites).toHaveLength(0);
    expect(line.isReady).toBe(true);

    expect(circle.prerequisites.map((node) => node.id)).toEqual([
      topicOxy,
      topicLine,
    ]);
    expect(circle.missingPrerequisites.map((node) => node.id)).toEqual([
      topicLine,
    ]);
    expect(circle.isReady).toBe(false);

    expect(log.prerequisites).toHaveLength(0);
    expect(log.unlocks).toHaveLength(0);
  });

  it('filters entries by prerequisites and completion status', () => {
    const entries = buildPrerequisiteEntries(mathMap);
    expect(
      filterPrerequisiteEntries(entries, 'has-prerequisites').map(
        (entry) => entry.node.id,
      ),
    ).toEqual([topicLine, topicCircle]);
    expect(
      filterPrerequisiteEntries(entries, 'missing-prerequisites').map(
        (entry) => entry.node.id,
      ),
    ).toEqual([topicCircle]);
    expect(
      filterPrerequisiteEntries(entries, 'completed').map(
        (entry) => entry.node.id,
      ),
    ).toEqual([topicOxy]);
    expect(getTopicPrerequisiteEntry(mathMap, topicCircle)?.prerequisites).toHaveLength(2);
  });
});

describe('T078.4 knowledge map API client', () => {
  afterEach(() => vi.unstubAllGlobals());

  const token = async (): Promise<string | undefined> => 'caller-token';
  const signal = new AbortController().signal;

  it('fetches subjects and knowledge map with bearer auth', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input);
      if (path === '/api/v1/subjects') {
        return Response.json({
          items: [
            { id: mathSubjectId, code: 'math', name: 'Toán học', sortOrder: 3 },
          ],
        });
      }
      return Response.json(mathMap);
    });
    vi.stubGlobal('fetch', fetchMock);

    const subjects = await fetchCurriculumSubjects(signal, token);
    expect(subjects.items[0]?.code).toBe('math');

    const map = await fetchKnowledgeMap(mathSubjectId, signal, token);
    expect(map.subject.code).toBe('math');
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/v1/subjects/${mathSubjectId}/knowledge-map`,
      { headers: { Authorization: 'Bearer caller-token' }, signal },
    );
  });

  it('maps unauthorized, missing, and outage errors', async () => {
    const runFailure = async (
      reply: () => Response | Promise<Response>,
      getToken = token,
    ) => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => reply()),
      );
      const err = await fetchKnowledgeMap(mathSubjectId, signal, getToken).catch(
        (e: unknown) => e,
      );
      expect(err).toBeInstanceOf(KnowledgeMapRequestError);
      return (err as KnowledgeMapRequestError).kind;
    };

    expect(
      await runFailure(
        () => Response.json(mathMap),
        async () => undefined,
      ),
    ).toBe('unauthorized');
    expect(await runFailure(() => new Response(null, { status: 401 }))).toBe(
      'unauthorized',
    );
    expect(await runFailure(() => new Response(null, { status: 404 }))).toBe(
      'not-found',
    );
    expect(await runFailure(() => new Response(null, { status: 503 }))).toBe(
      'unavailable',
    );
    expect(await runFailure(() => Response.json({ bad: true }))).toBe(
      'unavailable',
    );
  });
});

describe('T078.4 PrerequisiteListView and KnowledgeMapPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders topics with prerequisites, missing foundations, progress, and topic links', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <PrerequisiteListView subjectCode="math" map={mathMap} />
      </MemoryRouter>,
    );

    expect(html).toContain('Hình học tọa độ Oxy');
    expect(html).toContain(`href="/learn/math/${topicOxy}"`);
    expect(html).toContain(`href="/learn/math/${topicLine}"`);
    expect(html).toContain(`href="/learn/math/${topicCircle}"`);
    expect(html).toContain('Không yêu cầu chuyên đề nền');
    expect(html).toContain('Đủ kiến thức nền');
    expect(html).toContain('Thiếu 1/2 chuyên đề nền');
    expect(html).toContain('100% (3/3 bài)');
    expect(html).toContain('50% (2/4 bài)');
  });

  it('renders only topics with missing prerequisites when filtered', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <PrerequisiteListView
          subjectCode="math"
          map={mathMap}
          initialFilter="missing-prerequisites"
        />
      </MemoryRouter>,
    );

    expect(html).toContain('Phương trình đường tròn');
    expect(html).toContain('Cần ôn nền');
    expect(html).not.toContain('Mũ – logarit');
    expect(html).not.toContain('Xác suất');
  });

  async function renderMapRoute(
    path: string,
    options: {
      demo?: boolean;
      seed?: (client: QueryClient) => Promise<unknown>;
    } = {},
  ) {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, retryOnMount: false } },
    });
    await options.seed?.(client);
    return renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <AccountProvider hasOverride override={studentAccount}>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route
                path="learn/:subjectCode/map"
                element={<KnowledgeMapPage demo={options.demo ?? false} />}
              />
            </Routes>
          </MemoryRouter>
        </AccountProvider>
      </QueryClientProvider>,
    );
  }

  it('shows live map data on /learn/:subjectCode/map and isolates empty/error states', async () => {
    const liveHtml = await renderMapRoute('/learn/math/map', {
      seed: async (client) => {
        client.setQueryData(curriculumSubjectsQueryKey(userId), {
          items: [
            { id: mathSubjectId, code: 'math', name: 'Toán học', sortOrder: 3 },
          ],
        });
        client.setQueryData(knowledgeMapQueryKey(mathSubjectId, userId), mathMap);
      },
    });
    expect(liveHtml).toContain('Bản đồ kiến thức · Toán');
    expect(liveHtml).toContain('Phương trình đường tròn');
    expect(liveHtml).not.toContain('Đang hiển thị dữ liệu mẫu');

    const demoFallbackHtml = await renderMapRoute('/learn/math/map', {
      demo: true,
      seed: (client) =>
        client.prefetchQuery({
          queryKey: curriculumSubjectsQueryKey(userId),
          queryFn: () =>
            Promise.reject(new KnowledgeMapRequestError('unauthorized')),
        }),
    });
    expect(demoFallbackHtml).toContain('Đang hiển thị dữ liệu mẫu');
    expect(demoFallbackHtml).toContain('Hình học tọa độ Oxy');

    const prodUnauthHtml = await renderMapRoute('/learn/math/map', {
      demo: false,
      seed: (client) =>
        client.prefetchQuery({
          queryKey: curriculumSubjectsQueryKey(userId),
          queryFn: () =>
            Promise.reject(new KnowledgeMapRequestError('unauthorized')),
        }),
    });
    expect(prodUnauthHtml).toContain('Bạn cần đăng nhập');
    expect(prodUnauthHtml).toContain('href="/login"');

    const outageHtml = await renderMapRoute('/learn/math/map', {
      demo: false,
      seed: (client) =>
        client.prefetchQuery({
          queryKey: curriculumSubjectsQueryKey(userId),
          queryFn: () =>
            Promise.reject(new KnowledgeMapRequestError('unavailable')),
        }),
    });
    expect(outageHtml).toContain('role="alert"');
    expect(outageHtml).toContain('Thử lại');

    const invalidSubjectHtml = await renderMapRoute('/learn/unknown/map');
    expect(invalidSubjectHtml).toContain('Không tìm thấy bản đồ kiến thức');
  });

  it('renders TopicPrerequisitesSection for topics with and without foundations', () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, retryOnMount: false } },
    });
    client.setQueryData(knowledgeMapQueryKey(mathSubjectId, userId), mathMap);

    const renderSection = (topicId: string) =>
      renderToStaticMarkup(
        <QueryClientProvider client={client}>
          <AccountProvider hasOverride override={studentAccount}>
            <MemoryRouter>
              <TopicPrerequisitesSection
                subjectCode="math"
                subjectId={mathSubjectId}
                topicId={topicId}
              />
            </MemoryRouter>
          </AccountProvider>
        </QueryClientProvider>,
      );

    const withPrereq = renderSection(topicCircle);
    expect(withPrereq).toContain('Kiến thức nền tiên quyết');
    expect(withPrereq).toContain(`href="/learn/math/${topicOxy}"`);
    expect(withPrereq).toContain(`href="/learn/math/${topicLine}"`);
    expect(withPrereq).toContain('href="/learn/math/map"');

    const withoutPrereq = renderSection(topicLog);
    expect(withoutPrereq).toContain(
      'Chuyên đề này không yêu cầu kiến thức nền tiên quyết',
    );
  });
});
