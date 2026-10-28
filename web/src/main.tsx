import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initApi } from './api';
import { App } from './App';
import './styles/base.css';
import './styles/editor.css';

void initApi().then(async () => {
  if (import.meta.env.DEV) {
    // dev-only handles for debugging in the console
    const [{ useEditor }, { useUploads }] = await Promise.all([import('./state/store'), import('./lib/uploads')]);
    (window as unknown as Record<string, unknown>).__reel = { useEditor, useUploads };
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
