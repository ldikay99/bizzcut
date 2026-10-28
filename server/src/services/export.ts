import { spawn } from 'node:child_process';
import { EngineCanceled, killTree } from '../engine/engine.js';

export type Codec = 'h264' | 'hevc' | 'prores' | 'vp9' | 'av1';
export type Reframe = 'fit' | 'fill-blur' | 'face-crop';

export interface ExportOptions {
  width?: number | null;
  height?: number | null;
  /** scale so the short side is this many pixels, keeping the aspect ratio (when width/height are not set) */
  short_side?: number | null;
  fps?: number | null;
  codec?: Codec;
  /** CRF number, or a bitrate like "12M" */
  quality?: number | string;
  reframe?: Reframe;
  audio_codec?: 'aac' | 'pcm' | 'mp3' | 'opus' | 'none';
  audio_bitrate?: string;
  /** LUFS target; null keeps the master */
  loudness?: number | null;
  /** audio only */
  audio_only?: boolean;
  container?: 'mp4' | 'mov' | 'webm' | 'wav' | 'mp3';
}

export interface ExportPreset {
  name: string;
  label: string;
  desc: string;
  options: ExportOptions;
}

export const EXPORT_PRESETS: ExportPreset[] = [
  {
    name: 'reels-1080',
    label: 'Reels / TikTok / Shorts 1080p',
    desc: '9:16 1080x1920, H.264 high, AAC 256k, -10 LUFS',
    options: { width: 1080, height: 1920, fps: 30, codec: 'h264', quality: 18, reframe: 'fill-blur', audio_codec: 'aac', audio_bitrate: '256k', loudness: -10, container: 'mp4' },
  },
  {
    name: 'reels-4k',
    label: 'Reels 4K',
    desc: '9:16 2160x3840, H.264 high, AAC 256k, -10 LUFS',
    options: { width: 2160, height: 3840, fps: 30, codec: 'h264', quality: 18, reframe: 'fill-blur', audio_codec: 'aac', audio_bitrate: '256k', loudness: -10, container: 'mp4' },
  },
  {
    name: 'youtube-1080',
    label: 'YouTube 1080p',
    desc: '16:9 1920x1080; vertical sources get a blurred fill (or a face-tracked crop)',
    options: { width: 1920, height: 1080, fps: 30, codec: 'h264', quality: 18, reframe: 'fill-blur', audio_codec: 'aac', audio_bitrate: '256k', loudness: -14, container: 'mp4' },
  },
  {
    name: 'youtube-4k',
    label: 'YouTube 4K',
    desc: '16:9 3840x2160, H.264, AAC 256k',
    options: { width: 3840, height: 2160, fps: 30, codec: 'h264', quality: 18, reframe: 'fill-blur', audio_codec: 'aac', audio_bitrate: '256k', loudness: -14, container: 'mp4' },
  },
  {
    name: 'square-1080',
    label: 'Square 1080',
    desc: '1:1 1080x1080, H.264, AAC 256k',
    options: { width: 1080, height: 1080, fps: 30, codec: 'h264', quality: 18, reframe: 'fill-blur', audio_codec: 'aac', audio_bitrate: '256k', loudness: -10, container: 'mp4' },
  },
  {
    name: 'master-prores',
    label: 'Master ProRes 422 HQ',
    desc: 'ProRes 422 HQ, PCM 48 kHz, native size - for further editing',
    options: { codec: 'prores', audio_codec: 'pcm', loudness: null, container: 'mov' },
  },
  {
    name: 'web-small',
    label: 'Web small 720p',
    desc: '720p short side, H.264, small file for sharing and review',
    options: { short_side: 720, fps: 30, codec: 'h264', quality: 28, audio_codec: 'aac', audio_bitrate: '128k', loudness: null, container: 'mp4' },
  },
  { name: 'audio-wav', label: 'Audio WAV', desc: 'mastered mix, 48 kHz 16-bit WAV', options: { audio_only: true, audio_codec: 'pcm', container: 'wav', loudness: null } },
  { name: 'audio-mp3', label: 'Audio MP3', desc: 'mastered mix, MP3 320k', options: { audio_only: true, audio_codec: 'mp3', audio_bitrate: '320k', container: 'mp3', loudness: null } },
];

export function presetByName(name: string): ExportPreset | undefined {
  return EXPORT_PRESETS.find((p) => p.name === name);
}

