import 'katex/dist/katex.min.css';
import katex from 'katex';
import { useMemo, type ReactNode } from 'react';

const maxFormulaLength = 2000;

function FormulaError({
  source,
  message,
}: {
  source: string;
  message: string;
}) {
  return (
    <code className="math-error" title={`Công thức lỗi: ${message}`}>
      <span className="sr-only">Công thức lỗi: </span>
      {source}
    </code>
  );
}

function Formula({ source, delimiter }: { source: string; delimiter: string }) {
  const tex = source.slice(delimiter.length, -delimiter.length);
  const displayMode = delimiter === '$$';

  if (tex.length > maxFormulaLength) {
    return <FormulaError source={source} message="Vượt quá 2000 ký tự" />;
  }

  try {
    const html = katex.renderToString(tex, {
      displayMode,
      throwOnError: true,
      trust: false,
      strict: 'ignore',
      maxExpand: 200,
      maxSize: 20,
      output: 'htmlAndMathml',
    });

    return (
      <span
        className={displayMode ? 'math-display' : undefined}
        // A wide display formula scrolls; keep that region keyboard-reachable.
        {...(displayMode
          ? { tabIndex: 0, role: 'group', 'aria-label': 'Công thức' }
          : {})}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  } catch (error) {
    const message =
      error instanceof katex.ParseError
        ? 'Cú pháp LaTeX không hợp lệ'
        : 'Không thể hiển thị công thức';
    return <FormulaError source={source} message={message} />;
  }
}

function unescapeDollars(text: string) {
  return text.replace(/\\\\|\\\$/g, (escape) =>
    escape === '\\$' ? '$' : escape,
  );
}

type Token = { value: string; index: number };

// Inline `$…$` follows the pandoc rule so prices such as "$5 và $10" stay
// text: the opening `$` is followed by a non-space, the closing `$` follows a
// non-space and is not followed by a digit, and both sit on the same line.
// `$$…$$` may span lines. `\$` is a literal dollar.
function findClosing(text: string, tokens: Token[], from: number) {
  const open = tokens[from];
  if (open.value === '$') {
    const next = text[open.index + 1];
    if (next === undefined || /\s/.test(next)) return -1;
  }
  for (let index = from + 1; index < tokens.length; index++) {
    const token = tokens[index];
    if (open.value === '$') {
      if (text.slice(open.index, token.index).includes('\n')) return -1;
      if (token.value === '$$') return -1;
      if (token.value !== '$') continue;
      const before = text[token.index - 1];
      const after = text[token.index + 1] ?? '';
      return /\s/.test(before) || /\d/.test(after) ? -1 : index;
    }
    if (token.value === '$$') return index;
  }
  return -1;
}

function splitMathText(text: string): ReactNode[] {
  // Escaped dollars and pairs of backslashes are consumed as tokens so they
  // never act as delimiters.
  const tokens: Token[] = Array.from(
    text.matchAll(/\\\\|\\\$|\$\$|\$/g),
    (match) => ({ value: match[0], index: match.index }),
  ).filter(({ value }) => value.startsWith('$'));
  const segments: ReactNode[] = [];
  let plainStart = 0;

  for (let index = 0; index < tokens.length; index++) {
    const { value: delimiter, index: start } = tokens[index];
    const closing = findClosing(text, tokens, index);
    if (closing === -1) continue;

    const end = tokens[closing].index + delimiter.length;
    const source = text.slice(start, end);
    if (source.slice(delimiter.length, -delimiter.length).trim() === '') {
      index = closing;
      continue;
    }
    segments.push(unescapeDollars(text.slice(plainStart, start)));
    segments.push(
      <Formula key={start} source={source} delimiter={delimiter} />,
    );
    plainStart = end;
    index = closing;
  }

  segments.push(unescapeDollars(text.slice(plainStart)));
  return segments;
}

export function MathText({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  const segments = useMemo(() => splitMathText(text), [text]);
  return <span className={className}>{segments}</span>;
}
