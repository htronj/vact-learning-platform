import {
  buildQuestionImportTemplateCsv,
  QUESTION_IMPORT_COLUMNS,
  QUESTION_IMPORT_SAMPLE_ROWS,
  QUESTION_IMPORT_TEMPLATE_FILENAME,
} from '@vact/contracts';
import { Icon } from '../../components/icon';

export function downloadQuestionImportCsvTemplate(): void {
  const csv = buildQuestionImportTemplateCsv({ includeBom: true });
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = QUESTION_IMPORT_TEMPLATE_FILENAME;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

/**
 * Bulk question import workspace (T028.1): presents the canonical CSV schema,
 * sample rows across all four V-ACT subjects, and a one-click Excel-friendly
 * UTF-8 BOM template download.
 */
export function QuestionImportPanel() {
  return (
    <div className="stack question-import-panel">
      <section className="card stack" aria-label="Tải file mẫu nhập câu hỏi">
        <div className="between wrap">
          <div className="stack" style={{ gap: '4px' }}>
            <h2>Mẫu nhập câu hỏi hàng loạt (CSV)</h2>
            <p className="muted small">
              Tệp mẫu dùng mã UTF-8 có BOM và xuống dòng CRLF để mở trực tiếp
              bằng Microsoft Excel mà không lỗi dấu tiếng Việt. Dữ liệu tệp sẽ
              được đọc ngay trên trình duyệt khi nhập để phù hợp giới hạn
              Workers Free.
            </p>
          </div>
          <button
            type="button"
            className="button primary"
            onClick={downloadQuestionImportCsvTemplate}
          >
            <Icon name="fileText" size={16} />
            <span>Tải file mẫu CSV (.csv)</span>
          </button>
        </div>
        <p className="small muted">
          Tên tệp tải về:{' '}
          <code className="question-import-code">
            {QUESTION_IMPORT_TEMPLATE_FILENAME}
          </code>{' '}
          · {QUESTION_IMPORT_COLUMNS.length} cột (
          {QUESTION_IMPORT_COLUMNS.filter((col) => col.required).length} bắt
          buộc).
        </p>
      </section>

      <section className="card stack" aria-label="Mô tả các cột CSV">
        <h2>Cấu trúc {QUESTION_IMPORT_COLUMNS.length} cột chuẩn</h2>
        <div
          className="question-import-table-wrap"
          role="region"
          aria-label="Bảng mô tả 12 cột CSV chuẩn"
          tabIndex={0}
        >
          <table className="question-import-table">
            <thead>
              <tr>
                <th scope="col">Tên cột</th>
                <th scope="col">Nhãn tiếng Việt</th>
                <th scope="col">Bắt buộc</th>
                <th scope="col">Quy ước &amp; giá trị hợp lệ</th>
                <th scope="col">Ví dụ</th>
              </tr>
            </thead>
            <tbody>
              {QUESTION_IMPORT_COLUMNS.map((col) => (
                <tr key={col.key}>
                  <td>
                    <code className="question-import-code">{col.key}</code>
                  </td>
                  <td>
                    <strong>{col.label}</strong>
                  </td>
                  <td>
                    <span
                      className={col.required ? 'badge danger' : 'badge muted'}
                    >
                      {col.required ? 'Bắt buộc' : 'Tùy chọn'}
                    </span>
                  </td>
                  <td className="small">{col.description}</td>
                  <td className="small muted">{col.example}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card stack" aria-label="Xem trước dữ liệu mẫu">
        <h2>Xem trước {QUESTION_IMPORT_SAMPLE_ROWS.length} dòng mẫu</h2>
        <div
          className="question-import-table-wrap"
          role="region"
          aria-label="Bảng xem trước 4 dòng mẫu"
          tabIndex={0}
        >
          <table className="question-import-table">
            <thead>
              <tr>
                <th scope="col">Mã câu</th>
                <th scope="col">Phần</th>
                <th scope="col">Chuyên đề</th>
                <th scope="col">Độ khó</th>
                <th scope="col">Nội dung</th>
                <th scope="col">Đáp án</th>
                <th scope="col">Nhóm</th>
              </tr>
            </thead>
            <tbody>
              {QUESTION_IMPORT_SAMPLE_ROWS.map((row) => (
                <tr key={row.ma_cau}>
                  <td>
                    <code className="question-import-code">{row.ma_cau}</code>
                  </td>
                  <td>
                    <span className="badge muted">{row.phan}</span>
                  </td>
                  <td className="small">{row.chuyen_de}</td>
                  <td className="small">{row.do_kho || '—'}</td>
                  <td className="small">{row.noi_dung}</td>
                  <td>
                    <span className="badge success">{row.dap_an}</span>
                  </td>
                  <td className="small muted">{row.nhom || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
