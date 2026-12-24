import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import '../styles/global.css';
import { registerServiceWorker } from '../pwa/register-sw';
import { reportPwaUpdateAvailable } from '../pwa/sw-updates';
import { AppRoutes } from './app-routes';

const root = document.getElementById('root');
const queryClient = new QueryClient();

if (!root) {
  throw new Error('Missing application root');
}

createRoot(root, {
  onCaughtError() {
    // ErrorBoundary reports a stable code without logging the raw error.
  },
}).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);

void registerServiceWorker({
  onUpdateAvailable: reportPwaUpdateAvailable,
});
