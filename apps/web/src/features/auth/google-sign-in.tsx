import { useState } from 'react';
import { authFailureMessages, getAuthFailureMessage } from './auth-failure';
import { isGoogleSignInEnabled, supabaseClient } from './supabase-client';

export function GoogleSignIn({
  initialFailure = '',
}: {
  initialFailure?: string;
}) {
  const [failure, setFailure] = useState(initialFailure);
  const [redirecting, setRedirecting] = useState(false);

  async function signIn() {
    if (!supabaseClient) return;

    setFailure('');
    setRedirecting(true);
    try {
      if (!navigator.onLine) {
        setFailure(authFailureMessages.network);
      } else if (!(await isGoogleSignInEnabled())) {
        setFailure(authFailureMessages.provider);
      } else {
        const { error } = await supabaseClient.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo: new URL('/auth/callback', window.location.origin).href,
          },
        });
        if (!error) return;
        setFailure(getAuthFailureMessage(error, authFailureMessages.provider));
      }
    } catch (error) {
      setFailure(getAuthFailureMessage(error, authFailureMessages.provider));
    }
    setRedirecting(false);
  }

  return (
    <>
      {failure && <p role="alert">{failure}</p>}
      <button
        className="login-google"
        type="button"
        disabled={redirecting}
        onClick={() => void signIn()}
      >
        {redirecting
          ? 'Đang mở Google…'
          : failure
            ? 'Thử lại'
            : 'Đăng nhập bằng Google'}
      </button>
    </>
  );
}
