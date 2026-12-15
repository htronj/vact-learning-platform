import type { RoleName } from '@vact/contracts';
import { Link, Navigate, Outlet, useLocation } from 'react-router';
import { useAccount } from './account-context';
import type { AccountIdentity } from './use-account-identity';

export type RoleAccessDecision =
  'loading' | 'unauthenticated' | 'error' | 'forbidden' | 'allowed';

export function evaluateRoleAccess(
  account: AccountIdentity | null | undefined,
  requiredRole: RoleName,
): RoleAccessDecision {
  if (account === undefined) return 'loading';
  if (account === null) return 'unauthenticated';
  if (account.profileStatus === 'pending') return 'loading';
  if (account.profileStatus === 'error') return 'error';
  return account.roles?.includes(requiredRole) ? 'allowed' : 'forbidden';
}

export function RequireRole({ role }: { role: RoleName }) {
  const account = useAccount();
  const { pathname } = useLocation();
  const decision = evaluateRoleAccess(account, role);

  if (decision === 'loading') {
    return (
      <div className="app-shell">
        <main id="main-content" className="main-content" tabIndex={-1}>
          <div className="page">
            <section className="card">
              <p role="status">Đang kiểm tra quyền truy cập…</p>
            </section>
          </div>
        </main>
      </div>
    );
  }

  if (decision === 'unauthenticated') {
    return <Navigate to="/login" replace state={{ from: pathname }} />;
  }

  if (decision === 'error') {
    return (
      <div className="app-shell">
        <main id="main-content" className="main-content" tabIndex={-1}>
          <div className="page">
            <section className="card" role="alert">
              <h1>Không thể xác minh quyền truy cập</h1>
              <p className="muted">
                Không tải được thông tin vai trò từ máy chủ. Vui lòng thử lại
                hoặc quay về trang chủ.
              </p>
              <div className="row wrap coming-soon-actions">
                <button
                  type="button"
                  className="button primary"
                  onClick={account?.retryProfile}
                >
                  Thử lại
                </button>
                <Link className="button" to="/">
                  Về trang chủ
                </Link>
              </div>
            </section>
          </div>
        </main>
      </div>
    );
  }

  if (decision === 'forbidden') {
    return (
      <Navigate
        to="/403"
        replace
        state={{ from: pathname, requiredRole: role }}
      />
    );
  }

  return <Outlet />;
}
