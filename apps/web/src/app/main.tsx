import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router';
import { EmptyPage } from '../features/workspace/workspace';
import { AppLayout } from '../layouts/app-layout';
import '../styles/global.css';

const LoginPage = lazy(() => import('../features/auth/login-page'));
const AuthCallbackPage = lazy(
  () => import('../features/auth/auth-callback-page'),
);
const demo =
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
        Exam: lazy(async () => ({
          default: (await import('../features/workspace/exam-page')).ExamPage,
        })),
        Library: lazy(async () => ({
          default: (await import('../features/workspace/library-page'))
            .LibraryPage,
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
const root = document.getElementById('root');
const queryClient = new QueryClient();

if (!root) {
  throw new Error('Missing application root');
}

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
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
              path="learn/:subject?/:topic?"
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
              path="exam"
              element={
                demo ? (
                  <demo.ExamHub />
                ) : (
                  <EmptyPage title="Luyện đề">
                    Chưa có đề được công bố.
                  </EmptyPage>
                )
              }
            />
            <Route
              path="exam/:id"
              element={
                demo ? (
                  <demo.Exam />
                ) : (
                  <EmptyPage title="Phòng thi">Chưa có lượt làm bài.</EmptyPage>
                )
              }
            />
            <Route
              path="library"
              element={
                demo ? (
                  <demo.Library />
                ) : (
                  <EmptyPage title="Thư viện tài liệu">
                    Chưa có tài liệu được công bố.
                  </EmptyPage>
                )
              }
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
            <Route
              path="teacher"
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
            <Route
              path="admin"
              element={
                <EmptyPage title="Quản trị">
                  Chưa có công cụ quản trị để hiển thị.
                </EmptyPage>
              }
            />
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
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
