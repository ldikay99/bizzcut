"""Export the edit to any delivery format.

    python -m studio export <cut.mp4> <plan.json> <out> --preset reels-1080 [--json]
    python -m studio export <cut.mp4> <plan.json> <out> --width 1920 --height 1080 --codec hevc --quality 20 --reframe fill-blur
    python -m studio export --presets [--json]

Steps: the edit is rendered at the needed size in 4 s segments whose frames go straight into the preset's reframing
(fit / fill-blur / face-crop), frame rate and video codec - one lossy encode, no intermediate video - on all render
workers; segments are cached (export_cache/: a second export of the same edit only joins files, an edit re-renders
only the segments it touched). The mix runs in a thread next to the frames; one stream-copy join of the segments and
the sound (the mastered AAC is copied when the preset asks for AAC at its rate, else encoded once). VP9 / AV1 render
the cached chunks and encode them once. Hardware encoders are used for H.264/HEVC when the machine profile says they
work.
"""
import argparse, hashlib, json, os, shutil, tempfile, time
from pathlib import Path

import numpy as np

from .common import emit, json_cli, log, probe, run, run_cli

PRESETS = {
    'reels-1080':    {'label': 'Reels / TikTok 1080x1920', 'width': 1080, 'height': 1920, 'codec': 'h264', 'quality': 18, 'fps': 30, 'audio': 'aac', 'audio_bitrate': '256k', 'loudness': 'loud'},
    'reels-4k':      {'label': 'Reels 4K 2160x3840', 'width': 2160, 'height': 3840, 'codec': 'h264', 'quality': 18, 'fps': 30, 'audio': 'aac', 'audio_bitrate': '256k', 'loudness': 'loud'},
    'youtube-1080':  {'label': 'YouTube 1920x1080', 'width': 1920, 'height': 1080, 'codec': 'h264', 'quality': 18, 'fps': 30, 'audio': 'aac', 'audio_bitrate': '320k', 'loudness': 'reference', 'reframe': 'fill-blur'},
    'youtube-4k':    {'label': 'YouTube 4K 3840x2160', 'width': 3840, 'height': 2160, 'codec': 'hevc', 'quality': 20, 'fps': 30, 'audio': 'aac', 'audio_bitrate': '320k', 'loudness': 'reference', 'reframe': 'fill-blur'},
    'square-1080':   {'label': 'Square 1080x1080', 'width': 1080, 'height': 1080, 'codec': 'h264', 'quality': 18, 'fps': 30, 'audio': 'aac', 'audio_bitrate': '256k', 'loudness': 'loud', 'reframe': 'face-crop'},
    'portrait-4x5':  {'label': 'Feed 4:5 1080x1350', 'width': 1080, 'height': 1350, 'codec': 'h264', 'quality': 18, 'fps': 30, 'audio': 'aac', 'audio_bitrate': '256k', 'loudness': 'loud', 'reframe': 'face-crop'},
    'master-prores': {'label': 'Master ProRes 422 HQ', 'width': None, 'height': None, 'codec': 'prores', 'fps': None, 'audio': 'pcm', 'loudness': None, 'ext': '.mov'},
    'web-small':     {'label': 'Web 720p small file', 'width': 720, 'height': 1280, 'codec': 'h264', 'quality': 26, 'fps': 30, 'audio': 'aac', 'audio_bitrate': '128k', 'loudness': 'loud'},
    'audio-wav':     {'label': 'Audio WAV 48 kHz', 'audio_only': True, 'audio': 'pcm', 'ext': '.wav'},
    'audio-mp3':     {'label': 'Audio MP3 320k', 'audio_only': True, 'audio': 'mp3', 'audio_bitrate': '320k', 'ext': '.mp3'},
}


