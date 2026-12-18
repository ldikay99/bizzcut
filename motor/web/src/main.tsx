import './lib/compat';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initApi } from './api';
import { App } from './App';
import './styles/base.css';
import './styles/editor.css';
import './styles/chrome.css';

void initApi().then(async () => {
  // handles for debugging in the console (dev), and for the scripted browser checks (?rscheck: scripts/cuts-check.mjs)
  if (import.meta.env.DEV || new URLSearchParams(location.search).has('rscheck')) {
    const [{ useEditor, getDoc }, { useUploads }, { playback }, { layoutEdl }, { useTool }] = await Promise.all([
      import('./state/store'),
      import('./lib/uploads'),
      import('./state/playback'),
      import('./model/edl'),
      import('./state/tools'),
    ]);
    const { usePlayerUi } = await import('./components/player/playerUi');
    const preview = () => import('./preview/PreviewCanvas').then((m) => m.lastDraw);
    (window as unknown as Record<string, unknown>).__reel = { useEditor, useUploads, playback, getDoc, layoutEdl, useTool, preview, usePlayerUi };
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
