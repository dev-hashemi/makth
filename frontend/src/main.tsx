import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as Sentry from '@sentry/react';
import '@fontsource/instrument-sans/400.css';
import '@fontsource/instrument-sans/500.css';
import '@fontsource/instrument-sans/600.css';
import '@fontsource/quicksand/700.css';
import '@fontsource/vazirmatn/400.css';
import '@fontsource/vazirmatn/500.css';
import '@fontsource/vazirmatn/600.css';
import './i18n';
import i18n from './i18n';
import App from './App';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import './index.css';

const SENTRY_DSN = import.meta.env.VITE_SENTRY_DSN;
const ENV = import.meta.env.VITE_ENV || 'development';
const APP_VERSION = import.meta.env.VITE_APP_VERSION || '0.1.0';

if (SENTRY_DSN) {
  Sentry.init({
    dsn: SENTRY_DSN,
    environment: ENV,
    release: APP_VERSION,
    defaultIntegrations: false,
    beforeSend(event) {
      delete event.request;
      delete event.breadcrumbs;
      delete event.extra;
      for (const exception of event.exception?.values ?? []) delete exception.value;
      return event;
    },
    attachStacktrace: true,
    sendDefaultPii: false,
  });
}

function SessionApp() {
  const { user } = useAuth();
  return <SessionCache key={user?.id ?? 'guest'} />;
}

function SessionCache() {
  const [client] = React.useState(() => new QueryClient({
    defaultOptions: {
      queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false },
    },
  }));
  React.useEffect(() => () => client.clear(), [client]);
  return <QueryClientProvider client={client}><App /></QueryClientProvider>;
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AuthProvider>
      <Sentry.ErrorBoundary
        fallback={() => (
          <div className="min-h-screen bg-paper flex items-center justify-center p-8">
            <div className="text-center max-w-md">
              <div className="w-16 h-16 mx-auto mb-4 text-danger">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
                </svg>
              </div>
              <h1 className="text-xl font-semibold text-ink mb-2">{i18n.t('Something went wrong')}</h1>
              <p className="text-muted-ink mb-4">{i18n.t('Our team has been notified. Please try refreshing the page.')}</p>
              <button
                onClick={() => window.location.reload()}
                className="px-4 py-2 btn-primary font-medium"
              >
                {i18n.t('Refresh page')}
              </button>
            </div>
          </div>
        )}
      >
        <SessionApp />
      </Sentry.ErrorBoundary>
    </AuthProvider>
  </React.StrictMode>
);