def _vcodec(codec, quality, prof):
    """ffmpeg video codec args; hardware H.264/HEVC when the profile's encoder family works on this machine."""
    q = str(quality if quality is not None else 18); hw = prof.get('encoder', 'libx264')
    if codec == 'h264':
        if hw == 'h264_nvenc': return ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', q, '-b:v', '0', '-profile:v', 'high']
        if hw == 'h264_videotoolbox': return ['-c:v', 'h264_videotoolbox', '-q:v', str(max(1, 100 - int(float(q)) * 2))]
        return ['-c:v', 'libx264', '-preset', 'slow', '-crf', q, '-profile:v', 'high', '-pix_fmt', 'yuv420p']
    if codec == 'hevc':
        if hw == 'h264_nvenc': return ['-c:v', 'hevc_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', q, '-b:v', '0', '-tag:v', 'hvc1']
        return ['-c:v', 'libx265', '-preset', 'medium', '-crf', q, '-pix_fmt', 'yuv420p', '-tag:v', 'hvc1']
    if codec == 'prores': return ['-c:v', 'prores_ks', '-profile:v', '3', '-pix_fmt', 'yuv422p10le', '-vendor', 'apl0']
    if codec == 'vp9': return ['-c:v', 'libvpx-vp9', '-crf', q, '-b:v', '0', '-row-mt', '1', '-pix_fmt', 'yuv420p']
    if codec == 'av1': return ['-c:v', 'libsvtav1', '-crf', q, '-preset', '6', '-pix_fmt', 'yuv420p']
    raise ValueError(f'unknown codec {codec}')


def _acodec(audio, bitrate):
    if audio == 'pcm': return ['-c:a', 'pcm_s24le', '-ar', '48000']
    if audio == 'mp3': return ['-c:a', 'libmp3lame', '-b:a', bitrate or '320k', '-ar', '48000']
    if audio == 'opus': return ['-c:a', 'libopus', '-b:a', bitrate or '192k']
    return ['-c:a', 'aac', '-b:a', bitrate or '256k', '-ar', '48000']


def _reframe(src_w, src_h, W, H, mode, face_x=0.5):
    """filter_complex for [0:v] -> [v] at WxH."""
    if (src_w * H == src_h * W) or not mode:
        return f'[0:v]scale={W}:{H}:flags=lanczos,setsar=1[v]'
    if mode == 'fit':
        return f'[0:v]scale={W}:{H}:force_original_aspect_ratio=decrease:flags=lanczos,pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:black,setsar=1[v]'
    if mode == 'face-crop':
        # crop the largest WxH-shaped window, centred on the person's (median) face position
        if src_w / src_h > W / H: cw, ch = int(src_h * W / H) // 2 * 2, src_h
        else: cw, ch = src_w, int(src_w * H / W) // 2 * 2
        x = int(np.clip(face_x * src_w - cw / 2, 0, src_w - cw)); y = (src_h - ch) // 3
        return f'[0:v]crop={cw}:{ch}:{x}:{y},scale={W}:{H}:flags=lanczos,setsar=1[v]'
    # fill-blur: the picture fitted in the middle over a blurred, darkened fill of itself
    return (f'[0:v]split=2[a][b];[a]scale={W}:{H}:force_original_aspect_ratio=increase:flags=bilinear,crop={W}:{H},'
            f'boxblur=40:3,eq=brightness=-0.08:saturation=1.1[bg];[b]scale={W}:{H}:force_original_aspect_ratio=decrease:flags=lanczos[fg];'
            f'[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1[v]')


def render_short_side(sw, sh, W, H, reframe):
    """Smallest render size (short side, even) that needs no upscaling for the target WxH and reframe mode:
    fit / fill-blur fit the whole picture inside the target; face-crop covers it."""
    if not (W and H): return 1080
    portrait = sw <= sh; r = sw / sh
    if abs(sw * H - sh * W) <= max(sw, sh) * 0.01: need_w = W                      # same shape: plain scale
    elif reframe == 'face-crop': need_w = max(W, H * r)
    else: need_w = min(W, H * r)
    short = need_w if portrait else need_w / r
    return int(round(short / 2)) * 2


SEGMENT = 2                    # render chunks per export segment: 2 x 60 frames = 4 s between keyframes (measured with x264
                               # slow crf 18: one 8 s encode 48.7 dB, 4 s segments 48.5 dB, 2 s segments 48.0 dB, same size)
JOINABLE = ('h264', 'hevc', 'prores')   # codecs whose segments join with a stream copy (mp4 / mov)
EXPORT_KEEP = 3                # exports an export_cache folder keeps (render.keep_recent)
MASTER_AAC = '256k'            # the mix is mastered and true-peak checked as AAC at this rate (studio.master)


