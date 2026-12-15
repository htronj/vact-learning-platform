import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { RoleName } from '@vact/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, type NavigateProps } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../../app/app-routes';
import { evaluateRoleAccess } from './require-role';
import type { AccountIdentity } from './use-account-identity';

vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router')>();
  return {
    ...actual,
    Navigate: ({ to, replace, state }: NavigateProps) => {
      const target = typeof to === 'string' ? to : (to.pathname ?? '');
      const navState =
        (state as { from?: string; requiredRole?: string } | null) ?? {};
      return (
        <div
          data-redirect-to={target}
          data-replace={String(Boolean(replace))}
          data-from={navState.from ?? ''}
          data-required-role={navState.requiredRole ?? ''}
        />
      );
    },
  };
});

function makeAccount(
  roles: RoleName[],
  profileStatus: AccountIdentity['profileStatus'] = 'success',
): AccountIdentity {
  return {
    name: 'Người dùng thử',
    email: 'user@example.com',
    roles,
    profileStatus,
    retryProfile: () => {},
  };
}

function renderPath(
  entry: string | { pathname: string; state?: unknown },
  account: AccountIdentity | null | undefined,
) {
  const queryClient = new QueryClient();
  return renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[entry]}>
        <AppRoutes
          useDemoPages={false}
          accountOverride={account}
          hasAccountOverride
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('T015.4 role route guard and 403 page', () => {
  it('evaluates access decisions for every account state', () => {
    expect(evaluateRoleAccess(undefined, 'Admin')).toBe('loading');
    expect(evaluateRoleAccess(null, 'Admin')).toBe('unauthenticated');
    expect(evaluateRoleAccess(makeAccount([], 'pending'), 'Admin')).toBe(
      'loading',
    );
    expect(evaluateRoleAccess(makeAccount([], 'error'), 'Admin')).toBe('error');
    expect(evaluateRoleAccess(makeAccount(['Student']), 'Admin')).toBe(
      'forbidden',
    );
    expect(evaluateRoleAccess(makeAccount(['Teacher']), 'Admin')).toBe(
      'forbidden',
    );
    expect(evaluateRoleAccess(makeAccount(['Admin']), 'Teacher')).toBe(
      'forbidden',
    );
    expect(evaluateRoleAccess(makeAccount(['Admin']), 'Admin')).toBe('allowed');
    expect(
      evaluateRoleAccess(makeAccount(['Student', 'Teacher']), 'Teacher'),
    ).toBe('allowed');
  });

  it.each([
    ['/admin', ['Student'] as RoleName[], 'Admin'],
    ['/admin/users', ['Student'] as RoleName[], 'Admin'],
    ['/admin', ['Teacher'] as RoleName[], 'Admin'],
    ['/teacher', ['Student'] as RoleName[], 'Teacher'],
    ['/teacher/exams', ['Student'] as RoleName[], 'Teacher'],
    ['/teacher', ['Admin'] as RoleName[], 'Teacher'],
    ['/admin', [] as RoleName[], 'Admin'],
  ])(
    'redirects direct access to %s for roles %j to /403',
    (path, roles, requiredRole) => {
      const html = renderPath(path, makeAccount(roles));

      expect(html).toContain('data-redirect-to="/403"');
      expect(html).toContain('data-replace="true"');
      expect(html).toContain(`data-from="${path}"`);
      expect(html).toContain(`data-required-role="${requiredRole}"`);
      expect(html).not.toContain('data-shell="admin"');
      expect(html).not.toContain('data-shell="teacher"');
    },
  );

  it('redirects unauthenticated callers on protected routes to /login', () => {
    const adminHtml = renderPath('/admin', null);
    expect(adminHtml).toContain('data-redirect-to="/login"');
    expect(adminHtml).toContain('data-from="/admin"');
    expect(adminHtml).not.toContain('data-shell="admin"');

    const teacherHtml = renderPath('/teacher/questions', null);
    expect(teacherHtml).toContain('data-redirect-to="/login"');
    expect(teacherHtml).toContain('data-from="/teacher/questions"');
    expect(teacherHtml).not.toContain('data-shell="teacher"');
  });

  it('shows loading and error states without leaking protected shells', () => {
    const loadingHtml = renderPath('/admin', makeAccount([], 'pending'));
    expect(loadingHtml).toContain('Đang kiểm tra quyền truy cập…');
    expect(loadingHtml).not.toContain('data-shell="admin"');
    expect(loadingHtml).not.toContain('data-redirect-to');

    const errorHtml = renderPath('/admin', makeAccount([], 'error'));
    expect(errorHtml).toContain('Không thể xác minh quyền truy cập');
    expect(errorHtml).toContain('Thử lại');
    expect(errorHtml).not.toContain('data-shell="admin"');
  });

  it('allows matching roles into Teacher and Admin shells', () => {
    const adminHtml = renderPath('/admin', makeAccount(['Admin']));
    expect(adminHtml).toContain('data-shell="admin"');
    expect(adminHtml).not.toContain('data-redirect-to');

    const teacherHtml = renderPath('/teacher', makeAccount(['Teacher']));
    expect(teacherHtml).toContain('data-shell="teacher"');
    expect(teacherHtml).not.toContain('data-redirect-to');
  });

  it('renders the 403 Forbidden page with required role, current role, and recovery links', () => {
    const html = renderPath(
      { pathname: '/403', state: { from: '/admin', requiredRole: 'Admin' } },
      makeAccount(['Student']),
    );

    expect(html).toContain('<h1>403 — Không có quyền truy cập</h1>');
    expect(html).toContain('Quản trị viên');
    expect(html).toContain('Học sinh');
    expect(html).toContain('href="/"');
    expect(html).toContain('href="/login"');
    expect(html).not.toContain('href="/admin"');
  });
});
