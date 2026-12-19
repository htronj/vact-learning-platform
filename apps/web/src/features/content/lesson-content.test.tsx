import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import LessonContent from './lesson-content';

const render = (markdown: string) =>
  renderToStaticMarkup(<LessonContent markdown={markdown} />);

describe('T019.5 lesson content rendering', () => {
  it('renders Markdown and LaTeX formulas', () => {
    const html = render(
      '# Mục 1\n\n**Đậm** và $f(x) = x^2 - 4x + 3$\n\n$$\nd = \\frac{1}{2}\n$$',
    );
    expect(html).toContain('<h2>Mục 1</h2>');
    expect(html).not.toContain('<h1');
    expect(html).toContain('<strong>Đậm</strong>');
    expect(html).toContain('class="katex"');
    expect(html).toContain('katex-display');
    expect(html).toContain(
      '<annotation encoding="application/x-tex">f(x) = x^2 - 4x + 3</annotation>',
    );
  });

  it('drops raw HTML and script vectors', () => {
    const html = render(
      [
        '<script>alert(1)</script>',
        '<img src=x onerror="alert(1)">',
        '<a href="javascript:alert(1)">x</a>',
        '[link](javascript:alert(1))',
        '![pic](javascript:alert(1))',
        '<iframe src="https://example.test"></iframe>',
      ].join('\n\n'),
    );
    expect(html).not.toMatch(/<script|<iframe|onerror|javascript:/i);
    expect(html).not.toContain('<img src="x"');
  });

  it('keeps KaTeX from running trusted commands', () => {
    const html = render('$\\href{javascript:alert(1)}{x}$ $\\htmlId{a}{b}$');
    expect(html).not.toMatch(/href="javascript:/i);
    expect(html).not.toContain('id="a"');
  });

  it('opens links in a new tab without a referrer', () => {
    expect(render('[Tài liệu](https://example.test/doc)')).toContain(
      '<a href="https://example.test/doc" target="_blank" rel="noopener noreferrer nofollow">',
    );
  });

  it('does not render broken LaTeX as an error page', () => {
    const html = render(
      'Nội dung trước.\n\n$\\frac{1}{$\n\nNội dung sau với $x^2$.',
    );

    expect(html).toContain('class="katex-error"');
    expect(html).toContain('style="color:var(--danger)"');
    expect(html).toContain('<p>Nội dung trước.</p>');
    expect(html).toContain('<p>Nội dung sau với ');
    expect(html).toContain(
      '<annotation encoding="application/x-tex">x^2</annotation>',
    );
  });
});

describe('T019.5 lesson images', () => {
  it('loads same-origin images and turns remote ones into links', () => {
    const html = render(
      '![Hình 1](/media/h1.png)\n\n![Theo dõi](https://tracker.example.test/p.gif)',
    );
    expect(html).toContain('<img src="/media/h1.png" alt="Hình 1"');
    expect(html).not.toContain('<img src="https://tracker');
    expect(html).toContain(
      '<a href="https://tracker.example.test/p.gif" target="_blank" rel="noopener noreferrer nofollow">Ảnh: Theo dõi</a>',
    );
  });
});
