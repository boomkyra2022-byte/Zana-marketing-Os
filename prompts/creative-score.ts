// Shared Creative Score rubric — MASTER_PROMPT_V2 "Creative Score".
// Used by prompts/video-analyzer.ts, the analyze API, the ERP link and the UI.
//
// Every clip is still scored on the same 7 dimensions (total 100), but the
// weight of each dimension — and what the reviewer looks for in it — depends
// on the clip's Content Level (Content Video Framework):
//   Level 1 Awareness     — ดึงคนใหม่       (Hook → Situation → Emotion → Soft Solution → Loop Curiosity)
//   Level 2 Consideration — สร้างความเชื่อมั่น (Hook → Pain → Demonstration → Proof → Before-After)
//   Level 3 Conversion    — ปิดการขาย      (Hook → Offer → Urgency → Proof → Risk Reversal → Hard CTA)
// Analyses made before levels existed have no level and use the GENERAL weights.

export type DimensionKey =
  | 'hook'
  | 'retention_pacing'
  | 'message_clarity'
  | 'product_benefit_integration'
  | 'proof_trust'
  | 'offer_cta'
  | 'native_execution';

export const SCORE_DIMENSIONS: readonly { key: DimensionKey; label: string; weight: number }[] = [
  { key: 'hook', label: 'Hook', weight: 20 },
  { key: 'retention_pacing', label: 'Retention / Pacing', weight: 15 },
  { key: 'message_clarity', label: 'Message Clarity', weight: 15 },
  { key: 'product_benefit_integration', label: 'Product / Benefit Integration', weight: 15 },
  { key: 'proof_trust', label: 'Proof / Trust', weight: 10 },
  { key: 'offer_cta', label: 'Offer / CTA', weight: 15 },
  { key: 'native_execution', label: 'Native / Execution', weight: 10 }
];

export type ContentLevel = 1 | 2 | 3;

export interface LevelDimension {
  key: DimensionKey;
  weight: number;
  label_th: string; // what this dimension means for this level (UI)
  focus: string; // what the reviewer checks (prompt)
}

export interface ContentLevelDef {
  level: ContentLevel;
  name: string;
  name_th: string;
  goal_th: string;
  goal: string;
  structure: { key: string; label: string; label_th: string }[];
  cta_th: string;
  dimensions: LevelDimension[];
}

