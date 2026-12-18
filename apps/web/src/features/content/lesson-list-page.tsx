import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { Lesson } from '@vact/contracts';
import { Link, useSearchParams } from 'react-router';
import { PageHeader } from '../workspace/workspace';
import {
  fetchAuthoringLessons,
  lessonFailureKind,
  lessonKeys,
} from './lesson-api';
import { lessonEditPath, useCmsBase } from './lesson-editor-page';

const statusLabels: Record<Lesson['status'], { label: string; tone: string }> =
  {
    draft: { label: 'Bản nháp', tone: 'warning' },
    published: { label: 'Đã công bố', tone: 'success' },
  };

const formatUpdated = (value: string) =>
  new Date(value).toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

/** Lessons the caller may author: their own (Teacher) or all (Admin). */
export function LessonListPage() {
  const [params, setParams] = useSearchParams();
  const base = useCmsBase();
  const requested = Number(params.get('page') ?? '1');
  const page =
    Number.isInteger(requested) && requested > 0 && requested < 1e6
      ? requested
      : 1;
  const lessons = useQuery({
    queryKey: lessonKeys.list(page),
    queryFn: ({ signal }) => fetchAuthoringLessons(page, signal),
    placeholderData: keepPreviousData,
    retry: (count, error) =>
      lessonFailureKind(error) === 'unavailable' && count < 1,
    refetchOnWindowFocus: false,
  });
  const goTo = (next: number) =>
    setParams(next === 1 ? {} : { page: String(next) });

  return (
    <div className="page">
      <PageHeader
        title="Nội dung & Bài giảng"
        description={
          base === '/admin/cms'
            ? 'Mọi bài giảng trong hệ thống. Học sinh chỉ thấy bài đã công bố.'
            : 'Bài giảng bạn quản lý. Bài mới lưu ở dạng nháp; học sinh chỉ thấy bài đã công bố.'
        }
      >
        <Link className="button primary" to={`${base}/lessons/new`}>
          Tạo bài giảng
        </Link>
      </PageHeader>
      <section className="card" aria-busy={lessons.isPending}>
        {lessons.isPending ? (
          <p role="status">Đang tải bài giảng…</p>
        ) : lessons.isError && !lessons.data ? (
          <div role="alert">
            <p>
              {lessonFailureKind(lessons.error) === 'forbidden'
                ? 'Bạn không có quyền soạn bài giảng.'
                : lessonFailureKind(lessons.error) === 'unauthorized'
                  ? 'Phiên đăng nhập đã hết. Đăng nhập lại để tiếp tục.'
                  : 'Không tải được danh sách bài giảng.'}
            </p>
            {lessonFailureKind(lessons.error) === 'unavailable' && (
              <button
                type="button"
                className="button primary"
                disabled={lessons.isFetching}
                onClick={() => void lessons.refetch()}
              >
                Thử lại
              </button>
            )}
          </div>
        ) : lessons.data.items.length === 0 ? (
          page > 1 ? (
            <p>
              Trang này không có bài giảng.{' '}
              <button
                type="button"
                className="text-link"
                onClick={() => goTo(1)}
              >
                Về trang đầu
              </button>
            </p>
          ) : (
            <p className="muted">
              Chưa có bài giảng nào. Bấm “Tạo bài giảng” để bắt đầu.
            </p>
          )
        ) : (
          <>
            <ul className="lesson-list">
              {lessons.data.items.map((lesson) => (
                <li key={lesson.id} className="lesson-row">
                  <div>
                    <Link
                      className="text-link"
                      to={lessonEditPath(base, lesson.id)}
                    >
                      {lesson.title}
                    </Link>
                    <small className="muted">
                      {lesson.lessonType ? `${lesson.lessonType} · ` : ''}
                      Thứ tự {lesson.sortOrder} · Cập nhật{' '}
                      {formatUpdated(lesson.updatedAt)}
                    </small>
                  </div>
                  <span className={`badge ${statusLabels[lesson.status].tone}`}>
                    {statusLabels[lesson.status].label}
                  </span>
                </li>
              ))}
            </ul>
            {lessons.data.totalPages > 1 && (
              <nav className="row wrap lesson-pager" aria-label="Phân trang">
                <button
                  type="button"
                  className="button small"
                  disabled={page <= 1}
                  onClick={() => goTo(page - 1)}
                >
                  Trang trước
                </button>
                <span className="muted">
                  Trang {page}/{lessons.data.totalPages}
                </span>
                <button
                  type="button"
                  className="button small"
                  disabled={page >= lessons.data.totalPages}
                  onClick={() => goTo(page + 1)}
                >
                  Trang sau
                </button>
              </nav>
            )}
            {lessons.isError && (
              <p role="alert" className="form-alert">
                Không làm mới được danh sách; đang hiển thị dữ liệu trước đó.
              </p>
            )}
          </>
        )}
      </section>
    </div>
  );
}
