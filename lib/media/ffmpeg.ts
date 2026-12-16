// Thin wrapper around ffmpeg-static / ffprobe-static binaries.
// Invoked via execFile (not fluent-ffmpeg) to keep the surface small.
// MASTER_PROMPT_V2 "Cost Control": dense frames 0-5s, then 1 frame/2-3s,
// max frames configurable, resize frames, extract audio once.

import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import ffmpegPath from 'ffmpeg-static';
import ffprobeStatic from 'ffprobe-static';

const execFileAsync = promisify(execFile);

function ensureExecutable(path: string) {
  try {
    fs.chmodSync(path, 0o755);
  } catch {
    /* no-op: not needed/permitted on some platforms (e.g. Windows) */
  }
}

export class MediaProcessingError extends Error {
  stage: string;
  constructor(message: string, stage = 'ffmpeg') {
    super(message);
    this.stage = stage;
  }
}

export interface VideoMetadata {
  durationSec: number;
  /** Length of the picture track alone (can be shorter than the audio); null if the file has no video stream. */
  videoDurationSec: number | null;
  width: number | null;
  height: number | null;
  codec: string | null;
}

export async function probeMetadata(filePath: string): Promise<VideoMetadata> {
  const probePath = ffprobeStatic.path;
  ensureExecutable(probePath);
  try {
    console.log('[ffprobe] path:', probePath, 'exists:', fs.existsSync(probePath));
    console.log('[ffprobe] input file size:', fs.existsSync(filePath) ? fs.statSync(filePath).size : 'MISSING');
    const { stdout } = await execFileAsync(probePath, [
      '-v', 'error',
      '-print_format', 'json',
      '-show_format',
      '-show_streams',
      filePath
    ]);
    const json = JSON.parse(stdout);
    const videoStream = (json.streams ?? []).find((s: any) => s.codec_type === 'video');
    const durationSec = Number(json.format?.duration ?? videoStream?.duration ?? 0);
    if (!durationSec || Number.isNaN(durationSec)) {
      console.error('[ffprobe] no duration found, raw output:', stdout.slice(0, 2000));
      throw new MediaProcessingError('อ่านข้อมูลวิดีโอไม่สำเร็จ (ไม่พบความยาวไฟล์) — ไฟล์อาจเสียหายหรือไม่ใช่วิดีโอที่รองรับ', 'probe');
    }
    const vDur = Number(videoStream?.duration ?? NaN);
    return {
      durationSec,
      videoDurationSec: videoStream ? (Number.isFinite(vDur) && vDur > 0 ? vDur : durationSec) : null,
      width: videoStream?.width ?? null,
      height: videoStream?.height ?? null,
      codec: videoStream?.codec_name ?? null
    };
  } catch (err: any) {
    if (err instanceof MediaProcessingError) throw err;
    console.error('[ffprobe] failed:', err?.message, err?.stderr || err?.stdout || '');
    throw new MediaProcessingError('อ่านข้อมูลวิดีโอไม่สำเร็จ — ไฟล์อาจเสียหายหรือไม่ใช่วิดีโอที่รองรับ', 'probe');
  }
}

export async function extractAudio(filePath: string, destPath: string): Promise<void> {
  if (!ffmpegPath) throw new MediaProcessingError('ไม่พบ ffmpeg บนเซิร์ฟเวอร์', 'audio_extract');
  ensureExecutable(ffmpegPath);
  try {
    await execFileAsync(ffmpegPath, ['-y', '-i', filePath, '-vn', '-acodec', 'libmp3lame', '-q:a', '4', destPath], {
      maxBuffer: 1024 * 1024 * 20
    });
  } catch {
    throw new MediaProcessingError('แยกเสียงจากวิดีโอไม่สำเร็จ', 'audio_extract');
  }
}

export interface FramePlan {
  timestampSec: number;
}

export function buildFrameSamplePlan(durationSec: number, maxFrames = 20): FramePlan[] {
  const timestamps: number[] = [];
  // Dense sampling 0-5s, every 1s.
  for (let t = 0; t <= Math.min(5, durationSec); t += 1) {
    timestamps.push(Math.min(t, durationSec - 0.1));
  }
  // Sparse sampling every ~2.5s after that.
  for (let t = 7.5; t < durationSec; t += 2.5) {
    timestamps.push(t);
  }
  const deduped = Array.from(new Set(timestamps.map((t) => Math.max(0, Math.round(t * 10) / 10))));
  deduped.sort((a, b) => a - b);
  return deduped.slice(0, maxFrames).map((timestampSec) => ({ timestampSec }));
}

