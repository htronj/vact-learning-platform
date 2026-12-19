import 'katex/dist/katex.min.css';
import ReactMarkdown, { type Components } from 'react-markdown';
import rehypeKatex from 'rehype-katex';
import remarkMath from 'remark-math';

// Lesson bodies are author-written Markdown. Raw HTML is dropped (skipHtml),
// react-markdown builds React elements instead of injecting HTML, and its
// default URL filter removes javascript: and other unsafe link targets.
// KaTeX runs with trust off, so \href, \includegraphics and similar are inert.
const katexOptions = {
  throwOnError: false,
  errorColor: 'var(--danger)',
  trust: false,
  strict: 'ignore',
  maxExpand: 200,
  maxSize: 20,
} as const;

// react-markdown passes its syntax node as a prop; keep it off the DOM.
function domProps<T extends { node?: unknown }>(props: T): Omit<T, 'node'> {
  const { node, ...rest } = props;
  void node;
  return rest;
}

function isSameOrigin(src: string) {
  if (typeof window === 'undefined')
    return src.startsWith('/') && !src.startsWith('//');
  try {
    return new URL(src, window.location.href).origin === window.location.origin;
  } catch {
    return false;
  }
}

const components: Components = {
  // Content headings sit under the lesson title (h1).
  h1: (props) => <h2 {...domProps(props)} />,
  a: (props) => (
    <a
      {...domProps(props)}
      target="_blank"
      rel="noopener noreferrer nofollow"
    />
  ),
  // Remote images would reveal a learner's IP and reading time to any host,
  // so only same-origin images load; others become a plain link.
  img: (props) => {
    const { src, alt, ...rest } = domProps(props);
    if (typeof src === 'string' && isSameOrigin(src)) {
      return (
        <img
          {...rest}
          src={src}
          alt={alt ?? ''}
          loading="lazy"
          referrerPolicy="no-referrer"
        />
      );
    }
    return typeof src === 'string' && src ? (
      <a href={src} target="_blank" rel="noopener noreferrer nofollow">
        {alt ? `Ảnh: ${alt}` : 'Xem ảnh'}
      </a>
    ) : (
      <span>{alt}</span>
    );
  },
};

/** Renders lesson Markdown with LaTeX ($…$, $$…$$) safely. */
export default function LessonContent({ markdown }: { markdown: string }) {
  return (
    <div className="lesson-body">
      <ReactMarkdown
        skipHtml
        remarkPlugins={[remarkMath]}
        rehypePlugins={[[rehypeKatex, katexOptions]]}
        components={components}
      >
        {markdown}
      </ReactMarkdown>
    </div>
  );
}
