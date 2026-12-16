import { Link, useParams } from 'react-router';
import { EmptyPage, PageHeader } from '../workspace/workspace';
import { parseTopicRoute } from './topic-route';

const subjectNames = {
  vi: 'Tiếng Việt',
  en: 'Tiếng Anh',
  math: 'Toán học',
  sci: 'Tư duy khoa học',
} as const;

/** Route target for /learn/:subjectCode/:topicId. Topic data loads in T018.3. */
export function TopicPage() {
  const route = parseTopicRoute(useParams());
  if (!route) {
    return (
      <EmptyPage title="Không tìm thấy chuyên đề">
        Địa chỉ chuyên đề không hợp lệ. Kiểm tra lại liên kết hoặc quay về trang
        học tập.
      </EmptyPage>
    );
  }
  return (
    <div className="page" data-topic-id={route.topicId}>
      <PageHeader
        title="Chuyên đề"
        description={subjectNames[route.subjectCode]}
      />
      <section className="card">
        <p className="muted">Nội dung chuyên đề sẽ hiển thị tại đây.</p>
        <Link className="text-link" to={`/learn/${route.subjectCode}`}>
          Về danh sách chuyên đề
        </Link>
      </section>
    </div>
  );
}
