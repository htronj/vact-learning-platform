import type {
  ExamStimulusGroup,
  ExamStimulusTable,
} from '../assessment/exam-types';
import type { SubjectCode } from '../curriculum/topic-route';

export interface QuestionGroupDraftState {
  title: string;
  passage: string;
  tableCaption: string;
  tableRowsText: string;
  figureSrc: string;
  figureAlt: string;
  figureCaption: string;
  attachedQuestionIds: string[];
}

export interface QuestionGroupValidationErrors {
  content?: string;
  table?: string;
  figureSrc?: string;
  figureAlt?: string;
}

export function createEmptyGroupDraftState(): QuestionGroupDraftState {
  return {
    title: '',
    passage: '',
    tableCaption: '',
    tableRowsText: '',
    figureSrc: '',
    figureAlt: '',
    figureCaption: '',
    attachedQuestionIds: [],
  };
}

export function isSafeFigureUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return true;
  // Reject control characters, whitespace, backslashes, and parentheses that
  // break Markdown image syntax or trigger WHATWG URL parser normalization bypasses.
  if (/[\\\s()]/u.test(trimmed)) return false;
  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return false;
  }
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function parseStimulusTable(
  rawText: string,
  caption?: string,
): { table?: ExamStimulusTable; error?: string } {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length === 0) {
    return {};
  }

  // Strip optional Markdown separator rows (e.g. `| --- | --- |`).
  const dataLines = lines.filter(
    (line) => !/^\|?[\s:-]+(?:\|[\s:-]+)+\|?$/.test(line),
  );
  if (dataLines.length < 2) {
    return {
      error:
        'Bảng số liệu cần ít nhất 1 dòng tiêu đề và 1 dòng dữ liệu (phân tách bằng dấu |).',
    };
  }

  const parseLine = (line: string) =>
    line
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((cell) => cell.trim());

  const headers = parseLine(dataLines[0]!);
  if (headers.length < 2 || headers.some((cell) => cell.length === 0)) {
    return {
      error: 'Dòng tiêu đề bảng cần ít nhất 2 cột và không được để trống tên cột.',
    };
  }

  const rows: string[][] = [];
  for (let i = 1; i < dataLines.length; i += 1) {
    const cells = parseLine(dataLines[i]!);
    if (cells.length !== headers.length) {
      return {
        error: `Dòng dữ liệu số ${i} có ${cells.length} cột, không khớp với ${headers.length} cột ở tiêu đề.`,
      };
    }
    rows.push(cells);
  }

  const cleanCaption = caption?.trim();
  return {
    table: {
      ...(cleanCaption ? { caption: cleanCaption } : {}),
      headers,
      rows,
    },
  };
}

export function validateGroupDraft(
  state: QuestionGroupDraftState,
): QuestionGroupValidationErrors {
  const errors: QuestionGroupValidationErrors = {};
  const hasPassage = state.passage.trim().length > 0;
  const hasTableText = state.tableRowsText.trim().length > 0;
  const hasFigure = state.figureSrc.trim().length > 0;

  if (!hasPassage && !hasTableText && !hasFigure) {
    errors.content =
      'Nhập ít nhất một loại dữ kiện: đoạn văn, bảng số liệu hoặc hình minh họa chung.';
  }

  if (hasTableText) {
    const tableResult = parseStimulusTable(
      state.tableRowsText,
      state.tableCaption,
    );
    if (tableResult.error) {
      errors.table = tableResult.error;
    }
  }

  if (hasFigure) {
    if (!isSafeFigureUrl(state.figureSrc)) {
      errors.figureSrc =
        'Đường dẫn hình chỉ chấp nhận https:// hoặc đường dẫn nội bộ bắt đầu bằng / (không chứa khoảng trắng, dấu \\ hoặc ngoặc đơn).';
    }
    if (state.figureAlt.trim().length === 0) {
      errors.figureAlt =
        'Nhập mô tả thay thế (alt text) cho hình minh họa để đảm bảo khả năng tiếp cận.';
    }
  }

  return errors;
}