export async function extractFrame(filePath: string, timestampSec: number, destPath: string): Promise<void> {
  if (!ffmpegPath) throw new MediaProcessingError('ไม่พบ ffmpeg บนเซิร์ฟเวอร์', 'frame_extract');
  ensureExecutable(ffmpegPath);
  try {
    await execFileAsync(
      ffmpegPath,
      ['-y', '-ss', String(timestampSec), '-i', filePath, '-frames:v', '1', '-vf', 'scale=480:-1', '-q:v', '4', destPath],
      { maxBuffer: 1024 * 1024 * 20 }
    );
  } catch {
    throw new MediaProcessingError(`ดึงภาพจากวิดีโอที่วินาที ${timestampSec} ไม่สำเร็จ`, 'frame_extract');
  }
  // ffmpeg exits 0 but writes nothing when the timestamp is past the last
  // decodable picture (e.g. the audio track runs longer than the video).
  if (!fs.existsSync(destPath) || fs.statSync(destPath).size === 0) {
    throw new MediaProcessingError(`ไม่มีภาพที่วินาที ${timestampSec}`, 'frame_extract');
  }
}

const FRAME_FILE_RE = /^frame_(\d+)\.jpg$/;

/**
 * Extracts one JPEG per planned timestamp into `frameDir` (a folder owned by
 * this job only). Frames that fail are skipped, and the result is built from
 * the files that really exist in the folder afterwards — never from the plan.
 * Throws a readable error only when not a single frame could be read.
 */
export async function extractFrames(filePath: string, plan: FramePlan[], frameDir: string): Promise<{ timestampSec: number; path: string }[]> {
  for (let i = 0; i < plan.length; i++) {
    try {
      await extractFrame(filePath, plan[i].timestampSec, path.join(frameDir, `frame_${i}.jpg`));
    } catch (err: any) {
      console.warn('[frames] skipped', plan[i].timestampSec, err?.message);
    }
  }
  return listFrameFiles(frameDir, plan);
}

export function listFrameFiles(frameDir: string, plan: FramePlan[]): { timestampSec: number; path: string }[] {
  const frames: { timestampSec: number; path: string }[] = [];
  for (const name of fs.readdirSync(frameDir)) {
    const m = name.match(FRAME_FILE_RE);
    if (!m) continue;
    const i = Number(m[1]);
    const full = path.join(frameDir, name);
    if (!plan[i] || fs.statSync(full).size === 0) continue;
    frames.push({ timestampSec: plan[i].timestampSec, path: full });
  }
  frames.sort((a, b) => a.timestampSec - b.timestampSec);
  if (!frames.length) {
    throw new MediaProcessingError('เปิดคลิปไม่ได้ — ตรวจลิงก์และสิทธิ์แชร์ (Anyone with the link) หรือไฟล์อาจเสีย ลองอัปโหลดใหม่', 'frame_extract');
  }
  return frames;
}

export interface DelogoRegion {
  x: number;
  y: number;
  w: number;
  h: number;
}

// Local, Tamsub-free fallback for watermark removal (added when a Tamsub
// account didn't have dewatermark on its plan — "เราทำเองได้ไหม"). Honest
// limitation, told to the user in the UI: this is ffmpeg's `delogo` filter,
// which interpolates the region from its surrounding pixels — it blurs/
// erases a fixed box, it does NOT do AI content-aware reconstruction like a
// proper video-inpainting model would. Works reasonably well for a small
// static corner watermark (which is what AI-video-generator watermarks
// like Veo/Gemini's usually are) against a fairly simple background; not a
// substitute for Tamsub's AI dewatermark on busy/detailed footage.
export async function applyDelogo(filePath: string, destPath: string, region: DelogoRegion): Promise<void> {
  if (!ffmpegPath) throw new MediaProcessingError('ไม่พบ ffmpeg บนเซิร์ฟเวอร์', 'dewatermark');
  ensureExecutable(ffmpegPath);
  try {
    await execFileAsync(
      ffmpegPath,
      [
        '-y',
        '-i', filePath,
        '-vf', `delogo=x=${Math.round(region.x)}:y=${Math.round(region.y)}:w=${Math.round(region.w)}:h=${Math.round(region.h)}:show=0`,
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-crf', '20',
        '-c:a', 'copy',
        destPath
      ],
      { maxBuffer: 1024 * 1024 * 50, timeout: 250000 }
    );
  } catch (err: any) {
    console.error('[delogo] failed:', err?.message, err?.stderr?.slice?.(0, 1000) || '');
    throw new MediaProcessingError('ลบลายน้ำไม่สำเร็จ — ไฟล์อาจเสียหายหรือประมวลผลนานเกินไป', 'dewatermark');
  }
}

