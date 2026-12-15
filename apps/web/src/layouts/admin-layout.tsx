import { adminBottomNavItems, adminNavGroups } from './role-navigation';
import { RoleShell } from './role-shell';

export function AdminLayout() {
  return (
    <RoleShell
      area="admin"
      areaLabel="Quản trị hệ thống"
      homeTo="/admin"
      sidebarLabel="Điều hướng quản trị"
      groups={adminNavGroups}
      bottomItems={adminBottomNavItems}
    />
  );
}
