import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router';
import { AttemptHistoryPage } from '../features/assessment/attempt-history-page';
import { AttemptReviewPage } from '../features/assessment/attempt-review-page';
import { ExamRoomPage } from '../features/assessment/exam-room-page';
import { AccountProvider } from '../features/auth/account-context';
import { ForbiddenPage } from '../features/auth/forbidden-page';
import { RequireRole } from '../features/auth/require-role';
import { KnowledgeMapPage } from '../features/curriculum/knowledge-map-page';
import { TopicPage } from '../features/curriculum/topic-page';
import { LessonEditorPage } from '../features/content/lesson-editor-page';
import { LessonListPage } from '../features/content/lesson-list-page';
import { LessonPage } from '../features/content/lesson-page';
import { QuestionBankPage } from '../features/question-bank/question-bank-page';
import type { AccountIdentity } from '../features/auth/use-account-identity';
import {
  ComingSoonPage,
  type ComingSoonAction,
} from '../features/workspace/coming-soon-page';
import { EmptyPage } from '../features/workspace/workspace';
import { AdminLayout } from '../layouts/admin-layout';
import { AppLayout } from '../layouts/app-layout';
import {
  adminComingSoonItems,
  teacherComingSoonItems,
} from '../layouts/role-navigation';
import { studentComingSoonItems } from '../layouts/student-navigation';
import { TeacherLayout } from '../layouts/teacher-layout';

const LoginPage = lazy(() => import('../features/auth/login-page'));
const AuthCallbackPage = lazy(
  () => import('../features/auth/auth-callback-page'),
);
const LibraryPage = lazy(async () => ({
  default: (await import('../features/workspace/library-page')).LibraryPage,
}));
const demoPages =
  import.meta.env.MODE !== 'production-site'
    ? {
        Home: lazy(async () => ({
          default: (await import('../features/workspace/home-page')).HomePage,
        })),
        Learn: lazy(async () => ({
          default: (await import('../features/workspace/learn-page')).LearnPage,
        })),
        ExamHub: lazy(async () => ({
          default: (await import('../features/workspace/exam-page')).ExamHub,
        })),
        Mistakes: lazy(async () => ({
          default: (await import('../features/workspace/mistakes-page'))
            .MistakesPage,
        })),
        Teacher: lazy(async () => ({
          default: (await import('../features/workspace/teacher-page'))
            .TeacherPage,
        })),
      }
    : undefined;

const teacherFallbackActions: readonly ComingSoonAction[] = [
  { to: '/teacher', label: 'Về lớp học & giao bài', primary: true },
  { to: '/', label: 'Khu vực học sinh' },
];

const adminFallbackActions: readonly ComingSoonAction[] = [
  { to: '/admin', label: 'Về tổng quan hệ thống', primary: true },
  { to: '/', label: 'Khu vực học sinh' },
];

