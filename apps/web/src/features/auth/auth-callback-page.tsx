import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  getAuthFailureMessage,
  getOAuthCallbackError,
  getOAuthErrorMessage,
} from './auth-failure';
import { GoogleSignIn } from './google-sign-in';
import { supabaseClient } from './supabase-client';
import './login-page.css';

export default function AuthCallbackPage() {
  const navigate = useNavigate();
  const [message, setMessage] = useState('');
  const [callbackError] = useState(() =>
    getOAuthCallbackError(new URL(window.location.href)),
  );

  useEffect(() => {
    let active = true;
    const url = new URL(window.location.href);

    void (async () => {
      let failure = getAuthFailureMessage(undefined);
      if (callbackError) {
        failure = getOAuthErrorMessage(callbackError);
      } else if (!supabaseClient) {
        failure = 'Đăng nhập chưa được cấu hình cho môi trường này.';
      } else {
        try {
          // The SDK exchanges the PKCE code during initialization and removes it on success.
          const { error: initializationError } =
            await supabaseClient.auth.initialize();
          const codeRemains = new URLSearchParams(window.location.search).has(
            'code',
          );
          if (!initializationError && !codeRemains && active) {
            const { data, error } = await supabaseClient.auth.getSession();
            if (!error && data.session && active) {
              void navigate('/', { replace: true });
              return;
            }
            failure = getAuthFailureMessage(error);
          } else if (initializationError) {
            failure = getAuthFailureMessage(initializationError);
          }
        } catch (error) {
          failure = getAuthFailureMessage(error);
        }
      }

      if (active) {
        if (url.search || url.hash) {
          void navigate('/auth/callback', { replace: true });
        }
        setMessage(failure);
      }
    })();

    return () => {
      active = false;
    };
  }, [callbackError, navigate]);

  if (!message) return <p role="status">Đang hoàn tất đăng nhập…</p>;

  return (
    <section className="login-panel" aria-labelledby="callback-heading">
      <h1 id="callback-heading">Đăng nhập</h1>
      {supabaseClient ? (
        <GoogleSignIn initialFailure={message} />
      ) : (
        <p role="alert">{message}</p>
      )}
      <p className="login-return">
        <Link to="/login" replace>
          Về trang đăng nhập
        </Link>
      </p>
    </section>
  );
}
