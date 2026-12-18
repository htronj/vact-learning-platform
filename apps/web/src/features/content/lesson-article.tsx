import { lazy, Suspense } from 'react';

// Markdown and KaTeX load only where a lesson is shown.
const LessonContent = lazy(() => import('./lesson-content'));

export type LessonArticleData = {
  title: string;
  lessonType: string | null;
  content: string | null;
};

/** The learner's view of a lesson; the editor preview uses the same markup. */
export function LessonArticle({ lesson }: { lesson: LessonArticleData }) {
  return (
    <article className="card lesson-article" aria-labelledby="lesson-title">
      {lesson.lessonType && (
        <p className="badge primary">{lesson.lessonType}</p>
      )}
      <h1 id="lesson-title">{lesson.title}</h1>
      {lesson.content?.trim() ? (
        <Suspense fallback={<p role="status">Đang hiển thị nội dung…</p>}>
          <LessonContent markdown={lesson.content} />
        </Suspense>
      ) : (
        <p className="muted">Bài giảng chưa có nội dung.</p>
      )}
    </article>
  );
}
