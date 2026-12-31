import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MasteryBadge } from './mastery-badge';

describe('T042.5 MasteryBadge boundary labels (Word §40)', () => {
  it.each([
    [0, 'foundation', 'badge danger', '0% · Ưu tiên kiến thức nền'],
    [39, 'foundation', 'badge danger', '39% · Ưu tiên kiến thức nền'],
    [40, 'review', 'badge warning', '40% · Cần ôn tập thêm'],
    [59, 'review', 'badge warning', '59% · Cần ôn tập thêm'],
    [60, 'proficient', 'badge primary', '60% · Khá, cần củng cố'],
    [79, 'proficient', 'badge primary', '79% · Khá, cần củng cố'],
    [80, 'mastered', 'badge success', '80% · Thành thạo tốt, duy trì'],
    [100, 'mastered', 'badge success', '100% · Thành thạo tốt, duy trì'],
  ])(
    'renders score %s with band %s and exact Vietnamese label',
    (score, expectedBand, expectedClass, expectedText) => {
      const html = renderToStaticMarkup(<MasteryBadge masteryScore={score} />);
      expect(html).toContain(`data-mastery-band="${expectedBand}"`);
      expect(html).toContain(`class="${expectedClass}"`);
      expect(html).toContain(expectedText);
    },
  );

  it('renders neutral "Chưa đủ dữ liệu" badge with visible supplementary prompt for null', () => {
    const html = renderToStaticMarkup(<MasteryBadge masteryScore={null} />);
    expect(html).toContain('data-mastery-band="insufficient_data"');
    expect(html).toContain('class="badge"');
    expect(html).not.toContain('badge danger');
    expect(html).not.toContain('title="Làm thêm');
    expect(html).toContain('Chưa đủ dữ liệu');
    expect(html).toContain(
      '<span class="muted"> Làm thêm bài kiểm tra bổ sung để đủ dữ liệu đánh giá năng lực.</span>',
    );
  });

  it('can hide the supplementary prompt text when showSuggestedAction is false', () => {
    const html = renderToStaticMarkup(
      <MasteryBadge masteryScore={null} showSuggestedAction={false} />,
    );
    expect(html).toContain('Chưa đủ dữ liệu');
    expect(html).not.toContain('bài kiểm tra bổ sung');
  });
});
