import path from 'node:path';

/**
 * Media formats the editor accepts. One list for the server (uploads, project discovery, media types) - the editor's
 * file picker and drop filter mirror it (web/src/lib/formats.ts) and a test keeps the two in step.
 */

/** Video containers ffmpeg reads (MP4, MOV incl. HEVC / ProRes / HDR, MKV, WebM, AVI, AVCHD, 3GP, FLV, WMV, MPEG-TS, GIF ...). */
export const VIDEO_EXT = [
  '.mp4', '.m4v', '.mov', '.qt', '.mkv', '.webm', '.avi', '.mts', '.m2ts', '.ts', '.m2t', '.mpg', '.mpeg', '.m2v', '.vob',
  '.3gp', '.3g2', '.flv', '.f4v', '.wmv', '.asf', '.ogv', '.mxf', '.dv', '.gif',
];

/** Audio files: a project from one of these is a voice-over on a generated background. */
export const AUDIO_EXT = ['.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg', '.oga', '.opus', '.wma', '.aif', '.aiff', '.caf'];

/** A project can start from any of these. */
export const SOURCE_EXT = [...VIDEO_EXT, ...AUDIO_EXT];

export const IMAGE_EXT = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.tif', '.tiff'];

/** Files a project can hold as assets (B-roll, pictures, music, LUTs, fonts, subtitles). */
export const ASSET_EXT = new Set([...VIDEO_EXT, ...IMAGE_EXT, ...AUDIO_EXT, '.cube', '.ttf', '.otf', '.woff', '.woff2', '.srt', '.vtt']);

/** Containers a browser plays directly when the codec is H.264 / VP8 / VP9 / AV1 (the engine's probe decides). */
const BROWSER_EXT = new Set(['.mp4', '.m4v', '.webm', '.mov']);

/** Extension for a file whose name has none (or an unknown one), from the type the browser reported. */
const MIME_EXT: Record<string, string> = {
  'video/mp4': '.mp4', 'video/quicktime': '.mov', 'video/x-matroska': '.mkv', 'video/webm': '.webm', 'video/x-msvideo': '.avi',
  'video/avi': '.avi', 'video/mp2t': '.ts', 'video/vnd.dlna.mpeg-tts': '.mts', 'video/3gpp': '.3gp', 'video/3gpp2': '.3g2',
  'video/x-flv': '.flv', 'video/x-ms-wmv': '.wmv', 'video/x-ms-asf': '.asf', 'video/mpeg': '.mpg', 'video/ogg': '.ogv',
  'image/gif': '.gif', 'audio/mpeg': '.mp3', 'audio/mp3': '.mp3', 'audio/wav': '.wav', 'audio/x-wav': '.wav', 'audio/wave': '.wav',
  'audio/mp4': '.m4a', 'audio/x-m4a': '.m4a', 'audio/aac': '.aac', 'audio/x-aac': '.aac', 'audio/flac': '.flac', 'audio/x-flac': '.flac',
  'audio/ogg': '.ogg', 'audio/opus': '.opus', 'audio/x-ms-wma': '.wma', 'audio/aiff': '.aiff', 'audio/x-aiff': '.aiff',
};

export function extOf(name: string): string {
  return path.extname(name).toLowerCase();
}

export const isVideoName = (name: string) => VIDEO_EXT.includes(extOf(name));
export const isAudioName = (name: string) => AUDIO_EXT.includes(extOf(name));
export const isSourceName = (name: string) => SOURCE_EXT.includes(extOf(name));

/** Make an uploaded name usable as a project source: a known extension is kept; else one from the MIME type. */
export function sourceName(name: string, mime: string): string | null {
  if (isSourceName(name)) return name;
  const ext = MIME_EXT[(mime || '').toLowerCase().split(';')[0]!.trim()];
  return ext && SOURCE_EXT.includes(ext) ? `${name}${ext}` : null;
}

/** Without the engine's probe (older analyses): may a browser play this file as is? (by container only) */
export function playableByName(file: string): boolean {
  return BROWSER_EXT.has(extOf(file));
}

/** Human list for messages: "MP4, MOV, MKV ..." */
export function formatList(exts: readonly string[]): string {
  return [...new Set(exts.map((e) => e.slice(1).toUpperCase()))].join(', ');
}
