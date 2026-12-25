import {
  QUESTION_PUBLISH_ERRORS,
  type QuestionPublishErrorCode,
} from '@vact/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isQuestionPublishErrorCode,
  publishQuestion,
  questionPublishErrorInfo,
  QuestionRequestError,
} from './question-api';
import {
  buildPublishChecklist,
  QuestionPublishPanel,
  type PublishConditionId,
} from './question-publish-panel';

const sampleQuestionId = '00000000-0000-4000-8000-000000002901';
const sampleVersionId = '00000000-0000-4000-8000-000000002911';

describe('T029.4 QuestionPublishPanel', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('builds all 6 conditions for missing draft, ready draft, published, and archived states', () => {
    const missing = buildPublishChecklist({
      status: 'draft',
      content: '   ',
      optionCount: 1,
      hasValidAnswerKey: false,
    });
    expect(missing).toHaveLength(6);
    expect(
      Object.fromEntries(missing.map((item) => [item.id, item.state])),
    ).toEqual({
      status: 'ready',
      content: 'missing',
      options: 'missing',
      'answer-key': 'missing',
      topics: 'pending',
      'scoring-rule': 'pending',
    });

    const readyDraft = buildPublishChecklist({
      status: 'draft',
      content: 'Câu hỏi hợp lệ',
      optionCount: 4,
      hasValidAnswerKey: true,
    });
    expect(
      Object.fromEntries(readyDraft.map((item) => [item.id, item.state])),
    ).toEqual({
      status: 'ready',
      content: 'ready',
      options: 'ready',
      'answer-key': 'ready',
      topics: 'pending',
      'scoring-rule': 'pending',
    });

    const published = buildPublishChecklist({
      status: 'published',
      content: 'Câu hỏi đã xuất bản',
      optionCount: 4,
      hasValidAnswerKey: true,
    });
    expect(published.every((item) => item.state === 'ready')).toBe(true);

    const archived = buildPublishChecklist({
      status: 'archived',
      content: 'Câu hỏi lưu trữ',
      optionCount: 4,
      hasValidAnswerKey: true,
    });
    expect(archived.find((item) => item.id === 'status')?.state).toBe(
      'missing',
    );
  });

  it.each<[QuestionPublishErrorCode, PublishConditionId]>([
    ['QUESTION_ARCHIVED', 'status'],
    ['QUESTION_NO_DRAFT_VERSION', 'status'],
    ['QUESTION_PUBLISH_CONFLICT', 'status'],
    ['QUESTION_CONTENT_EMPTY', 'content'],
    ['QUESTION_OPTIONS_INSUFFICIENT', 'options'],
    ['QUESTION_ANSWER_KEY_MISSING', 'answer-key'],
    ['QUESTION_ANSWER_KEY_INVALID', 'answer-key'],
    ['QUESTION_TOPIC_MISSING', 'topics'],
    ['QUESTION_PRIMARY_TOPIC_INVALID', 'topics'],
    ['QUESTION_TOPIC_WEIGHT_INVALID', 'topics'],
    ['QUESTION_TOPIC_SUBJECT_MISMATCH', 'topics'],
    ['QUESTION_SCORING_RULE_INVALID', 'scoring-rule'],
  ])(
    'flags the exact condition row as missing for server error %s',
    (errorCode, expectedCondition) => {
      const items = buildPublishChecklist({
        status: 'draft',
        content: 'Câu hỏi hợp lệ',
        optionCount: 4,
        hasValidAnswerKey: true,
        errorCode,
      });
      const target = items.find((item) => item.id === expectedCondition);
      expect(target?.state).toBe('missing');
      expect(target?.detail).toBe(QUESTION_PUBLISH_ERRORS[errorCode].title);
    },
  );

  it('maps all 14 QUESTION_PUBLISH_ERRORS codes and safely handles unknown or prototype keys', () => {
    const allCodes = Object.keys(
      QUESTION_PUBLISH_ERRORS,
    ) as QuestionPublishErrorCode[];
    expect(allCodes).toHaveLength(14);

    for (const code of allCodes) {
      expect(isQuestionPublishErrorCode(code)).toBe(true);
      expect(
        questionPublishErrorInfo(
          new QuestionRequestError('unprocessable', code),
        ),
      ).toEqual({
        code,
        message: QUESTION_PUBLISH_ERRORS[code].title,
      });
    }

    expect(isQuestionPublishErrorCode('toString')).toBe(false);
    expect(isQuestionPublishErrorCode('constructor')).toBe(false);
    expect(
      questionPublishErrorInfo(
        new QuestionRequestError('conflict', 'toString'),
      ),
    ).toEqual({
      message:
        'Không thể xuất bản ở trạng thái hiện tại. Hãy tải lại danh sách câu hỏi.',
    });

    expect(
      questionPublishErrorInfo(
        new QuestionRequestError('unprocessable', 'UNKNOWN_DB_CODE'),
      ),
    ).toEqual({
      message:
        'Câu hỏi chưa đủ điều kiện xuất bản. Vui lòng kiểm tra đáp án và chuyên đề.',
    });

    // Global errors like not-found / forbidden should not mark checklist rows missing.
    for (const globalCode of [
      'QUESTION_NOT_FOUND',
      'QUESTION_FORBIDDEN',
    ] as const) {
      const items = buildPublishChecklist({
        status: 'draft',
        content: 'Câu hỏi hợp lệ',
        optionCount: 4,
        hasValidAnswerKey: true,
        errorCode: globalCode,
      });
      expect(items.some((item) => item.state === 'missing')).toBe(false);
    }

    expect(
      questionPublishErrorInfo(new QuestionRequestError('unauthorized'))
        .message,
    ).toContain('Phiên đăng nhập');
    expect(
      questionPublishErrorInfo(new QuestionRequestError('unavailable')).message,
    ).toContain('kết nối');
  });

  it('sends POST publish request with bearer token and parses 200 and 422 responses', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        Response.json({
          questionId: sampleQuestionId,
          questionVersionId: sampleVersionId,
          versionNo: 1,
          versionStatus: 'published',
          questionStatus: 'published',
        }),
      )
      .mockResolvedValueOnce(
        Response.json(
          {
            code: 'QUESTION_TOPIC_WEIGHT_INVALID',
            title: QUESTION_PUBLISH_ERRORS.QUESTION_TOPIC_WEIGHT_INVALID.title,
          },
          { status: 422 },
        ),
      )
      .mockResolvedValueOnce(Response.json({ invalid: true }));

    const published = await publishQuestion(
      sampleQuestionId,
      async () => 'teacher-token',
    );
    expect(published.versionStatus).toBe('published');
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/v1/admin/questions/${sampleQuestionId}/publish`,
      expect.objectContaining({
        method: 'POST',
        headers: { Authorization: 'Bearer teacher-token' },
      }),
    );

    await expect(
      publishQuestion(sampleQuestionId, async () => 'teacher-token'),
    ).rejects.toMatchObject({
      kind: 'unprocessable',
      code: 'QUESTION_TOPIC_WEIGHT_INVALID',
    });

    await expect(
      publishQuestion(sampleQuestionId, async () => 'teacher-token'),
    ).rejects.toMatchObject({
      kind: 'unavailable',
    });
  });

  it('renders accessible banners, unsaved warning, and disabled states', () => {
    const draftHtml = renderToStaticMarkup(
      <QuestionPublishPanel
        questionId={sampleQuestionId}
        versionNo={1}
        status="draft"
        content="Câu hỏi hợp lệ"
        optionCount={4}
        hasValidAnswerKey={true}
        hasUnsavedChanges={true}
        publishError={{
          code: 'QUESTION_TOPIC_WEIGHT_INVALID',
          message: QUESTION_PUBLISH_ERRORS.QUESTION_TOPIC_WEIGHT_INVALID.title,
        }}
        onPublish={vi.fn()}
      />,
    );
    expect(draftHtml).toContain('role="note"');
    expect(draftHtml).toContain('thay đổi chưa lưu');
    expect(draftHtml).toContain('role="alert"');
    expect(draftHtml).toContain('tabindex="-1"');
    expect(draftHtml).toContain('QUESTION_TOPIC_WEIGHT_INVALID');
    expect(draftHtml).toContain('Chưa đạt');
    expect(draftHtml).toContain('Kiểm tra khi xuất bản');

    const publishingHtml = renderToStaticMarkup(
      <QuestionPublishPanel
        questionId={sampleQuestionId}
        versionNo={1}
        status="draft"
        content="Câu hỏi hợp lệ"
        optionCount={4}
        hasValidAnswerKey={true}
        publishing={true}
        onPublish={vi.fn()}
      />,
    );
    expect(publishingHtml).toContain('Đang xuất bản…');
    expect(publishingHtml).toContain('aria-busy="true"');
    expect(publishingHtml).toContain('disabled=""');

    const publishedHtml = renderToStaticMarkup(
      <QuestionPublishPanel
        questionId={sampleQuestionId}
        versionNo={2}
        status="published"
        content="Câu hỏi đã xuất bản"
        optionCount={4}
        hasValidAnswerKey={true}
        hasUnsavedChanges={true}
        publishSuccess="Đã xuất bản thành công phiên bản v2."
        onPublish={vi.fn()}
      />,
    );
    expect(publishedHtml).toContain('Đã xuất bản');
    expect(publishedHtml).toContain('role="status"');
    expect(publishedHtml).not.toContain('role="note"');
    expect(publishedHtml).toContain('disabled=""');

    const archivedHtml = renderToStaticMarkup(
      <QuestionPublishPanel
        questionId={sampleQuestionId}
        versionNo={1}
        status="archived"
        content="Câu hỏi lưu trữ"
        optionCount={4}
        hasValidAnswerKey={true}
        hasUnsavedChanges={true}
        onPublish={vi.fn()}
      />,
    );
    expect(archivedHtml).toContain('Không thể xuất bản');
    expect(archivedHtml).not.toContain('role="note"');
    expect(archivedHtml).toContain('disabled=""');
  });
});
