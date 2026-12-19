import type {
  PDFDocumentLoadingTask,
  PDFDocumentProxy,
  RenderTask,
} from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  changedFitWidth,
  clampPage,
  documentOptions,
  errorMessage,
  fitScale,
  maxZoom,
  minZoom,
  nextZoom,
  prevZoom,
  shouldTurnPage,
} from './pdf-viewer-state';

type PdfViewerProps = {
  url: string;
  title: string;
  onRetry?: () => void;
  focusOnReady?: boolean;
};

const maxCanvasPixels = 16_000_000;
const maxCanvasSide = 4096;

export function PdfViewer(props: PdfViewerProps) {
  return <PdfDocument key={props.url} {...props} />;
}

function PdfDocument({
  url,
  title,
  onRetry,
  focusOnReady = false,
}: PdfViewerProps) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [loadError, setLoadError] = useState<string>();
  const [renderFailed, setRenderFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [renderAttempt, setRenderAttempt] = useState(0);
  const [pageNumber, setPageNumber] = useState(1);
  const [pageDraft, setPageDraft] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number | null>(null);
  const [width, setWidth] = useState(0);
  const [rendered, setRendered] = useState<{
    pageNumber: number;
    scale: number;
  }>();
  const scrollbox = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const displayedPage = useRef(0);
  const focusAfterRender = useRef(focusOnReady);
  const fitWidth = zoom === null ? width : 0;

  useEffect(() => {
    let active = true;
    let loadingTask: PDFDocumentLoadingTask | undefined;

    async function load() {
      try {
        const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist');
        if (!active) return;
        GlobalWorkerOptions.workerSrc = workerUrl;
        loadingTask = getDocument(documentOptions(url));
        const document = await loadingTask.promise;
        if (active) setPdf(document);
      } catch (cause) {
        if (active) setLoadError(errorMessage(cause));
      }
    }

    void load();
    return () => {
      active = false;
      // Cleanup can race with worker startup. No result can reach this viewer after cleanup.
      void loadingTask?.destroy().catch(() => {});
    };
  }, [url, loadAttempt]);

  useEffect(() => {
    const box = scrollbox.current;
    if (!box) return;

    let previousWidth = 0;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const nextWidth = changedFitWidth(box.clientWidth, previousWidth);
      if (nextWidth === undefined) return;
      previousWidth = nextWidth;
      setWidth(nextWidth);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (!frame) frame = requestAnimationFrame(measure);
    });
    observer.observe(box);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    const display = canvasRef.current;
    const box = scrollbox.current;
    if (!pdf || !display || !box) return;
    setRenderFailed(false);
    let active = true;
    let renderTask: RenderTask | undefined;

    async function renderPage(
      pdf: PDFDocumentProxy,
      display: HTMLCanvasElement,
      box: HTMLDivElement,
    ) {
      try {
        const page = await pdf.getPage(pageNumber);
        if (!active) return;
        const scale =
          zoom ?? fitScale(page.getViewport({ scale: 1 }).width, fitWidth);
        const viewport = page.getViewport({ scale });
        const outputScale = Math.min(
          window.devicePixelRatio || 1,
          Math.sqrt(maxCanvasPixels / viewport.width / viewport.height),
          maxCanvasSide / viewport.width,
          maxCanvasSide / viewport.height,
        );
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.floor(viewport.width * outputScale));
        canvas.height = Math.max(1, Math.floor(viewport.height * outputScale));
        renderTask = page.render({
          canvas,
          viewport,
          transform: [
            canvas.width / viewport.width,
            0,
            0,
            canvas.height / viewport.height,
            0,
            0,
          ],
        });
        await renderTask.promise;
        if (!active) return;

        const context = display.getContext('2d');
        if (!context) throw new Error('PDF canvas context unavailable');
        const samePage = displayedPage.current === pageNumber;
        const left = samePage ? box.scrollLeft : 0;
        const top = samePage ? box.scrollTop : 0;
        display.width = canvas.width;
        display.height = canvas.height;
        display.style.width = `${viewport.width}px`;
        display.style.height = `${viewport.height}px`;
        context.drawImage(canvas, 0, 0);
        box.scrollTo(left, top);
        displayedPage.current = pageNumber;
        setRendered({ pageNumber, scale });
      } catch {
        if (active) setRenderFailed(true);
      }
    }

    void renderPage(pdf, display, box);
    return () => {
      active = false;
      renderTask?.cancel();
    };
  }, [pdf, pageNumber, zoom, fitWidth, renderAttempt]);

  useEffect(() => {
    if (!rendered || !focusAfterRender.current) return;
    focusAfterRender.current = false;
    scrollbox.current?.focus({ preventScroll: true });
  }, [rendered]);

  const total = pdf?.numPages ?? 0;
  const available = total > 0;
  const scale = zoom ?? rendered?.scale;
  const error =
    loadError ?? (renderFailed ? 'Không hiển thị được trang PDF.' : undefined);

  function retry() {
    focusAfterRender.current = true;
    if (renderFailed) {
      setRenderAttempt((attempt) => attempt + 1);
    } else if (onRetry) {
      onRetry();
    } else {
      setLoadError(undefined);
      setLoadAttempt((attempt) => attempt + 1);
    }
  }

  function goToPage(page: number) {
    setPageDraft(null);
    setPageNumber(clampPage(page, total));
  }

  function handleNavigation(event: KeyboardEvent<HTMLElement>) {
    const box = scrollbox.current;
    if (
      !available ||
      event.defaultPrevented ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return;

    if (
      !shouldTurnPage(
        event.key,
        event.target instanceof Node && box?.contains(event.target)
          ? box
          : undefined,
        event.target instanceof HTMLInputElement,
      )
    )
      return;

    const delta = event.key === 'ArrowLeft' || event.key === 'PageUp' ? -1 : 1;
    const nextPage = clampPage(pageNumber + delta, total);
    if (nextPage === pageNumber) return;
    goToPage(nextPage);
    event.preventDefault();
  }

  return (
    <section
      className="pdf-viewer"
      aria-label="Trình xem PDF"
      onKeyDown={handleNavigation}
    >
      <div className="pdf-viewer-toolbar">
        <div className="pdf-viewer-controls">
          <button
            className="button"
            type="button"
            aria-label="Trang trước"
            disabled={!available || pageNumber <= 1}
            onClick={() => goToPage(pageNumber - 1)}
          >
            Trước
          </button>
          <label className="pdf-viewer-page">
            Trang
            <input
              type="number"
              min={1}
              max={total || undefined}
              value={available ? (pageDraft ?? pageNumber) : ''}
              disabled={!available}
              onChange={(event) => setPageDraft(event.currentTarget.value)}
              onBlur={() => setPageDraft(null)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.nativeEvent.isComposing)
                  return;
                const page = event.currentTarget.valueAsNumber;
                goToPage(Number.isNaN(page) ? pageNumber : page);
              }}
            />
          </label>
          <span>/ {total || '—'}</span>
          <button
            className="button"
            type="button"
            aria-label="Trang sau"
            disabled={!available || pageNumber >= total}
            onClick={() => goToPage(pageNumber + 1)}
          >
            Sau
          </button>
        </div>
        <div className="pdf-viewer-controls">
          <button
            className="button"
            type="button"
            aria-label="Thu nhỏ"
            disabled={!available || scale === undefined || scale <= minZoom}
            onClick={() => setZoom(prevZoom(scale ?? 1))}
          >
            Thu nhỏ
          </button>
          <span>
            {scale === undefined ? '—' : `${Math.round(scale * 100)}%`}
          </span>
          <button
            className="button"
            type="button"
            aria-label="Phóng to"
            disabled={!available || scale === undefined || scale >= maxZoom}
            onClick={() => setZoom(nextZoom(scale ?? 1))}
          >
            Phóng to
          </button>
          <button
            className="button"
            type="button"
            aria-label="Vừa chiều rộng"
            aria-pressed={zoom === null}
            disabled={!available}
            onClick={() => setZoom(null)}
          >
            Vừa chiều rộng
          </button>
        </div>
      </div>
      {error && (
        <div className="pdf-viewer-feedback stack" role="alert">
          <p>{error}</p>
          <button type="button" className="button" onClick={retry}>
            Thử lại
          </button>
        </div>
      )}
      <div
        className="pdf-viewer-scrollbox"
        ref={scrollbox}
        tabIndex={0}
        role="region"
        aria-label="Trang PDF"
      >
        {!error && !rendered && (
          <p className="pdf-viewer-feedback" role="status">
            Đang tải PDF…
          </p>
        )}
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={`${title} — trang ${rendered?.pageNumber ?? pageNumber}/${total}`}
          hidden={!rendered}
        />
      </div>
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {total > 0 ? `Trang ${pageNumber}/${total}` : ''}
      </div>
    </section>
  );
}