export function resolveExport(req: { preset?: string; options?: ExportOptions }): { name: string; options: ExportOptions } {
  const base = req.preset ? presetByName(req.preset) : undefined;
  if (req.preset && !base) throw new Error(`unknown preset "${req.preset}" (one of ${EXPORT_PRESETS.map((p) => p.name).join(', ')})`);
  const options: ExportOptions = { ...(base?.options ?? { codec: 'h264', quality: 18, audio_codec: 'aac', audio_bitrate: '256k', container: 'mp4' }), ...(req.options ?? {}) };
  if (!options.container) options.container = options.codec === 'prores' ? 'mov' : options.codec === 'vp9' ? 'webm' : 'mp4';
  return { name: base?.name ?? 'custom', options };
}

/** Engine flags for `python -m studio export ... --preset X` (options override the preset). */
export function engineExportArgs(preset: string | undefined, opts: ExportOptions | undefined): string[] {
  const a: string[] = [];
  if (preset) a.push('--preset', preset);
  const o = opts ?? {};
  const flag = (k: string, v: unknown) => {
    if (v !== undefined && v !== null && v !== '') a.push(`--${k}`, String(v));
  };
  flag('width', o.width);
  flag('height', o.height);
  flag('fps', o.fps);
  flag('codec', o.codec);
  if (typeof o.quality === 'number') flag('quality', o.quality);
  flag('reframe', o.reframe);
  if (o.audio_codec && o.audio_codec !== 'none') flag('audio', o.audio_codec);
  flag('audio-bitrate', o.audio_bitrate);
  flag('loudness', o.loudness);
  return a;
}

/** An entry of `python -m studio export --presets --json` in the server's preset shape. */
export function fromEnginePreset(p: Record<string, unknown>): ExportPreset {
  const { name, label, desc, audio, ext, ...rest } = p as Record<string, unknown> & { name: string; label?: string; desc?: string; audio?: string; ext?: string };
  const options: ExportOptions = { ...(rest as ExportOptions) };
  if (audio) options.audio_codec = audio as ExportOptions['audio_codec'];
  if (typeof ext === 'string') options.container = ext.replace(/^\./, '') as ExportOptions['container'];
  const known = EXPORT_PRESETS.find((x) => x.name === name);
  return { name, label: label ?? name, desc: desc ?? known?.desc ?? label ?? name, options };
}

/** File extension of an export (preset container, else from the codec / audio-only choice). */
export function extFor(preset: ExportPreset | undefined, o: ExportOptions | undefined): string {
  const m = { ...(preset?.options ?? {}), ...(o ?? {}) };
  if (o?.codec === 'prores') return 'mov';
  if (o?.codec === 'vp9') return 'webm';
  if (m.container) return m.container;
  if (m.audio_only) return m.audio_codec === 'mp3' ? 'mp3' : 'wav';
  if (m.codec === 'prores') return 'mov';
  if (m.codec === 'vp9') return 'webm';
  return 'mp4';
}

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/** ffmpeg filter for the requested frame (fallback exporter, used until the engine has `export`). */
export function videoFilter(o: ExportOptions, src: { w: number; h: number }): string | null {
  let W = o.width ?? null;
  let H = o.height ?? null;
  if ((!W || !H) && o.short_side) {
    const s = o.short_side;
    if (src.w <= src.h) {
      W = s;
      H = even((src.h / src.w) * s);
    } else {
      H = s;
      W = even((src.w / src.h) * s);
    }
  }
  if (!W || !H) return null;
  const sameAspect = Math.abs(W / H - src.w / src.h) < 0.01;
  if (sameAspect) return `scale=${W}:${H}:flags=lanczos,setsar=1`;
  const reframe = o.reframe ?? 'fill-blur';
  if (reframe === 'fit') return `scale=${W}:${H}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,setsar=1`;
  if (reframe === 'face-crop') return `scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H},setsar=1`;
  return (
    `split=2[bg][fg];[bg]scale=${even(W / 4)}:${even(H / 4)}:force_original_aspect_ratio=increase,crop=${even(W / 4)}:${even(H / 4)},` +
    `boxblur=12:2,scale=${W}:${H},eq=brightness=-0.06[b];[fg]scale=${W}:${H}:force_original_aspect_ratio=decrease:flags=lanczos[f];` +
    `[b][f]overlay=(W-w)/2:(H-h)/2,setsar=1`
  );
}

