import type { SubjectCode } from '../curriculum/topic-route';

export type ExamMode = 'exam' | 'practice';

export type ExamSection = {
  code: SubjectCode;
  name: string;
  startOrder: number;
  endOrder: number;
};

export type ExamStimulusTable = {
  caption?: string;
  headers: readonly string[];
  rows: readonly (readonly string[])[];
};

export type ExamStimulusFigure = {
  alt: string;
  caption?: string;
  /** Accessible SVG data URI or signed URL; never raw HTML. */
  src: string;
};

export type ExamStimulusGroup = {
  id: string;
  title: string;
  sectionCode: SubjectCode;
  questionOrders: readonly number[];
  passage?: string;
  table?: ExamStimulusTable;
  figure?: ExamStimulusFigure;
};

export type ExamOption = {
  id: string;
  label: 'A' | 'B' | 'C' | 'D';
  content: string;
};

export type ExamQuestion = {
  id: string;
  order: number;
  sectionCode: SubjectCode;
  groupId: string | null;
  prompt: string;
  options: readonly ExamOption[];
};

/**
 * Snapshot contract for rendering an active attempt in the exam room.
 * Intentionally omits answer keys and explanations so Exam Mode never leaks
 * grading data before release.
 */
export type ExamAttemptSnapshot = {
  attemptId: string;
  title: string;
  mode: ExamMode;
  durationMinutes: number;
  maxScore: number;
  serverNow?: string;
  expiresAt?: string | null;
  isSample?: boolean;
  sections: readonly ExamSection[];
  groups: readonly ExamStimulusGroup[];
  questions: readonly ExamQuestion[];
};
