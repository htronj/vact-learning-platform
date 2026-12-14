import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { AppRoutes } from '../app/app-routes';
import { studentComingSoonItems, studentNavGroups } from './student-navigation';

function renderRoute(path: string) {
  const queryClient = new QueryClient();
  return renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes useDemoPages={false} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function extractSidebarHtml(html: string) {
  const match = html.match(/<nav id="sidebar"[\s\S]*?<\/nav>/);
  expect(match).not.toBeNull();
  return match?.[0] ?? '';
}

const allStudentLinks = studentNavGroups.flatMap((group) =>
  group.items.flatMap((item) => [
    {
      to: item.to,
      label: item.label,
      comingSoon: Boolean(item.comingSoonDescription),
    },
    ...(item.subitems?.map((subitem) => ({
      to: subitem.to,
      label: subitem.label,
      comingSoon: false,
    })) ?? []),
  ]),
);

describe('T015.2 student navigation layout', () => {
  it('defines the four §18 sidebar groups and all required items', () => {
    expect(studentNavGroups.map((group) => group.label)).toEqual([
      'Tổng quan',
      'Học tập',
      'Công cụ cá nhân',
      'Hỗ trợ',
    ]);

    expect(allStudentLinks.map((item) => item.label)).toEqual([
      'Trang chủ',
      'Lộ trình của tôi',
      'Học theo chuyên đề',
      'Tiếng Việt',
      'Tiếng Anh',
      'Toán',
      'Tư duy khoa học',
      'Luyện đề',
      'Luyện tập tùy chỉnh',
      'Thư viện tài liệu',
      'Sổ tay lỗi sai',
      'Câu hỏi đã lưu',
      'Ghi chú',
      'Thống kê',
      'Lịch học',
      'Lớp học của tôi',
      'Hỏi đáp',
      'Cài đặt',
    ]);
  });

  it('renders keyboard navigation landmarks and all four sidebar groups', () => {
    const html = renderRoute('/');
    const sidebar = extractSidebarHtml(html);

    expect(html).toContain('href="#main-content"');
    expect(html).toContain(
      'id="main-content" class="main-content" tabindex="-1"',
    );
    expect(html).toContain('aria-controls="sidebar"');
    expect(html).toContain('aria-expanded="true"');

    for (const group of studentNavGroups) {
      expect(sidebar).toContain(`aria-labelledby="nav-group-${group.id}"`);
      expect(sidebar).toContain(
        `<p id="nav-group-${group.id}">${group.label}</p>`,
      );
    }
  });

  it.each(allStudentLinks)(
    'routes "$label" ($to) inside the student shell with active link state',
    ({ to, label, comingSoon }) => {
      const html = renderRoute(to);
      const sidebar = extractSidebarHtml(html);

      expect(html).not.toContain('Không tìm thấy trang');

      const activeMatches = sidebar.match(/aria-current="page"/g) ?? [];
      expect(activeMatches).toHaveLength(1);
      expect(sidebar).toContain(`href="${to}"`);
      expect(sidebar).toMatch(
        new RegExp(
          `aria-current="page"[^>]*href="${to.replace(/\//g, '\\/')}"`,
        ),
      );

      if (comingSoon) {
        expect(html).toContain(`<h1>${label}</h1>`);
        expect(html).toContain('Sắp có');
        expect(html).toContain('Tính năng sắp ra mắt');
      }
    },
  );

  it('registers all nine unimplemented §18 items on coming-soon routes', () => {
    expect(studentComingSoonItems.map((item) => item.label)).toEqual([
      'Lộ trình của tôi',
      'Luyện tập tùy chỉnh',
      'Câu hỏi đã lưu',
      'Ghi chú',
      'Thống kê',
      'Lịch học',
      'Lớp học của tôi',
      'Hỏi đáp',
      'Cài đặt',
    ]);
  });

  it('renders the 404 page and no active sidebar item for unknown routes', () => {
    const html = renderRoute('/duong-dan-khong-ton-tai');
    const sidebar = extractSidebarHtml(html);

    expect(html).toContain('<h1>Không tìm thấy trang</h1>');
    expect(sidebar).not.toContain('aria-current="page"');
  });
});