def export(cut, plan_path, out, preset=None, **opts):
    t0 = time.perf_counter(); cfg = dict(PRESETS.get(preset, {})) if preset else {}
    cfg.update({k: v for k, v in opts.items() if v is not None})
    from .hw import profile
    from .render import render
    prof = profile(log=log); info = probe(cut)
    plan = json.loads(Path(plan_path).read_text(encoding='utf-8'))
    if cfg.get('loudness'): plan['loudness'] = cfg['loudness']
    tmp = Path(tempfile.mkdtemp(prefix='rs_export_')); tplan = tmp / 'plan.json'; tplan.write_text(json.dumps(plan), encoding='utf-8')
    stages, extra = {}, {}
    try:
        Path(out).parent.mkdir(parents=True, exist_ok=True)
        if cfg.get('audio_only'):
            emit('stage', stage='audio', msg='mixing and mastering')
            mid = tmp / 'mix.m4a'; render(cut, str(tplan), str(mid), log=log, audio_only=True, emit_result=False)
            emit('stage', stage='encode', msg=cfg.get('audio', 'aac'))
            run(['ffmpeg', '-v', 'error', '-y', '-i', str(mid), '-vn', *_acodec(cfg.get('audio'), cfg.get('audio_bitrate')), str(out)])
        else:
            stages, extra = _export_video(cut, str(tplan), out, cfg, prof, info, tmp)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    secs = time.perf_counter() - t0; size = os.path.getsize(out) if os.path.exists(out) else 0
    if stages: stages['total'] = round(secs, 2)
    log(f'exported {out} ({size / 1e6:.1f} MB) in {secs:.1f}s' + ('  stages: ' + ', '.join(f'{k} {v:.1f}s' for k, v in stages.items()) if stages else ''))
    from .sound.hear_critique import export_check                # the sound check of the file (never fails the export)
    sound = export_check(out, cut, plan_path, cfg.get('loudness'), log=log)
    emit('result', ok=True, out=str(out), seconds=round(secs, 2), bytes=size, **extra, **({'stages': stages} if stages else {}),
         **({'sound': sound} if sound else {}))
    return out


