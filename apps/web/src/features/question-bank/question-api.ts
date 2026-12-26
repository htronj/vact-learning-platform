import {
  authoringQuestionsResponseSchema,
  createQuestionVersionResponseSchema,
  importQuestionDraftsResponseSchema,
  publishQuestionResponseSchema,
  QUESTION_PUBLISH_ERRORS,
  questionVersionsResponseSchema,
  saveQuestionDraftResponseSchema,
  subjectsResponseSchema,
  type ImportQuestionDraftsBody,
  type QuestionPublishErrorCode,
  type SaveQuestionDraftBody,
} from '@vact/contracts';
import type { z } from 'zod';
import { readAccessToken } from '../auth/access-token';

export type QuestionApiFailure =
  | 'unauthorized'
  | 'forbidden'
  | 'not-found'
  | 'invalid'
  | 'conflict'
  | 'unprocessable'
  | 'unavailable';

export class QuestionRequestError extends Error {
  constructor(
    readonly kind: QuestionApiFailure,
    readonly code?: string,
  ) {
    super(`Question request failed: ${kind}`);
  }
}

export const questionFailureKind = (error: unknown): QuestionApiFailure =>
  error instanceof QuestionRequestError ? error.kind : 'unavailable';

export type TokenReader = () => Promise<string | undefined>;

const statusKinds: Record<number, QuestionApiFailure> = {
  400: 'invalid',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not-found',
  409: 'conflict',
  422: 'unprocessable',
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

export const questionKeys = {
  all: ['authoring-questions'] as const,
  list: () => ['authoring-questions', 'list'] as const,
  versions: (questionId: string) =>
    ['authoring-questions', 'versions', questionId] as const,
  subjects: () => ['question-bank', 'subjects'] as const,
};

export const fetchAuthoringQuestions = (
  signal?: AbortSignal,
  getToken?: TokenReader,
) =>
  request('/api/v1/admin/questions', authoringQuestionsResponseSchema, {
    signal,
    getToken,
  });

export const saveQuestionDraft = (
  questionId: string | undefined,
  body: SaveQuestionDraftBody,
  getToken?: TokenReader,
) =>
  request(
    questionId
      ? `/api/v1/admin/questions/${encodeURIComponent(questionId)}`
      : '/api/v1/admin/questions',
    saveQuestionDraftResponseSchema,
    { method: questionId ? 'PUT' : 'POST', body, getToken },
  );

export const fetchQuestionSubjects = (
  signal?: AbortSignal,
  getToken?: TokenReader,
) => request('/api/v1/subjects', subjectsResponseSchema, { signal, getToken });

export const fetchQuestionVersions = (
  questionId: string,
  signal?: AbortSignal,
  getToken?: TokenReader,
) =>
  request(
    `/api/v1/admin/questions/${encodeURIComponent(questionId)}/versions`,
    questionVersionsResponseSchema,
    { signal, getToken },
  );

export const createQuestionVersion = (
  questionId: string,
  getToken?: TokenReader,
) =>
  request(
    `/api/v1/admin/questions/${encodeURIComponent(questionId)}/versions`,
    createQuestionVersionResponseSchema,
    { method: 'POST', getToken },
  );

export const publishQuestion = (questionId: string, getToken?: TokenReader) =>
  request(
    `/api/v1/admin/questions/${encodeURIComponent(questionId)}/publish`,
    publishQuestionResponseSchema,
    { method: 'POST', getToken },
  );

export const importQuestionDrafts = (
  body: ImportQuestionDraftsBody,
  getToken?: TokenReader,
) =>
  request(
    '/api/v1/admin/questions/import',
    importQuestionDraftsResponseSchema,
    { method: 'POST', body, getToken },
  );

export function questionImportErrorMessage(error: unknown): string {
  const kind = questionFailureKind(error);
  const messages: Record<QuestionApiFailure, string> = {
    invalid:
      'Dữ liệu nhập chưa hợp lệ. Hãy kiểm tra lại từng dòng lỗi rồi thử lại.',
    conflict:
      'Không thể nhập do xung đột trạng thái dữ liệu. Vui lòng tải lại trang rồi thử lại.',
    unprocessable: 'Dữ liệu nhập chưa đáp ứng điều kiện kiểm tra nghiệp vụ.',
    forbidden: 'Bạn không có quyền nhập câu hỏi hàng loạt.',
    'not-found': 'Không tìm thấy tài nguyên phục vụ nhập câu hỏi.',
    unauthorized:
      'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại rồi nhập.',
    unavailable: 'Không thể nhập câu hỏi do lỗi kết nối. Vui lòng thử lại sau.',
  };
  return messages[kind];
}

export function isQuestionPublishErrorCode(
  value: string | undefined,
): value is QuestionPublishErrorCode {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(QUESTION_PUBLISH_ERRORS, value)
  );
}

export function questionPublishErrorInfo(error: unknown): {
  code?: string;
  message: string;
} {
  const kind = questionFailureKind(error);
  const code = error instanceof QuestionRequestError ? error.code : undefined;

  if (isQuestionPublishErrorCode(code)) {
    return { code, message: QUESTION_PUBLISH_ERRORS[code].title };
  }

  const messages: Record<QuestionApiFailure, string> = {
    invalid: 'Yêu cầu xuất bản chưa hợp lệ. Vui lòng thử lại.',
    conflict:
      'Không thể xuất bản ở trạng thái hiện tại. Hãy tải lại danh sách câu hỏi.',
    unprocessable:
      'Câu hỏi chưa đủ điều kiện xuất bản. Vui lòng kiểm tra đáp án và chuyên đề.',
    forbidden: 'Bạn không có quyền xuất bản câu hỏi này.',
    'not-found': 'Không tìm thấy câu hỏi cần xuất bản.',
    unauthorized:
      'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại rồi xuất bản.',
    unavailable: 'Không thể xuất bản do lỗi kết nối. Vui lòng thử lại sau.',
  };
  return { message: messages[kind] };
}

export function questionSaveErrorMessage(error: unknown): string {
  const kind = questionFailureKind(error);
  const code = error instanceof QuestionRequestError ? error.code : undefined;

  if (code === 'QUESTION_NOT_DRAFT') {
    return 'Câu hỏi đã xuất bản hoặc lưu trữ nên không thể sửa trực tiếp.';
  }
  if (code === 'QUESTION_SUBJECT_CONFLICT') {
    return 'Môn học đã chọn không tồn tại. Vui lòng chọn môn học khác.';
  }
  if (code === 'QUESTION_VERSION_CONFLICT') {
    return 'Câu hỏi đang có bản nháp mở hoặc chưa xuất bản nên không thể tạo phiên bản mới.';
  }

  const messages: Record<QuestionApiFailure, string> = {
    invalid: 'Dữ liệu câu hỏi chưa hợp lệ. Vui lòng kiểm tra lại các trường.',
    conflict:
      'Không thể lưu do xung đột trạng thái câu hỏi. Tải lại danh sách rồi thử lại.',
    unprocessable: 'Dữ liệu câu hỏi chưa đáp ứng điều kiện kiểm tra nghiệp vụ.',
    forbidden: 'Bạn không có quyền tạo hoặc chỉnh sửa câu hỏi này.',
    'not-found': 'Không tìm thấy câu hỏi cần cập nhật.',
    unauthorized: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại rồi lưu.',
    unavailable:
      'Không lưu được do lỗi kết nối. Nội dung vẫn được giữ trên form, hãy thử lại.',
  };
  return messages[kind];
}
