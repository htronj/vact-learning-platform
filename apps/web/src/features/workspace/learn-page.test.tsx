import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { LearnPage } from './learn-page';

function renderLearn(path: string) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/learn/:subjectCode?" element={<LearnPage />} />
        <Route path="/learn/:subjectCode/:topicId" element={<LearnPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('LearnPage compact reading workspace', () => {
  it('renders a compact topbar, 4-step tab strip, and opens the theory lesson panel by default', () => {
    const html = renderLearn('/learn/math');

    expect(html).toContain('<h1>Học theo chuyên đề</h1>');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('aria-controls="learn-topic-outline"');
    expect(html).toContain('id="learn-topic-outline"');
    expect(html).toContain('Chế độ tập trung');
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain('aria-label="Phần thi"');
    expect(html).toContain('Tiếng Việt');
    expect(html).toContain('Tiếng Anh');
    expect(html).toContain('Toán');
    expect(html).toContain('Tư duy khoa học');
    expect(html).toContain('Bản đồ kiến thức');
    expect(html).toContain('learn-topic-crumb');
    expect(html).toContain('Toán / Hình học Oxy /');
    expect(html).toContain('Phương trình đường thẳng');
    expect(html).not.toContain('Viết phương trình tổng quát');
    expect(html).not.toContain('Chưa xong');
    expect(html).toContain('Chưa hoàn thành');
    expect(html).toContain('0/4 bước');
    expect(html).toContain('role="tablist"');
    expect(html.match(/role="tab"/g) ?? []).toHaveLength(4);
    expect(html).toContain('role="tabpanel"');
    expect(html).toContain('ax + by + c = 0');
    expect(html).toContain('Đánh dấu đã đọc');
    expect(html).toContain('Sang Bài giảng');
  });

  it('shows not-found feedback for an invalid topic slug', () => {
    const html = renderLearn('/learn/math/khong-ton-tai');

    expect(html).toContain('Không tìm thấy chuyên đề');
  });
});
