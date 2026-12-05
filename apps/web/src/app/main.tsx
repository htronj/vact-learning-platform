import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router';
import { PreviewExamples } from '../features/preview/preview-examples';
import { AppLayout } from '../layouts/app-layout';
import '../styles/global.css';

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
                <>
                  <h1>V-ACT Learning Platform</h1>
                  <PreviewExamples />
                </>
              }
            />
            <Route path="login" element={<h1>Đăng nhập</h1>} />
            <Route path="learn" element={<h1>Học theo chuyên đề</h1>} />
            <Route path="exam/:id" element={<h1>Phòng thi</h1>} />
            <Route path="teacher" element={<h1>Khu vực giáo viên</h1>} />
            <Route path="admin" element={<h1>Quản trị</h1>} />
            <Route path="*" element={<h1>Không tìm thấy trang</h1>} />
          </Route>
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
