// Run: node --test tests/video-analyzer-frames.test.cjs
// Builds a real clip whose picture (6s) is shorter than its sound (9s) — the case
// that crashed Video Analyzer with "ENOENT ... frame_15.jpg".
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const ts = require('typescript');

require.extensions['.ts'] = (m, f) =>
  m._compile(ts.transpileModule(fs.readFileSync(f, 'utf8'), { compilerOptions: { module: 'commonjs', target: 'es2020', esModuleInterop: true } }).outputText, f);

const ff = require('../lib/media/ffmpeg.ts');
const score = require('../prompts/creative-score.ts');
const analyzer = require('../prompts/video-analyzer.ts');
const ffmpegPath = require('ffmpeg-static');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zana-frames-test-'));
const clip = path.join(dir, 'clip.mp4');
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('setup: clip with picture shorter than audio', () => {
  execFileSync(ffmpegPath, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=duration=6:size=160x284:rate=25', '-f', 'lavfi', '-i', 'sine=duration=9', '-c:v', 'libx264', '-c:a', 'aac', clip]);
  assert.ok(fs.statSync(clip).size > 1024);
});

test('probe reports the picture length separately from the file length', async () => {
  const md = await ff.probeMetadata(clip);
  assert.ok(md.durationSec > 8.5, `duration ${md.durationSec}`);
  assert.ok(md.videoDurationSec > 5.5 && md.videoDurationSec < 6.5, `video ${md.videoDurationSec}`);
});

test('frames past the last picture are skipped, not crashed on', async () => {
  const frameDir = path.join(dir, 'frames-a');
  fs.mkdirSync(frameDir);
  const plan = ff.buildFrameSamplePlan(9, 20); // old behaviour: planned from the 9s file length
  assert.ok(plan.some((p) => p.timestampSec > 6.5));
  const frames = await ff.extractFrames(clip, plan, frameDir);
  assert.ok(frames.length > 0 && frames.length < plan.length);
  for (const f of frames) assert.ok(fs.existsSync(f.path) && f.timestampSec < 6.5);
  assert.deepEqual(frames.map((f) => f.timestampSec), [...frames.map((f) => f.timestampSec)].sort((a, b) => a - b));
});

test('a plan from the picture length gets every frame', async () => {
  const md = await ff.probeMetadata(clip);
  const frameDir = path.join(dir, 'frames-b');
  fs.mkdirSync(frameDir);
  const plan = ff.buildFrameSamplePlan(Math.max(0.5, md.videoDurationSec - 0.3), 20);
  const frames = await ff.extractFrames(clip, plan, frameDir);
  assert.equal(frames.length, plan.length);
});

test('no frames at all gives a readable Thai error', () => {
  const empty = path.join(dir, 'empty');
  fs.mkdirSync(empty);
  assert.throws(() => ff.listFrameFiles(empty, [{ timestampSec: 0 }]), /เปิดคลิปไม่ได้/);
});

test('prompt gives the AI product spec/aliases and the no-penalty rule for unreadable numbers', () => {
  const { system, user } = analyzer.buildVideoAnalyzerPrompt({
    product: { product_name: 'ZANA กางเกงคนท้องขาม้าโพนี่', brand: 'ZANA', usp: 'มี 4 ไซซ์', allowed_claims: null, banned_claims: null, ingredients: 'ชื่อเรียก: Zana 368; M 40-55 กก.', usage: null },
    persona: null, objective: null, platform: 'TikTok', transcript: '', frameTimestamps: [0], durationSec: 6,
    originalIdea: null, originalScript: null, originalStoryboard: null, knowledgeText: '', contentLevel: 2
  });
  assert.match(user, /Zana 368/);
  assert.match(system, /on_screen_readings/);
  assert.match(system, /NEVER deduct points or raise a risk flag because a number\/name looks different when you could not read it clearly/);
  assert.ok(score.CONTENT_LEVELS[2]);
});
