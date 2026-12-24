import type { ExamStimulusGroup } from '../assessment/exam-types';
import type { SubjectCode } from '../curriculum/topic-route';

export type QuestionDifficulty = 'easy' | 'medium' | 'hard';
export type QuestionStatus = 'draft' | 'published' | 'archived';

export type QuestionPreviewImageData = {
  src: string;
  alt: string;
  caption?: string;
};

export type QuestionOptionLabel =
  | 'A'
  | 'B'
  | 'C'
  | 'D'
  | 'E'
  | 'F'
  | 'G'
  | 'H';

export type QuestionPreviewOption = {
  id: string;
  label: QuestionOptionLabel;
  content: string;
  image?: QuestionPreviewImageData;
};

/**
 * Teacher-only grading and coaching payload kept strictly separate from
 * learner-facing question fields so Exam Mode never receives answer keys.
 */
export type TeacherSolutionData = {
  correctOptionId: string;
  hint?: string;
  explanation: string;
};

export type QuestionPreviewItem = {
  id: string;
  versionNumber?: number;
  status?: QuestionStatus;
  subjectCode: SubjectCode;
  sectionLabel: string;
  topicName?: string;
  difficulty?: QuestionDifficulty;
  points: number;
  estimatedMinutes?: number;
  order?: number;
  prompt: string;
  image?: QuestionPreviewImageData;
  stimulusGroup?: ExamStimulusGroup;
  options: readonly QuestionPreviewOption[];
  tags?: readonly string[];
  source?: string;
};

// Allow only base64-encoded raster images in data URIs; block SVG data URIs to avoid script payloads.
const SAFE_DATA_IMAGE_PATTERN =
  /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

export function isSafePreviewImageUrl(src: string): boolean {
  const trimmed = src.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  if (SAFE_DATA_IMAGE_PATTERN.test(trimmed)) return true;

  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export const difficultyLabels: Record<QuestionDifficulty, string> = {
  easy: 'Nhận biết / Dễ',
  medium: 'Thông hiểu / Trung bình',
  hard: 'Vận dụng / Khó',
};

export const statusLabels: Record<QuestionStatus, string> = {
  draft: 'Bản nháp',
  published: 'Đã xuất bản',
  archived: 'Lưu trữ',
};
