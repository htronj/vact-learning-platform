import { expect, test } from '@playwright/test';

async function expectNoHorizontalPageOverflow(page) {
  await expect
    .poll(() =>
      page
        .locator('html')
        .evaluate((root) => root.scrollWidth - root.clientWidth),
    )
    .toBeLessThanOrEqual(1);
}

async function openQuestion(page, order) {
  const paletteToggle = page.getByRole('button', {
    name: 'Bảng câu',
    exact: true,
  });
  if (await paletteToggle.isVisible()) {
    await paletteToggle.click();
  }
  await page
    .getByRole('button', { name: new RegExp(`^Câu ${order},`) })
    .click();
}

test('reads the sample passage, answers, navigates to data and submits', async ({
  page,
  hasTouch,
}) => {
  await page.goto('/exam/sample', { waitUntil: 'domcontentloaded' });
  await expect(
    page.getByRole('heading', { name: 'Đề thi thử V-ACT mẫu 01' }),
  ).toBeVisible();
  const passage = page.getByRole('region', { name: /Dữ kiện đọc hiểu/ });
  await expect(passage.getByText(/độ bền trí nhớ đều tăng/)).toBeVisible();
  await expectNoHorizontalPageOverflow(page);

  const options = page.getByRole('radio');
  const answer = options.nth(1);
  if (hasTouch) {
    await answer.tap();
  } else {
    await options.first().focus();
    await page.keyboard.press('ArrowDown');
    await expect(answer).toBeFocused();
  }
  await expect(answer).toHaveAttribute('aria-checked', 'true');
  await expect(answer).toBeInViewport();

  await openQuestion(page, 7);
  const geometry = page.getByRole('region', {
    name: /Dữ kiện hình học tọa độ/,
  });
  const formula = geometry.locator('.katex-display');
  await expect(formula).toBeVisible();
  const formulaFontLoaded = await formula.evaluate(async (element) => {
    const faces = await element.ownerDocument.fonts.load('16px KaTeX_Main');
    return faces.some((font) => font.status === 'loaded');
  });
  expect(formulaFontLoaded).toBe(true);
  const figure = geometry.getByRole('img', { name: /Minh họa đường thẳng/ });
  await figure.scrollIntoViewIfNeeded();
  await expect
    .poll(() => figure.evaluate((img) => img.naturalWidth))
    .toBeGreaterThan(0);
  await expectNoHorizontalPageOverflow(page);

  await openQuestion(page, 10);
  const table = page.getByRole('region', { name: /Bảng 1: Kết quả luyện tập/ });
  await expect(table.getByRole('cell', { name: '81%' })).toBeVisible();
  await table.focus();
  await expect(table).toBeFocused();
  await expect(table).toBeInViewport();
  const lastColumn = table.getByRole('cell', { name: '81%' });
  await lastColumn.scrollIntoViewIfNeeded();
  await expect(lastColumn).toBeInViewport();
  await expectNoHorizontalPageOverflow(page);

  await page
    .locator('.exam-header')
    .getByRole('button', { name: 'Nộp bài' })
    .click();
  const confirm = page.getByRole('dialog', { name: 'Xác nhận nộp bài' });
  await expect(confirm.getByText('1/12')).toBeVisible();
  await confirm.getByRole('button', { name: 'Xác nhận nộp bài' }).click();
  await expect(
    page.getByRole('heading', { name: 'Đã chốt nộp bài' }),
  ).toBeVisible();
});