export const CONTENT_LEVELS: Record<ContentLevel, ContentLevelDef> = {
  1: {
    level: 1,
    name: 'Awareness',
    name_th: 'ดึงคนใหม่',
    goal_th: 'สร้าง Audience และทำให้คนที่ยังไม่รู้จักสินค้าอยากดูต่อ',
    goal: 'Build audience: make people who do not know the product stop and keep watching. It must NOT hard-sell.',
    structure: [
      { key: 'hook', label: 'Hook (0-3s)', label_th: 'Hook แรง (0–3 วินาที)' },
      { key: 'situation', label: 'Situation', label_th: 'Situation — สถานการณ์ที่คนเจอ' },
      { key: 'emotion', label: 'Emotion', label_th: 'Emotion — กระตุ้นความรู้สึก' },
      { key: 'soft_solution', label: 'Soft Solution', label_th: 'Soft Solution — แนะนำแนวทางแก้ปัญหา' },
      { key: 'loop_curiosity', label: 'Loop Curiosity', label_th: 'Loop Curiosity — ทิ้งความสงสัยให้อยากรู้ต่อ' }
    ],
    cta_th: 'ชวนติดตาม / ชวนดูต่อ / กระตุ้นความอยากรู้ (ยังไม่ขายแรง)',
    dimensions: [
      { key: 'hook', weight: 25, label_th: 'Hook แรง 0–3 วิ', focus: 'A strong 0-3s hook that stops strangers scrolling. This is the most important part of an L1 clip.' },
      { key: 'retention_pacing', weight: 20, label_th: 'ดูต่อจนจบ + Loop Curiosity', focus: 'Situation → Emotion flow keeps people watching to the end; ends with an open loop / curiosity that makes them want more.' },
      { key: 'message_clarity', weight: 15, label_th: 'Situation ที่คนเจอจริง ชัดเจน', focus: 'A situation the audience instantly recognises from their own life, one clear idea, easy to follow.' },
      { key: 'product_benefit_integration', weight: 10, label_th: 'Soft Solution (ไม่ยัดเยียด)', focus: 'Soft Solution: the product/way-out appears naturally, not as a pitch. Do NOT penalise for missing product details, price or specs.' },
      { key: 'proof_trust', weight: 5, label_th: 'ความจริงใจ น่าเชื่อ', focus: 'Light: feels genuine and relatable. Formal proof/reviews are not expected.' },
      { key: 'offer_cta', weight: 10, label_th: 'Soft CTA (ติดตาม / ดูต่อ)', focus: 'Soft CTA only: follow / watch more / curiosity. A price push or hard "buy now" in an L1 clip LOSES points here.' },
      { key: 'native_execution', weight: 15, label_th: 'ดูเป็นคอนเทนต์ ไม่ใช่โฆษณา', focus: 'Feels like native platform content (entertaining/relatable), not like an ad.' }
    ]
  },
  2: {
    level: 2,
    name: 'Consideration',
    name_th: 'สร้างความเชื่อมั่น',
    goal_th: 'เปลี่ยนคนดูให้เริ่มเชื่อมั่นว่าสินค้าตอบโจทย์',
    goal: 'Build trust: make viewers believe the product really solves their problem.',
    structure: [
      { key: 'hook', label: 'Hook', label_th: 'Hook — เปิดประเด็น' },
      { key: 'pain', label: 'Pain', label_th: 'Pain — ขยายปัญหา' },
      { key: 'demonstration', label: 'Demonstration', label_th: 'Demonstration — สาธิตการใช้งาน' },
      { key: 'proof', label: 'Proof', label_th: 'Proof — รีวิวหรือหลักฐาน' },
      { key: 'before_after', label: 'Before-After', label_th: 'Before–After — แสดงความแตกต่าง' }
    ],
    cta_th: 'ดูรายละเอียดเพิ่มเติม / ทักมาสอบถาม',
    dimensions: [
      { key: 'hook', weight: 15, label_th: 'Hook เปิดประเด็น', focus: 'Opens the issue/question clearly so the right audience stays.' },
      { key: 'retention_pacing', weight: 15, label_th: 'Pain → Demo ต่อเนื่อง', focus: 'Pain is amplified, then moves to the demonstration without dragging.' },
      { key: 'message_clarity', weight: 15, label_th: 'Pain ชัด เข้าใจง่าย', focus: 'The problem (pain) and why it matters are clearly stated.' },
      { key: 'product_benefit_integration', weight: 20, label_th: 'Demonstration สาธิตการใช้งาน', focus: 'Demonstration: shows how the product is used and why it works for this pain.' },
      { key: 'proof_trust', weight: 20, label_th: 'Proof + Before–After', focus: 'Reviews / evidence / credible results, and a visible Before-After difference.' },
      { key: 'offer_cta', weight: 10, label_th: 'CTA กลาง (ดูรายละเอียด / ทักถาม)', focus: 'Medium CTA (see details / message us). A hard close is not required.' },
      { key: 'native_execution', weight: 5, label_th: 'ความเป็นธรรมชาติ', focus: 'Natural, platform-native execution.' }
    ]
  },
  3: {
    level: 3,
    name: 'Conversion',
    name_th: 'ปิดการขาย',
    goal_th: 'เปลี่ยนความสนใจเป็นยอดขาย',
    goal: 'Close the sale: turn interest into orders now.',
    structure: [
      { key: 'hook', label: 'Hook', label_th: 'Hook — ดึงความสนใจ' },
      { key: 'offer', label: 'Offer', label_th: 'Offer — ราคาและโปรโมชั่น' },
      { key: 'urgency', label: 'Urgency', label_th: 'Urgency — เหตุผลที่ควรตัดสินใจตอนนี้' },
      { key: 'proof', label: 'Proof', label_th: 'Proof — รีวิวหรือหลักฐานความน่าเชื่อถือ' },
      { key: 'risk_reversal', label: 'Risk Reversal', label_th: 'Risk Reversal — รับประกัน / เปลี่ยนคืน / มาตรฐาน' },
      { key: 'hard_cta', label: 'Hard CTA', label_th: 'Hard CTA — สั่งซื้อเลย' }
    ],
    cta_th: 'กดสั่งซื้อเลย / ทักแชท / รับโปรโมชั่น',
    dimensions: [
      { key: 'hook', weight: 15, label_th: 'Hook ดึงความสนใจ', focus: 'Grabs attention fast and leads straight to the offer.' },
      { key: 'retention_pacing', weight: 10, label_th: 'กระชับ เข้าเรื่องเร็ว', focus: 'Tight; no wasted time before the offer.' },
      { key: 'message_clarity', weight: 10, label_th: 'ได้อะไร ราคาเท่าไร ชัด', focus: 'What the buyer gets and what it costs are unmistakable.' },
      { key: 'product_benefit_integration', weight: 15, label_th: 'เหตุผลที่ต้องซื้อ', focus: 'Benefits are tied to a clear reason to buy.' },
      { key: 'proof_trust', weight: 15, label_th: 'Proof + Risk Reversal', focus: 'Reviews/credibility evidence AND risk reversal (guarantee / return / safety standard).' },
      { key: 'offer_cta', weight: 30, label_th: 'Offer + Urgency + Hard CTA', focus: 'Clear offer (price/promotion) + urgency (limited quantity/time) + a hard CTA (order now / chat / claim promo). Missing any of these cuts points heavily.' },
      { key: 'native_execution', weight: 5, label_th: 'ความเป็นธรรมชาติ', focus: 'Natural, platform-native execution.' }
    ]
  }
};

