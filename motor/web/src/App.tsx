import { Suspense, lazy, useEffect, useState } from 'react';
import { Toasts } from './components/Toasts';
import { Boot } from './brand/Boot';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ConnectionBanner } from './components/Reconnecting';
import { UpdateBanner } from './components/UpdateBanner';
import { SignInGate } from './components/SignIn';
import type { Route } from './lib/router';
import { canonicalizeUrl, currentRoute, onNavigate } from './lib/router';

const ProjectPicker = lazy(() => import('./pages/ProjectPicker'));
const Editor = lazy(() => import('./pages/Editor'));

export function App() {
  const [route, setRoute] = useState<Route>(() => {
    canonicalizeUrl();
    return currentRoute();
  });
  useEffect(() => onNavigate(() => setRoute(currentRoute())), []);
  return (
    <>
      <ErrorBoundary name="Reel Studio" page key={route.page === 'editor' ? route.id : 'picker'}>
        <Suspense fallback={<Boot text="Loading…" />}>
          {route.page === 'editor' ? <Editor key={route.id} id={route.id} /> : <ProjectPicker />}
        </Suspense>
      </ErrorBoundary>
      <ConnectionBanner />
      <UpdateBanner />
      <SignInGate />
      <Toasts />
    </>
  );
}
