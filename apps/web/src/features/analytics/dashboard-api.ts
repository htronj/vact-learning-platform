import { queryOptions } from '@tanstack/react-query';
import {
  studentAnalyticsChartsResponseSchema,
  studentDashboardResponseSchema,
  type AnalyticsPeriod,
  type StudentAnalyticsChartsResponse,
  type StudentDashboardResponse,
} from '@vact/contracts';
import { readAccessToken } from '../auth/access-token';

export type DashboardFailure = 'unauthorized' | 'forbidden' | 'unavailable';

export class DashboardRequestError extends Error {
  constructor(readonly kind: DashboardFailure) {
    super(`Dashboard request failed: ${kind}`);
  }
}

export const studentDashboardQueryKey = (userId?: string) =>
  ['student-dashboard', userId ?? 'anonymous'] as const;

export const studentAnalyticsChartsQueryKey = (
  period: AnalyticsPeriod,
  userId?: string,
) => ['student-analytics-charts', userId ?? 'anonymous', period] as const;

export const dashboardFailureKind = (error: unknown): DashboardFailure =>
  error instanceof DashboardRequestError ? error.kind : 'unavailable';

/** Loads GET /api/v1/analytics/dashboard with strict schema validation and no-store caching. */
export async function fetchStudentDashboard(
  signal: AbortSignal,
  getToken: () => Promise<string | undefined> = readAccessToken,
): Promise<StudentDashboardResponse> {
  const token = await getToken();
  if (!token) throw new DashboardRequestError('unauthorized');

  let response: Response;
  try {
    response = await fetch('/api/v1/analytics/dashboard', {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new DashboardRequestError('unavailable');
  }

  if (response.status === 401) {
    throw new DashboardRequestError('unauthorized');
  }
  if (response.status === 403) {
    throw new DashboardRequestError('forbidden');
  }
  if (!response.ok) {
    throw new DashboardRequestError('unavailable');
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch (error) {
    if (signal.aborted) throw error;
    throw new DashboardRequestError('unavailable');
  }

  const parsed = studentDashboardResponseSchema.safeParse(body);
  if (!parsed.success) {
    throw new DashboardRequestError('unavailable');
  }

  return parsed.data;
}

export const studentDashboardQueryOptions = (
  userId?: string,
  getToken?: () => Promise<string | undefined>,
) => {
  const tokenReader =
    getToken ?? (userId ? () => readAccessToken(userId) : readAccessToken);
  return queryOptions({
    queryKey: studentDashboardQueryKey(userId),
    queryFn: ({ signal }) => fetchStudentDashboard(signal, tokenReader),
    retry: (count, error) =>
      dashboardFailureKind(error) === 'unavailable' && count < 1,
    refetchOnMount: 'always',
  });
};

/** Loads GET /api/v1/analytics/charts?period=... with strict schema validation and no-store caching. */
export async function fetchStudentAnalyticsCharts(
  period: AnalyticsPeriod,
  signal: AbortSignal,
  getToken: () => Promise<string | undefined> = readAccessToken,
): Promise<StudentAnalyticsChartsResponse> {
  const token = await getToken();
  if (!token) throw new DashboardRequestError('unauthorized');

  let response: Response;
  try {
    response = await fetch(
      `/api/v1/analytics/charts?period=${encodeURIComponent(period)}`,
      {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
        signal,
      },
    );
  } catch (error) {
    if (signal.aborted) throw error;
    throw new DashboardRequestError('unavailable');
  }

  if (response.status === 401) {
    throw new DashboardRequestError('unauthorized');
  }
  if (response.status === 403) {
    throw new DashboardRequestError('forbidden');
  }
  if (!response.ok) {
    throw new DashboardRequestError('unavailable');
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch (error) {
    if (signal.aborted) throw error;
    throw new DashboardRequestError('unavailable');
  }

  const parsed = studentAnalyticsChartsResponseSchema.safeParse(body);
  if (!parsed.success) {
    throw new DashboardRequestError('unavailable');
  }

  return parsed.data;
}

export const studentAnalyticsChartsQueryOptions = (
  period: AnalyticsPeriod,
  userId?: string,
  getToken?: () => Promise<string | undefined>,
) => {
  const tokenReader =
    getToken ?? (userId ? () => readAccessToken(userId) : readAccessToken);
  return queryOptions({
    queryKey: studentAnalyticsChartsQueryKey(period, userId),
    queryFn: ({ signal }) =>
      fetchStudentAnalyticsCharts(period, signal, tokenReader),
    retry: (count, error) =>
      dashboardFailureKind(error) === 'unavailable' && count < 1,
    refetchOnMount: 'always',
  });
};