export function isContentLevel(v: unknown): v is ContentLevel {
  return v === 1 || v === 2 || v === 3;
}

/** Max score per dimension for a level (or the general weights when no level). */
export function dimensionMax(level: ContentLevel | null | undefined): Record<DimensionKey, number> {
  const out = {} as Record<DimensionKey, number>;
  if (isContentLevel(level)) for (const d of CONTENT_LEVELS[level].dimensions) out[d.key] = d.weight;
  else for (const d of SCORE_DIMENSIONS) out[d.key] = d.weight;
  return out;
}

// Loosened 16 Dec 2026 (team feedback: clips kept landing at 60-69 and being
// sent back for small wording fixes). A clip that clearly does its level's job
// should be able to pass at 70.
export const VERDICT_THRESHOLDS = [
  { min: 0, max: 54, verdict: 'REJECT' },
  { min: 55, max: 69, verdict: 'REVISE' },
  { min: 70, max: 84, verdict: 'READY TO TEST' },
  { min: 85, max: 100, verdict: 'PRIORITY TEST' }
] as const;

export function verdictForScore(score: number): string {
  if (score >= 85) return 'PRIORITY TEST';
  if (score >= 70) return 'READY TO TEST';
  if (score >= 55) return 'REVISE';
  return 'REJECT';
}

/** How generous the reviewer should be — shared by every level. */
export const SCORING_CALIBRATION = `How to score (be fair, not strict — the goal is fewer needless re-edits):
- Judge by MEANING, not exact wording. If a normal viewer would understand the step/idea, give it the points, even if the words differ from the script, the framework or the ideal phrasing. Never deduct for wording, grammar, accent or a slightly different phrase that means the same thing.
- Give partial credit generously: a step/dimension that is present but could be stronger (PARTIAL) earns about 75-90% of its points — "มีบางส่วน" is good enough to pass; only one that is truly missing or confusing earns less than half.
- Deduct points only for problems that would really hurt this level's job (viewer drops off, does not get the point, does not trust it, does not know what to do next). Put polish ideas in "recommendation" WITHOUT taking points off.
- Calibration: a clip that clearly does its level's job, with a few things to polish, should land around 72-80 (READY TO TEST). 85+ is for clips that are strong on almost every point. Below 55 only when the clip fails its level's job (e.g. no hook and the message is lost, or a Level 3 clip with no offer or no way to buy).`;

