import { useState } from 'react';
import { Link, NavLink, useParams } from 'react-router';
import { Icon, type IconName } from '../../components/icon';
import { TopicPage } from '../curriculum/topic-page';
import { knowledgeMapPath, parseTopicRoute } from '../curriculum/topic-route';
import {
  EmptyPage,
  isDemo,
  PageHeader,
  Progress,
  subjects,
  Symbol,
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

const steps: { title: string; icon: IconName; action: string }[] = [
  { title: 'Lý thuyết', icon: 'book', action: 'Đọc lý thuyết' },
  { title: 'Bài giảng', icon: 'play', action: 'Mở bài giảng' },
  { title: 'Bài tập', icon: 'pen', action: 'Mở bài tập' },
  { title: 'Kiểm tra', icon: 'clipboard', action: 'Xem bài kiểm tra' },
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
  const [step, setStep] = useState<number>();
  const [completed, setCompleted] = useState<number[]>([]);
  const [outline, setOutline] = useState(true);
  const matching = subjectTopics.filter((item) =>
    `${item.title} ${item.chapter}`
      .toLocaleLowerCase('vi')
      .includes(query.trim().toLocaleLowerCase('vi')),
  );
  const chapters = [...new Set(matching.map((item) => item.chapter))];
  return (
    <div className="page">
      <PageHeader
        title="Học theo chuyên đề"
        description="Chọn phần thi và xem lộ trình của chuyên đề."
      >
        <Link className="button small" to={knowledgeMapPath(subject.id)}>
          <Icon name="map" size={16} />
          Bản đồ kiến thức
        </Link>
      </PageHeader>
      <div className="tabs" aria-label="Phần thi">
        {subjects.map((item) => (
          <NavLink key={item.id} to={`/learn/${item.id}`}>
            <span className={`subject-dot ${item.id}`} />
            {item.name}
          </NavLink>
        ))}
      </div>
      <div className={outline ? 'workspace-grid' : 'stack'}>
        {outline && (
          <aside className="card topic-outline">
            <div className="between">
              <h2>Cây chuyên đề</h2>
              <button
                type="button"
                className="icon-button"
                aria-label="Ẩn mục lục"
                onClick={() => setOutline(false)}
              >
                <Icon name="panelLeft" />
              </button>
            </div>
            <label className="search">
              <Icon name="search" />
              <input
                aria-label="Tìm chuyên đề"
                placeholder="Tìm chuyên đề..."
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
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
              <p className="muted">Không tìm thấy chuyên đề phù hợp.</p>
            )}
          </aside>
        )}
        <div className="stack">
          <section className="card">
            <div className="between wrap">
              <span className="muted small">
                {subject.name} / {topic.chapter}
              </span>
              {!outline && (
                <button
                  type="button"
                  className="button small"
                  onClick={() => setOutline(true)}
                >
                  Hiện mục lục
                </button>
              )}
            </div>
            <h2 className="section-title">{topic.title}</h2>
            <p className="muted">{topic.summary}</p>
            <div className="between small">
              <strong>Tiến độ học tập</strong>
              <span>{completed.length}/4 bước</span>
            </div>
            <Progress value={completed.length * 25} label="Tiến độ học tập" />
          </section>
          <section className="card">
            <h2>Lộ trình chuyên đề</h2>
            <div className="step-list">
              {steps.map((item, index) => (
                <div className="step" key={item.title}>
                  <Symbol
                    icon={completed.includes(index) ? 'check' : item.icon}
                    tone={completed.includes(index) ? 'success' : 'primary'}
                  />
                  <div>
                    <strong>{item.title}</strong>
                    <p className="muted small">
                      {completed.includes(index)
                        ? 'Đã hoàn thành'
                        : 'Chưa hoàn thành'}
                    </p>
                  </div>
                  <button
                    className="button small soft"
                    type="button"
                    aria-pressed={step === index}
                    onClick={() => setStep(index)}
                  >
                    {item.action}
                  </button>
                </div>
              ))}
            </div>
          </section>
          {step !== undefined && (
            <section className="card">
              <h2>
                {steps[step].title} · {topic.title}
              </h2>
              {step === 0 ? (
                <>
                  <p>{topic.theory}</p>
                  <button
                    type="button"
                    className="button soft"
                    disabled={completed.includes(step)}
                    onClick={() => setCompleted([...completed, step])}
                  >
                    Đánh dấu đã đọc
                  </button>
                </>
              ) : step === 1 ? (
                <p className="muted">Chưa có video cho chuyên đề này.</p>
              ) : (
                <>
                  <p className="muted">
                    Chưa có bộ câu hỏi riêng cho chuyên đề này.
                  </p>
                  <Link className="text-link" to="/exam">
                    Xem các đề luyện tập <Icon name="arrowRight" />
                  </Link>
                </>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
