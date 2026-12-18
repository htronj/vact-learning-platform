import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { RoleName } from '@vact/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { AppRoutes } from '../app/app-routes';
import type { AccountIdentity } from '../features/auth/use-account-identity';
import { adminNavGroups, teacherNavGroups } from './role-navigation';

function makeAccount(roles: RoleName[]): AccountIdentity {
  return {
    name: 'Tài khoản thử',
    email: 'test@example.com',
    roles,
    profileStatus: 'success',
    retryProfile: () => {},
  };
}

function renderWithAccount(path: string, account: AccountIdentity | null) {
  const queryClient = new QueryClient();
  return renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes
          useDemoPages={false}
          accountOverride={account}
          hasAccountOverride
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function extractSidebarHtml(html: string) {
  const match = html.match(/<nav id="sidebar"[\s\S]*?<\/nav>/);
  expect(match).not.toBeNull();
  return match?.[0] ?? '';
}

const teacherLinks = teacherNavGroups.flatMap((group) =>
  group.items.map((item) => ({
    to: item.to,
    label: item.label,
    comingSoon: Boolean(item.comingSoonDescription),
  })),
);

const adminLinks = adminNavGroups.flatMap((group) =>
  group.items.map((item) => ({
    to: item.to,
    label: item.label,
    comingSoon: Boolean(item.comingSoonDescription),
  })),
);

describe('T015.3 Teacher and Admin layouts', () => {
  it('renders a dedicated Teacher shell with Teacher-only menu items', () => {
    const html = renderWithAccount('/teacher', makeAccount(['Teacher']));
    const sidebar = extractSidebarHtml(html);

    expect(html).toContain('data-shell="teacher"');
    expect(html).toContain('Khu vực giáo viên');
    expect(sidebar).toContain('aria-label="Điều hướng giáo viên"');
    expect(sidebar).toContain('Giảng dạy');
    expect(sidebar).not.toContain('Quản trị hệ thống');
    expect(sidebar).not.toContain('Công cụ cá nhân');
  });

  it('renders a dedicated Admin shell with Admin-only menu items', () => {
    const html = renderWithAccount('/admin', makeAccount(['Admin']));
    const sidebar = extractSidebarHtml(html);

    expect(html).toContain('data-shell="admin"');
    expect(html).toContain('Quản trị hệ thống');
    expect(sidebar).toContain('aria-label="Điều hướng quản trị"');
    expect(sidebar).not.toContain('Giảng dạy');
    expect(sidebar).not.toContain('Công cụ cá nhân');
  });

  it.each(teacherLinks)(
    'routes Teacher link "$label" ($to) inside the Teacher shell',
    ({ to, label, comingSoon }) => {
      const html = renderWithAccount(to, makeAccount(['Teacher']));
      const sidebar = extractSidebarHtml(html);

      expect(html).toContain('data-shell="teacher"');
      expect(html).not.toContain('Không tìm thấy trang');
      expect(sidebar.match(/aria-current="page"/g) ?? []).toHaveLength(1);
      expect(sidebar).toMatch(
        new RegExp(
          `aria-current="page"[^>]*href="${to.replace(/\//g, '\\/')}"`,
        ),
      );

      if (comingSoon) {
        expect(html).toContain(`<h1>${label.replace(/&/g, '&amp;')}</h1>`);
        expect(html).toContain('Sắp có');
      }
    },
  );

  it.each(adminLinks)(
    'routes Admin link "$label" ($to) inside the Admin shell',
    ({ to, label, comingSoon }) => {
      const html = renderWithAccount(to, makeAccount(['Admin']));
      const sidebar = extractSidebarHtml(html);

      expect(html).toContain('data-shell="admin"');
      expect(html).not.toContain('Không tìm thấy trang');
      expect(sidebar.match(/aria-current="page"/g) ?? []).toHaveLength(1);
      expect(sidebar).toMatch(
        new RegExp(
          `aria-current="page"[^>]*href="${to.replace(/\//g, '\\/')}"`,
        ),
      );

      if (comingSoon) {
        expect(html).toContain(`<h1>${label.replace(/&/g, '&amp;')}</h1>`);
        expect(html).toContain('Sắp có');
      }
    },
  );

  it('opens the lesson editor for an Admin without the Teacher role', () => {
    const admin = makeAccount(['Admin']);
    for (const path of [
      '/admin/cms',
      '/admin/cms/lessons/new',
      '/admin/cms/lessons/00000000-0000-4000-8000-000000001901',
    ]) {
      const html = renderWithAccount(path, admin);
      expect(html).toContain('data-shell="admin"');
      expect(html).not.toContain('Không tìm thấy trang');
      expect(html).not.toContain('Không có quyền truy cập');
    }
    expect(renderWithAccount('/admin/cms/lessons/new', admin)).toContain(
      '<h1>Tạo bài giảng</h1>',
    );
    // Each area keeps its own role; a mismatch redirects to /403, which
    // renders nothing in a static render.
    expect(renderWithAccount('/teacher/cms', admin)).toBe('');
    expect(renderWithAccount('/admin/cms', makeAccount(['Teacher']))).toBe('');
  });

  it('shows Teacher/Admin workspace links strictly according to caller roles', () => {
    const guestSidebar = extractSidebarHtml(renderWithAccount('/', null));
    expect(guestSidebar).not.toContain('href="/teacher"');
    expect(guestSidebar).not.toContain('href="/admin"');

    const studentSidebar = extractSidebarHtml(
      renderWithAccount('/', makeAccount(['Student'])),
    );
    expect(studentSidebar).not.toContain('href="/teacher"');
    expect(studentSidebar).not.toContain('href="/admin"');

    const teacherOnStudent = extractSidebarHtml(
      renderWithAccount('/', makeAccount(['Student', 'Teacher'])),
    );
    expect(teacherOnStudent).toContain('href="/teacher"');
    expect(teacherOnStudent).not.toContain('href="/admin"');

    const teacherOnTeacher = extractSidebarHtml(
      renderWithAccount('/teacher', makeAccount(['Teacher'])),
    );
    expect(teacherOnTeacher).toContain('href="/"');
    expect(teacherOnTeacher).not.toContain('href="/admin"');

    const adminOnStudent = extractSidebarHtml(
      renderWithAccount('/', makeAccount(['Student', 'Admin'])),
    );
    expect(adminOnStudent).toContain('href="/admin"');
    expect(adminOnStudent).not.toContain('href="/teacher"');

    const adminOnAdmin = extractSidebarHtml(
      renderWithAccount('/admin', makeAccount(['Admin'])),
    );
    expect(adminOnAdmin).toContain('href="/"');
    expect(adminOnAdmin).not.toContain('href="/teacher"');

    const multiRoleOnStudent = extractSidebarHtml(
      renderWithAccount('/', makeAccount(['Student', 'Teacher', 'Admin'])),
    );
    expect(multiRoleOnStudent).toContain('href="/teacher"');
    expect(multiRoleOnStudent).toContain('href="/admin"');

    const multiRoleOnTeacher = extractSidebarHtml(
      renderWithAccount(
        '/teacher',
        makeAccount(['Student', 'Teacher', 'Admin']),
      ),
    );
    expect(multiRoleOnTeacher).toContain('href="/"');
    expect(multiRoleOnTeacher).toContain('href="/admin"');

    const multiRoleOnAdmin = extractSidebarHtml(
      renderWithAccount('/admin', makeAccount(['Student', 'Teacher', 'Admin'])),
    );
    expect(multiRoleOnAdmin).toContain('href="/"');
    expect(multiRoleOnAdmin).toContain('href="/teacher"');
  });
});
