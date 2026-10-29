import { Suspense, lazy, useEffect, useRef } from 'react';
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
import { ErrorBoundary } from '../components/ErrorBoundary';
import { ReconnectingScreen } from '../components/Reconnecting';
import { onReconnect, useConnection } from '../state/connection';
import { DropLayer } from '../components/upload/DropLayer';
import { addMediaFiles } from '../lib/mediaAdd';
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
  const root = useRef<HTMLDivElement>(null);
  // dragging a splitter only moves the CSS grid (no React render per pixel); the size is stored on release
  const preview = (name: string) => (v: number) => root.current?.style.setProperty(name, `${v}px`);

  useEffect(() => {
    void loadProject(id, new URLSearchParams(location.search).get('version'));
    const stop = startJobPolling();
    return () => {
      stop();
      closeProject();
    };
  }, [id]);

  useEffect(() => {
    document.title = `${name ?? 'Project'} - Reel Studio`;
  }, [name]);

  // no "leave page?" dialog: pending saves flush on pagehide and unsaved edits live in IndexedDB (sync.ts)

  useShortcuts(status === 'ready');

  // the server came back: reopen a project that failed to load
  const online = useConnection((s) => s.online);
  useEffect(
    () =>
      onReconnect(() => {
        if (useEditor.getState().status === 'error') void loadProject(id, new URLSearchParams(location.search).get('version'));
      }),
    [id],
  );

  if (status === 'error' && !online) return <ReconnectingScreen what="The project opens" />;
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
      ref={root}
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
      <DropLayer
        title="Drop to add to this project's media"
        hint="Videos, photos, sounds, LUTs. Drop on the player or the timeline to put them in the edit at the playhead, on a field in the inspector to use a file there."
        onFiles={(p, at) => {
          // on the picture or the timeline: straight into the edit (it plays at once, while it uploads)
          const el = document.elementFromPoint(at.x, at.y);
          const place = !!el?.closest('.player, .timeline');
          addMediaFiles(p.files, id, { place, handles: p.handles });
          if (!place) set({ leftTab: 'media' });
        }}
      />
      <ErrorBoundary name="Top bar">
        <TopBar />
      </ErrorBoundary>
      {/* the library spans the full height on the left, next to the player and the timeline */}
      <ErrorBoundary name="Library">
        <LeftPanel withInspector={lay.compact} />
      </ErrorBoundary>
      <Resizer axis="x" value={lay.leftW} min={lay.compact ? 260 : 220} max={lay.leftMax} onPreview={preview('--left-w')} onChange={(v) => set({ leftW: v })} />
      <div className="editor-main">
        <ErrorBoundary name="Player">
          <Player />
        </ErrorBoundary>
        {!lay.compact && (
          <>
            <Resizer axis="x" value={lay.rightW} min={260} max={lay.rightMax} invert onPreview={preview('--right-w')} onChange={(v) => set({ rightW: v })} />
            <ErrorBoundary name="Inspector">
              <Inspector />
            </ErrorBoundary>
          </>
        )}
      </div>
      <Resizer axis="y" value={lay.timelineH} min={160} max={lay.timelineMax} invert onPreview={preview('--tl-h')} onChange={(v) => set({ timelineH: v })} />
      <ErrorBoundary name="Timeline">
        <Timeline />
      </ErrorBoundary>
      {exportOpen && (
        <Suspense fallback={null}>
          <ErrorBoundary name="Export">
            <ExportDialog />
          </ErrorBoundary>
        </Suspense>
      )}
    </div>
  );
}
