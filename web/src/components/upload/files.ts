// Picking and dropping files, keeping a FileSystemFileHandle when the browser offers one (resume after reload).
import type { FileSystemFileHandleLike } from '../../lib/uploads';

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

const VIDEO_ACCEPT = { 'video/*': ['.mp4', '.mov', '.m4v', '.webm', '.mkv', '.avi'] };

/** Open a file dialog. `kind` video = videos only; any = assets (video, images, audio, LUTs). */
export async function pickFiles(kind: 'video' | 'any', multiple = true): Promise<Picked> {
  const w = window as unknown as PickerWindow;
  if (w.showOpenFilePicker) {
    try {
      const handles = await w.showOpenFilePicker({
        multiple,
        types:
          kind === 'video'
            ? [{ description: 'Videos', accept: VIDEO_ACCEPT }]
            : [
                { description: 'Media', accept: { ...VIDEO_ACCEPT, 'image/*': ['.png', '.jpg', '.jpeg', '.webp', '.gif'], 'audio/*': ['.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg'] } },
                { description: 'LUTs', accept: { 'application/octet-stream': ['.cube'] } },
              ],
        excludeAcceptAllOption: kind === 'video',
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
    input.accept = kind === 'video' ? 'video/*' : 'video/*,image/*,audio/*,.cube';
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