export type WatermarkCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

// small/medium/large as a fraction of frame width/height — tuned for a
// typical AI-video-generator corner watermark (logo + small text), not a
// full-width banner.
const WATERMARK_SIZE_PCT: Record<'small' | 'medium' | 'large', number> = {
  small: 0.12,
  medium: 0.18,
  large: 0.25
};

export function computeDelogoRegion(
  width: number,
  height: number,
  corner: WatermarkCorner,
  size: 'small' | 'medium' | 'large'
): DelogoRegion {
  const pct = WATERMARK_SIZE_PCT[size] ?? WATERMARK_SIZE_PCT.medium;
  const margin = Math.round(width * 0.02);
  const w = Math.round(width * pct);
  const h = Math.round(height * pct);
  const x = corner.endsWith('right') ? width - w - margin : margin;
  const y = corner.startsWith('bottom') ? height - h - margin : margin;
  return { x: Math.max(0, x), y: Math.max(0, y), w, h };
}

function escapeFilterPath(p: string): string {
  return p.replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/'/g, "\\'");
}

// Burns a styled .ass subtitle file (per-word highlight, custom font/size/
// colors — see lib/media/ass.ts) directly onto the video. Added so Punchy
// SRT can offer a Tamsub-style "burn styled captions into the video" option
// instead of only ever exporting a plain .srt for manual import. Relies on
// ffmpeg's `subtitles` filter, which needs libass support built into the
// ffmpeg binary — ffmpeg-static's build includes it, but this is the one
// part of this feature that's genuinely unverified until tested live on
// Vercel (flagged honestly rather than assumed). `fontsDir` must point at a
// folder containing the actual font file(s) referenced by the .ass Style
// line — Vercel's serverless filesystem has no system fonts installed, so
// without a real bundled font file, Thai text would render as tofu/boxes.
export async function burnAssSubtitles(filePath: string, assPath: string, fontsDir: string, destPath: string): Promise<void> {
  if (!ffmpegPath) throw new MediaProcessingError('ไม่พบ ffmpeg บนเซิร์ฟเวอร์', 'subtitle_burn');
  ensureExecutable(ffmpegPath);
  const filter = `subtitles='${escapeFilterPath(assPath)}':fontsdir='${escapeFilterPath(fontsDir)}'`;
  try {
    await execFileAsync(
      ffmpegPath,
      ['-y', '-i', filePath, '-vf', filter, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'copy', destPath],
      { maxBuffer: 1024 * 1024 * 50, timeout: 250000 }
    );
  } catch (err: any) {
    console.error('[subtitles burn] failed:', err?.message, err?.stderr?.slice?.(0, 1500) || '');
    throw new MediaProcessingError(
      'เผาซับสไตล์ลงวิดีโอไม่สำเร็จ — อาจเป็นเพราะ ffmpeg build นี้ไม่รองรับ libass (subtitles filter) หรือไฟล์ฟอนต์ที่เลือกไม่มีในเซิร์ฟเวอร์',
      'subtitle_burn'
    );
  }
}

// --- Own silence-cut engine ---
// Added to retire the Tamsub-backed SILENCE_CUT operation entirely (explicit
// user request: "เลิกพึ่ง Tamsub ทันที 100%" — stop depending on Tamsub's
// paid API/rate limits altogether, build our own). Standard two-pass ffmpeg
// technique: (1) run the `silencedetect` filter against a null output to
// find silence_start/silence_end timestamps in stderr, (2) re-encode+concat
// just the non-silent "keep" segments. Frame-accurate cutting requires
// putting -ss/-to AFTER -i (slower than stream-copy, but the file no longer
// needs the source's keyframes to land exactly on silence boundaries).

