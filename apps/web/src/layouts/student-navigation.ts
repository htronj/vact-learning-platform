import type { IconName } from '../components/icon';
import { subjects } from '../features/workspace/workspace';

export type StudentNavSubitem = {
  id: string;
  to: string;
  label: string;
};

export type StudentNavItem = {
  to: string;
  label: string;
  icon: IconName;
  end?: boolean;
  comingSoonDescription?: string;
  subitems?: readonly StudentNavSubitem[];
};

export type StudentNavGroup = {
  id: string;
  label: string;
  items: readonly StudentNavItem[];
};

const subjectNavItems: readonly StudentNavSubitem[] = subjects.map(
  (subject) => ({
    id: subject.id,
    to: `/learn/${subject.id}`,
    label: subject.name,
  }),
);

// Four student navigation groups defined in design §18.
export const studentNavGroups: readonly StudentNavGroup[] = [
  {
    id: 'overview',
    label: 'Tổng quan',
    items: [
      { to: '/', label: 'Trang chủ', icon: 'home', end: true },
      {
        to: '/roadmap',
        label: 'Lộ trình của tôi',
        icon: 'map',
        comingSoonDescription:
          'Lộ trình ôn tập cá nhân hóa theo mục tiêu điểm, ngày thi và chuyên đề cần ưu tiên đang được xây dựng.',
      },
    ],
  },
  {
    id: 'learning',
    label: 'Học tập',
    items: [
      {
        to: '/learn',
        label: 'Học theo chuyên đề',
        icon: 'book',
        end: true,
        subitems: subjectNavItems,
      },
      { to: '/exam', label: 'Luyện đề', icon: 'timer' },
      {
        to: '/practice/custom',
        label: 'Luyện tập tùy chỉnh',
        icon: 'sliders',
        comingSoonDescription:
          'Tạo lượt luyện tập chọn theo phần thi, chuyên đề, độ khó và số câu mong muốn đang được xây dựng.',
      },
      { to: '/library', label: 'Thư viện tài liệu', icon: 'library' },
    ],
  },
  {
    id: 'personal-tools',
    label: 'Công cụ cá nhân',
    items: [
      { to: '/mistakes', label: 'Sổ tay lỗi sai', icon: 'alert' },
      {
        to: '/bookmarks',
        label: 'Câu hỏi đã lưu',
        icon: 'bookmark',
        comingSoonDescription:
          'Danh sách câu hỏi bạn đánh dấu để xem lại và luyện tập sau đang được xây dựng.',
      },
      {
        to: '/notes',
        label: 'Ghi chú',
        icon: 'pen',
        comingSoonDescription:
          'Nơi lưu công thức, mẹo giải và ghi chú cá nhân gắn với chuyên đề hoặc câu hỏi đang được xây dựng.',
      },
      {
        to: '/analytics',
        label: 'Thống kê',
        icon: 'chart',
        comingSoonDescription:
          'Phân tích kết quả, mức nắm vững theo từng phần thi và tiến độ theo thời gian đang được xây dựng.',
      },
      {
        to: '/schedule',
        label: 'Lịch học',
        icon: 'calendar',
        comingSoonDescription:
          'Lịch học hằng ngày và lịch ôn tập ngắt quãng theo mục tiêu cá nhân đang được xây dựng.',
      },
      {
        to: '/classes',
        label: 'Lớp học của tôi',
        icon: 'users',
        comingSoonDescription:
          'Tham gia lớp học, theo dõi bài tập giáo viên giao và nhận phản hồi đang được xây dựng.',
      },
    ],
  },
  {
    id: 'support',
    label: 'Hỗ trợ',
    items: [
      {
        to: '/qa',
        label: 'Hỏi đáp',
        icon: 'helpCircle',
        comingSoonDescription:
          'Khu vực đặt câu hỏi và trao đổi thảo luận theo chuyên đề hoặc bài học đang được xây dựng.',
      },
      {
        to: '/settings',
        label: 'Cài đặt',
        icon: 'settings',
        comingSoonDescription:
          'Thiết lập hồ sơ cá nhân, mục tiêu điểm, ngày thi dự kiến và thời lượng học mỗi ngày đang được xây dựng.',
      },
    ],
  },
];

export const studentComingSoonItems = studentNavGroups.flatMap((group) =>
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

export const studentBottomNavItems: readonly StudentNavItem[] = [
  { to: '/', label: 'Trang chủ', icon: 'home', end: true },
  { to: '/learn', label: 'Học tập', icon: 'book', end: true },
  { to: '/exam', label: 'Luyện đề', icon: 'timer' },
  { to: '/mistakes', label: 'Lỗi sai', icon: 'alert' },
];