export function serializeStimulusContent(
  state: QuestionGroupDraftState,
): string {
  const sections: string[] = [];

  if (state.passage.trim().length > 0) {
    sections.push(state.passage.trim());
  }

  const { table } = parseStimulusTable(state.tableRowsText, state.tableCaption);
  if (table) {
    const tableLines: string[] = [];
    if (table.caption) {
      tableLines.push(`Bảng: ${table.caption}`);
    }
    tableLines.push(`| ${table.headers.join(' | ')} |`);
    tableLines.push(`| ${table.headers.map(() => '---').join(' | ')} |`);
    for (const row of table.rows) {
      tableLines.push(`| ${row.join(' | ')} |`);
    }
    sections.push(tableLines.join('\n'));
  }

  if (state.figureSrc.trim().length > 0 && isSafeFigureUrl(state.figureSrc)) {
    const safeAlt = (state.figureAlt.trim() || 'Hình minh họa dữ kiện chung')
      .replace(/[[\]\r\n]/g, ' ')
      .trim();
    const figureLines = [`![${safeAlt}](${state.figureSrc.trim()})`];
    if (state.figureCaption.trim().length > 0) {
      figureLines.push(
        `*${state.figureCaption.trim().replace(/[*\r\n]/g, ' ').trim()}*`,
      );
    }
    sections.push(figureLines.join('\n'));
  }

  return sections.join('\n\n');
}

export function groupDraftFromSerializedContent(
  title: string | null,
  content: string,
): QuestionGroupDraftState {
  const base = createEmptyGroupDraftState();
  base.title = title ?? '';

  const remaining: string[] = [];
  const blocks = content.split(/\n{2,}/);

  for (const block of blocks) {
    const trimmed = block.trim();
    if (!trimmed) continue;

    const imageMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)\s]+)\)(?:\n\*([^*]+)\*)?$/);
    if (imageMatch && !base.figureSrc && isSafeFigureUrl(imageMatch[2] ?? '')) {
      base.figureAlt = imageMatch[1] ?? '';
      base.figureSrc = imageMatch[2] ?? '';
      base.figureCaption = imageMatch[3] ?? '';
      continue;
    }

    const lines = trimmed.split('\n');
    const firstLine = lines[0] ?? '';
    const hasTablePrefix = firstLine.startsWith('Bảng: ');
    const tableCandidate = hasTablePrefix ? lines.slice(1).join('\n') : trimmed;
    if (
      !base.tableRowsText &&
      tableCandidate.includes('|') &&
      parseStimulusTable(tableCandidate).table
    ) {
      if (hasTablePrefix) {
        base.tableCaption = firstLine.slice('Bảng: '.length).trim();
      }
      base.tableRowsText = tableCandidate;
      continue;
    }

    remaining.push(trimmed);
  }

  base.passage = remaining.join('\n\n');
  return base;
}

export function buildPreviewStimulusGroup(
  state: QuestionGroupDraftState,
  groupId: string,
  questionCount?: number,
  sectionCode: SubjectCode = 'math',
): ExamStimulusGroup {
  const count = questionCount ?? state.attachedQuestionIds.length;
  const { table } = parseStimulusTable(state.tableRowsText, state.tableCaption);
  const hasValidFigure =
    state.figureSrc.trim().length > 0 && isSafeFigureUrl(state.figureSrc);

  return {
    id: groupId,
    title: state.title.trim() || 'Dữ kiện dùng chung (chưa đặt tiêu đề)',
    sectionCode,
    questionOrders: Array.from({ length: count }, (_, idx) => idx + 1),
    ...(state.passage.trim() ? { passage: state.passage.trim() } : {}),
    ...(table ? { table } : {}),
    ...(hasValidFigure
      ? {
          figure: {
            src: state.figureSrc.trim(),
            alt: state.figureAlt.trim() || 'Hình minh họa dữ kiện chung',
            ...(state.figureCaption.trim()
              ? { caption: state.figureCaption.trim() }
              : {}),
          },
        }
      : {}),
  };
}
