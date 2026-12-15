import { teacherBottomNavItems, teacherNavGroups } from './role-navigation';
import { RoleShell } from './role-shell';

export function TeacherLayout() {
  return (
    <RoleShell
      area="teacher"
      areaLabel="Khu vực giáo viên"
      homeTo="/teacher"
      sidebarLabel="Điều hướng giáo viên"
      groups={teacherNavGroups}
      bottomItems={teacherBottomNavItems}
    />
  );
}