/**
 * Clamp each dimension to its max for the level and recompute the total and
 * verdict on the server, so the stored score always adds up.
 */
/** Share of each dimension's max a clip keeps when every structure step is at least partly there. */
export const STRUCTURE_FLOOR_PCT = 0.65;

/** True when every step of the level's structure is YES or PARTIAL (none missing). */
export function structureComplete(level: ContentLevel | null | undefined, structure: { step: string; present: string }[] | null | undefined) {
  if (!isContentLevel(level) || !structure?.length) return false;
  return CONTENT_LEVELS[level].structure.every((s) => {
    const found = structure.find((x) => x.step === s.key);
    return found?.present === 'YES' || found?.present === 'PARTIAL';
  });
}

export function normalizeScores<T extends { score: number }>(
  breakdown: Partial<Record<DimensionKey, T>>,
  level: ContentLevel | null | undefined,
  structure?: { step: string; present: string }[] | null
): { breakdown: Partial<Record<DimensionKey, T>>; total: number; verdict: string; floorApplied: boolean } {
  const max = dimensionMax(level);
  // Leniency: when the clip has every step of its level (even partly), no
  // dimension drops below 65% of its points — so a complete clip can pass
  // without chasing exact wording.
  const floor = structureComplete(level, structure);
  let floorApplied = false;
  const out: Partial<Record<DimensionKey, T>> = {};
  let total = 0;
  for (const key of Object.keys(max) as DimensionKey[]) {
    const e = breakdown[key];
    if (!e) continue;
    let raw = Number.isFinite(e.score) ? e.score : 0;
    if (floor && raw < max[key] * STRUCTURE_FLOOR_PCT) {
      raw = max[key] * STRUCTURE_FLOOR_PCT;
      floorApplied = true;
    }
    const score = Math.round(Math.min(max[key], Math.max(0, raw)) * 10) / 10;
    out[key] = { ...e, score };
    total += score;
  }
  total = Math.round(total * 10) / 10;
  return { breakdown: out, total, verdict: verdictForScore(total), floorApplied };
}

function levelRubric(def: ContentLevelDef) {
  return `LEVEL ${def.level} — ${def.name} (${def.name_th})
Goal: ${def.goal}
Expected structure: ${def.structure.map((s, i) => `${i + 1}. ${s.label}`).join(' → ')}
Expected CTA style: ${def.cta_th}
Dimension weights (total 100):
${def.dimensions.map((d) => `- ${d.key}: ${d.weight} pts — ${d.focus}`).join('\n')}`;
}

/** Rubric text for the prompt. level = null → AI decides the level first. */
export function creativeScoreRubricText(level: ContentLevel | null) {
  const head = `Creative Score = weighted sum of 7 dimensions, total 100 points (this is a pre-flight filter, NOT a performance guarantee).
Clips are scored against their Content Level (Content Video Framework): not every clip should sell — a clip is good when it does the job of its level.`;
  const tail = `Compliance/risk issues are reported separately as risk_flags — do NOT fold them into the score.
${SCORING_CALIBRATION}
Verdict thresholds: <55 REJECT, 55-69 REVISE, 70-84 READY TO TEST, 85+ PRIORITY TEST.`;
  if (level) {
    return `${head}
The team planned this clip as LEVEL ${level}. Score it ONLY against this level's rubric:

${levelRubric(CONTENT_LEVELS[level])}

${tail}`;
  }
  return `${head}
The team did not say which level this clip is. FIRST decide the level from the clip's intent (does it try to attract strangers, build trust with demo/proof, or close a sale with offer/urgency/hard CTA?), THEN score it against THAT level's rubric only.

${([1, 2, 3] as ContentLevel[]).map((l) => levelRubric(CONTENT_LEVELS[l])).join('\n\n')}

${tail}`;
}