export function AppRoutes({
  useDemoPages = import.meta.env.MODE !== 'production-site',
  accountOverride,
  hasAccountOverride = false,
}: {
  useDemoPages?: boolean;
  accountOverride?: AccountIdentity | null;
  hasAccountOverride?: boolean;
}) {
  const demo = useDemoPages ? demoPages : undefined;

  return (
    <AccountProvider
      override={accountOverride}
      hasOverride={hasAccountOverride}
    >
      <Routes>
        <Route element={<RequireRole role="Teacher" />}>
          <Route path="teacher" element={<TeacherLayout />}>
            <Route
              index
              element={
                demo ? (
                  <demo.Teacher />
                ) : (
                  <EmptyPage title="Khu vực giáo viên">
                    Chưa có lớp được hiển thị.
                  </EmptyPage>
                )
              }
            />
            <Route path="cms" element={<LessonListPage />} />
            <Route path="cms/lessons/new" element={<LessonEditorPage />} />
            <Route
              path="cms/lessons/:lessonId"
              element={<LessonEditorPage />}
            />
            <Route path="questions" element={<QuestionBankPage />} />
            <Route
              path="questions/import"
              element={<QuestionBankPage initialTab="import" />}
            />
            {teacherComingSoonItems.map((item) => (
              <Route
                key={item.to}
                path={item.to.replace(/^\/teacher\//, '')}
                element={
                  <ComingSoonPage
                    title={item.label}
                    groupLabel={item.groupLabel}
                    description={item.description}
                    actions={teacherFallbackActions}
                  />
                }
              />
            ))}
            <Route
              path="*"
              element={
                <EmptyPage title="Không tìm thấy trang">
                  Kiểm tra địa chỉ hoặc quay về khu vực giáo viên.
                </EmptyPage>
              }
            />
          </Route>
        </Route>

        <Route element={<RequireRole role="Admin" />}>
          <Route path="admin" element={<AdminLayout />}>
            <Route
              index
              element={
                <EmptyPage title="Tổng quan hệ thống">
                  Chưa có công cụ quản trị để hiển thị.
                </EmptyPage>
              }
            />
            <Route path="cms" element={<LessonListPage />} />
            <Route path="cms/lessons/new" element={<LessonEditorPage />} />
            <Route
              path="cms/lessons/:lessonId"
              element={<LessonEditorPage />}
            />
            <Route path="questions" element={<QuestionBankPage />} />
            <Route
              path="questions/import"
              element={<QuestionBankPage initialTab="import" />}
            />
            {adminComingSoonItems.map((item) => (
              <Route
                key={item.to}
                path={item.to.replace(/^\/admin\//, '')}
                element={
                  <ComingSoonPage
                    title={item.label}
                    groupLabel={item.groupLabel}
                    description={item.description}
                    actions={adminFallbackActions}
                  />
                }
              />
            ))}
            <Route
              path="*"
              element={
                <EmptyPage title="Không tìm thấy trang">
                  Kiểm tra địa chỉ hoặc quay về trang quản trị hệ thống.
                </EmptyPage>
              }
            />
          </Route>
        </Route>

        <Route element={<AppLayout />}>
          <Route
            index
            element={
              demo ? (
                <demo.Home />
              ) : (
                <EmptyPage title="V-ACT Learning Platform">
                  Ôn tập cho kỳ thi đánh giá năng lực.
                </EmptyPage>
              )
            }
          />
          <Route
            path="login"
            element={
              <Suspense
                fallback={<p role="status">Đang tải trang đăng nhập…</p>}
              >
                <LoginPage />
              </Suspense>
            }
          />
          <Route
            path="auth/callback"
            element={
              <Suspense
                fallback={<p role="status">Đang hoàn tất đăng nhập…</p>}
              >
                <AuthCallbackPage />
              </Suspense>
            }
          />
          <Route
            path="learn/:subjectCode?"
            element={
              demo ? (
                <demo.Learn />
              ) : (
                <EmptyPage title="Học theo chuyên đề">
                  Chưa có bài học được công bố.
                </EmptyPage>
              )
            }
          />
          <Route
            path="learn/:subjectCode/map"
            element={<KnowledgeMapPage demo={Boolean(demo)} />}
          />
          <Route
            path="learn/:subjectCode/:topicId"
            element={demo ? <demo.Learn /> : <TopicPage />}
          />
          <Route
            path="learn/:subjectCode/:topicId/lessons/:lessonId"
            element={<LessonPage />}
          />
          <Route
            path="exam"
            element={
              demo ? (
                <demo.ExamHub />
              ) : (
                <EmptyPage title="Luyện đề">Chưa có đề được công bố.</EmptyPage>
              )
            }
          />
          <Route path="exam/history" element={<AttemptHistoryPage />} />
          <Route path="exam/:id/review" element={<AttemptReviewPage />} />
          <Route
            path="exam/:id"
            element={<ExamRoomPage demo={Boolean(demo)} />}
          />
          <Route
            path="library"
            element={<LibraryPage demo={Boolean(demo)} />}
          />
          <Route
            path="mistakes"
            element={
              demo ? (
                <demo.Mistakes />
              ) : (
                <EmptyPage title="Sổ tay lỗi sai">
                  Chưa có dữ liệu ôn tập.
                </EmptyPage>
              )
            }
          />
          {studentComingSoonItems.map((item) => (
            <Route
              key={item.to}
              path={item.to.replace(/^\//, '')}
              element={
                <ComingSoonPage
                  title={item.label}
                  groupLabel={item.groupLabel}
                  description={item.description}
                />
              }
            />
          ))}
          <Route path="403" element={<ForbiddenPage />} />
          <Route
            path="*"
            element={
              <EmptyPage title="Không tìm thấy trang">
                Kiểm tra địa chỉ hoặc trở về trang chủ.
              </EmptyPage>
            }
          />
        </Route>
      </Routes>
    </AccountProvider>
  );
}
