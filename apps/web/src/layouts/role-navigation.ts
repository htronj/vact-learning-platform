import type { RoleName } from '@vact/contracts';
import type { StudentNavGroup, StudentNavItem } from './student-navigation';

export type ShellArea = 'student' | 'teacher' | 'admin';

export type ShellNavItem = StudentNavItem;
export type ShellNavGroup = StudentNavGroup;

// Teacher navigation groups derived from design §13–§16.
export const teacherNavGroups: readonly ShellNavGroup[] = [
  {
    id: 'teacher-workspace',
    label: 'Giảng dạy',
    items: [
      { to: '/teacher', label: 'Lớp học & Giao bài', icon: 'users', end: true },
      {
        to: '/teacher/questions',
        label: 'Ngân hàng câu hỏi',
        icon: 'book',
        comingSoonDescription:
          'Soạn thảo, gắn chuyên đề, quản lý phiên bản và nhập hàng loạt câu hỏi theo §13 đang được xây dựng.',
      },
      {
        to: '/teacher/exams',
        label: 'Quản lý đề thi',
        icon: 'clipboard',
        comingSoonDescription:
          'Dựng đề thủ công, ma trận đề (blueprint), lịch mở đề và xuất bản phiên bản đề theo §14 đang được xây dựng.',
      },
      {
        to: '/teacher/cms',
        label: 'Nội dung & Bài giảng',
        icon: 'fileText',
        comingSoonDescription:
          'Quản lý cây chuyên đề, bài giảng và quy trình duyệt xuất bản nội dung theo §15 đang được xây dựng.',
      },
      {
        to: '/teacher/resources',
        label: 'Thư viện tài liệu',
        icon: 'library',
        comingSoonDescription:
          'Tải lên, phân loại và cấu hình quyền truy cập tài liệu học tập theo §11 và §15 đang được xây dựng.',
      },
    ],
  },
];

// Admin navigation groups derived from design §17.
export const adminNavGroups: readonly ShellNavGroup[] = [
  {
    id: 'admin-workspace',
    label: 'Quản trị hệ thống',
    items: [
      { to: '/admin', label: 'Tổng quan hệ thống', icon: 'grid', end: true },
      {
        to: '/admin/users',
        label: 'Người dùng & Vai trò',
        icon: 'users',
        comingSoonDescription:
          'Quản lý tài khoản, cấp hoặc thu hồi vai trò Học sinh, Giáo viên, Quản trị viên theo §17 đang được xây dựng.',
      },
      {
        to: '/admin/moderation',
        label: 'Kiểm duyệt & Báo cáo',
        icon: 'flag',
        comingSoonDescription:
          'Tiếp nhận báo cáo lỗi câu hỏi và kiểm duyệt nội dung học tập theo §17 đang được xây dựng.',
      },
      {
        to: '/admin/audit-logs',
        label: 'Nhật ký quản trị',
        icon: 'fileText',
        comingSoonDescription:
          'Tra cứu lịch sử thao tác quản trị, phân quyền và xuất bản nội dung theo §17 đang được xây dựng.',
      },
      {
        to: '/admin/storage',
        label: 'Lưu trữ & Sao lưu',
        icon: 'library',
        comingSoonDescription:
          'Theo dõi dung lượng Supabase Storage và quy trình sao lưu, khôi phục dữ liệu theo §17 đang được xây dựng.',
      },
      {
        to: '/admin/settings',
        label: 'Cấu hình hệ thống',
        icon: 'settings',
        comingSoonDescription:
          'Cấu hình tham số vận hành và theo dõi lỗi hệ thống theo §17 đang được xây dựng.',
      },
    ],
  },
];

function collectComingSoon(groups: readonly ShellNavGroup[]) {
  return groups.flatMap((group) =>
    group.items.flatMap((item) =>
      item.comingSoonDescription
        ? [
            {
              to: item.to,
              label: item.label,
              groupLabel: group.label,
              description: item.comingSoonDescription,
            },
          ]
        : [],
    ),
  );
}

export const teacherComingSoonItems = collectComingSoon(teacherNavGroups);
export const adminComingSoonItems = collectComingSoon(adminNavGroups);

export const teacherBottomNavItems: readonly ShellNavItem[] = [
  { to: '/teacher', label: 'Lớp học', icon: 'users', end: true },
  { to: '/teacher/questions', label: 'Câu hỏi', icon: 'book' },
  { to: '/teacher/exams', label: 'Đề thi', icon: 'clipboard' },
  { to: '/teacher/cms', label: 'Bài giảng', icon: 'fileText' },
];

export const adminBottomNavItems: readonly ShellNavItem[] = [
  { to: '/admin', label: 'Tổng quan', icon: 'grid', end: true },
  { to: '/admin/users', label: 'Người dùng', icon: 'users' },
  { to: '/admin/moderation', label: 'Kiểm duyệt', icon: 'flag' },
  { to: '/admin/audit-logs', label: 'Nhật ký', icon: 'fileText' },
];

export function getWorkspaceSwitcherGroup(
  roles: readonly RoleName[] | undefined,
  currentArea: ShellArea,
): ShellNavGroup | null {
  const items: ShellNavItem[] = [];

  if (currentArea !== 'student') {
    items.push({
      to: '/',
      label: 'Khu vực học sinh',
      icon: 'home',
      end: true,
    });
  }
  if (currentArea !== 'teacher' && roles?.includes('Teacher')) {
    items.push({
      to: '/teacher',
      label: 'Khu vực giáo viên',
      icon: 'users',
    });
  }
  if (currentArea !== 'admin' && roles?.includes('Admin')) {
    items.push({
      to: '/admin',
      label: 'Quản trị hệ thống',
      icon: 'shield',
    });
  }

  if (!items.length) return null;
  return {
    id: 'workspace-switch',
    label: 'Chuyển khu vực',
    items,
  };
}
