import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { SectionError } from '../components/error-boundary';
import { probeConnectivity } from './network-status';
import {
  OfflineFallbackPanel,
  OfflineStatusBanner,
} from './offline-status-banner';
import { renderServiceWorkerSource } from './sw-template';

describe('PWA offline status UI (T084.3)', () => {
  it('renders nothing when online and not recently reconnected', () => {
    const html = renderToStaticMarkup(<OfflineStatusBanner online={true} />);
    expect(html).toBe('');
  });

  it('renders clear Vietnamese offline notice with public-only cache guidance and retry button', () => {
    const html = renderToStaticMarkup(
      <OfflineStatusBanner online={false} checkFailed={true} />,
    );

    expect(html).toContain('data-pwa-offline-banner="true"');
    expect(html).toContain('role="status"');
    expect(html).toContain('Đang mất kết nối mạng');
    expect(html).toContain('không lưu trong bộ nhớ đệm');
    expect(html).toContain('Vẫn chưa kết nối được tới máy chủ');
    expect(html).toContain('Thử kết nối lại');
  });

  it('shows exam-specific offline guidance inside Focus Mode without hiding the exam shell', () => {
    const html = renderToStaticMarkup(
      <OfflineStatusBanner online={false} focusMode={true} checking={true} />,
    );

    expect(html).toContain('Khung phòng thi vẫn đang mở');
    expect(html).toContain('giữ nguyên trang để không mất thao tác');
    expect(html).toContain('Đang kiểm tra…');
    expect(html).toContain('disabled=""');
  });

  it('renders a transient reconnected confirmation when network returns', () => {
    const html = renderToStaticMarkup(
      <OfflineStatusBanner
        online={true}
        justReconnected={true}
        onReload={() => {}}
        onDismissReconnected={() => {}}
      />,
    );

    expect(html).toContain('data-pwa-online-banner="true"');
    expect(html).toContain('Đã khôi phục kết nối mạng');
    expect(html).toContain('Tải lại dữ liệu');
    expect(html).toContain('Đóng thông báo đã kết nối lại');
  });

  it('renders an accessible offline fallback panel and offline chunk-error copy', () => {
    const panelHtml = renderToStaticMarkup(<OfflineFallbackPanel />);
    expect(panelHtml).toContain('data-pwa-offline-panel="true"');
    expect(panelHtml).toContain('Không thể tải nội dung khi mất mạng');
    expect(panelHtml).toContain('Thử tải lại');
    expect(panelHtml).toContain('Về trang chủ');

    const chunkErrorHtml = renderToStaticMarkup(
      <SectionError
        error={new TypeError('Failed to fetch dynamically imported module: /x.js')}
        reset={() => {}}
        offline={true}
      />,
    );
    expect(chunkErrorHtml).toContain('Đang mất kết nối mạng');
    expect(chunkErrorHtml).toContain('khung giao diện công khai');
    expect(chunkErrorHtml).not.toContain('/x.js');
  });

  it('probes /api/health with cache: no-store to verify real connectivity', async () => {
    const okFetch = vi.fn().mockResolvedValue({ ok: true }) as unknown as typeof fetch;
    expect(await probeConnectivity(okFetch)).toBe(true);
    expect(okFetch).toHaveBeenCalledWith(
      '/api/health',
      expect.objectContaining({
        method: 'GET',
        cache: 'no-store',
      }),
    );

    const failedFetch = vi
      .fn()
      .mockRejectedValue(new TypeError('network down')) as unknown as typeof fetch;
    expect(await probeConnectivity(failedFetch)).toBe(false);
  });

  it('ships a public HTML offline fallback inside sw.js when /index.html is absent from cache', () => {
    const source = renderServiceWorkerSource({
      cacheVersion: 'offlinecheck1',
      precacheAssets: ['/assets/index-Ds9LmoSx.js'],
    });

    expect(source).toContain('OFFLINE_FALLBACK_HTML');
    expect(source).toContain('V-ACT · Đang mất kết nối mạng');
    expect(source).toContain('text/html; charset=utf-8');
    expect(source).toContain("'Cache-Control': 'no-store'");
  });
});
