import { Suspense, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { Icon, type IconName } from '../components/icon';
import {
  roleLabels,
  useAccountIdentity,
  type AccountIdentity,
} from '../features/auth/use-account-identity';
import { isDemo, subjects } from '../features/workspace/workspace';

const home = { to: '/', label: 'Trang chủ', icon: 'home' } as const;
const learn = {
  to: '/learn',
  label: 'Học theo chuyên đề',
  icon: 'book',
} as const;
const exams = { to: '/exam', label: 'Luyện đề', icon: 'timer' } as const;
const library = {
  to: '/library',
  label: 'Thư viện tài liệu',
  icon: 'library',
} as const;
const mistakes = {
  to: '/mistakes',
  label: 'Sổ tay lỗi sai',
  icon: 'alert',
} as const;
const teacher = {
  to: '/teacher',
  label: 'Khu vực giáo viên',
  icon: 'users',
} as const;

export type AppOutletContext = {
  dark: boolean;
  toggleTheme: () => void;
  account: AccountIdentity | null | undefined;
};

function MenuLink({
  to,
  label,
  icon,
  onClick,
}: {
  to: string;
  label: string;
  icon: IconName;
  onClick?: () => void;
}) {
  return (
    <NavLink
      to={to}
      end={to === '/'}
      className="nav-item"
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <Icon name={icon} />
      <span>{label}</span>
    </NavLink>
  );
}

export function AppLayout() {
  const { pathname } = useLocation();
  const mainContent = useRef<HTMLElement>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const account = useAccountIdentity();
  const roleText = account?.roles?.map((role) => roleLabels[role]).join(', ');
  const [dark, setDark] = useState(
    () => localStorage.getItem('vact-theme') === 'dark',
  );
  const focusMode = pathname.startsWith('/exam/');
  const teacherMode = pathname === '/teacher';

  useEffect(() => {
    if (mainContent.current) mainContent.current.scrollTop = 0;
  }, [pathname]);

  function toggleTheme() {
    localStorage.setItem('vact-theme', dark ? 'light' : 'dark');
    setDark(!dark);
  }

  return (
    <div className="app-shell" data-theme={dark ? 'dark' : 'light'}>
      <a className="skip-link" href="#main-content">
        Chuyển đến nội dung
      </a>
      {!focusMode && (
        <header className="topbar">
          <div className="row">
            {!teacherMode && (
              <button
                type="button"
                className="icon-button desktop-toggle"
                aria-label={
                  collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'
                }
                aria-expanded={!collapsed}
                aria-controls="sidebar"
                onClick={() => setCollapsed(!collapsed)}
              >
                <Icon name="panelLeft" />
              </button>
            )}
            <Link className="wordmark" to="/">
              V-ACT
            </Link>
            {teacherMode && (
              <span className="muted teacher-label">Khu vực giáo viên</span>
            )}
          </div>
          <div className="row">
            {isDemo && (
              <span className="badge muted" title="Dữ liệu minh họa">
                Minh họa
              </span>
            )}
            <button
              type="button"
              className="icon-button"
              aria-label={dark ? 'Chuyển chế độ sáng' : 'Chuyển chế độ tối'}
              onClick={toggleTheme}
            >
              <Icon name={dark ? 'sun' : 'moon'} />
            </button>
            {account ? (
              <Link
                to="/login"
                className="account-link account-identity"
                title={
                  [account.name, account.email, roleText]
                    .filter(Boolean)
                    .join(' · ') || 'Tài khoản'
                }
              >
                <span>{account.name ?? account.email ?? 'Tài khoản'}</span>
                {(roleText || (account.name && account.email)) && (
                  <small>{roleText || account.email}</small>
                )}
              </Link>
            ) : (
              <Link to="/login" className="account-link">
                {account === null ? 'Đăng nhập' : 'Tài khoản'}
              </Link>
            )}
          </div>
        </header>
      )}
      <div className="shell-body">
        {!focusMode && !teacherMode && (
          <nav
            id="sidebar"
            className={collapsed ? 'sidebar collapsed' : 'sidebar'}
            aria-label="Điều hướng chính"
          >
            <div className="nav-group">
              <p>Tổng quan</p>
              <MenuLink {...home} />
            </div>
            <div className="nav-group">
              <p>Học tập</p>
              <MenuLink {...learn} />
              {!collapsed && (
                <div className="subject-nav">
                  {subjects.map((subject) => (
                    <NavLink key={subject.id} to={`/learn/${subject.id}`}>
                      <span className={`subject-dot ${subject.id}`} />
                      {subject.name}
                    </NavLink>
                  ))}
                </div>
              )}
              <MenuLink {...exams} />
              <MenuLink {...library} />
            </div>
            <div className="nav-group">
              <p>Công cụ cá nhân</p>
              <MenuLink {...mistakes} />
            </div>
            {isDemo && (
              <div className="nav-group">
                <p>Khu vực giáo viên</p>
                <MenuLink {...teacher} />
              </div>
            )}
          </nav>
        )}
        <main
          ref={mainContent}
          id="main-content"
          className="main-content"
          tabIndex={-1}
        >
          <Suspense fallback={<p role="status">Đang tải…</p>}>
            <Outlet
              context={
                { dark, toggleTheme, account } satisfies AppOutletContext
              }
            />
          </Suspense>
        </main>
      </div>
      {!focusMode && !teacherMode && (
        <nav className="bottom-nav" aria-label="Điều hướng nhanh">
          {[
            home,
            { ...learn, label: 'Học tập' },
            exams,
            { ...mistakes, label: 'Lỗi sai' },
          ].map((item) => (
            <MenuLink
              key={item.to}
              {...item}
              onClick={() => setMenuOpen(false)}
            />
          ))}
          <button
            type="button"
            className="nav-item"
            aria-expanded={menuOpen}
            aria-controls={menuOpen ? 'mobile-menu' : undefined}
            onClick={() => setMenuOpen(!menuOpen)}
          >
            <Icon name={menuOpen ? 'x' : 'menu'} />
            <span>Thêm</span>
          </button>
        </nav>
      )}
      {!focusMode && menuOpen && (
        <nav
          id="mobile-menu"
          className="mobile-menu card"
          aria-label="Điều hướng bổ sung"
          onClick={() => setMenuOpen(false)}
        >
          <MenuLink {...library} />
          {isDemo && <MenuLink {...teacher} />}
          <Link className="nav-item" to="/login">
            <Icon name="users" />
            Tài khoản
          </Link>
        </nav>
      )}
    </div>
  );
}