export function ffmpegExportArgs(input: string, out: string, o: ExportOptions, src: { w: number; h: number }, masterLufs: number | null): string[] {
  const a = ['-v', 'error', '-y', '-progress', 'pipe:1', '-nostats', '-i', input];
  if (o.audio_only) {
    a.push('-vn');
  } else {
    const vf = videoFilter(o, src);
    if (vf) a.push('-filter_complex', `[0:v]${vf}[vout]`, '-map', '[vout]');
    else a.push('-map', '0:v:0');
    a.push('-map', '0:a:0?');
    if (o.fps) a.push('-r', String(o.fps));
    const q = o.quality;
    const rate = typeof q === 'string' && /^\d+(\.\d+)?[kKmM]$/.test(q) ? q : null;
    const crf = rate ? null : String(q ?? 18);
    switch (o.codec ?? 'h264') {
      case 'prores':
        a.push('-c:v', 'prores_ks', '-profile:v', '3', '-pix_fmt', 'yuv422p10le', '-vendor', 'apl0');
        break;
      case 'hevc':
        a.push('-c:v', 'libx265', '-preset', 'medium', '-tag:v', 'hvc1', '-pix_fmt', 'yuv420p');
        if (crf) a.push('-crf', crf);
        break;
      case 'vp9':
        a.push('-c:v', 'libvpx-vp9', '-row-mt', '1', '-pix_fmt', 'yuv420p');
        if (crf) a.push('-crf', crf, '-b:v', '0');
        break;
      case 'av1':
        a.push('-c:v', 'libsvtav1', '-pix_fmt', 'yuv420p');
        if (crf) a.push('-crf', crf);
        break;
      default:
        a.push('-c:v', 'libx264', '-preset', 'medium', '-profile:v', 'high', '-pix_fmt', 'yuv420p');
        if (crf) a.push('-crf', crf);
    }
    if (rate) a.push('-b:v', rate, '-maxrate', rate, '-bufsize', rate);
  }
  const ac = o.audio_codec ?? 'aac';
  if (ac === 'none') a.push('-an');
  else {
    if (o.loudness !== null && o.loudness !== undefined && masterLufs !== null && Math.abs(o.loudness - masterLufs) > 0.5) {
      a.push('-af', `loudnorm=I=${o.loudness}:TP=-1.0:LRA=11`);
    }
    if (ac === 'pcm') a.push('-c:a', o.container === 'wav' ? 'pcm_s16le' : 'pcm_s24le', '-ar', '48000');
    else if (ac === 'mp3') a.push('-c:a', 'libmp3lame', '-b:a', o.audio_bitrate ?? '320k', '-ar', '48000');
    else if (ac === 'opus') a.push('-c:a', 'libopus', '-b:a', o.audio_bitrate ?? '192k');
    else a.push('-c:a', 'aac', '-b:a', o.audio_bitrate ?? '256k', '-ar', '48000');
  }
  if (o.container === 'mp4' || o.container === 'mov') a.push('-movflags', '+faststart');
  a.push(out);
  return a;
}

/** Run ffmpeg with `-progress pipe:1`, reporting the fraction of `duration` done. */
export function runFfmpeg(args: string[], opts: { duration: number; signal?: AbortSignal; onProgress?: (fraction: number) => void }): Promise<void> {
  return new Promise((resolve, reject) => {
    if (opts.signal?.aborted) return reject(new EngineCanceled());
    const child = spawn('ffmpeg', args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
    let err = '';
    let buf = '';
    let canceled = false;
    child.stdout.on('data', (d: Buffer) => {
      buf += d.toString();
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() ?? '';
      for (const l of lines) {
        const m = /^out_time_(?:us|ms)=(\d+)/.exec(l);
        if (m && opts.duration > 0) opts.onProgress?.(Math.min(1, Number(m[1]) / 1e6 / opts.duration));
      }
    });
    child.stderr.on('data', (d: Buffer) => {
      if (err.length < 20000) err += d.toString();
    });
    const onAbort = () => {
      canceled = true;
      killTree(child);
    };
    opts.signal?.addEventListener('abort', onAbort, { once: true });
    child.on('error', (e) => reject(new Error(`ffmpeg could not start: ${e.message}`)));
    child.on('close', (code) => {
      opts.signal?.removeEventListener('abort', onAbort);
      if (canceled) return reject(new EngineCanceled());
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg failed (${code}): ${err.trim().split('\n').slice(-4).join(' | ')}`));
    });
  });
}

/** Width/height of a video via ffprobe. */
export function probeSize(file: string): Promise<{ w: number; h: number; duration: number }> {
  return new Promise((resolve, reject) => {
    const child = spawn('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', file], {
      windowsHide: true,
    });
    let out = '';
    child.stdout.on('data', (d: Buffer) => (out += d.toString()));
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) return reject(new Error(`ffprobe failed on ${file}`));
      try {
        const j = JSON.parse(out);
        resolve({ w: j.streams?.[0]?.width ?? 1080, h: j.streams?.[0]?.height ?? 1920, duration: Number(j.format?.duration ?? 0) });
      } catch (e) {
        reject(e as Error);
      }
    });
  });
}
