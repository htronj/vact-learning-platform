import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Icon } from '../../components/icon';
import { ResourceLibraryPage } from '../content/resource-library-page';
import { libraryDocuments } from './prototype-data';
import { isDemo, Modal, Symbol } from './workspace';

type Resource = (typeof libraryDocuments)[number];

export function LibraryPage({ demo = isDemo }: { demo?: boolean }) {
  return demo ? <DemoLibraryPage /> : <ResourceLibraryPage />;
}

function DemoLibraryPage() {
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(() => params.get('q') ?? '');
  const [subject, setSubject] = useState('');
  const [type, setType] = useState('');
  const [saved, setSaved] = useState(
    libraryDocuments
      .filter((document) => document.bookmarked)
      .map((document) => document.id),
  );
  const current = libraryDocuments.find(
    (document) => document.id === params.get('doc'),
  );
  const visible = libraryDocuments.filter(
    (document) =>
      (!subject || subject === document.subject) &&
      (!type || type === document.type) &&
      `${document.title} ${document.topic}`
        .toLocaleLowerCase('vi')
        .includes(query.trim().toLocaleLowerCase('vi')),
  );
  return (
    <div className="page learn-page">
      <header className="learn-topbar">
        <div className="learn-topbar-left">
          <h1>Thư viện tài liệu</h1>
          <span className="muted small">{visible.length} tài liệu</span>
        </div>
      </header>
      <div className="resource-grid">
        <section className="card stack">
          <label className="search">
            <Icon name="search" />
            <input
              aria-label="Tìm tài liệu"
              placeholder="Tìm tài liệu, công thức, chuyên đề..."
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <div className="row wrap">
            <select
              aria-label="Lọc theo phần thi"
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
            >
              <option value="">Tất cả phần thi</option>
              {[
                ...new Set(
                  libraryDocuments.map((document) => document.subject),
                ),
              ].map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
            <select
              aria-label="Lọc theo loại tệp"
              value={type}
              onChange={(event) => setType(event.target.value)}
            >
              <option value="">Tất cả loại tệp</option>
              <option>PDF</option>
              <option>Tóm tắt</option>
            </select>
          </div>
          {visible.map((document) => (
            <button
              type="button"
              className="resource-row"
              key={document.id}
              aria-pressed={document.id === current?.id}
              onClick={() => setParams({ doc: document.id })}
            >
              <Symbol icon="fileText" />
              <span>
                <strong>{document.title}</strong>
                <small>
                  {document.subject} · {document.topic} · {document.pages} trang
                </small>
              </span>
              <span className="badge primary">{document.type}</span>
            </button>
          ))}
          {visible.length === 0 && (
            <p className="muted">Không có kết quả phù hợp.</p>
          )}
        </section>
        {current ? (
          <DocumentPreview
            key={current.id}
            resource={current}
            saved={saved.includes(current.id)}
            onSave={() =>
              setSaved((previous) =>
                previous.includes(current.id)
                  ? previous.filter((id) => id !== current.id)
                  : [...previous, current.id],
              )
            }
          />
        ) : (
          <section className="card">
            <h2>Xem trước tài liệu</h2>
            <p className="muted">Chọn một tài liệu từ danh sách.</p>
          </section>
        )}
      </div>
    </div>
  );
}

function DocumentPreview({
  resource,
  saved,
  onSave,
}: {
  resource: Resource;
  saved: boolean;
  onSave: () => void;
}) {
  const [page, setPage] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [expanded, setExpanded] = useState(false);
  const excerpt = resource.previewPages[page];
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (window.matchMedia('(max-width: 760px)').matches)
      heading.current?.focus();
  }, []);
  const preview = (
    <>
      <div className="toolbar row wrap">
        <button
          type="button"
          className="button small"
          aria-label="Trang trước"
          disabled={page === 0}
          onClick={() => setPage(page - 1)}
        >
          ‹
        </button>
        <span>
          {page + 1}/{resource.previewPages.length}
        </span>
        <button
          type="button"
          className="button small"
          aria-label="Trang sau"
          disabled={page + 1 === resource.previewPages.length}
          onClick={() => setPage(page + 1)}
        >
          ›
        </button>
        <button
          type="button"
          className="button small"
          aria-label="Thu nhỏ"
          disabled={zoom <= 80}
          onClick={() => setZoom(zoom - 10)}
        >
          −
        </button>
        <span>{zoom}%</span>
        <button
          type="button"
          className="button small"
          aria-label="Phóng to"
          disabled={zoom >= 150}
          onClick={() => setZoom(zoom + 10)}
        >
          +
        </button>
      </div>
      <article className="document-page" style={{ fontSize: `${zoom}%` }}>
        <strong className="wordmark">V-ACT</strong>
        <p className="muted small">Trích đoạn minh họa</p>
        <h2>{excerpt.heading}</h2>
        <p>{excerpt.body}</p>
      </article>
    </>
  );
  return (
    <section className="card stack">
      <div className="between wrap">
        <div>
          <h2 ref={heading} tabIndex={-1}>
            {resource.title}
          </h2>
          <p className="muted small">
            {resource.type} · {resource.pages} trang · {resource.size}
          </p>
        </div>
        <button
          type="button"
          className="button small"
          aria-pressed={saved}
          onClick={onSave}
        >
          <Icon name="bookmark" />
          {saved ? 'Đã lưu' : 'Lưu'}
        </button>
      </div>
      {preview}
      <button
        type="button"
        className="button"
        onClick={() => setExpanded(true)}
      >
        Mở bản xem trước
      </button>
      {expanded && (
        <Modal title={resource.title} onClose={() => setExpanded(false)}>
          {preview}
        </Modal>
      )}
    </section>
  );
}
