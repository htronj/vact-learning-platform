import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MathText } from './math-text';

const fixtures = {
  inline: 'Hàm số $f(x)=x^2-4x+3$ có hai nghiệm.',
  display: String.raw`$$\frac{-b\pm\sqrt{\Delta}}{2a}$$`,
  broken: String.raw`$\frac{1}{$`,
};

const render = (text: string) => renderToStaticMarkup(<MathText text={text} />);

describe('MathText', () => {
  it('renders an inline polynomial with surrounding text and MathML', () => {
    const html = render(fixtures.inline);
    expect(html).toContain('Hàm số ');
    expect(html).toContain(' có hai nghiệm.');
    expect(html).toContain('class="katex"');
    // f(x)=x²−4x+3, in full, for screen readers and the source annotation.
    expect(html).toContain(
      '<mi>f</mi><mo stretchy="false">(</mo><mi>x</mi><mo stretchy="false">)</mo><mo>=</mo><msup><mi>x</mi><mn>2</mn></msup><mo>−</mo><mn>4</mn><mi>x</mi><mo>+</mo><mn>3</mn>',
    );
    expect(html).toContain(
      '<annotation encoding="application/x-tex">f(x)=x^2-4x+3</annotation>',
    );
  });

  it('renders a display formula in a span that can sit inside a paragraph', () => {
    const html = renderToStaticMarkup(
      <p>
        <MathText text={fixtures.display} className="fixture" />
      </p>,
    );
    expect(html).toContain(
      '<p><span class="fixture"><span class="math-display" tabindex="0" role="group" aria-label="Công thức"><span class="katex-display">',
    );
  });

  it('shows the original malformed formula and continues rendering', () => {
    const html = render(`${fixtures.broken} rồi $x+1$`);
    expect(html).toContain('class="math-error" title="Công thức lỗi:');
    expect(html).toContain(
      `<span class="sr-only">Công thức lỗi: </span>${fixtures.broken}</code>`,
    );
    expect(html).toContain('class="katex"');
  });

  it('preserves escaped and unmatched dollars and escapes plain text HTML', () => {
    const html = render(String.raw`\$5 <script> và $`);
    expect(html).toBe('<span>$5 &lt;script&gt; và $</span>');
    expect(render('Chưa đóng $$x')).toBe('<span>Chưa đóng $$x</span>');
  });

  it('preserves escaped dollars inside a formula', () => {
    const html = render(String.raw`Giá $\$5$.`);
    expect(html).toContain('class="katex"');
    expect(html).toContain(
      String.raw`<annotation encoding="application/x-tex">\$5</annotation>`,
    );
  });

  it('keeps prices, line-crossing dollars and empty pairs as text', () => {
    expect(render('Giá $5 và $10')).toBe('<span>Giá $5 và $10</span>');
    expect(render('Có $x\nvà y$ sau')).toBe('<span>Có $x\nvà y$ sau</span>');
    expect(render('Rỗng $$ $$')).toBe('<span>Rỗng $$ $$</span>');
    expect(render('Khối $$\na+b\n$$')).toContain('katex-display');
  });

  it('makes a wide display formula a keyboard-reachable region', () => {
    expect(render(fixtures.display)).toContain(
      'class="math-display" tabindex="0" role="group" aria-label="Công thức"',
    );
  });

  it('ignores KaTeX commands that add classes or data attributes', () => {
    const html = render(String.raw`$\htmlClass{x}{y}$ $\htmlData{a=b}{y}$`);
    expect(html).not.toContain('class="x"');
    expect(html).not.toContain('data-a');
  });

  it('does not emit a link from an untrusted KaTeX command', () => {
    expect(render(String.raw`$\href{javascript:alert(1)}{x}$`)).not.toMatch(
      /\bhref=/i,
    );
  });

  it('falls back to the original text when a formula exceeds 2000 characters', () => {
    const source = `$${'x'.repeat(2001)}$`;
    const html = render(source);
    expect(html).toContain(
      'class="math-error" title="Công thức lỗi: Vượt quá 2000 ký tự"',
    );
    expect(html).toContain(`</span>${source}</code>`);
    expect(html).not.toContain('class="katex"');
  });
});
