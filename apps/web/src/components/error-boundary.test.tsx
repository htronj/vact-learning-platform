import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  ErrorBoundary,
  isChunkLoadError,
  SectionError,
} from './error-boundary';

describe('isChunkLoadError', () => {
  it.each([
    new TypeError('Failed to fetch dynamically imported module: /page.js'),
    new TypeError('Importing a module script failed'),
    new TypeError('failed to fetch'),
    new TypeError('ChunkLoadError: Loading chunk failed'),
    Object.assign(new Error('Loading chunk failed'), {
      name: 'ChunkLoadError',
    }),
  ])('recognizes %s', (error) => {
    expect(isChunkLoadError(error)).toBe(true);
  });

  it.each([
    new TypeError('Cannot read properties of undefined'),
    new Error('Failed to fetch'),
    'ChunkLoadError',
    null,
  ])('does not identify %s as a chunk load error', (error) => {
    expect(isChunkLoadError(error)).toBe(false);
  });
});

describe('ErrorBoundary', () => {
  it('stores the thrown value in the error state', () => {
    const error = new Error('Render failed');

    expect(ErrorBoundary.getDerivedStateFromError(error)).toEqual({
      failure: { error },
    });
  });
});

describe('SectionError', () => {
  it('prompts the user to reload after a chunk load failure', () => {
    const html = renderToStaticMarkup(
      <SectionError
        error={
          new TypeError('Failed to fetch dynamically imported module: /page.js')
        }
        reset={() => {}}
      />,
    );

    expect(html).toContain('role="alert"');
    expect(html).toContain(
      'Không tải được phần này. Kiểm tra kết nối rồi tải lại trang.',
    );
    expect(html).toMatch(/<button[^>]*>Tải lại trang<\/button>/);
    expect(html).not.toContain('/page.js');
  });

  it('offers to retry after a render failure', () => {
    const html = renderToStaticMarkup(
      <SectionError
        error={new Error('Render failed')}
        reset={() => {}}
        title="Nội dung bài giảng"
      />,
    );

    expect(html).toContain('role="alert"');
    expect(html).toContain('Nội dung bài giảng');
    expect(html).toContain('Phần này gặp lỗi khi hiển thị.');
    expect(html).toMatch(/<button[^>]*>Thử lại<\/button>/);
  });
});
