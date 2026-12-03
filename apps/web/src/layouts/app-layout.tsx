import { Link, Outlet } from 'react-router';

export function AppLayout() {
  return (
    <>
      <header>
        <nav aria-label="Điều hướng chính">
          <Link to="/">V-ACT</Link>
          <Link to="/learn">Học theo chuyên đề</Link>
          <Link to="/login">Đăng nhập</Link>
        </nav>
      </header>
      <main>
        <Outlet />
      </main>
    </>
  );
}
