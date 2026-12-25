import {
  QUESTION_IMPORT_COLUMNS,
  QUESTION_IMPORT_SAMPLE_ROWS,
  QUESTION_IMPORT_TEMPLATE_FILENAME,
} from '@vact/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { QuestionImportPanel } from './question-import-panel';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

describe('T028.1 QuestionImportPanel', () => {
  it('renders template download action, focusable scroll regions, all 12 column specs, and 4 sample rows', () => {
    const html = renderToStaticMarkup(<QuestionImportPanel />);

    expect(html).toContain('Tải file mẫu CSV (.csv)');
    expect(html).toContain(QUESTION_IMPORT_TEMPLATE_FILENAME);
    expect(html).toContain('role="region"');
    expect(html).toContain('tabindex="0"');

    for (const col of QUESTION_IMPORT_COLUMNS) {
      expect(html).toContain(col.key);
      expect(html).toContain(escapeHtml(col.label));
    }

    for (const row of QUESTION_IMPORT_SAMPLE_ROWS) {
      expect(html).toContain(row.ma_cau);
      expect(html).toContain(escapeHtml(row.chuyen_de));
      expect(html).toContain(`>${row.phan}<`);
    }
  });
});
