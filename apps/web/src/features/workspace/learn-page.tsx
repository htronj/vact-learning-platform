import { useRef, useState, type KeyboardEvent } from 'react';
import { Link, NavLink, useParams } from 'react-router';
import { Icon, type IconName } from '../../components/icon';
import { TopicPage } from '../curriculum/topic-page';
import { knowledgeMapPath, parseTopicRoute } from '../curriculum/topic-route';
import {
  EmptyPage,
  isDemo,
  Progress,
  subjects,
} from './workspace';

const topics = {
  math: [
    {
      id: 'pt-duong-thang',
      chapter: 'Hình học Oxy',
      title: 'Phương trình đường thẳng',
      summary:
        'Viết phương trình tổng quát, tham số và tính khoảng cách từ một điểm đến đường thẳng.',
      theory:
        'Đường thẳng ax + by + c = 0 có vectơ pháp tuyến n = (a; b). Khoảng cách từ M(x₀; y₀) đến đường thẳng bằng |ax₀ + by₀ + c| / √(a² + b²).',
    },
    {
      id: 'duong-tron',
      chapter: 'Hình học Oxy',
      title: 'Phương trình đường tròn',
      summary: 'Nhận biết tâm và bán kính từ phương trình đường tròn.',
      theory: '(x − a)² + (y − b)² = R² với tâm I(a; b) và bán kính R > 0.',
    },
    {
      id: 'don-dieu',
      chapter: 'Hàm số',
      title: 'Tính đơn điệu và cực trị',
      summary: 'Dùng dấu đạo hàm để đọc bảng biến thiên.',
      theory:
        'Hàm số đồng biến trên khoảng mà đạo hàm dương và nghịch biến trên khoảng mà đạo hàm âm.',
    },
    {
      id: 'mu-logarit',
      chapter: 'Mũ và logarit',
      title: 'Phương trình logarit',
      summary: 'Xác định điều kiện và chuyển đổi sang dạng lũy thừa.',
      theory: 'Với a > 0, a ≠ 1, phương trình logₐ(x) = b tương đương x = aᵇ.',
    },
  ],
  vi: [
    {
      id: 'tu-tu',
      chapter: 'Đọc hiểu',
      title: 'Biện pháp tu từ',
      summary: 'Nhận diện và giải thích tác dụng của biện pháp tu từ.',
      theory:
        'Khi phân tích một biện pháp tu từ, chỉ ra hình ảnh hoặc từ ngữ làm căn cứ và nêu tác dụng trong ngữ cảnh.',
    },
    {
      id: 'van-ban',
      chapter: 'Đọc hiểu',
      title: 'Chủ đề của văn bản',
      summary: 'Tìm thông điệp chính từ các chi tiết trong văn bản.',
      theory:
        'Đối chiếu nhan đề, các ý lặp lại và kết luận để xác định nội dung trung tâm.',
    },
  ],
  en: [
    {
      id: 'main-idea',
      chapter: 'Reading comprehension',
      title: 'Ý chính của đoạn văn',
      summary: 'Phân biệt ý chính và chi tiết hỗ trợ trong bài đọc.',
      theory:
        'Kiểm tra câu chủ đề và các ý lặp lại. Đáp án đúng phải bao quát nội dung đoạn nhưng không rộng hơn phạm vi văn bản.',
    },
    {
      id: 'vocabulary',
      chapter: 'Reading comprehension',
      title: 'Từ vựng theo ngữ cảnh',
      summary: 'Suy luận nghĩa từ câu và đoạn văn chứa từ đó.',
      theory:
        'Dựa vào quan hệ tương phản, ví dụ hoặc từ đồng nghĩa để loại phương án không phù hợp.',
    },
  ],
  sci: [
    {
      id: 'so-lieu',
      chapter: 'Phân tích số liệu',
      title: 'Đọc bảng và biểu đồ',
      summary: 'Đọc đơn vị, so sánh số liệu và tính mức tăng tương đối.',
      theory:
        'Mức tăng tương đối = (giá trị mới − giá trị gốc) / giá trị gốc × 100%.',
    },
    {
      id: 'gia-thuyet',
      chapter: 'Thiết kế thí nghiệm',
      title: 'Xác định biến thí nghiệm',
      summary: 'Phân biệt biến độc lập, biến phụ thuộc và biến kiểm soát.',
      theory:
        'Biến độc lập do người làm thí nghiệm thay đổi; biến phụ thuộc là kết quả được đo.',
    },
  ],
};

