import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initApi } from './api';
import { App } from './App';
import './styles/base.css';
import './styles/editor.css';
import './styles/chrome.css';

void initApi().then(async () => {
  if (import.meta.env.DEV) {
    // dev-only handles for debugging in the console
    const [{ useEditor }, { useUploads }, { playback }] = await Promise.all([import('./state/store'), import('./lib/uploads'), import('./state/playback')]);
    (window as unknown as Record<string, unknown>).__reel = { useEditor, useUploads, playback };
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
