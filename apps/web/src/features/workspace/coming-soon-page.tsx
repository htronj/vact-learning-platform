import { Link } from 'react-router';
import { PageHeader } from './workspace';

export type ComingSoonAction = {
  to: string;
  label: string;
  primary?: boolean;
};

const defaultActions: readonly ComingSoonAction[] = [
  { to: '/', label: 'Về trang chủ', primary: true },
  { to: '/learn', label: 'Học theo chuyên đề' },
  { to: '/exam', label: 'Luyện đề' },
];

export function ComingSoonPage({
  title,
  groupLabel,
  description,
  actions = defaultActions,
}: {
  title: string;
  groupLabel: string;
  description: string;
  actions?: readonly ComingSoonAction[];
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
          {actions.map((action) => (
            <Link
              key={action.to}
              className={action.primary ? 'button primary' : 'button'}
              to={action.to}
            >
              {action.label}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
