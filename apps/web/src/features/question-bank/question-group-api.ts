import {
  createQuestionGroupVersionResponseSchema,
  questionGroupsResponseSchema,
  questionGroupVersionsResponseSchema,
  saveQuestionGroupDraftResponseSchema,
  type SaveQuestionGroupDraftBody,
} from '@vact/contracts';
import type { z } from 'zod';
import { readAccessToken } from '../auth/access-token';
import {
  QuestionRequestError,
  questionFailureKind,
  type QuestionApiFailure,
  type TokenReader,
} from './question-api';

const statusKinds: Record<number, QuestionApiFailure> = {
  400: 'invalid',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not-found',
  409: 'conflict',
};

async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  options: {
    method?: string;
    body?: unknown;
    signal?: AbortSignal;
    getToken?: TokenReader;
  } = {},
): Promise<T> {
  const token = await (options.getToken ?? readAccessToken)();
  if (!token) throw new QuestionRequestError('unauthorized');

  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method ?? 'GET',
      headers,
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new QuestionRequestError('unavailable');
  }

  if (!response.ok) {
    const problem = (await response.json().catch(() => null)) as {
      code?: unknown;
    } | null;
    throw new QuestionRequestError(
      statusKinds[response.status] ?? 'unavailable',
      typeof problem?.code === 'string' ? problem.code : undefined,
    );
  }

  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new QuestionRequestError('unavailable');
  return parsed.data;
}

export const questionGroupKeys = {
  all: ['authoring-question-groups'] as const,
  list: () => ['authoring-question-groups', 'list'] as const,
  versions: (groupId: string) =>
    ['authoring-question-groups', 'versions', groupId] as const,
};

export const fetchQuestionGroups = (
  signal?: AbortSignal,
  getToken?: TokenReader,
) =>
  request('/api/v1/admin/question-groups', questionGroupsResponseSchema, {
    signal,
    getToken,
  });

export const saveQuestionGroupDraft = (
  groupId: string | undefined,
  body: SaveQuestionGroupDraftBody,
  getToken?: TokenReader,
) =>
  request(
    groupId
      ? `/api/v1/admin/question-groups/${encodeURIComponent(groupId)}`
      : '/api/v1/admin/question-groups',
    saveQuestionGroupDraftResponseSchema,
    { method: groupId ? 'PUT' : 'POST', body, getToken },
  );

export const createQuestionGroupVersion = (
  groupId: string,
  getToken?: TokenReader,
) =>
  request(
    `/api/v1/admin/question-groups/${encodeURIComponent(groupId)}/versions`,
    createQuestionGroupVersionResponseSchema,
    { method: 'POST', getToken },
  );

export const fetchQuestionGroupVersions = (
  groupId: string,
  signal?: AbortSignal,
  getToken?: TokenReader,
) =>
  request(
    `/api/v1/admin/question-groups/${encodeURIComponent(groupId)}/versions`,
    questionGroupVersionsResponseSchema,
    { signal, getToken },
  );

export function questionGroupErrorMessage(error: unknown): string {
  const kind = questionFailureKind(error);
  const code = error instanceof QuestionRequestError ? error.code : undefined;

  if (code === 'QUESTION_GROUP_NOT_DRAFT') {
    return 'Nhóm dữ kiện đã xuất bản hoặc lưu trữ nên không thể sửa trực tiếp. Hãy tạo phiên bản nhóm mới.';
  }
  if (code === 'QUESTION_GROUP_VERSION_CONFLICT') {
    return 'Nhóm dữ kiện đang có bản nháp mở hoặc chưa xuất bản nên không thể tạo phiên bản mới.';
  }

  const messages: Record<QuestionApiFailure, string> = {
    invalid:
      'Dữ liệu nhóm câu hỏi chưa hợp lệ. Kiểm tra lại nội dung, bảng số liệu và đường dẫn hình.',
    conflict:
      'Không thể lưu do xung đột trạng thái nhóm dữ kiện. Tải lại danh sách rồi thử lại.',
    unprocessable:
      'Dữ liệu nhóm dữ kiện chưa đáp ứng điều kiện kiểm tra nghiệp vụ.',
    forbidden: 'Bạn không có quyền tạo hoặc chỉnh sửa nhóm dữ kiện này.',
    'not-found': 'Không tìm thấy nhóm dữ kiện cần cập nhật.',
    unauthorized:
      'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại rồi lưu.',
    unavailable:
      'Không lưu được do lỗi kết nối. Nội dung vẫn được giữ trên form, hãy thử lại.',
  };
  return messages[kind];
}
