import { Suspense, lazy, useEffect } from 'react';
import { TopBar } from '../components/TopBar';
import { LeftPanel } from '../components/left/LeftPanel';
import { Player } from '../components/player/Player';
import { Inspector } from '../components/inspector/Inspector';
import { Timeline } from '../components/timeline/Timeline';
import { Resizer } from '../components/Resizer';
import { useShortcuts } from '../hooks/useShortcuts';
import { closeProject, loadProject, startJobPolling } from '../state/sync';
import { useEditor } from '../state/store';
import { useUi } from '../state/ui';
import { linkProps, pickerHref, projectHref } from '../lib/router';
import { Boot } from '../brand/Boot';
import { computeLayout, useViewportSize } from '../state/layout';

const ExportDialog = lazy(() => import('../components/ExportDialog'));

export default function Editor({ id }: { id: string }) {
  const status = useEditor((s) => s.status);
  const error = useEditor((s) => s.error);
  const exportOpen = useEditor((s) => s.exportOpen);
  const name = useEditor((s) => s.project?.name);
  const { leftW, rightW, timelineH, set } = useUi();
  const vp = useViewportSize();
  const lay = computeLayout({ ...vp, leftW, rightW, timelineH });

  useEffect(() => {
    void loadProject(id);
    const stop = startJobPolling();
    return () => {
      stop();
      closeProject();
    };
  }, [id]);

  useEffect(() => {
    document.title = `${name ?? 'Project'} - Reel Studio`;
  }, [name]);

  // never lose edits on close
  useEffect(() => {
    const on = (e: BeforeUnloadEvent) => {
      const st = useEditor.getState().save.state;
      if (st === 'dirty' || st === 'saving' || st === 'error') {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', on);
    return () => window.removeEventListener('beforeunload', on);
  }, []);

  useShortcuts(status === 'ready');

  if (status === 'error')
    return (
      <div className="boot">
        <div className="card">
          <h2>Could not open the project</h2>
          <p className="error">{error}</p>
          <div className="row">
            <button className="btn" onClick={() => void loadProject(id)}>
              Retry
            </button>
            <a className="btn btn-ghost" {...linkProps(pickerHref())}>
              All projects
            </a>
          </div>
        </div>
      </div>
    );
  if (status !== 'ready') return <Boot text="Opening project…" />;

  return (
    <div
      className={`editor ${lay.compact ? 'compact' : ''}`}
      style={
        {
          '--left-w': `${lay.leftW}px`,
          '--right-w': `${lay.rightW}px`,
          '--tl-h': `${lay.timelineH}px`,
        } as React.CSSProperties
      }
      data-project={projectHref(id)}
    >
      <TopBar />
      <div className="editor-main">
        <LeftPanel withInspector={lay.compact} />
        <Resizer axis="x" value={lay.leftW} min={lay.compact ? 260 : 220} max={lay.leftMax} onChange={(v) => set({ leftW: v })} />
        <Player />
        {!lay.compact && (
          <>
            <Resizer axis="x" value={lay.rightW} min={260} max={lay.rightMax} invert onChange={(v) => set({ rightW: v })} />
            <Inspector />
          </>
        )}
      </div>
      <Resizer axis="y" value={lay.timelineH} min={160} max={lay.timelineMax} invert onChange={(v) => set({ timelineH: v })} />
      <Timeline />
      {exportOpen && (
        <Suspense fallback={null}>
          <ExportDialog />
        </Suspense>
      )}
    </div>
  );
}