const steps: { title: string; icon: IconName }[] = [
  { title: 'Lý thuyết', icon: 'book' },
  { title: 'Bài giảng', icon: 'play' },
  { title: 'Bài tập', icon: 'pen' },
  { title: 'Kiểm tra', icon: 'clipboard' },
];

export function LearnPage() {
  const { subjectCode, topicId } = useParams();
  // Real topic IDs (UUIDs) go to the topic page; the demo only knows slugs.
  if (parseTopicRoute({ subjectCode, topicId })) return <TopicPage />;
  const subject = subjectCode
    ? subjects.find((item) => item.id === subjectCode)
    : subjects[2];
  const subjectTopics = subject ? topics[subject.id] : [];
  const topic = topicId
    ? subjectTopics.find((item) => item.id === topicId)
    : subjectTopics[0];
  if (!subject || !topic) {
    return (
      <EmptyPage title="Không tìm thấy chuyên đề">
        Địa chỉ chuyên đề không hợp lệ. Kiểm tra lại liên kết hoặc quay về trang
        học tập.
      </EmptyPage>
    );
  }
  return isDemo ? (
    <LearnWorkspace
      key={topic.id}
      subject={subject}
      topic={topic}
      subjectTopics={subjectTopics}
    />
  ) : (
    <EmptyPage title="Học theo chuyên đề">
      Chưa có bài học được công bố.
    </EmptyPage>
  );
}

type Topic = (typeof topics.math)[number];

