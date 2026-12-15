import type { RoleName } from '@vact/contracts';
import { Link, useLocation } from 'react-router';
import { useAccount } from './account-context';
import { roleLabels } from './use-account-identity';
import { PageHeader } from '../workspace/workspace';

type ForbiddenState = {
  from?: string;
  requiredRole?: RoleName;
};

export function ForbiddenPage() {
  const account = useAccount();
  const location = useLocation();
  const state = (location.state as ForbiddenState | null) ?? null;
  const requiredRoleLabel = state?.requiredRole
    ? roleLabels[state.requiredRole]
    : null;
  const currentRoles = account?.roles?.length
    ? account.roles.map((role) => roleLabels[role]).join(', ')
    : null;

  return (
    <div className="page">
      <PageHeader
        title="403 — Không có quyền truy cập"
        description="Tài khoản hiện tại không đủ vai trò để mở khu vực bạn vừa yêu cầu."
      >
        <span className="badge danger">403</span>
      </PageHeader>
      <section className="card" aria-labelledby="forbidden-detail-heading">
        <h2 id="forbidden-detail-heading">Truy cập bị từ chối</h2>
        <p className="muted">
          {requiredRoleLabel
            ? `Khu vực này yêu cầu vai trò ${requiredRoleLabel}.`
            : 'Bạn không có quyền truy cập vào trang này.'}
          {currentRoles ? ` Vai trò hiện tại của bạn: ${currentRoles}.` : ''}
        </p>
        <p className="muted">
          Nếu bạn cần được cấp quyền Giáo viên hoặc Quản trị viên, hãy liên hệ
          quản trị hệ thống. Quyền truy cập dữ liệu luôn được máy chủ kiểm tra
          độc lập.
        </p>
        <div className="row wrap coming-soon-actions">
          <Link className="button primary" to="/">
            Về trang chủ
          </Link>
          {account?.roles?.includes('Teacher') && (
            <Link className="button" to="/teacher">
              Khu vực giáo viên
            </Link>
          )}
          {account?.roles?.includes('Admin') && (
            <Link className="button" to="/admin">
              Quản trị hệ thống
            </Link>
          )}
          <Link className="button" to="/login">
            Quản lý tài khoản
          </Link>
        </div>
      </section>
    </div>
  );
}
