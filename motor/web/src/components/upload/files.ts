// Picking and dropping files, keeping a FileSystemFileHandle when the browser offers one (resume after reload).
import type { FileSystemFileHandleLike } from '../../lib/uploads';
import { acceptAttr, AUDIO_EXT, IMAGE_EXT, VIDEO_EXT } from '../../lib/formats';

export interface Picked {
  files: File[];
  handles: (FileSystemFileHandleLike | null)[];
}

interface PickerWindow {
  showOpenFilePicker?: (o: {
    multiple?: boolean;
    types?: { description: string; accept: Record<string, string[]> }[];
    excludeAcceptAllOption?: boolean;
  }) => Promise<FileSystemFileHandleLike[]>;
}

/** every video container ffmpeg reads, and audio files (a voice-over project) - not only what the OS calls video/* */
const VIDEO_ACCEPT = { 'video/*': VIDEO_EXT.filter((e) => e !== '.gif'), 'image/gif': ['.gif'] };
const AUDIO_ACCEPT = { 'audio/*': AUDIO_EXT };

/** Open a file dialog. `kind` video = a project source (any video or audio file); any = assets (video, images, audio, LUTs). */
export async function pickFiles(kind: 'video' | 'any', multiple = true): Promise<Picked> {
  const w = window as unknown as PickerWindow;
  if (w.showOpenFilePicker) {
    try {
      const handles = await w.showOpenFilePicker({
        multiple,
        types:
          kind === 'video'
            ? [
                { description: 'Videos and audio', accept: { ...VIDEO_ACCEPT, ...AUDIO_ACCEPT } },
                { description: 'Videos', accept: VIDEO_ACCEPT },
                { description: 'Audio (voice-over)', accept: AUDIO_ACCEPT },
              ]
            : [
                { description: 'Media', accept: { 'video/*': VIDEO_ACCEPT['video/*'], 'image/*': IMAGE_EXT, ...AUDIO_ACCEPT } },
                { description: 'LUTs', accept: { 'application/octet-stream': ['.cube'] } },
              ],
        // "All files" stays available: anything else gets a clear message instead of being invisible
        excludeAcceptAllOption: false,
      });
      const files = await Promise.all(handles.map((h) => h.getFile()));
      return { files, handles };
    } catch (e) {
      if ((e as Error).name === 'AbortError') return { files: [], handles: [] };
      // fall back to a plain input below
    }
  }
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = multiple;
    input.accept = acceptAttr(kind === 'video' ? 'project' : 'asset');
    input.style.display = 'none';
    input.onchange = () => {
      const files = [...(input.files ?? [])];
      input.remove();
      resolve({ files, handles: files.map(() => null) });
    };
    // cancelled dialogs never fire change; the input is just left for GC
    document.body.appendChild(input);
    input.click();
  });
}

/** Files of a drop event; handles are requested synchronously (they are only available during the event). */
export async function droppedFiles(dt: DataTransfer): Promise<Picked> {
  const items = [...dt.items].filter((i) => i.kind === 'file');
  const handleP = items.map((i) => {
    const fn = (i as DataTransferItem & { getAsFileSystemHandle?: () => Promise<FileSystemFileHandleLike | null> }).getAsFileSystemHandle;
    return fn ? fn.call(i).catch(() => null) : Promise.resolve(null);
  });
  const files = items.map((i) => i.getAsFile()).filter((f): f is File => !!f);
  const handles = await Promise.all(handleP);
  return { files, handles: handles.map((h) => (h && h.kind === 'file' ? h : null)) };
}

export const hasFiles = (dt: DataTransfer | null) => !!dt && [...dt.types].includes('Files');