export interface SilenceInterval {
  start: number;
  end: number;
}

// `thresholdDb` is a NEGATIVE number (e.g. -30) — audio quieter than this,
// relative to 0dB = digital full-scale, counts as silence. `minSilenceSec`
// is how long a quiet stretch must last to count (ffmpeg's `d` param).
export async function detectSilence(filePath: string, thresholdDb: number, minSilenceSec: number): Promise<SilenceInterval[]> {
  if (!ffmpegPath) throw new MediaProcessingError('ไม่พบ ffmpeg บนเซิร์ฟเวอร์', 'silence_detect');
  ensureExecutable(ffmpegPath);
  let stderr = '';
  try {
    // Exits 0 normally — `-f null -` just discards the (re-encoded, unused)
    // output; we only care about the silencedetect log lines on stderr.
    const res = await execFileAsync(
      ffmpegPath,
      ['-i', filePath, '-af', `silencedetect=noise=${thresholdDb}dB:d=${minSilenceSec}`, '-f', 'null', '-'],
      { maxBuffer: 1024 * 1024 * 20 }
    );
    stderr = res.stderr || '';
  } catch (err: any) {
    // ffmpeg with `-f null` can still exit non-zero on some inputs even
    // though it produced usable silencedetect output on stderr — recover it
    // from the error object rather than treating this as a hard failure.
    if (err?.stderr) {
      stderr = err.stderr;
    } else {
      throw new MediaProcessingError('ตรวจจับช่วงเงียบไม่สำเร็จ — ไฟล์อาจเสียหายหรือไม่มีเสียง', 'silence_detect');
    }
  }

  const starts = [...stderr.matchAll(/silence_start:\s*(-?[0-9.]+)/g)].map((m) => parseFloat(m[1]));
  const ends = [...stderr.matchAll(/silence_end:\s*(-?[0-9.]+)/g)].map((m) => parseFloat(m[1]));

  const intervals: SilenceInterval[] = [];
  for (let i = 0; i < starts.length; i++) {
    const start = starts[i];
    const end = ends[i]; // undefined if the clip ends while still silent
    if (Number.isFinite(start)) {
      intervals.push({ start, end: Number.isFinite(end) ? end : start });
    }
  }
  return intervals;
}

// Merges silence intervals separated by a shorter loud blip than
// `bridgeSec` (avoids chopping out single words surrounded by brief pauses),
// then inverts to the "keep" ranges — padding each cut boundary inward by a
// small fixed amount so cuts don't sound instantaneous/harsh.
const SILENCE_CUT_PAD_SEC = 0.12;

export function computeKeepSegments(durationSec: number, silences: SilenceInterval[], bridgeSec: number): SilenceInterval[] {
  const sorted = [...silences].filter((s) => s.end > s.start).sort((a, b) => a.start - b.start);
  const merged: SilenceInterval[] = [];
  for (const s of sorted) {
    const last = merged[merged.length - 1];
    if (last && s.start - last.end <= bridgeSec) {
      last.end = Math.max(last.end, s.end);
    } else {
      merged.push({ ...s });
    }
  }

  const keep: SilenceInterval[] = [];
  let cursor = 0;
  for (const s of merged) {
    let cutStart = Math.min(s.end, s.start + SILENCE_CUT_PAD_SEC);
    let cutEnd = Math.max(s.start, s.end - SILENCE_CUT_PAD_SEC);
    if (cutStart > cutEnd) {
      cutStart = cutEnd = (s.start + s.end) / 2;
    }
    if (cutStart > cursor) keep.push({ start: cursor, end: cutStart });
    cursor = Math.max(cursor, cutEnd);
  }
  if (cursor < durationSec) keep.push({ start: cursor, end: durationSec });

  return keep.filter((k) => k.end - k.start > 0.1);
}

