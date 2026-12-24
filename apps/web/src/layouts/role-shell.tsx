import { Suspense, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { ErrorBoundary, SectionError } from '../components/error-boundary';
import { Icon, type IconName } from '../components/icon';
import { useAccount } from '../features/auth/account-context';
import {
  roleLabels,
  type AccountIdentity,
} from '../features/auth/use-account-identity';
import { isDemo } from '../features/workspace/workspace';
import { useNetworkStatus } from '../pwa/network-status';
import { OfflineStatusBanner } from '../pwa/offline-status-banner';
import {
  applyPwaUpdate,
  dismissPwaUpdate,
  usePwaUpdate,
} from '../pwa/sw-updates';
import { PwaUpdateBanner } from '../pwa/update-banner';
import {
  getWorkspaceSwitcherGroup,
  type ShellArea,
  type ShellNavGroup,
  type ShellNavItem,
} from './role-navigation';

export type AppOutletContext = {
  dark: boolean;
  toggleTheme: () => void;
  account: AccountIdentity | null | undefined;
};

function MenuLink({
  to,
  label,
  icon,
  end,
  onClick,
}: {
  to: string;
  label: string;
  icon: IconName;
  end?: boolean;
  onClick?: () => void;
}) {
  return (
    <NavLink
      to={to}
      end={end}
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

function NavGroupList({
  groups,
  prefix,
  collapsed,
  onNavigate,
}: {
  groups: readonly ShellNavGroup[];
  prefix: string;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  return (
    <>
      {groups.map((group) => {
        const headingId = `${prefix}-${group.id}`;
        return (
          <div
            key={group.id}
            className="nav-group"
            role="group"
            aria-labelledby={headingId}
          >
            <p id={headingId}>{group.label}</p>
            {group.items.map((item) => (
              <div key={item.to}>
                <MenuLink
                  to={item.to}
                  label={item.label}
                  icon={item.icon}
                  end={item.end}
                  onClick={onNavigate}
                />
                {item.subitems && !collapsed && (
                  <div className="subject-nav">
                    {item.subitems.map((subitem) => (
                      <NavLink
                        key={subitem.id}
                        to={subitem.to}
                        onClick={onNavigate}
                      >
                        <span
                          className={`subject-dot ${subitem.id}`}
                          aria-hidden="true"
                        />
                        {subitem.label}
                      </NavLink>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        );
      })}
    </>
  );
}

export function RoleShell({
  area,
  areaLabel,
  homeTo = '/',
  sidebarLabel,
  groups,
  bottomItems,
  focusMode = false,
}: {
  area: ShellArea;
  areaLabel?: string;
  homeTo?: string;
  sidebarLabel: string;
  groups: readonly ShellNavGroup[];
  bottomItems: readonly ShellNavItem[];
  focusMode?: boolean;
}) {
  const { pathname } = useLocation();
  const mainContent = useRef<HTMLElement>(null);
  const mobileMoreButton = useRef<HTMLButtonElement>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const account = useAccount();
  const network = useNetworkStatus();
  const pwaUpdate = usePwaUpdate();
  const roleText = account?.roles?.map((role) => roleLabels[role]).join(', ');
  const [dark, setDark] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.localStorage.getItem('vact-theme') === 'dark',
  );

  const switcherGroup = getWorkspaceSwitcherGroup(account?.roles, area);
  const allGroups = switcherGroup ? [...groups, switcherGroup] : groups;

  useEffect(() => {
    if (mainContent.current) mainContent.current.scrollTop = 0;
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        mobileMoreButton.current?.focus();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [menuOpen]);

  function toggleTheme() {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('vact-theme', dark ? 'light' : 'dark');
    }
    setDark(!dark);
  }

  return (
    <div
      className="app-shell"
      data-shell={area}
      data-theme={dark ? 'dark' : 'light'}
    >
      <a className="skip-link" href="#main-content">
        Chuyển đến nội dung
      </a>
      {!focusMode && (
        <header className="topbar">
          <div className="row">
            <button
              type="button"
              className="icon-button desktop-toggle"
              aria-label={collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
              aria-expanded={!collapsed}
              aria-controls="sidebar"
              onClick={() => setCollapsed(!collapsed)}
            >
              <Icon name="panelLeft" />
            </button>
            <Link className="wordmark" to={homeTo}>
              V-ACT
            </Link>
            {areaLabel && <span className="muted area-label">{areaLabel}</span>}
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
        {!focusMode && (
          <nav
            id="sidebar"
            className={collapsed ? 'sidebar collapsed' : 'sidebar'}
            aria-label={sidebarLabel}
          >
            <NavGroupList
              groups={allGroups}
              prefix="nav-group"
              collapsed={collapsed}
            />
          </nav>
        )}
        <main
          ref={mainContent}
          id="main-content"
          className="main-content"
          tabIndex={-1}
        >
          <OfflineStatusBanner
            online={network.online}
            justReconnected={network.justReconnected}
            checking={network.checking}
            checkFailed={network.checkFailed}
            focusMode={focusMode}
            onRetry={() => {
              void network.checkConnection();
            }}
            onReload={() => window.location.reload()}
            onDismissReconnected={network.dismissReconnected}
          />
          <PwaUpdateBanner
            visible={
              network.online &&
              pwaUpdate.updateAvailable &&
              !pwaUpdate.dismissed
            }
            updating={pwaUpdate.updating}
            focusMode={focusMode}
            onUpdate={() => applyPwaUpdate()}
            onDismiss={dismissPwaUpdate}
          />
          <ErrorBoundary
            resetKey={pathname}
            fallback={(props) => (
              <SectionError {...props} offline={!network.online} />
            )}
          >
            <Suspense fallback={<p role="status">Đang tải…</p>}>
              <Outlet
                context={
                  { dark, toggleTheme, account } satisfies AppOutletContext
                }
              />
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
      {!focusMode && (
        <nav className="bottom-nav" aria-label="Điều hướng nhanh">
          {bottomItems.map((item) => (
            <MenuLink
              key={item.to}
              to={item.to}
              label={item.label}
              icon={item.icon}
              end={item.end}
              onClick={() => setMenuOpen(false)}
            />
          ))}
          <button
            ref={mobileMoreButton}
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
        >
          <NavGroupList
            groups={allGroups}
            prefix="mobile-nav-group"
            collapsed={false}
            onNavigate={() => setMenuOpen(false)}
          />
          <div className="nav-group">
            <Link
              className="nav-item"
              to="/login"
              onClick={() => setMenuOpen(false)}
            >
              <Icon name="users" />
              <span>Tài khoản</span>
            </Link>
          </div>
        </nav>
      )}
    </div>
  );
}
