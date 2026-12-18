import { zodResolver } from '@hookform/resolvers/zod';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type { Lesson, SubjectTopic } from '@vact/contracts';
import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { topicQueryOptions } from '../curriculum/topic-api';
import { EmptyPage, PageHeader } from '../workspace/workspace';
import {
  fetchAuthoringLesson,
  fetchSubjects,
  fetchSubjectTopics,
  lessonFailureKind,
  lessonKeys,
  saveLesson,
  setLessonStatus,
  type LessonFailure,
  LessonRequestError,
} from './lesson-api';
import { LessonArticle, type LessonArticleData } from './lesson-article';
import { LessonOrder } from './lesson-order';
import {
  applySnippet,
  emptyLessonForm,
  lessonFormSchema,
  snippets,
  toFormValues,
  toLessonInput,
  type LessonFormValues,
  type SnippetName,
} from './lesson-form';

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Teachers author under /teacher/cms, admins under /admin/cms. */
export function useCmsBase() {
  return useLocation().pathname.startsWith('/admin/')
    ? '/admin/cms'
    : '/teacher/cms';
}
export const lessonEditPath = (base: string, id: string) =>
  `${base}/lessons/${id}`;

export function saveErrorMessage(error: unknown): string {
  const kind = lessonFailureKind(error);
  const code = error instanceof LessonRequestError ? error.code : undefined;
  const messages: Record<LessonFailure, string> = {
    invalid: 'Dữ liệu chưa hợp lệ. Kiểm tra lại các trường rồi lưu.',
    conflict:
      code === 'LESSON_TOPIC_CONFLICT'
        ? 'Chuyên đề không tồn tại hoặc chưa được công bố. Chọn chuyên đề khác.'
        : 'Không lưu được do xung đột dữ liệu. Tải lại trang rồi thử lại.',
    forbidden: 'Bạn không có quyền soạn bài giảng.',
    'not-found': 'Không tìm thấy bài giảng hoặc bạn không phải tác giả.',
    unauthorized: 'Phiên đăng nhập đã hết. Đăng nhập lại rồi lưu.',
    unavailable:
      'Không lưu được do lỗi kết nối. Nội dung vẫn còn trên form, hãy thử lưu lại.',
  };
  return messages[kind];
}

export function publishErrorMessage(error: unknown): string {
  const code = error instanceof LessonRequestError ? error.code : undefined;
  if (code === 'LESSON_EMPTY') {
    return 'Bài cần có nội dung trước khi công bố.';
  }
  if (code === 'LESSON_TOPIC_CONFLICT') {
    return 'Chuyên đề của bài đang bị ẩn. Chọn chuyên đề khác rồi lưu trước khi công bố.';
  }
  return saveErrorMessage(error);
}

/** Depth-first topic options so the select reads like the tree. */
export function topicOptions(topics: readonly SubjectTopic[]) {
  const children = new Map<string | null, SubjectTopic[]>();
  for (const topic of topics) {
    const list = children.get(topic.parentId) ?? [];
    list.push(topic);
    children.set(topic.parentId, list);
  }
  const ids = new Set(topics.map((topic) => topic.id));
  const result: { id: string; label: string }[] = [];
  const visit = (parentId: string | null, depth: number) => {
    const list = (children.get(parentId) ?? []).sort(
      (a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id),
    );
    for (const topic of list) {
      result.push({
        id: topic.id,
        label: `${'— '.repeat(depth)}${topic.name}`,
      });
      visit(topic.id, depth + 1);
    }
  };
  visit(null, 0);
  // Topics whose parent is not visible still need an entry.
  for (const topic of topics) {
    if (topic.parentId && !ids.has(topic.parentId)) {
      result.push({ id: topic.id, label: topic.name });
    }
  }
  return result;
}

