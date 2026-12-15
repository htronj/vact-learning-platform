import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { RoleName } from '@vact/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { AppRoutes } from '../app/app-routes';
import type { AccountIdentity } from '../features/auth/use-account-identity';

const cssPath = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../styles/global.css',
);

function renderShell(path: string, roles: RoleName[]) {
  const queryClient = new QueryClient();
  const account: AccountIdentity = {
    name: 'Nguyễn Văn An',
    email: 'an@example.com',
    roles,
    profileStatus: 'success',
    retryProfile: () => {},
  };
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

describe('T015.5 responsive shells and keyboard landmarks', () => {
  it.each([
    ['student', '/', ['Student'] as RoleName[], 'Điều hướng chính'],
    ['teacher', '/teacher', ['Teacher'] as RoleName[], 'Điều hướng giáo viên'],
    ['admin', '/admin', ['Admin'] as RoleName[], 'Điều hướng quản trị'],
  ])(
    'provides skip-link, collapsible sidebar, and 5-slot mobile bottom nav on the %s shell',
    (shell, path, roles, sidebarLabel) => {
      const html = renderShell(path, roles);

      expect(html).toContain(`data-shell="${shell}"`);
      expect(html).toContain(
        '<a class="skip-link" href="#main-content">Chuyển đến nội dung</a>',
      );
      expect(html).toContain(
        '<main id="main-content" class="main-content" tabindex="-1">',
      );
      expect(html).toContain('aria-controls="sidebar"');
      expect(html).toContain('aria-expanded="true"');
      expect(html).toContain(`aria-label="${sidebarLabel}"`);

      const bottomNavMatch = html.match(
        /<nav class="bottom-nav" aria-label="Điều hướng nhanh">[\s\S]*?<\/nav>/,
      );
      expect(bottomNavMatch).not.toBeNull();
      const bottomNav = bottomNavMatch?.[0] ?? '';
      const navItems = bottomNav.match(/class="nav-item(?:\s+active)?"/g) ?? [];
      expect(navItems).toHaveLength(5);
      expect(bottomNav).toContain('<span>Thêm</span>');
      expect(bottomNav).toContain('aria-expanded="false"');

      // Decorative SVGs stay hidden from screen readers.
      const svgs = html.match(/<svg\b[^>]*>/g) ?? [];
      expect(svgs.length).toBeGreaterThan(0);
      for (const svg of svgs) {
        expect(svg).toContain('aria-hidden="true"');
      }
    },
  );

  it('defines responsive breakpoints covering 360px, 768px, and 1280px plus keyboard focus rules', () => {
    const css = readFileSync(cssPath, 'utf8');

    expect(css).toContain(':focus-visible');
    expect(css).toContain('@media (width > 760px)');
    expect(css).toContain('@media (max-width: 1100px)');
    expect(css).toContain('@media (max-width: 900px)');
    expect(css).toContain('@media (max-width: 760px)');
    expect(css).toContain('@media (max-width: 380px)');
    expect(css).toContain('scroll-margin-bottom: 84px');
    expect(css).toContain('.mobile-menu-backdrop');
    expect(css).toContain('max-height: calc(100dvh - 132px)');
  });
});
