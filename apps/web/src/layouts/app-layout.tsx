import { useLocation } from 'react-router';
import { RoleShell, type AppOutletContext } from './role-shell';
import { studentBottomNavItems, studentNavGroups } from './student-navigation';

export type { AppOutletContext };

export function AppLayout() {
  const { pathname } = useLocation();
  const focusMode = pathname.startsWith('/exam/');

  return (
    <RoleShell
      area="student"
      homeTo="/"
      sidebarLabel="Điều hướng chính"
      groups={studentNavGroups}
      bottomItems={studentBottomNavItems}
      focusMode={focusMode}
    />
  );
}