function LearnWorkspace({
  subject,
  topic,
  subjectTopics,
}: {
  subject: (typeof subjects)[number];
  topic: Topic;
  subjectTopics: Topic[];
}) {
  const [query, setQuery] = useState('');
  const [step, setStep] = useState<number>(0);
  const [completed, setCompleted] = useState<number[]>([]);
  const [outline, setOutline] = useState(true);
  const outlineToggleRef = useRef<HTMLButtonElement>(null);
  const matching = subjectTopics.filter((item) =>
    `${item.title} ${item.chapter}`
      .toLocaleLowerCase('vi')
      .includes(query.trim().toLocaleLowerCase('vi')),
  );
  const chapters = [...new Set(matching.map((item) => item.chapter))];
  const activeStep = steps[step] ?? steps[0];
  const isStepDone = completed.includes(step);
  const nextStep = step < steps.length - 1 ? steps[step + 1] : undefined;

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let targetIndex: number | undefined;
    if (event.key === 'ArrowRight') {
      targetIndex = (index + 1) % steps.length;
    } else if (event.key === 'ArrowLeft') {
      targetIndex = (index - 1 + steps.length) % steps.length;
    } else if (event.key === 'Home') {
      targetIndex = 0;
    } else if (event.key === 'End') {
      targetIndex = steps.length - 1;
    }
    if (targetIndex === undefined) return;
    event.preventDefault();
    setStep(targetIndex);
    document.getElementById(`learn-step-tab-${targetIndex}`)?.focus();
  };

  const handleCloseOutline = () => {
    setOutline(false);
    outlineToggleRef.current?.focus();
  };

  return (
    <div className="page learn-page">
      <header className="learn-topbar">
        <div className="learn-topbar-left">
          <button
            ref={outlineToggleRef}
            type="button"
            className="button small learn-outline-toggle"
            aria-expanded={outline}
            aria-controls="learn-topic-outline"
            onClick={() => setOutline((open) => !open)}
          >
            <Icon name="panelLeft" size={16} />
            <span>Mục lục</span>
          </button>
          <h1>Học theo chuyên đề</h1>
          <nav className="learn-subject-tabs" aria-label="Phần thi">
            {subjects.map((item) => (
              <NavLink key={item.id} to={`/learn/${item.id}`}>
                <span className={`subject-dot ${item.id}`} />
                {item.name}
              </NavLink>
            ))}
          </nav>
        </div>
        <Link className="button small" to={knowledgeMapPath(subject.id)}>
          <Icon name="map" size={16} />
          <span>Bản đồ kiến thức</span>
        </Link>
      </header>

      <div
        className={
          outline ? 'learn-workspace-grid' : 'learn-workspace-grid is-focused'
        }
      >
        <aside
          id="learn-topic-outline"
          className="card topic-outline learn-outline"
          aria-label="Cây chuyên đề"
          hidden={!outline}
        >
          <div className="between">
            <h2>Cây chuyên đề</h2>
            <button
              type="button"
              className="icon-button"
              aria-label="Ẩn mục lục"
              onClick={handleCloseOutline}
            >
              <Icon name="panelLeft" size={17} />
            </button>
          </div>
          <label className="search">
            <Icon name="search" size={16} />
            <input
              aria-label="Tìm chuyên đề"
              placeholder="Tìm chuyên đề..."
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <div className="learn-outline-groups">
            {chapters.map((chapter) => (
              <details
                key={chapter}
                open={query.length > 0 || chapter === topic.chapter}
              >
                <summary>{chapter}</summary>
                <div className="outline-links">
                  {matching
                    .filter((item) => item.chapter === chapter)
                    .map((item) => (
                      <Link
                        key={item.id}
                        aria-current={item.id === topic.id ? 'page' : undefined}
                        to={`/learn/${subject.id}/${item.id}`}
                      >
                        {item.title}
                      </Link>
                    ))}
                </div>
              </details>
            ))}
            {matching.length === 0 && (
              <p className="muted small">Không tìm thấy chuyên đề phù hợp.</p>
            )}
          </div>
        </aside>

        <div className="learn-stage">
          <section className="card learn-topic-bar" aria-label="Thông tin chuyên đề">
            <div className="learn-topic-meta">
              <span className="muted small">
                {subject.name} / {topic.chapter}
              </span>
              <h2 className="learn-topic-title">{topic.title}</h2>
              <p className="muted small learn-topic-summary">{topic.summary}</p>
            </div>
            <div className="learn-progress-compact">
              <div className="between small">
                <strong>Tiến độ</strong>
                <span>{completed.length}/4 bước</span>
              </div>
              <Progress value={completed.length * 25} label="Tiến độ học tập" />
              <button
                type="button"
                className="button small"
                aria-pressed={!outline}
                onClick={() => setOutline((open) => !open)}
              >
                <Icon name="panelLeft" size={15} />
                <span>Chế độ tập trung</span>
              </button>
            </div>
          </section>

          <div
            className="learn-step-strip"
            role="tablist"
            aria-label="Lộ trình chuyên đề"
          >
            {steps.map((item, index) => {
              const done = completed.includes(index);
              const selected = step === index;
              return (
                <button
                  key={item.title}
                  id={`learn-step-tab-${index}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls="learn-step-panel"
                  tabIndex={selected ? 0 : -1}
                  className={
                    selected
                      ? done
                        ? 'learn-step-tab is-active is-done'
                        : 'learn-step-tab is-active'
                      : done
                        ? 'learn-step-tab is-done'
                        : 'learn-step-tab'
                  }
                  onClick={() => setStep(index)}
                  onKeyDown={(event) => handleTabKeyDown(event, index)}
                >
                  <span className="learn-step-icon" aria-hidden="true">
                    <Icon name={done ? 'check' : item.icon} size={16} />
                  </span>
                  <span className="learn-step-copy">
                    <strong>{item.title}</strong>
                    <small>{done ? 'Đã xong' : 'Chưa xong'}</small>
                  </span>
                </button>
              );
            })}
          </div>

          <section
            id="learn-step-panel"
            role="tabpanel"
            aria-labelledby={`learn-step-tab-${step}`}
            className="card learn-lesson-panel"
          >
            <div className="between wrap learn-lesson-header">
              <h2>
                {activeStep.title} · {topic.title}
              </h2>
              <span className={isStepDone ? 'badge success' : 'badge muted'}>
                {isStepDone ? 'Đã hoàn thành' : 'Chưa hoàn thành'}
              </span>
            </div>

            <div className="learn-lesson-body">
              {step === 0 ? (
                <p>{topic.theory}</p>
              ) : step === 1 ? (
                <p className="muted">Chưa có video cho chuyên đề này.</p>
              ) : (
                <p className="muted">
                  Chưa có bộ câu hỏi riêng cho chuyên đề này.
                </p>
              )}
            </div>

            <div className="learn-lesson-footer">
              {step === 0 ? (
                <button
                  type="button"
                  className={isStepDone ? 'button soft' : 'button primary'}
                  disabled={isStepDone}
                  onClick={() =>
                    setCompleted((current) =>
                      current.includes(step) ? current : [...current, step],
                    )
                  }
                >
                  <Icon name="check" size={16} />
                  <span>{isStepDone ? 'Đã hoàn thành' : 'Đánh dấu đã đọc'}</span>
                </button>
              ) : step >= 2 ? (
                <Link className="button soft" to="/exam">
                  <span>Xem các đề luyện tập</span>
                  <Icon name="arrowRight" size={16} />
                </Link>
              ) : null}

              {nextStep && (
                <button
                  type="button"
                  className="button learn-next-step"
                  onClick={() => setStep(step + 1)}
                >
                  <span>Sang {nextStep.title}</span>
                  <Icon name="arrowRight" size={16} />
                </button>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
