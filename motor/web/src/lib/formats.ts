// File types the editor accepts - the same lists as the server (server/src/services/formats.ts; a server test keeps
// the two in step). The extension decides: browsers report empty or odd types for MTS, MKV, WMV and friends.

export const VIDEO_EXT = [
  '.mp4', '.m4v', '.mov', '.qt', '.mkv', '.webm', '.avi', '.mts', '.m2ts', '.ts', '.m2t', '.mpg', '.mpeg', '.m2v', '.vob',
  '.3gp', '.3g2', '.flv', '.f4v', '.wmv', '.asf', '.ogv', '.mxf', '.dv', '.gif',
];

/** a project from an audio file is a voice-over on a generated background */
export const AUDIO_EXT = ['.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg', '.oga', '.opus', '.wma', '.aif', '.aiff', '.caf'];

export const IMAGE_EXT = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.tif', '.tiff'];

export const SOURCE_EXT = [...VIDEO_EXT, ...AUDIO_EXT];

export const ASSET_EXT = [...new Set([...VIDEO_EXT, ...IMAGE_EXT, ...AUDIO_EXT, '.cube', '.ttf', '.otf', '.srt', '.vtt'])];

const MIME_KIND: [RegExp, 'video' | 'audio'][] = [
  [/^video\//, 'video'],
  [/^audio\//, 'audio'],
];

export function extOf(name: string): string {
  const m = /\.[^./\\]+$/.exec(name);
  return m ? m[0].toLowerCase() : '';
}

/** Can a project start from this file? Extension first; a file without one is judged by its type. */
export function isProjectSource(f: { name: string; type?: string }): boolean {
  const ext = extOf(f.name);
  if (ext) return SOURCE_EXT.includes(ext);
  return MIME_KIND.some(([re]) => re.test(f.type ?? ''));
}

export function isAudioSource(f: { name: string; type?: string }): boolean {
  const ext = extOf(f.name);
  return ext ? AUDIO_EXT.includes(ext) : /^audio\//.test(f.type ?? '');
}

export function isAsset(f: { name: string }): boolean {
  return ASSET_EXT.includes(extOf(f.name));
}

/** `accept` attribute of a file input: types plus every extension (Windows dialogs filter by extension). */
export function acceptAttr(kind: 'project' | 'asset'): string {
  return kind === 'project' ? ['video/*', 'audio/*', ...SOURCE_EXT].join(',') : ['video/*', 'image/*', 'audio/*', ...ASSET_EXT].join(',');
}

/** "MP4, MOV, MKV ..." */
export function formatList(exts: readonly string[]): string {
  return [...new Set(exts.map((e) => e.slice(1).toUpperCase()))].join(', ');
}