def _export_video(cut, plan_path, out, cfg, prof, info, tmp):
    """Render -> one file. For H.264 / HEVC / ProRes in mp4 / mov the frames of each segment (SEGMENT chunks of the
    fixed render grid) go from the effects straight into the preset's reframe + encoder: one lossy encode instead of
    a render chunk encode plus a re-encode of the whole video. Segments are cached by the keys of their chunks + the
    export settings (export_cache/): exporting again re-renders only the segments an edit touched. Other codecs
    (VP9 / AV1, webm) render the cached chunks and encode them once. The mix runs in a thread next to the frames;
    segments and the mix are joined with a stream copy."""
    from .common import CPUS, workdir
    from .render import Run, code_version, keep_recent, summarize_warnings
    W, H = cfg.get('width'), cfg.get('height'); mode = cfg.get('reframe', 'fill-blur')
    short = render_short_side(info['w'], info['h'], W, H, mode)
    emit('stage', stage='render', msg=f'rendering at short side {short}')
    r = Run(cut, plan_path, width=short, workers=cfg.get('workers'), log=log)
    try:
        W = W or r.W; H = H or r.H; codec = cfg.get('codec', 'h264'); fps = cfg.get('fps')
        face_x = 0.5
        if mode == 'face-crop':
            f = r.trk['face'][:, 0][r.trk['has_face']] if r.trk['has_face'].any() else []
            face_x = float(np.median(f)) if len(f) else 0.5
        vf = _reframe(r.W, r.H, W, H, mode, face_x)
        venc = [*(['-r', str(fps)] if fps else []), *_vcodec(codec, cfg.get('quality'), prof)]
        ext = Path(out).suffix.lower() or '.mp4'; mp4 = ext in ('.mp4', '.mov', '.m4v')
        snd = r.sound()                                          # the mix needs no frame: it runs next to the frames
        if codec in JOINABLE and mp4:
            if venc[venc.index('-c:v') + 1] in ('libx264', 'libx265'):   # several encoders at once share the cores
                venc += ['-threads', str(max(2, CPUS // max(1, r.workers)))]
            # the colour conversion of a render chunk (rgb -> yuv420p, tv range), without its lossy encode
            spec = {'vf': vf.replace('[0:v]', '[0:v]format=yuv420p,', 1), 'args': [*venc, '-color_range', 'tv', '-video_track_timescale', '30000']}
            nj = len(r.jobs); groups = [list(range(g, min(nj, g + SEGMENT))) for g in range(0, nj, SEGMENT)]
            ver = code_version(('export.py',))
            skeys = [hashlib.sha1(json.dumps([ver, [r.keys[j] for j in g], spec, ext]).encode()).hexdigest()[:20] for g in groups]
            seg_dir = workdir(cut) / 'export_cache' / f'{W}x{H}_{codec}'; seg_dir.mkdir(parents=True, exist_ok=True)
            files = [seg_dir / f'{k}{ext}' for k in skeys]
            todo = [g for g, f in enumerate(files) if not f.exists()]
            log(f'export: {len(groups)} segments, {len(groups) - len(todo)} cached, {len(todo)} to render ({codec} {W}x{H}, {mode})')
            r.segments([groups[g] for g in todo], [files[g] for g in todo], spec)
            r.cached += sum(len(groups[g]) for g in range(len(groups)) if g not in todo)
            keep_recent(seg_dir, [f.name for f in files], EXPORT_KEEP, f'*{ext}')
            extra = {'segments': len(groups), 'cached_segments': len(groups) - len(todo)}
        else:
            r.chunks()
            emit('stage', stage='encode', msg=f'{codec} {W}x{H}')
            t = time.perf_counter(); lst = tmp / 'chunks.txt'; lst.write_text(''.join(f"file '{f.as_posix()}'\n" for f in r.files))
            files = [tmp / f'video{ext}']
            run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', str(lst), '-filter_complex', vf, '-map', '[v]', '-an', *venc, str(files[0])])
            r._lap('encode', t); extra = {}
        if not snd.done(): emit('stage', stage='audio', msg='sound design, music, master')
        t = time.perf_counter(); amix = snd.result(); r._lap('sound_wait', t)
        # join: video (copy) + the mix. The mix is mastered as AAC at the preset's loudness with its true peak checked
        # after encoding: copied when the preset asks for that, encoded once otherwise
        emit('stage', stage='mux', msg='joining video and sound')
        t = time.perf_counter(); lst = tmp / 'segments.txt'; lst.write_text(''.join(f"file '{f.as_posix()}'\n" for f in files))
        copy_a = cfg.get('audio', 'aac') == 'aac' and (cfg.get('audio_bitrate') or MASTER_AAC) == MASTER_AAC
        amap = (['-i', str(amix), '-map', '0:v', '-map', '1:a', *(['-c:a', 'copy'] if copy_a else _acodec(cfg.get('audio', 'aac'), cfg.get('audio_bitrate'))),
                 '-shortest'] if amix else ['-map', '0:v'])
        part = Path(out).with_name(Path(out).stem + '.part' + Path(out).suffix)   # players never see a half-written file
        run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', str(lst), *amap, '-c:v', 'copy',
             *(['-movflags', '+faststart'] if mp4 else []), str(part)])
        os.replace(part, out)
        r._lap('mux', t)
        warns = summarize_warnings(r.warnings, log)
        return r.stages, {'cached_chunks': r.cached, 'rendered_chunks': r.rendered, **extra, 'warnings': warns}
    finally:
        r.close()


def main():
    json_cli()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('cut', nargs='?'); ap.add_argument('plan', nargs='?'); ap.add_argument('out', nargs='?')
    ap.add_argument('--presets', action='store_true'); ap.add_argument('--preset')
    for k, t in (('width', int), ('height', int), ('fps', float), ('quality', float)): ap.add_argument(f'--{k}', type=t)
    ap.add_argument('--codec', choices=['h264', 'hevc', 'prores', 'vp9', 'av1']); ap.add_argument('--reframe', choices=['fit', 'fill-blur', 'face-crop'])
    ap.add_argument('--audio', choices=['aac', 'pcm', 'mp3', 'opus']); ap.add_argument('--audio-bitrate'); ap.add_argument('--loudness')
    ap.add_argument('--workers', type=int, help='render processes (default: the machine profile, studio.hw)')
    a = ap.parse_args()
    if a.presets:
        emit('result', ok=True, presets=[{'name': k, 'desc': v['label'], **v} for k, v in PRESETS.items()])
        if not os.environ.get('RS_JSON') == '1':
            for k, v in PRESETS.items(): print(f"{k:15s} {v['label']}")
        return
    if not (a.cut and a.plan and a.out): ap.error('cut, plan and out are required')
    export(a.cut, a.plan, a.out, a.preset, width=a.width, height=a.height, fps=a.fps, quality=a.quality, codec=a.codec,
           reframe=a.reframe, audio=a.audio, audio_bitrate=a.audio_bitrate, loudness=a.loudness, workers=a.workers)


if __name__ == '__main__':
    run_cli(main)