/** Route target for {base}/lessons/new and {base}/lessons/:lessonId. */
export function LessonEditorPage() {
  const { lessonId } = useParams();
  const base = useCmsBase();
  const isNew = lessonId === undefined || lessonId === 'new';
  const validId = !isNew && uuidPattern.test(lessonId);

  const lesson = useQuery({
    queryKey: lessonKeys.detail(lessonId ?? ''),
    queryFn: ({ signal }) => fetchAuthoringLesson(lessonId ?? '', signal),
    enabled: validId,
    retry: (count, error) =>
      lessonFailureKind(error) === 'unavailable' && count < 1,
    refetchOnWindowFocus: false,
  });
  // Only used to preselect the subject; a hidden topic just leaves it empty.
  const topic = useQuery({
    ...topicQueryOptions(lesson.data?.topicId ?? ''),
    enabled: Boolean(lesson.data),
    retry: false,
    // Moving the lesson to another topic must not unmount the open editor.
    placeholderData: keepPreviousData,
  });

  if (isNew) {
    return <LessonEditor key="new" defaultValues={emptyLessonForm} />;
  }
  if (
    !validId ||
    (!lesson.data && lessonFailureKind(lesson.error) === 'not-found')
  ) {
    return (
      <EmptyPage title="Không tìm thấy bài giảng">
        Bài giảng không tồn tại hoặc bạn không phải tác giả.{' '}
        <Link className="text-link" to={base}>
          Về danh sách bài giảng
        </Link>
      </EmptyPage>
    );
  }
  // A failed background refetch keeps the open editor and its unsaved text.
  if (lesson.isError && !lesson.data) {
    return (
      <div className="page">
        <PageHeader title="Sửa bài giảng" />
        <section className="card">
          <p role="alert">Không tải được bài giảng. Thử lại sau giây lát.</p>
          <button
            type="button"
            className="button primary"
            disabled={lesson.isFetching}
            onClick={() => void lesson.refetch()}
          >
            Thử lại
          </button>
        </section>
      </div>
    );
  }
  // Wait for the topic so the subject select starts on the right subject; a
  // topic the caller cannot see leaves the subject empty but keeps the topic.
  if (!lesson.data || topic.isPending) {
    return (
      <div className="page" aria-busy="true">
        <PageHeader title="Sửa bài giảng" />
        <section className="card">
          <p role="status">Đang tải bài giảng…</p>
        </section>
      </div>
    );
  }
  return (
    <LessonEditor
      key={lesson.data.id}
      lesson={lesson.data}
      defaultValues={toFormValues(
        lesson.data,
        topic.data?.topic.subjectId ?? '',
      )}
    />
  );
}

