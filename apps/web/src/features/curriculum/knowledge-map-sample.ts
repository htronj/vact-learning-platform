import type { KnowledgeMapResponse } from '@vact/contracts';
import type { SubjectCode } from './topic-route';

/**
 * Synthetic preview knowledge maps used only in demo mode when the visitor is
 * not signed in. Signed-in sessions always load live data from the API.
 */
export const sampleKnowledgeMaps: Record<SubjectCode, KnowledgeMapResponse> = {
  math: {
    subject: {
      id: '00000000-0000-4000-8000-000000000103',
      name: 'Toán học',
      code: 'math',
    },
    nodes: [
      {
        id: '00000000-0000-4000-8000-000000001701',
        name: 'Hình học tọa độ Oxy',
        parentId: null,
        description:
          'Hệ trục tọa độ, vectơ và các phép toán tọa độ nền tảng trên mặt phẳng.',
        sortOrder: 1,
        lessonCount: 3,
        completedCount: 3,
        percent: 100,
      },
      {
        id: '00000000-0000-4000-8000-000000001702',
        name: 'Phương trình đường thẳng',
        parentId: '00000000-0000-4000-8000-000000001701',
        description:
          'Phương trình tổng quát, tham số, góc và khoảng cách từ điểm đến đường thẳng.',
        sortOrder: 2,
        lessonCount: 4,
        completedCount: 2,
        percent: 50,
      },
      {
        id: '00000000-0000-4000-8000-000000001703',
        name: 'Phương trình đường tròn',
        parentId: '00000000-0000-4000-8000-000000001701',
        description:
          'Tâm, bán kính, vị trí tương đối giữa đường thẳng và đường tròn.',
        sortOrder: 3,
        lessonCount: 3,
        completedCount: 0,
        percent: 0,
      },
      {
        id: '00000000-0000-4000-8000-000000001704',
        name: 'Mũ – logarit',
        parentId: null,
        description:
          'Biến đổi lũy thừa, logarit và giải phương trình, bất phương trình cơ bản.',
        sortOrder: 4,
        lessonCount: 4,
        completedCount: 1,
        percent: 25,
      },
      {
        id: '00000000-0000-4000-8000-000000001705',
        name: 'Xác suất',
        parentId: null,
        description:
          'Quy tắc đếm, hoán vị, chỉnh hợp, tổ hợp và xác suất cổ điển.',
        sortOrder: 5,
        lessonCount: 3,
        completedCount: 0,
        percent: 0,
      },
    ],
    edges: [
      {
        prerequisiteTopicId: '00000000-0000-4000-8000-000000001701',
        topicId: '00000000-0000-4000-8000-000000001702',
      },
      {
        prerequisiteTopicId: '00000000-0000-4000-8000-000000001701',
        topicId: '00000000-0000-4000-8000-000000001703',
      },
      {
        prerequisiteTopicId: '00000000-0000-4000-8000-000000001702',
        topicId: '00000000-0000-4000-8000-000000001703',
      },
    ],
  },
  vi: {
    subject: {
      id: '00000000-0000-4000-8000-000000000101',
      name: 'Tiếng Việt',
      code: 'vi',
    },
    nodes: [
      {
        id: '00000000-0000-4000-8000-000000007811',
        name: 'Biện pháp tu từ',
        parentId: null,
        description: 'Nhận diện và phân tích tác dụng nghệ thuật trong ngữ cảnh.',
        sortOrder: 1,
        lessonCount: 2,
        completedCount: 2,
        percent: 100,
      },
      {
        id: '00000000-0000-4000-8000-000000007812',
        name: 'Đọc hiểu văn bản nghị luận',
        parentId: null,
        description: 'Xác định luận điểm, dẫn chứng và thông điệp chính.',
        sortOrder: 2,
        lessonCount: 3,
        completedCount: 1,
        percent: 33,
      },
    ],
    edges: [
      {
        prerequisiteTopicId: '00000000-0000-4000-8000-000000007811',
        topicId: '00000000-0000-4000-8000-000000007812',
      },
    ],
  },
  en: {
    subject: {
      id: '00000000-0000-4000-8000-000000000102',
      name: 'Tiếng Anh',
      code: 'en',
    },
    nodes: [
      {
        id: '00000000-0000-4000-8000-000000007821',
        name: 'Từ vựng theo ngữ cảnh',
        parentId: null,
        description: 'Suy luận nghĩa từ trong câu và đoạn văn học thuật.',
        sortOrder: 1,
        lessonCount: 2,
        completedCount: 1,
        percent: 50,
      },
      {
        id: '00000000-0000-4000-8000-000000007822',
        name: 'Đọc hiểu ý chính',
        parentId: null,
        description: 'Phân biệt ý chính và chi tiết hỗ trợ trong đoạn văn.',
        sortOrder: 2,
        lessonCount: 2,
        completedCount: 0,
        percent: 0,
      },
    ],
    edges: [
      {
        prerequisiteTopicId: '00000000-0000-4000-8000-000000007821',
        topicId: '00000000-0000-4000-8000-000000007822',
      },
    ],
  },
  sci: {
    subject: {
      id: '00000000-0000-4000-8000-000000000104',
      name: 'Tư duy khoa học',
      code: 'sci',
    },
    nodes: [
      {
        id: '00000000-0000-4000-8000-000000007831',
        name: 'Đọc bảng và biểu đồ số liệu',
        parentId: null,
        description: 'Đọc đơn vị, tỷ lệ thay đổi và xu hướng dữ liệu thực nghiệm.',
        sortOrder: 1,
        lessonCount: 2,
        completedCount: 2,
        percent: 100,
      },
      {
        id: '00000000-0000-4000-8000-000000007832',
        name: 'Thiết kế thí nghiệm và biến số',
        parentId: null,
        description: 'Phân biệt biến độc lập, biến phụ thuộc và nhóm đối chứng.',
        sortOrder: 2,
        lessonCount: 3,
        completedCount: 0,
        percent: 0,
      },
    ],
    edges: [
      {
        prerequisiteTopicId: '00000000-0000-4000-8000-000000007831',
        topicId: '00000000-0000-4000-8000-000000007832',
      },
    ],
  },
};