// Extracts+re-encodes each "keep" segment, then stream-copy concatenates
// them into one output file. `segmentPaths`/`listPath`/`outputPath` are
// caller-built (same pattern as the other functions in this file) so this
// module doesn't need to import node:path itself.
export async function cutSilenceSegments(
  filePath: string,
  keepSegments: SilenceInterval[],
  segmentPaths: string[],
  listPath: string,
  outputPath: string
): Promise<void> {
  if (!ffmpegPath) throw new MediaProcessingError('ไม่พบ ffmpeg บนเซิร์ฟเวอร์', 'silence_cut');
  if (keepSegments.length === 0 || keepSegments.length !== segmentPaths.length) {
    throw new MediaProcessingError('ไม่พบช่วงที่ไม่เงียบเหลืออยู่เลย — คลิปอาจเงียบทั้งคลิป', 'silence_cut');
  }
  ensureExecutable(ffmpegPath);

  for (let i = 0; i < keepSegments.length; i++) {
    const seg = keepSegments[i];
    try {
      await execFileAsync(
        ffmpegPath,
        [
          '-y', '-i', filePath,
          '-ss', String(seg.start), '-to', String(seg.end),
          '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20',
          '-c:a', 'aac', '-avoid_negative_ts', 'make_zero',
          segmentPaths[i]
        ],
        { maxBuffer: 1024 * 1024 * 50, timeout: 250000 }
      );
    } catch (err: any) {
      console.error('[silence-cut segment] failed:', err?.message, err?.stderr?.slice?.(0, 1000) || '');
      throw new MediaProcessingError('ตัดช่วงวิดีโอไม่สำเร็จ', 'silence_cut');
    }
  }

  const listContent = segmentPaths.map((p) => `file '${p.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n');
  fs.writeFileSync(listPath, listContent, 'utf8');

  try {
    await execFileAsync(
      ffmpegPath,
      ['-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', outputPath],
      { maxBuffer: 1024 * 1024 * 50, timeout: 250000 }
    );
  } catch (err: any) {
    console.error('[silence-cut concat] failed:', err?.message, err?.stderr?.slice?.(0, 1000) || '');
    throw new MediaProcessingError('รวมช่วงวิดีโอที่ตัดแล้วไม่สำเร็จ', 'silence_cut');
  }
}

// --- Auto Shorts: trim + vertical crop ---
// Cuts [start, end] out of the source and center-crops/scales it to 9:16 in
// one pass. This is a plain centered crop (scale-to-cover the target aspect,
// then crop the overflow off both sides/top-bottom) — NOT subject-tracking
// or face-aware reframing. Honest limitation, same class as applyDelogo's
// notice above: fine for talking-head/demo footage that's roughly centered,
// will crop out a subject standing off-center. Frame-accurate trim uses the
// same "-ss/-to after -i" technique as cutSilenceSegments above (slower than
// stream-copy, but doesn't depend on the source's keyframe placement).
export async function trimAndCropVertical(
  filePath: string,
  startSec: number,
  endSec: number,
  destPath: string,
  targetWidth = 1080,
  targetHeight = 1920
): Promise<void> {
  if (!ffmpegPath) throw new MediaProcessingError('ไม่พบ ffmpeg บนเซิร์ฟเวอร์', 'auto_shorts_trim');
  ensureExecutable(ffmpegPath);
  const vf = `scale=${targetWidth}:${targetHeight}:force_original_aspect_ratio=increase,crop=${targetWidth}:${targetHeight}`;
  try {
    await execFileAsync(
      ffmpegPath,
      [
        '-y',
        '-i', filePath,
        '-ss', String(startSec), '-to', String(endSec),
        '-vf', vf,
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20',
        '-c:a', 'aac', '-avoid_negative_ts', 'make_zero',
        destPath
      ],
      { maxBuffer: 1024 * 1024 * 50, timeout: 250000 }
    );
  } catch (err: any) {
    console.error('[auto-shorts trim+crop] failed:', err?.message, err?.stderr?.slice?.(0, 1000) || '');
    throw new MediaProcessingError('ตัดช่วงคลิปสั้นไม่สำเร็จ', 'auto_shorts_trim');
  }
}

// Re-exported from fs-utils (not redefined here) so callers that only need
// cleanup can import it without pulling ffmpeg-static/ffprobe-static into
// their function bundle.
export { cleanupFiles } from './fs-utils';
