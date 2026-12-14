import { useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router';
import type { AppOutletContext } from '../../layouts/app-layout';
import {
  getAuthFailureMessage,
  getOAuthCallbackError,
  getOAuthErrorMessage,
} from './auth-failure';
import { GoogleSignIn } from './google-sign-in';
import { supabaseClient } from './supabase-client';
import { roleLabels } from './use-account-identity';
import './login-page.css';

export default function LoginPage() {
  const { account } = useOutletContext<AppOutletContext>();
  const [checkingSession, setCheckingSession] = useState(
    Boolean(supabaseClient),
  );
  const [signingOut, setSigningOut] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!supabaseClient) return;

    const auth = supabaseClient.auth;
    const url = new URL(window.location.href);
    const error = getOAuthCallbackError(url);
    const hasCode = url.searchParams.has('code');
    let active = true;

    void (async () => {
      try {
        const { error: initializationError } = await auth.initialize();
        const { data, error: sessionError } = await auth.getSession();
        if (!active) return;

        if (error) {
          setMessage(getOAuthErrorMessage(error));
        } else if (
          initializationError ||
          sessionError ||
          (hasCode && !data.session)
        ) {
          setMessage(
            getAuthFailureMessage(initializationError ?? sessionError),
          );
        }
      } catch (error) {
        if (active) setMessage(getAuthFailureMessage(error));
      } finally {
        if (active) {
          if (hasCode || error)
            window.history.replaceState(window.history.state, '', url.pathname);
          setCheckingSession(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  async function signOut() {
    if (!supabaseClient) return;

    setMessage('');
    setSigningOut(true);
    try {
      const { error } = await supabaseClient.auth.signOut({ scope: 'local' });
      if (error) throw error;
    } catch {
      setMessage('Không thể đăng xuất. Vui lòng thử lại.');
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <section className="login-panel" aria-labelledby="login-heading">
      <p className="login-brand">
        <strong>V-ACT</strong> Learning Platform
      </p>
      <h1 id="login-heading">Đăng nhập</h1>
      {!supabaseClient && (
        <p role="status">Đăng nhập chưa được cấu hình cho môi trường này.</p>
      )}
      {supabaseClient && (checkingSession || account === undefined) && (
        <p role="status">Đang kiểm tra phiên đăng nhập…</p>
      )}
      {!checkingSession && account && (
        <>
          {message && <p role="alert">{message}</p>}
          <p role="status">Bạn đã đăng nhập.</p>
          <div className="account-details">
            {account.name && (
              <p>
                <strong>{account.name}</strong>
              </p>
            )}
            {account.email && <p className="muted">{account.email}</p>}
            {account.profileStatus === 'pending' && (
              <p role="status">Đang tải vai trò…</p>
            )}
            {account.profileStatus === 'success' && (
              <p>
                Vai trò:{' '}
                {account.roles?.length
                  ? account.roles.map((role) => roleLabels[role]).join(', ')
                  : 'Chưa được cấp vai trò'}
              </p>
            )}
          </div>
          {account.profileStatus === 'error' && (
            <div className="login-actions">
              <p role="alert">Không tải được hồ sơ và vai trò.</p>
              <button type="button" onClick={account.retryProfile}>
                Thử lại
              </button>
            </div>
          )}
          <div className="login-actions">
            <Link to="/">Về trang chủ</Link>
            <button
              type="button"
              disabled={signingOut}
              onClick={() => void signOut()}
            >
              {signingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}
            </button>
          </div>
        </>
      )}
      {supabaseClient && !checkingSession && account === null && (
        <GoogleSignIn initialFailure={message} />
      )}
    </section>
  );
}