export function LessonEditor({
  lesson,
  defaultValues,
}: {
  lesson?: Lesson;
  defaultValues: LessonFormValues;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const contentRef = useRef<HTMLTextAreaElement | null>(null);
  const location = useLocation();
  const base = useCmsBase();
  // A new lesson remounts the editor on its own URL; carry the save notice over.
  const [savedAt, setSavedAt] = useState<string | undefined>(() => {
    const state: unknown = location.state;
    return typeof state === 'object' &&
      state !== null &&
      'savedAt' in state &&
      typeof state.savedAt === 'string'
      ? state.savedAt
      : undefined;
  });
  const form = useForm<LessonFormValues>({
    resolver: zodResolver(lessonFormSchema),
    defaultValues,
    mode: 'onTouched',
  });
  const { errors, isDirty } = form.formState;
  const [preview, setPreview] = useState<LessonArticleData | null>(null);
  const subjectId = form.watch('subjectId');
  const topicId = form.watch('topicId');

  const subjects = useQuery({
    queryKey: ['subjects'],
    queryFn: ({ signal }) => fetchSubjects(signal),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
  const topics = useQuery({
    queryKey: ['subject-topics', subjectId],
    queryFn: ({ signal }) => fetchSubjectTopics(subjectId, signal),
    enabled: Boolean(subjectId),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const save = useMutation({
    mutationFn: (values: LessonFormValues) =>
      saveLesson(lesson?.id, toLessonInput(values)),
    onSuccess: (saved) => {
      queryClient.setQueryData(lessonKeys.detail(saved.id), saved);
      void queryClient.invalidateQueries({ queryKey: lessonKeys.all });
      const time = new Date(saved.updatedAt).toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
      });
      setSavedAt(time);
      // Keep the typed values; they now match what was saved.
      form.reset(form.getValues());
      if (!lesson) {
        void navigate(lessonEditPath(base, saved.id), {
          replace: true,
          state: { savedAt: time },
        });
      }
    },
  });

  const options = topics.data ? topicOptions(topics.data.items) : [];
  const keepsCurrentTopic =
    topicId !== '' && !options.some((option) => option.id === topicId);

  const insert = (name: SnippetName) => {
    const area = contentRef.current;
    const text = form.getValues('content');
    const start = area?.selectionStart ?? text.length;
    const end = area?.selectionEnd ?? text.length;
    const next = applySnippet(text, start, end, name);
    form.setValue('content', next.text, { shouldDirty: true });
    requestAnimationFrame(() => {
      area?.focus();
      area?.setSelectionRange(next.start, next.end);
    });
  };

  const publish = useMutation({
    mutationFn: (status: Lesson['status']) =>
      setLessonStatus(lesson?.id ?? '', status),
    onSuccess: (updated) => {
      queryClient.setQueryData(lessonKeys.detail(updated.id), updated);
      void queryClient.invalidateQueries({ queryKey: lessonKeys.all });
      // Learner views pick the change up on their next read.
      queryClient.removeQueries({ queryKey: ['topic-lessons'] });
      queryClient.removeQueries({ queryKey: ['published-lesson'] });
    },
  });

  const showPreview = () => {
    const values = form.getValues();
    setPreview({
      title: values.title.trim() || 'Chưa có tiêu đề',
      lessonType: values.lessonType.trim() || null,
      content: values.content,
    });
  };

  const contentField = form.register('content');
  const title = lesson ? 'Sửa bài giảng' : 'Tạo bài giảng';

  return (
    <div className="page">
      <PageHeader
        title={title}
        description="Soạn nội dung bằng Markdown; công thức viết bằng LaTeX trong $…$ hoặc $$…$$."
      >
        <Link className="button" to={base}>
          Về danh sách
        </Link>
      </PageHeader>
      {lesson?.status === 'published' && (
        <p className="badge warning" role="note">
          Bài đã công bố: thay đổi sẽ hiển thị ngay cho học sinh.
        </p>
      )}
      <form
        className="card form-grid lesson-form"
        noValidate
        onSubmit={form.handleSubmit((values) => save.mutate(values))}
      >
        <div className="lesson-form-row">
          <label>
            Môn học
            <select
              {...form.register('subjectId', {
                onChange: () =>
                  form.setValue('topicId', '', { shouldValidate: false }),
              })}
              value={subjectId}
              aria-invalid={Boolean(errors.subjectId)}
              aria-describedby={errors.subjectId ? 'subject-error' : undefined}
              disabled={subjects.isPending}
            >
              <option value="">
                {subjects.isPending ? 'Đang tải môn học…' : 'Chọn môn học'}
              </option>
              {subjects.data?.items.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </select>
            {errors.subjectId && (
              <small id="subject-error" className="field-error">
                {errors.subjectId.message}
              </small>
            )}
            {subjects.isError && (
              <small className="field-error" role="alert">
                Không tải được môn học.{' '}
                <button
                  type="button"
                  className="text-link"
                  onClick={() => void subjects.refetch()}
                >
                  Thử lại
                </button>
              </small>
            )}
          </label>
          <label>
            Chuyên đề
            <select
              {...form.register('topicId')}
              value={topicId}
              aria-invalid={Boolean(errors.topicId)}
              aria-describedby={errors.topicId ? 'topic-error' : undefined}
              disabled={!subjectId && !keepsCurrentTopic}
            >
              <option value="">
                {!subjectId
                  ? 'Chọn môn học trước'
                  : topics.isPending
                    ? 'Đang tải chuyên đề…'
                    : options.length === 0
                      ? 'Môn này chưa có chuyên đề'
                      : 'Chọn chuyên đề'}
              </option>
              {keepsCurrentTopic && (
                <option value={topicId}>
                  {subjectId
                    ? 'Chuyên đề hiện tại'
                    : 'Chuyên đề hiện tại (không còn hiển thị, hãy chọn lại)'}
                </option>
              )}
              {options.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
            {errors.topicId && (
              <small id="topic-error" className="field-error">
                {errors.topicId.message}
              </small>
            )}
            {topics.isError && (
              <small className="field-error" role="alert">
                Không tải được chuyên đề.{' '}
                <button
                  type="button"
                  className="text-link"
                  onClick={() => void topics.refetch()}
                >
                  Thử lại
                </button>
              </small>
            )}
          </label>
        </div>
        <label>
          Tiêu đề
          <input
            {...form.register('title')}
            defaultValue={defaultValues.title}
            autoComplete="off"
            aria-invalid={Boolean(errors.title)}
            aria-describedby={errors.title ? 'title-error' : undefined}
          />
          {errors.title && (
            <small id="title-error" className="field-error">
              {errors.title.message}
            </small>
          )}
        </label>
        <div className="lesson-form-row">
          <label>
            Loại bài (không bắt buộc)
            <input
              {...form.register('lessonType')}
              defaultValue={defaultValues.lessonType}
              list="lesson-type-suggestions"
              placeholder="Ví dụ: lý thuyết"
              aria-invalid={Boolean(errors.lessonType)}
              aria-describedby={
                errors.lessonType ? 'lesson-type-error' : undefined
              }
            />
            <datalist id="lesson-type-suggestions">
              <option value="Lý thuyết" />
              <option value="Ví dụ" />
              <option value="Bài tập" />
            </datalist>
            {errors.lessonType && (
              <small id="lesson-type-error" className="field-error">
                {errors.lessonType.message}
              </small>
            )}
          </label>
          <label>
            Thứ tự trong chuyên đề
            <input
              {...form.register('sortOrder')}
              defaultValue={defaultValues.sortOrder}
              inputMode="numeric"
              aria-invalid={Boolean(errors.sortOrder)}
              aria-describedby={errors.sortOrder ? 'order-error' : undefined}
            />
            {errors.sortOrder && (
              <small id="order-error" className="field-error">
                {errors.sortOrder.message}
              </small>
            )}
          </label>
        </div>
        <div className="lesson-content">
          <label htmlFor="lesson-content">Nội dung (Markdown + LaTeX)</label>
          <div
            className="row wrap lesson-mode"
            role="group"
            aria-label="Chế độ"
          >
            <button
              type="button"
              className="button small"
              aria-pressed={preview === null}
              onClick={() => setPreview(null)}
            >
              Soạn
            </button>
            <button
              type="button"
              className="button small"
              aria-pressed={preview !== null}
              onClick={showPreview}
            >
              Xem trước
            </button>
          </div>
          {preview && (
            <div className="lesson-preview">
              <p className="muted">
                Xem trước như học sinh thấy, theo nội dung đang soạn (chưa cần
                lưu).
              </p>
              <LessonArticle lesson={preview} />
            </div>
          )}
          <div hidden={preview !== null} className="lesson-source">
            <div
              className="row wrap lesson-toolbar"
              role="toolbar"
              aria-label="Chèn định dạng"
            >
              {(Object.keys(snippets) as SnippetName[]).map((name) => (
                <button
                  key={name}
                  type="button"
                  className="button small"
                  onClick={() => insert(name)}
                >
                  {snippets[name].label}
                </button>
              ))}
            </div>
            <textarea
              id="lesson-content"
              {...contentField}
              defaultValue={defaultValues.content}
              ref={(element) => {
                contentField.ref(element);
                contentRef.current = element;
              }}
              rows={16}
              spellCheck={false}
              aria-invalid={Boolean(errors.content)}
              aria-describedby={
                errors.content ? 'content-error content-hint' : 'content-hint'
              }
            />
            <small id="content-hint" className="muted">
              Ví dụ: $f(x) = x^2 - 4x + 3$. Bấm “Xem trước” để xem như học sinh.
            </small>
          </div>
          {errors.content && (
            <small id="content-error" className="field-error">
              {errors.content.message}
            </small>
          )}
        </div>
        {save.isError && (
          <p role="alert" className="form-alert">
            {saveErrorMessage(save.error)}
          </p>
        )}
        <div className="row wrap">
          <button
            type="submit"
            className="button primary"
            disabled={save.isPending}
          >
            {save.isPending
              ? 'Đang lưu…'
              : lesson?.status === 'published'
                ? 'Lưu thay đổi'
                : 'Lưu bản nháp'}
          </button>
          {savedAt && !save.isPending && !save.isError && (
            <span role="status" className="muted">
              Đã lưu lúc {savedAt}.
            </span>
          )}
        </div>
      </form>
      {lesson && (
        <section
          className="card lesson-publish"
          aria-labelledby="publish-heading"
        >
          <h2 id="publish-heading">Công bố</h2>
          <p>
            Trạng thái:{' '}
            <span
              className={`badge ${lesson.status === 'published' ? 'success' : 'warning'}`}
            >
              {lesson.status === 'published' ? 'Đã công bố' : 'Bản nháp'}
            </span>
          </p>
          <p className="muted">
            {lesson.status === 'published'
              ? 'Học sinh đang xem được bài này. Chuyển về nháp để ẩn bài.'
              : 'Học sinh chưa thấy bài này. Công bố để bài hiện trong chuyên đề.'}
          </p>
          {isDirty && (
            <p className="muted" id="publish-hint">
              Lưu thay đổi trước khi đổi trạng thái.
            </p>
          )}
          {publish.isError && (
            <p role="alert" className="form-alert">
              {publishErrorMessage(publish.error)}
            </p>
          )}
          <button
            type="button"
            className={`button ${lesson.status === 'published' ? '' : 'primary'}`}
            disabled={isDirty || publish.isPending || save.isPending}
            aria-describedby={isDirty ? 'publish-hint' : undefined}
            onClick={() =>
              publish.mutate(
                lesson.status === 'published' ? 'draft' : 'published',
              )
            }
          >
            {publish.isPending
              ? 'Đang cập nhật…'
              : lesson.status === 'published'
                ? 'Chuyển về nháp'
                : 'Công bố'}
          </button>
        </section>
      )}
      {lesson && (
        <LessonOrder
          lesson={lesson}
          locked={isDirty || save.isPending}
          onSaved={(sortOrder) => {
            // The order moved on the server; keep the form in step so the
            // next save does not put the old position back.
            form.reset({ ...form.getValues(), sortOrder: String(sortOrder) });
            queryClient.setQueryData(lessonKeys.detail(lesson.id), {
              ...lesson,
              sortOrder,
            });
          }}
        />
      )}
    </div>
  );
}
