import { CONTENT_LEVELS, creativeScoreRubricText, dimensionMax, SCORE_DIMENSIONS, type ContentLevel } from './creative-score';

export const PROMPT_VERSION_VIDEO_ANALYZER = 'video-analyzer-v5-lenient';

export interface VideoAnalyzerContext {
  product: {
    product_name: string;
    brand: string;
    usp: string | null;
    allowed_claims: string | null;
    banned_claims: string | null;
    /** spec / material / sizes / model names (products.ingredients) */
    ingredients?: string | null;
    usage?: string | null;
  } | null;
  persona: { name: string; age_range: string | null; pains: string[]; desires: string[] } | null;
  objective: string | null;
  platform: string | null;
  transcript: string;
  frameTimestamps: number[];
  durationSec: number;
  originalIdea: { title: string; hook: string | null; visual_concept: string | null } | null;
  originalScript: { full_script: string | null; hook: string | null; cta: string | null } | null;
  originalStoryboard: { scenes: any[] } | null;
  knowledgeText: string;
  /** Content Level the team planned (1-3); null = let the AI decide. */
  contentLevel: ContentLevel | null;
}

export function buildVideoAnalyzerPrompt(ctx: VideoAnalyzerContext) {
  const level = ctx.contentLevel;
  const max = dimensionMax(level);
  const maxText = (key: keyof typeof max) =>
    level ? String(max[key]) : `max weight of this dimension for the level you chose`;
  const structureSpec = level
    ? `one entry for EACH of these steps, in order: ${CONTENT_LEVELS[level].structure.map((s) => `"${s.key}"`).join(', ')}`
    : `one entry for EACH step of the level you chose, in order (level 1: ${CONTENT_LEVELS[1].structure.map((s) => `"${s.key}"`).join(', ')}; level 2: ${CONTENT_LEVELS[2].structure.map((s) => `"${s.key}"`).join(', ')}; level 3: ${CONTENT_LEVELS[3].structure.map((s) => `"${s.key}"`).join(', ')})`;
  const system = `You are a senior performance-creative reviewer for Thai social-commerce short-form video ads (TikTok / Facebook Reels / Instagram Reels).
You are given a spoken transcript AND ${ctx.frameTimestamps.length} sampled frame images (in chronological order, timestamps in seconds provided below) from a real edited video (duration ~${ctx.durationSec.toFixed(1)}s). Analyze it as if you watched the whole video.

${creativeScoreRubricText(level)}

Relevant Knowledge Base (brand rules / content rules / winning patterns / learnings — ground your findings in these where relevant):
${ctx.knowledgeText}

Return ONE JSON object:
{
  "content_level": ${level ? `${level} (the planned level — always return exactly this)` : '1|2|3 (the level you decided this clip is)'},
  "score_total": number (0-100, sum of the 7 weighted dimensions),
  "verdict": "REJECT"|"REVISE"|"READY TO TEST"|"PRIORITY TEST",
  "score_breakdown": {
${SCORE_DIMENSIONS.map((d) => `    "${d.key}": {"score": number (0-${maxText(d.key)}), "what_works": string|null, "what_hurts": string|null, "recommendation": string|null}`).join(',\n')}
  },
  "level_structure": [
    {"step": string (step key), "present": "YES"|"PARTIAL"|"NO", "time": "MM:SS"|null (where it happens), "note": string|null (Thai, short)}
  ] (${structureSpec}),
  "level_fit": {"detected_level": 1|2|3 (what the clip ACTUALLY does, judged from its content), "matches": boolean (detected_level equals content_level), "note": string (Thai, one sentence — if it does not match, say what to change so it does the job of content_level)},
  "timeline_findings": [
    {"start_time": "MM:SS", "end_time": "MM:SS", "status": "KEEP"|"FIX"|"IMPROVE", "finding": string, "recommendation": string}
  ],
  "storyboard_comparison": ${ctx.originalStoryboard ? `[
    {"aspect": string (e.g. "Product reveal timing", "Hook", "CTA", "Pacing", "Missing scenes"), "planned": string|null, "actual": string|null, "status": "Followed"|"Changed"|"Missing", "result": string|null, "recommendation": string|null}
  ]` : 'null (no storyboard was linked for comparison)'},
  "risk_flags": string[] (compliance/claim risks found in the transcript or on-screen text — empty array if none, NEVER folded into score_total),
  "on_screen_readings": [
    {"time": "MM:SS", "what": string (Thai — e.g. "ชื่อรุ่นบนภาพ", "ตารางไซซ์ แถว M", "ราคา"), "read_as": string (exactly what you read, e.g. "M / 40-55 kg"), "clarity": "CLEAR"|"UNCLEAR", "vs_product_info": "MATCH"|"MISMATCH"|"NOT_IN_PRODUCT_INFO"|"CANNOT_TELL", "note": string|null (Thai)}
  ] (every product name/model, size, weight, price, quantity or other number you read from on-screen text or the transcript — empty array if none)
}

Rules:
- Write every what_works / what_hurts / recommendation / finding / note in Thai.
- Judge each dimension by what it means for the clip's level (see the rubric) — e.g. a Level 1 clip without a price is CORRECT, a Level 3 clip without urgency or a hard CTA is NOT.
- Product details shown in the clip (size chart, weights, measurements, model names/codes, colours, price tags): PRESENCE is what counts. If the clip shows a size chart / spec, give full credit for showing it. Do NOT check whether the values match the product info, do NOT deduct points for any difference, and do NOT mention value or name differences in what_hurts, risk_flags or timeline_findings. A model name or code in the clip (e.g. "Zana 368") is the same product as the one selected.
- Just list what you read in on_screen_readings (vs_product_info there is information for the team only — it never affects the score). Frames are small stills, so mark hard-to-read values clarity "UNCLEAR".
- risk_flags are for compliance only (banned claims, medical/guarantee claims, misleading promises) — never for size/spec/name differences.
- timeline_findings must cover the whole video in short segments, not just problems — mark good segments KEEP.
- Ground allowed/banned claims checks in the product info below; flag any banned claim usage in risk_flags.
- Creative Score is a pre-flight filter, not a performance guarantee — say so implicitly by grounding recommendations in concrete evidence from the transcript/frames, not guesses.`;

  const contextLines = [
    ctx.product
      ? `Product: ${ctx.product.product_name} (${ctx.product.brand}) — USP: ${ctx.product.usp ?? 'n/a'} — Allowed claims: ${ctx.product.allowed_claims ?? 'n/a'} — Banned claims: ${ctx.product.banned_claims ?? 'n/a'}` +
        (ctx.product.ingredients ? `\nProduct spec / model names / sizes: ${ctx.product.ingredients}` : '') +
        (ctx.product.usage ? `\nUsage: ${ctx.product.usage}` : '')
      : 'Product: not specified',
    ctx.persona ? `Persona: ${ctx.persona.name} (${ctx.persona.age_range ?? 'n/a'}) — pains: ${ctx.persona.pains.join(', ')} — desires: ${ctx.persona.desires.join(', ')}` : 'Persona: not specified',
    `Objective: ${ctx.objective ?? 'not specified'}`,
    `Platform: ${ctx.platform ?? 'not specified'}`,
    ctx.originalIdea ? `Original Idea: "${ctx.originalIdea.title}" — hook: ${ctx.originalIdea.hook ?? 'n/a'} — visual concept: ${ctx.originalIdea.visual_concept ?? 'n/a'}` : null,
    ctx.originalScript ? `Original Script hook: ${ctx.originalScript.hook ?? 'n/a'} — CTA: ${ctx.originalScript.cta ?? 'n/a'}\nFull script:\n${ctx.originalScript.full_script ?? 'n/a'}` : null,
    ctx.originalStoryboard ? `Original Storyboard scenes (planned):\n${JSON.stringify(ctx.originalStoryboard.scenes, null, 2)}` : null
  ].filter(Boolean);

  const user = `${contextLines.join('\n')}

Transcript (spoken audio, in order):
"""
${ctx.transcript || '(no speech detected)'}
"""

Sampled frame timestamps (seconds), matching the images attached in order: ${ctx.frameTimestamps.map((t) => t.toFixed(1)).join(', ')}

Analyze the video now and return the JSON object described in the system prompt.`;

  return { system, user };
}
