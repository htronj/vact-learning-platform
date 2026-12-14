import { Link } from 'react-router';
import { PageHeader } from './workspace';

export function ComingSoonPage({
  title,
  groupLabel,
  description,
}: {
  title: string;
  groupLabel: string;
  description: string;
}) {
  return (
    <div className="page">
      <PageHeader title={title} description={groupLabel}>
        <span className="badge primary">Sắp có</span>
      </PageHeader>
      <section className="card coming-soon-card">
        <h2>Tính năng sắp ra mắt</h2>
        <p className="muted">{description}</p>
        <div className="row wrap coming-soon-actions">
          <Link className="button primary" to="/">
            Về trang chủ
          </Link>
          <Link className="button" to="/learn">
            Học theo chuyên đề
          </Link>
          <Link className="button" to="/exam">
            Luyện đề
          </Link>
        </div>
      </section>
    </div>
  );
}
