import { queryOptions } from '@tanstack/react-query';
import {
  problemDetailsSchema,
  resourceAccessResponseSchema,
  resourceSearchResponseSchema,
  type ResourceAccessPurpose,
  type ResourceSearchQuery,
} from '@vact/contracts';
import { z, type ZodType } from 'zod';
import { readAccessToken } from '../auth/access-token';
import { fetchSubjects } from './lesson-api';

export const libraryPageSize = 20;

class ResourceRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code?: string,
  ) {
    super('Resource request failed');
  }
}

export function resourceErrorMessage(error: unknown, fallback: string) {
  if (error instanceof ResourceRequestError) {
    if (error.status === 401)
      return 'Phiên đăng nhập đã hết. Hãy đăng nhập lại.';
    if (error.code === 'RESOURCE_NOT_FOUND') {
      return 'Tài liệu không còn khả dụng hoặc bạn không có quyền truy cập.';
    }
    if (error.code === 'INVALID_RESOURCE_QUERY') {
      return 'Yêu cầu tài liệu không hợp lệ.';
    }
  }
  return fallback;
}

async function request<T>(
  path: string,
  schema: ZodType<T>,
  signal?: AbortSignal,
  method = 'GET',
): Promise<T> {
  const token = await readAccessToken();
  if (!token) throw new ResourceRequestError(401);
  const response = await fetch(path, {
    method,
    headers: { Authorization: `Bearer ${token}` },
    signal,
  });
  const body: unknown =
    response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    const problem = problemDetailsSchema.safeParse(body);
    throw new ResourceRequestError(response.status, problem.data?.code);
  }
  return schema.parse(body);
}

export const resourceKeys = {
  lists: (userId: string) => ['library-resources', userId] as const,
  list: (userId: string, filters: ResourceSearchQuery) =>
    [...resourceKeys.lists(userId), filters] as const,
};

export const librarySubjectsOptions = () =>
  queryOptions({
    queryKey: ['subjects'],
    queryFn: ({ signal }) => fetchSubjects(signal),
    retry: false,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

export const resourceListOptions = (
  userId: string,
  filters: ResourceSearchQuery,
) =>
  queryOptions({
    queryKey: resourceKeys.list(userId, filters),
    queryFn: ({ signal }) => {
      const query = new URLSearchParams();
      for (const [key, value] of Object.entries(filters)) {
        if (value !== undefined && value !== '') query.set(key, String(value));
      }
      return request(
        `/api/v1/resources?${query}`,
        resourceSearchResponseSchema,
        signal,
      );
    },
    retry: false,
    refetchOnWindowFocus: false,
  });

const resourcePath = (id: string) =>
  `/api/v1/resources/${encodeURIComponent(id)}`;

export const changeResourceBookmark = (id: string, saved: boolean) =>
  request(
    `${resourcePath(id)}/bookmark`,
    z.null(),
    undefined,
    saved ? 'PUT' : 'DELETE',
  );

export const fetchResourceAccess = (
  id: string,
  purpose: ResourceAccessPurpose,
  signal?: AbortSignal,
) =>
  request(
    `${resourcePath(id)}/access-url?purpose=${purpose}`,
    resourceAccessResponseSchema,
    signal,
  );
