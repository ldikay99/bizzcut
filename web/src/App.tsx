import { Suspense, lazy, useEffect, useState } from 'react';
import { Toasts } from './components/Toasts';
import { Boot } from './brand/Boot';

const ProjectPicker = lazy(() => import('./pages/ProjectPicker'));
const Editor = lazy(() => import('./pages/Editor'));

type Route = { page: 'picker' } | { page: 'editor'; id: string };

function parse(hash: string): Route {
  const m = /^#\/project\/([^/?]+)/.exec(hash);
  return m ? { page: 'editor', id: decodeURIComponent(m[1]) } : { page: 'picker' };
}

export function App() {
  const [route, setRoute] = useState<Route>(() => {
    // the server's "editor URL" may use ?project=<id>
    const q = new URLSearchParams(location.search).get('project');
    if (q && !location.hash) history.replaceState(null, '', `${location.pathname}#/project/${encodeURIComponent(q)}`);
    return parse(location.hash);
  });
  useEffect(() => {
    const on = () => setRoute(parse(location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return (
    <>
      <Suspense fallback={<Boot text="Loading…" />}>
        {route.page === 'editor' ? <Editor key={route.id} id={route.id} /> : <ProjectPicker />}
      </Suspense>
      <Toasts />
    </>
  );
}
