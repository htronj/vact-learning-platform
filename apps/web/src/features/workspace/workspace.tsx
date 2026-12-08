import { useEffect, useRef, type ReactNode } from 'react';
import { Icon, type IconName } from '../../components/icon';

export const isDemo = import.meta.env.MODE !== 'production-site';
export const subjects = [
  { id: 'vi', name: 'Tiếng Việt', score: 82 },
  { id: 'en', name: 'Tiếng Anh', score: 65 },
  { id: 'math', name: 'Toán', score: 78 },
  { id: 'sci', name: 'Tư duy khoa học', score: 54 },
] as const;

export function PageHeader({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {description && <p className="muted">{description}</p>}
      </div>
      {children}
    </header>
  );
}

export function Progress({
  value,
  label,
  tone = 'primary',
}: {
  value: number;
  label: string;
  tone?: 'primary' | 'success' | 'warning' | 'danger';
}) {
  return (
    <progress
      className={`progress ${tone}`}
      max={100}
      value={value}
      aria-label={label}
    />
  );
}

export function EmptyPage({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="page">
      <PageHeader title={title} />
      <section className="card">
        <p className="muted">{children}</p>
      </section>
    </div>
  );
}

export function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog ref={dialog} aria-label={title} onCancel={onClose}>
      <div className="between">
        <h2>{title}</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Đóng"
          onClick={onClose}
        >
          <Icon name="x" />
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function Symbol({
  icon,
  tone = 'primary',
}: {
  icon: IconName;
  tone?: string;
}) {
  return (
    <span className={`symbol ${tone}`}>
      <Icon name={icon} />
    </span>
  );
}
