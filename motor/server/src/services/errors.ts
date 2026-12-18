/**
 * Engine and ffmpeg failures in words people understand. The raw text stays in the job log and in status.json
 * (`detail`); the editor shows only the human sentence.
 */

export type FailStage = 'analyze' | 'cut' | 'upload';

const STAGE: Record<FailStage, string> = {
  analyze: 'analysing the video',
  cut: 'making the first cut',
  upload: 'storing the upload',
};

const RULES: [RegExp, string][] = [
  [/invalid edl|segments overlap|keep at least one segment/i, 'The automatic cut could not be built from the analysis. Press Retry: the cut is made again from the whole video.'],
  [/moov atom not found|end of file|truncat|partial file|invalid data found when processing input|could not find codec parameters/i,
    'The file is damaged or incomplete (the upload or copy may not have finished). Try exporting or copying it again.'],
  [/has no video or audio track|does not contain any stream|no streams/i, 'The file has no video or audio track.'],
  [/decoder .*not found|unknown decoder|no decoder|codec not currently supported|unsupported codec/i,
    'This file uses a codec that cannot be decoded on this computer. Convert it to MP4 (H.264) and upload it again.'],
  [/no space left|disk full|ENOSPC/i, 'The disk is full. Free some space and press Retry.'],
  [/MemoryError|out of memory|cannot allocate|bad_alloc/i, 'The computer ran out of memory. Close other programs and press Retry.'],
  [/ffmpeg.*(not found|not recognized|ENOENT)|ffprobe is not installed|install ffmpeg/i, 'ffmpeg is missing on the server. Install ffmpeg (and add it to PATH), then press Retry.'],
  [/could not start the engine|No module named|ModuleNotFoundError|ImportError/i, 'The video engine is not installed correctly. Run "python setup_env.py" in the Reel Studio folder, then press Retry.'],
  [/huggingface|whisper|model.*(download|not found)|ctranslate2|HTTPSConnectionPool|getaddrinfo/i,
    'The speech recognition model could not be loaded (it is downloaded once). Check the internet connection and press Retry.'],
  [/EPERM|EBUSY|EACCES|Permission denied|being used by another process/i, 'A file is in use by another program (a player or Explorer preview). Close it and press Retry.'],
  [/the source video is missing|does not exist|No such file/i, 'The original file was moved or deleted, so the project cannot be analysed.'],
  [/length of the (video|audio) could not be read/i, 'The length of the file could not be read: it is probably incomplete. Copy or export it again.'],
];

/** Does an engine message already read as a sentence for people (the engine's own MediaError texts)? */
function readable(msg: string): boolean {
  return msg.length < 400 && !/Traceback|\bat \w+ \(|\n\s+File "|^\[\w+ @ 0x|Error:/.test(msg) && /[a-z]{3,}.*\s.*[a-z]{3,}/.test(msg) && /[.)]$/.test(msg.trim());
}

export function humanError(raw: unknown, stage: FailStage = 'analyze'): string {
  const msg = String((raw as Error)?.message ?? raw ?? '').trim();
  for (const [re, text] of RULES) if (re.test(msg)) return text;
  if (msg && readable(msg)) return msg;
  const first = msg.split('\n').map((l) => l.trim()).find((l) => l && !/^(Traceback|File |\[)/.test(l)) ?? '';
  return `Something went wrong while ${STAGE[stage]}${first ? ` (${first.slice(0, 140)})` : ''}. Press Retry; if it fails again, convert the video to MP4 and upload it again.`;
}
