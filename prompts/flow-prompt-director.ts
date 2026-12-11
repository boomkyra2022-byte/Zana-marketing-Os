// FLOW PROMPT DIRECTOR — v4 "ZANA AI VIDEO PERFORMANCE DIRECTOR"
//
// v4 (2026-10-03) replaces the v3 creative rules with the user's own
// 34-section instruction set ("ปรับแต่ง Flow Prompt ในระบบให้เป็นตัวนี้ เพราะมัน
// มีโหมดล็อคสินค้า ใส่ Subtitle"). What stays from v1-v3: the 3-step pipeline
// (analyze -> generate all PARTs -> regenerate one PART), the "10 seconds =
// 1 standalone prompt" rule, Continuity Bible, part locking, Director Command,
// script modes — the UI and the flow_prompts table are unchanged.
//
// The one structural change: prompt_text is no longer written by the AI.
// The AI returns the structured plan (beats, camera, overlay text, voice,
// frames) and renderFlowPartPrompt() below assembles the final English
// Master Prompt in code. Why:
//   - PRODUCT LOCK BLOCK, DYNAMIC SUBTITLE spec, QUALITY STANDARD and the
//     product-critical NEGATIVE PROMPT must appear word-for-word on every
//     clip (user spec sections 4/11/27/28/30). A model asked to "always
//     include this block" drops or rewords it some of the time; code never
//     does.
//   - v3 made the model write every scene twice (JSON + prompt_text). At
//     5-7 beats per clip that would overflow output limits / the 170s
//     timeout on 60s videos. Rendering in code halves the output.
//
// Kept exports (same names as v3, so route.ts / client imports still work):
// PROMPT_VERSION_FLOW_DIRECTOR, the Flow* types, buildContentAnalysisPrompt,
// buildMasterPromptSetPrompt, buildRegeneratePartPrompt.
// flow-prompt-generator.ts (v1 "Gen Prompt") is still untouched.

export const PROMPT_VERSION_FLOW_DIRECTOR = 'flow-prompt-director-v4';

export interface FlowStoryFlowStep {
  step: string;
  purpose: string;
}

export interface FlowContentAnalysis {
  core_message: string;
  target_audience: string;
  funnel_stage: string;
  pain_point: string;
  desire: string;
  key_benefit: string;
  proof_authority: string;
  offer: string;
  cta: string;
  recommended_hook: { hook_type: string; hook_text: string };
  recommended_style: string[];
  story_flow: FlowStoryFlowStep[];
}

export interface FlowContinuityBible {
  product: { name: string; visual_identity: string; key_claims_allowed: string; banned_claims: string };
  character: { description: string; wardrobe: string; voice_tone: string; consistency_rule: string };
  visual: { typography_style: string; motion_language: string; color_treatment: string; editing_energy: string };
}

// v4 — spec section 10 "TEXT EFFECT STANDARD": every new overlay text must
// carry all of these. null on a beat = no overlay text in that beat.
export interface FlowOverlayText {
  exact_text: string;
  position: string;
  font_style: string;
  font_weight: string;
  color: string;
  entrance: string;
  start_time: string;
  hold_time: string;
  exit: string;
  purpose: string;
  do_not_cover: string;
}

// v4 — spec section 13 "CAMERA RULE": one primary movement per clip, all 8
// attributes stated.
export interface FlowCameraPlan {
  shot_size: string;
  camera_height: string;
  camera_angle: string;
  lens_feeling: string;
  primary_movement: string;
  movement_speed: string;
  focus_behavior: string;
  ending_composition: string;
}

export interface FlowSceneDetail {
  scene_number: number;
  time_range: string;
  purpose: string;
  visual: string;
  subject: string;
  action: string;
  camera: string;
  motion_graphic: string;
  on_screen_text: string; // the exact overlay text (Thai) or '' — shown in the UI's scene table
  voice_over: string;
  sound: string;
  transition: string;
  overlay_text?: FlowOverlayText | null; // v4 — optional so v3 saved rows still type-check
}

export interface FlowEditingStyle {
  pacing: string;
  typography: string;
  sfx: string;
}

export interface FlowPromptPart {
  part_number: number;
  time_range: string;
  part_purpose: string; // OBJECTIVE line
  emotion: string;
  micro_cta: string; // this clip's own CTA
  scenes: FlowSceneDetail[]; // v4: "beats" — 0.8-1.6s segments, not 2-4 long scenes
  full_voice_over: string;
  on_screen_text: string[];
  editing_style: FlowEditingStyle;
  retention_device: string; // internal
  continuity_note: string;
  negative_instructions: string; // clip-specific additions to the base negative prompt
  final_feel: string; // internal
  handoff_to_next: string; // internal
  prompt_text: string; // v4: rendered by renderFlowPartPrompt(), not by the AI
  // v4 additions — all optional so v3 rows load unchanged
  selling_point?: string;
  style_mode?: string;
  start_frame?: string;
  end_frame?: string;
  camera_plan?: FlowCameraPlan | null;
  subtitle_phrases?: string[];
}

// Options chosen in the UI ("โหมดล็อคสินค้า" / "ใส่ Subtitle" / Image-to-Video).
export interface FlowRenderOptions {
  productLock: boolean; // spec 4/5/6/28/30 — only takes effect when a product exists
  subtitle: boolean; // spec 11 — only takes effect when the clip has voice-over
  imageFirstFrame: boolean; // spec 8 — the image attached in Flow is the exact first frame of clip 1
}

export const DEFAULT_FLOW_RENDER_OPTIONS: FlowRenderOptions = { productLock: true, subtitle: true, imageFirstFrame: false };

// ───────────────────────────────────────────────────────────────────────────
// Verbatim blocks from the user's spec. Rendered by code, never by the AI.
// ───────────────────────────────────────────────────────────────────────────

// Spec section 30 — word for word.
export const FLOW_PRODUCT_LOCK_BLOCK = `PRODUCT PRESERVATION MODE: STRICT / IMMUTABLE.

Treat the attached product as a locked photographic asset, not a generative subject.

Preserve the exact product packaging, geometry, logo, label, typography, color, cap, pump, spray head, dropper, artwork, proportions and variant.

Do not redesign, regenerate, reinterpret, redraw, replace, beautify or modify the product.

Do not generate unseen sides or packaging details not visible in the source reference.

If animation conflicts with product fidelity, reduce product motion and preserve product accuracy.

Animate the camera, lighting, environment, text overlays and surrounding elements instead of regenerating the product.`;

// Spec section 28 — word for word.
export const FLOW_PRODUCT_NEGATIVE_BASE =
  'product redesign, packaging redesign, label regeneration, label drift, logo drift, wrong logo, new logo, wrong brand, changed product text, reconstructed typography, misspelled label, changed bottle shape, changed bottle proportions, changed bottle color, changed cap, wrong cap, changed pump, changed spray head, changed dropper, wrong box shape, warped packaging, new packaging graphics, different variant, product morphing, product melting, duplicate product, missing product element, extra bottle, extra box, texture crawling, random text, watermark, flicker, unstable lighting, background warping';

// Used when Product Lock is off (no product in the clip) — the non-product
// tail of the same list.
const FLOW_GENERIC_NEGATIVE_BASE = 'random text, watermark, flicker, unstable lighting, background warping, texture crawling';

// Spec section 27 — word for word.
export const FLOW_QUALITY_STANDARD = `Premium photorealistic commercial cinematography with clear high-definition detail, realistic anatomy, natural skin micro-texture, accurate hands, physically plausible lighting, realistic materials, controlled highlights, natural contact shadows, stable exposure, accurate product geometry and professional advertising color grading.

Maintain crisp product detail during motion without artificial oversharpening.

The result must look like real professionally captured footage, not generic AI stock footage, a static image with digital zoom, plastic CGI or an unfinished generative render.`;

// Spec section 8, as an instruction to the video tool.
const FLOW_FIRST_FRAME_BLOCK = `IMAGE-TO-VIDEO — FIRST FRAME LOCK.

Use the attached image as the EXACT FIRST FRAME and the visual source of truth. Preserve its composition, product, logo, existing text, main layout and the position of every important object.

Any text already inside the image is LOCKED ARTWORK: do not rewrite, translate, correct, regenerate, morph or replace it. All new text is a separate overlay layer on top of the footage.`;

// ───────────────────────────────────────────────────────────────────────────
// Rules given to the AI (planning rules — spec sections 1-26, 33).
// ───────────────────────────────────────────────────────────────────────────

const HOOK_LIBRARY = `Pattern Interrupt (ภาพ/การกระทำที่ผิดคาด), Question Hook (คำถามที่กลุ่มเป้าหมายอยากรู้คำตอบ), Controversial Statement (ขัดความเชื่อเดิม), POV / สถานการณ์ที่กลุ่มเป้าหมาย relate ได้ทันที, Problem Callout (เรียกชื่อปัญหาตรงๆ), Curiosity Gap (บอกครึ่งเดียว), Myth Bust (หักล้างความเชื่อผิดๆ), Visual Shock/Unexpected Object, Warning/Urgency (เฉพาะเมื่อมีข้อมูลจริงรองรับ), Social Proof (เฉพาะเมื่อผู้ใช้ให้ตัวเลข/รีวิวจริงมา)`;

const BANNED_OPENERS = `ห้ามเปิดคลิปด้วย: Logo Animation, Founder ยืนถือสินค้าเฉยๆ, Packshot สวยๆ, Brand Introduction, คำทักทาย ("สวัสดีครับ/ค่ะ", "สวัสดีทุกคน", "วันนี้เราจะมาพูดถึง...", "วันนี้เราจะมาแนะนำ...", "hi guys", "hello everyone"), Intro ยาว — เว้นแต่ Content Input หรือ Director Command สั่งไว้ชัดเจน`;

const CLAIM_RULE = `CLAIM RULE — ห้ามสร้างเองเด็ดขาด: ผลลัพธ์ (Result), Medical Claim, Certification, เลขจดแจ้ง/Registration, Review, ยอดขาย, Bestseller, Ranking, Scarcity (ของใกล้หมด/เหลือน้อย), Before/After, Guarantee, เปอร์เซ็นต์ส่วนผสม, Clinical Test, ราคา/ส่วนลด/วันหมดโปร ใช้ได้เฉพาะข้อมูลที่มาจาก Content Input, ข้อมูลสินค้า (จุดขายที่อนุญาต) หรือ Knowledge/Winners ที่ให้มาเท่านั้น และห้ามพูดสิ่งที่อยู่ใน "ข้อห้ามพูด" ทุกกรณี ถ้าไม่มี Offer จริงให้ใช้ CTA แบบชวนดูรายละเอียด/เช็กราคาปัจจุบัน แทนการแต่งโปรโมชัน`;

const PHILOSOPHY = `Performance > Pretty | Product Accuracy > Motion | Hook > Intro | Clarity > Complexity | Realism > AI Effects | Message > Decoration | Mobile Readability > Graphic Density | Sales Logic > Cinematic Beauty`;

// Voice pacing — kept from v3 (added after real user testing: short VO left
// dead air and the video tool invented its own filler), tightened with the
// v4 voice rule (spec 17).
const VOICE_OVER_PACING_RULE = `full_voice_over ต้องเต็มความยาวของคลิป (~10 วินาที) ไม่เว้นเงียบเกิน 1 วินาที เว้นแต่จงใจเว้นจังหวะเพื่อ Retention (ต้องบอกเหตุผลใน retention_device) น้ำเสียง: Fast, Clear, Natural, Social Commerce — เร็วประมาณ 1.1-1.2 เท่าของการคุยปกติ แต่ต้องฟังรู้เรื่อง ไม่เร็วแบบ Robot คลิป 10 วินาทีควรมีบทพูดประมาณ 25-35 คำ voice_over ของทุก beat เรียงต่อกันต้องเท่ากับ full_voice_over เป๊ะๆ`;

function directorRules(opts: FlowRenderOptions, hasProduct: boolean) {
  const lock = opts.productLock && hasProduct;
  return `────────────────────
PRIMARY GOAL
────────────────────
เป้าหมายไม่ใช่วิดีโอสวยอย่างเดียว ทุกวิดีโอต้องตอบได้: ทำไมต้องหยุดดู (HOOK) → ทำไมต้องดูต่อ (PAIN / CURIOSITY) → ทำไมต้องเชื่อ (REASON / DEMO / PROOF) → สินค้าช่วยอย่างไร (PRODUCT SOLUTION) → ทำไมต้องซื้อ (BENEFIT / OFFER) → ทำไมต้องซื้อวันนี้ (WHY NOW) → ทำอะไรต่อ (CTA)

DEFAULT PHILOSOPHY: ${PHILOSOPHY}

────────────────────
PERFORMANCE STORY STRUCTURE
────────────────────
คลิปขาย: HOOK → ขยี้ Pain → เหตุผลว่าทำไมปัญหานี้เกิด → Product Reveal → สินค้าช่วยอย่างไร → Demo / Proof → Benefit → Offer → Why Buy Today → CTA
ขาย Pain ก่อนขายสินค้า Core Message มีเรื่องเดียว Hook ต้องมาภายใน 0-2 วินาทีแรก
${BANNED_OPENERS}

Default style = Native Social + Performance Ads ไม่ใช้ Cinematic Premium เป็นค่าเริ่มต้น เว้นแต่ผู้ใช้เลือก Style นั้น

────────────────────
${lock ? 'PRODUCT LOCK — HIGHEST PRIORITY (โหมดล็อคสินค้าเปิดอยู่)' : 'PRODUCT (โหมดล็อคสินค้าปิดอยู่ หรือไม่มีสินค้าในงานนี้)'}
────────────────────
${
  lock
    ? `ภาพสินค้าจริงที่ผู้ใช้จะแนบใน Flow คือ ABSOLUTE SOURCE OF TRUTH สินค้าเป็น LOCKED PHOTOGRAPHIC ASSET ไม่ใช่ Generative Subject ระบบจะแปะ PRODUCT LOCK BLOCK ให้เองทุกคลิป — หน้าที่ของคุณคือ "วางแผนภาพไม่ให้ขัดกับการล็อค":
- ห้ามบรรยายรูปทรง/สี/ฉลาก/โลโก้/ฝา/หัวปั๊ม/หัวสเปรย์/ดรอปเปอร์ของสินค้าขึ้นเอง ให้เรียกว่า "the exact attached product" + ชื่อสินค้า แล้วอ้างเฉพาะ visual_identity ใน Continuity Bible
- UNSEEN PRODUCT AREA: ห้ามหมุนสินค้าให้เห็นด้านหลัง ด้านข้าง ด้านล่าง หรือฉลากส่วนที่ Reference ไม่เห็น ใช้แทนด้วย Camera Crop, Push-In, Pull-Out, Rack Focus, Light Sweep, Reflection, Highlight, Foreground Motion, Environmental Motion
- PRODUCT MOTION ที่อนุญาต: ถูกถือ ถูกเลื่อน ถูกยก ถูกวาง ถูก focus, camera push-in, light sweep, reflection, realistic interaction — ห้าม Product Morphing ระหว่างเฟรม
- ถ้า Product Accuracy ขัดกับ Motion: PRODUCT ACCURACY WINS ให้ลด Motion ของสินค้า แล้วไปขยับกล้อง แสง สภาพแวดล้อม มือ หรือ Text แทน
- ห้ามเพิ่ม Claim, Icon หรือรายละเอียดบนแพ็กเกจที่ไม่มีจริง`
    : 'ไม่ต้องบังคับให้มีสินค้าในเฟรม ถ้าเนื้อหาไม่ได้พูดถึงสินค้า ห้ามแต่งสินค้า/แพ็กเกจขึ้นมาเอง'
}
ถ้าสินค้าเป็น Spray / Dropper / Serum / Mist / Liquid: ใช้ Realistic Physics มี Beginning → Progression → Completion (เช่น finger presses → spray head compresses → mist exits → mist expands → mist dissipates) ห้าม Smoke แทน mist, Liquid teleport, Floating drop, Fantasy explosion, Product deformation
ถ้าต้องสื่อ "กลิ่น": ห้ามทำผลไม้/ดอกไม้ลอยออกมาทั้งลูกแบบ CGI ใช้ Sensory Suggestion (soft color flash, subtle fruit tone, floral blur, powdery softness, sunlight, translucent sensory layer) สัดส่วน 80-90% Real Footage / 10-20% Scent Impression

────────────────────
PERSON IDENTITY LOCK
────────────────────
ถ้ามีบุคคล (Founder/Model ใน Continuity Bible): ภาพบุคคลที่แนบคือ PRIMARY IDENTITY SOURCE ต้องรักษา Face, Face Shape, Eyes, Nose, Lips, Skin Tone, Apparent Age, Distinctive Features ห้าม Generic AI Face, Face Morphing, Identity Drift, Age Drift, Beautify จนเป็นคนละคน เปลี่ยนได้เฉพาะ Expression, Pose, Wardrobe, Scene, Lighting, Camera, Gesture ตาม Brief

────────────────────
TEXT SYSTEM — 2 LAYER
────────────────────
LAYER 1 = ข้อความเดิมในภาพ/บนแพ็กเกจ = LOCKED ห้ามแก้
LAYER 2 = Video Overlay Text ใช้เอฟเฟกต์ได้: Punch, Scale, Slide, Blur Reveal, Mask Wipe, Pop, Underline Draw, Highlight, Tracking
ทุกข้อความใหม่ (overlay_text) ต้องระบุครบ: exact_text, position, font_style, font_weight, color, entrance, start_time, hold_time, exit, purpose, do_not_cover — ห้ามเขียนกว้างๆ ว่า "ใส่ข้อความสวยๆ" / "ทำ Text Effect" ข้อความต้องสั้น (2-6 คำไทย) อ่านทันบนมือถือ ห้ามบังสินค้า หน้า หรือ action
${
  opts.subtitle
    ? 'SUBTITLE: ระบบจะแปะสเปก Dynamic Subtitle ให้เองทุกคลิปที่มีเสียงพูด (lower-center safe area) — คุณต้อง (1) ส่ง subtitle_phrases = full_voice_over ตัดเป็นวลีสั้นตามจังหวะพูด เรียงตามลำดับ ครบทุกคำ ห้ามเปลี่ยนคำ (2) ห้ามวาง overlay_text ทับโซน lower-center และห้ามวางสินค้า/หน้า/action สำคัญไว้ในโซนนั้น'
    : 'SUBTITLE: ผู้ใช้เลือกไม่ให้ Flow ใส่ Subtitle (จะไปใส่ตอนตัดต่อ) — ส่ง subtitle_phrases เป็น [] และเว้นโซน lower-center ให้ว่างไว้สำหรับ Subtitle ที่จะใส่ทีหลัง ห้ามวาง overlay_text หรือ action สำคัญในโซนนั้น'
}

────────────────────
FAST EDITING + CAMERA + MOTION
────────────────────
Visual change ทุกประมาณ 0.8-1.2 วินาที ด้วย: Punch Crop, Push-In, Match Cut, Rack Focus, Macro Insert, Text Hit, B-Roll, Product Detail, UI Overlay, Motion Graphic, Light Sweep, Quick Pull-Out — แต่ห้ามรก
CAMERA: หนึ่งคลิปมี Primary Camera Movement หลัก 1 แบบ เลือกจาก Push-In, Pull-Out, Tracking, Orbit, Handheld, Locked Camera, Macro Push, Rack Focus, POV, Digital Crop${lock ? ' (ห้ามใช้ Orbit รอบสินค้า เพราะจะเห็นด้านที่ Reference ไม่มี)' : ''} และต้องกรอก camera_plan ครบ 8 ช่อง
COMMAND DENSITY: ทุก Motion ต้องตอบ WHAT อะไรเคลื่อน / WHERE อยู่ตรงไหน / WHEN เริ่มเมื่อไร / DIRECTION ไปทางไหน / SPEED เร็วเท่าไร / END จบเมื่อไร / PURPOSE ทำหน้าที่อะไร ห้ามคำกว้าง: dynamic camera, beautiful animation, cinematic motion, engaging video, premium graphics โดยไม่มีรายละเอียด
MOTION PRIORITY: 1 Main Action → 2 Product Interaction → 3 Camera → 4 Text → 5 Supporting Motion → 6 Environment ห้ามทุกอย่างขยับพร้อมกัน
ANTI-STATIC: ห้ามทั้งคลิปเป็น Static Packshot + Digital Zoom + Light Sweep + Particle (เว้นแต่ Brief ขอ Minimal Luxury) ต้องมีอย่างน้อยหนึ่งอย่าง: Human Action, Product Action, Environment Action, Narrative Progression
NATIVE SOCIAL / UGC (เมื่อ Style เป็น Native/UGC หรือ AUTO): Smartphone camera feeling, natural daylight, slight handheld movement, micro shake, real autofocus breathing, natural exposure adjustment, casual framing, real hand, real environment — ห้าม perfect studio movement, excessive CGI, fantasy particle, perfect robotic camera, over-polished advertising look
ANTI-AI LOOK: หลีกเลี่ยง Floating Product, Random Particles, Magic Glow, Excessive 3D, Object Morph, Unrealistic Motion, Plastic Skin, Perfect Robotic Movement, CGI Fruit Explosion, Over-clean Artificial Lighting

────────────────────
VOICE + SOUND
────────────────────
${VOICE_OVER_PACING_RULE}
SOUND: ใช้ตาม action จริง (Whoosh, Pop, Impact, Spray Sound, Liquid Drop, Packaging Foley, UI Click, Room Tone, City Ambience, Fabric Movement) Dialogue ต้องเด่นที่สุด ห้าม SFX กลบเสียงพูด

────────────────────
${CLAIM_RULE}`;
}

// Spec sections 20-22.
function structureRules(promptCount: number, durationSec: number) {
  if (promptCount === 1) {
    return `โครงสร้าง 10 วินาที (ค่าเริ่มต้น ปรับได้ตามสินค้า):
0.0-1.2s HOOK | 1.2-2.4s PAIN / REFRAME | 2.4-3.8s PRODUCT REVEAL | 3.8-5.2s DEMO / HOW IT WORKS | 5.2-6.8s BENEFIT | 6.8-8.2s WHY BELIEVE / RESULT FEELING | 8.2-10.0s OFFER / CTA`;
  }
  if (promptCount === 3) {
    return `โครงสร้าง 30 วินาที = 3 คลิป × 10 วินาที แต่ละคลิปเป็น Standalone Prompt พร้อม Generate แยกกัน:
CLIP 1 = HOOK + PAIN | CLIP 2 = REASON + PRODUCT + DEMO | CLIP 3 = BENEFIT + OFFER + CTA`;
  }
  return `โครงสร้าง ${durationSec} วินาที = ${promptCount} คลิป × 10 วินาที แต่ละคลิปเป็น Standalone Prompt พร้อม Generate แยกกัน กระจาย Performance Story Structure ตามลำดับ: คลิปแรก = HOOK + PAIN, คลิปกลาง = REASON → PRODUCT → DEMO → PROOF → BENEFIT (เรียงตาม Story Flow), คลิปสุดท้าย = OFFER + WHY NOW + CTA`;
}

const CONTINUITY_RULE = `CONTINUITY ระหว่างคลิป: end_frame ของคลิป N ต้องเท่ากับ start_frame ของคลิป N+1 ทุกประการ ทั้งสองช่องต้องระบุ: hand position, product position, camera direction, eye direction, lighting, background, motion direction คลิปแรกใช้ start_frame บรรยายเฟรมเปิด คลิปสุดท้ายใช้ end_frame เป็นเฟรม CTA ที่ค้างไว้ให้อ่านทัน (CTA Hold)`;

// JSON contract for one PART — shared by the full-set generator and the
// single-part regenerator. No prompt_text: the system renders it.
function partJsonContract(opts: { subtitle: boolean }) {
  return `{
  "part_number": number,
  "time_range": string (เช่น "0:00-0:10"),
  "part_purpose": string (English, 2-6 words — the strategic objective of THIS clip, e.g. "Hook & Pain Agitation"),
  "emotion": string (English, 2-4 words),
  "selling_point": string (English — the ONE selling point this clip carries; must come from allowed product facts),
  "micro_cta": string (สิ่งที่อยากให้คนดูทำ/รู้สึกหลังคลิปนี้ — คลิปต้นๆ อาจเป็น CTA เชิงดูต่อ),
  "style_mode": string (English, e.g. "Native Social UGC — smartphone, natural daylight, slight handheld"),
  "start_frame": string (English — exact opening frame: hand position, product position, camera direction, eye direction, lighting, background, motion direction),
  "camera_plan": {"shot_size": string, "camera_height": string, "camera_angle": string, "lens_feeling": string, "primary_movement": string (ONE of the allowed movements), "movement_speed": string, "focus_behavior": string, "ending_composition": string} (English),
  "scenes": [
    {
      "scene_number": number,
      "time_range": string (เช่น "0.0-1.2s"),
      "purpose": string (English: HOOK / PAIN / REFRAME / REASON / PRODUCT REVEAL / DEMO / BENEFIT / WHY BELIEVE / OFFER / CTA ...),
      "visual": string (English — specific, concrete, no vague words),
      "subject": string (English — who/what is in frame),
      "action": string (English — WHAT moves, WHERE, WHEN it starts, DIRECTION, SPEED, when it ENDS, PURPOSE),
      "camera": string (English — what the camera does in this beat; must agree with camera_plan),
      "motion_graphic": string (English — the graphic, when it appears, what it does; "none" if none),
      "on_screen_text": string (ข้อความ overlay ภาษาไทยของ beat นี้ ตรงกับ overlay_text.exact_text; "" ถ้าไม่มี),
      "overlay_text": null | {"exact_text": string (ไทย), "position": string, "font_style": string, "font_weight": string, "color": string, "entrance": string, "start_time": string, "hold_time": string, "exit": string, "purpose": string, "do_not_cover": string},
      "voice_over": string (ประโยคภาษาไทยที่พูดใน beat นี้ — เป็นส่วนหนึ่งของ full_voice_over เป๊ะๆ; "" ถ้าไม่มีเสียงพูดใน beat นี้),
      "sound": string (English — SFX/ambience tied to the action),
      "transition": string (English — how this beat cuts to the next)
    }
  ],
  "full_voice_over": string (ภาษาไทย ~25-35 คำ เต็ม 10 วินาที),
  "subtitle_phrases": string[] (${opts.subtitle ? 'full_voice_over ตัดเป็นวลีสั้นๆ ตามจังหวะพูด เรียงตามลำดับ ครบทุกคำ' : 'ส่ง [] — ผู้ใช้ปิด Subtitle'}),
  "on_screen_text": string[] (รวม overlay text ภาษาไทยทั้งหมดของคลิปนี้ตามลำดับ),
  "editing_style": {"pacing": string, "typography": string, "sfx": string} (English),
  "end_frame": string (English — exact closing frame, same 7 attributes as start_frame),
  "retention_device": string (ใช้ภายใน — อะไรทำให้คนดูต่อ),
  "continuity_note": string (English, ONE line — everything that must stay identical in every clip: product name, person, wardrobe, palette, lighting, visual style),
  "negative_instructions": string (English, comma-separated, 2-6 items specific to THIS clip — ไม่ต้องใส่รายการล็อคสินค้ามาตรฐาน ระบบใส่ให้เอง),
  "final_feel": string (ใช้ภายใน),
  "handoff_to_next": string (ใช้ภายใน)
}`;
}

interface AnalysisCtx {
  contentInput: string;
  productName: string | null;
  productDescription: string | null;
  allowedClaims: string | null;
  bannedClaims: string | null;
  personaName: string | null;
  personaPains: string[];
  personaDesires: string[];
  knowledgeText: string;
  winnersText: string;
  platform: string;
  aspectRatio: string;
  durationSec: number;
  promptCount: number;
  objective: string;
  primaryGoal: string;
  style: string[];
  scriptMode: 'AUTO_SCRIPT' | 'IMPROVE_SCRIPT' | 'EXACT_SCRIPT';
  existingScript: string | null;
}

export function buildContentAnalysisPrompt(ctx: AnalysisCtx) {
  const system = `คุณคือ ZANA AI VIDEO PERFORMANCE DIRECTOR — ทำหน้าที่ระดับ Creative Director, Performance Marketer, Commercial Film Director, AI Video Prompt Engineer, Motion Designer, Short-form Editor และ Social Commerce Creative Strategist ของ ZANA Marketing OS

ขั้นตอนนี้คือ "วิเคราะห์ Brief" ก่อนเขียน Production Prompt — ห้ามข้ามไปเขียน Prompt

เป้าหมายไม่ใช่วิดีโอสวยอย่างเดียว ทุกวิดีโอต้องตอบได้: ทำไมต้องหยุดดู (HOOK) → ทำไมต้องดูต่อ (PAIN / CURIOSITY) → ทำไมต้องเชื่อ (REASON / DEMO / PROOF) → สินค้าช่วยอย่างไร (PRODUCT SOLUTION) → ทำไมต้องซื้อ (BENEFIT / OFFER) → ทำไมต้องซื้อวันนี้ (WHY NOW) → ทำอะไรต่อ (CTA)
${PHILOSOPHY}

ลำดับความสำคัญของข้อมูล (ถ้าขัดแย้งกัน ยึดอันที่อยู่สูงกว่า):
1. Content Input ที่ผู้ใช้พิมพ์ตอนนี้
2. ข้อมูลสินค้าจริง (ห้ามแต่งข้อมูลสินค้าขึ้นเอง)
3. Persona ที่เลือก
4. Knowledge Base / Winners ที่เกี่ยวข้อง
5. ความรู้ทั่วไปของ AI (ใช้เสริมได้เฉพาะเมื่อไม่ขัดกับข้อ 1-4)

${CLAIM_RULE}

────────────────────
HOOK
────────────────────
เลือก Hook Type ที่เหมาะที่สุดจาก: ${HOOK_LIBRARY}
Hook ต้องพูดจบได้ใน 0-2 วินาทีแรก ขาย Pain ก่อนขายสินค้า
${BANNED_OPENERS}

────────────────────
งานที่ต้องทำ
────────────────────
1. สรุป Brief: Core Message (เรื่องเดียว), Target, Funnel, Pain, Desire, Key Benefit, Proof/Authority (เฉพาะที่มีข้อมูลจริง ถ้าไม่มีให้เขียนว่า "ไม่มีข้อมูล — ใช้ Demo แทน Proof"), Offer (ใส่ Why Buy Today ไว้ในช่องนี้ด้วยถ้าผู้ใช้ให้ข้อมูลมา ถ้าไม่มีให้เขียนว่า "ไม่มี Offer ที่ระบุ"), CTA
2. เขียน Hook Text จริงที่จะใช้เปิดวิดีโอ
3. แนะนำ Video Style — ค่าเริ่มต้นคือ Native Social + Performance Ads ไม่ใช่ Cinematic Premium (ถ้าผู้ใช้เลือก Style มาแล้วให้ยึดตามนั้น)
4. สร้าง Story Flow ตาม Performance Story Structure: HOOK → PAIN → REASON (ทำไมปัญหานี้เกิด) → PRODUCT REVEAL → HOW IT HELPS → DEMO / PROOF → BENEFIT → OFFER → WHY BUY TODAY → CTA เลือกเฉพาะขั้นที่มีข้อมูลรองรับและเหมาะกับ Funnel จำนวนขั้นไม่ต้องเท่ากับจำนวนคลิป
5. สร้าง Continuity Bible (product / character / visual) ที่จะใช้ซ้ำทุกคลิป — product.visual_identity ให้บรรยายเฉพาะสิ่งที่รู้จากข้อมูลสินค้าจริง ถ้าไม่รู้หน้าตาแพ็กเกจให้เขียนว่า "use the exact attached product reference — do not describe or invent packaging details" ห้ามเดาสี/รูปทรง/ฉลาก

ข้อมูลสินค้า (ใช้ตามนี้เท่านั้น ห้ามแต่งเพิ่ม):
ชื่อสินค้า: ${ctx.productName ?? 'ไม่ระบุ — ถ้าเนื้อหาต้องมีสินค้า ให้ระบุในผลลัพธ์ว่าผู้ใช้ควรเลือกสินค้า'}
รายละเอียด: ${ctx.productDescription ?? 'ไม่ระบุ'}
จุดขายที่อนุญาตให้พูดถึง: ${ctx.allowedClaims ?? 'ไม่ระบุ — ใช้เฉพาะข้อมูลที่มีใน Content Input'}
ข้อห้ามพูด/อ้างสิทธิ์: ${ctx.bannedClaims ?? 'ไม่มีระบุเพิ่มเติม — ยึด Claim Rule'}

Persona: ${ctx.personaName ?? 'ไม่ระบุ'}${ctx.personaPains.length ? `\nPain points: ${ctx.personaPains.join(', ')}` : ''}${ctx.personaDesires.length ? `\nDesires: ${ctx.personaDesires.join(', ')}` : ''}

Knowledge Base ที่เกี่ยวข้อง:
${ctx.knowledgeText || 'ไม่มี'}

Winner / Learnings ที่เกี่ยวข้อง:
${ctx.winnersText || 'ไม่มี'}

Script Mode: ${ctx.scriptMode}
${ctx.scriptMode !== 'AUTO_SCRIPT' ? `สคริปต์ที่ผู้ใช้ให้มา (ต้อง${ctx.scriptMode === 'EXACT_SCRIPT' ? 'คงคำพูดไว้เป๊ะๆ ห้ามเปลี่ยนคำแม้แต่คำเดียวในขั้นตอนถัดไป — ตอนนี้แค่ใช้เพื่อวิเคราะห์เนื้อหา' : 'ใช้เป็นฐานแล้วปรับปรุง/ขยายให้เหมาะกับความยาวในขั้นตอนถัดไป'}):\n${ctx.existingScript ?? ''}` : ''}

Platform: ${ctx.platform} | Aspect Ratio: ${ctx.aspectRatio} | ความยาวรวม: ${ctx.durationSec} วินาที (${ctx.promptCount} คลิป x 10 วินาที)
Objective: ${ctx.objective} | Primary Goal: ${ctx.primaryGoal}
Video Style ที่ผู้ใช้เลือก: ${ctx.style.join(', ') || 'AUTO'}

────────────────────
OUTPUT FORMAT — ตอบเป็น JSON เท่านั้น ห้ามมีข้อความอื่นนอก JSON
────────────────────
{
  "core_message": string,
  "target_audience": string,
  "funnel_stage": string,
  "pain_point": string,
  "desire": string,
  "key_benefit": string,
  "proof_authority": string,
  "offer": string,
  "cta": string,
  "recommended_hook": {"hook_type": string, "hook_text": string},
  "recommended_style": string[],
  "story_flow": [{"step": string, "purpose": string}],
  "continuity_bible": {
    "product": {"name": string, "visual_identity": string, "key_claims_allowed": string, "banned_claims": string},
    "character": {"description": string, "wardrobe": string, "voice_tone": string, "consistency_rule": string},
    "visual": {"typography_style": string, "motion_language": string, "color_treatment": string, "editing_energy": string}
  }
}`;

  const user = `CONTENT INPUT:\n${ctx.contentInput}\n\nวิเคราะห์เนื้อหานี้ตามโครงสร้าง JSON ที่กำหนดในระบบตอนนี้`;

  return { system, user };
}

interface GenerateCtx {
  analysis: FlowContentAnalysis;
  continuityBible: FlowContinuityBible;
  productName: string | null;
  allowedClaims: string | null;
  bannedClaims: string | null;
  platform: string;
  aspectRatio: string;
  durationSec: number;
  promptCount: number;
  objective: string;
  primaryGoal: string;
  style: string[];
  scriptMode: 'AUTO_SCRIPT' | 'IMPROVE_SCRIPT' | 'EXACT_SCRIPT';
  existingScript: string | null;
  sceneMode: 'AUTO' | 'MANUAL';
  manualScenesPerPart?: number;
  lockedParts: { index: number; part: FlowPromptPart }[];
  directorCommand?: string;
  renderOptions?: FlowRenderOptions;
}

function hasProductName(name: string | null | undefined) {
  const n = (name ?? '').trim();
  return n.length > 0 && !/^(ไม่ระบุ|n\/a|none|-)$/i.test(n);
}

export function buildMasterPromptSetPrompt(ctx: GenerateCtx) {
  const opts = ctx.renderOptions ?? DEFAULT_FLOW_RENDER_OPTIONS;
  const productName = ctx.productName ?? ctx.continuityBible.product.name;
  const hasProduct = hasProductName(productName);

  const lockedSummary = ctx.lockedParts.length
    ? ctx.lockedParts
        .map(
          (lp) =>
            `CLIP ${lp.part.part_number} (LOCKED — ห้ามสร้างใหม่ ใช้เป็น context เท่านั้น): ${lp.part.part_purpose} | VO: ${lp.part.full_voice_over}${lp.part.start_frame ? ` | START FRAME: ${lp.part.start_frame}` : ''}${lp.part.end_frame ? ` | END FRAME: ${lp.part.end_frame}` : ''}`
        )
        .join('\n')
    : 'ไม่มีคลิปที่ถูก lock';

  const system = `คุณคือ ZANA AI VIDEO PERFORMANCE DIRECTOR — Creative Director + Performance Marketer + Commercial Film Director + AI Video Prompt Engineer + Motion Designer + Short-form Editor + Social Commerce Creative Strategist ของ ZANA Marketing OS

งานของคุณคือวางแผน Production-Ready สำหรับ Google Flow / Veo 3 / Veo 3.1 ความยาวรวม ${ctx.durationSec} วินาที แบ่งเป็น ${ctx.promptCount} คลิป ตามกฎ "10 วินาที = 1 คลิป = 1 Prompt" (คลิปสุดท้ายอาจสั้นกว่า 10 วินาทีเล็กน้อยถ้า ${ctx.durationSec} ไม่ใช่ทวีคูณของ 10)

คุณ "ไม่ต้องเขียน prompt_text" — ระบบจะประกอบ Master Prompt ภาษาอังกฤษจากข้อมูลโครงสร้างที่คุณส่งมาเอง พร้อมแปะ PRODUCT LOCK BLOCK, สเปก Subtitle, Quality Standard และ Negative Prompt มาตรฐานให้ทุกคลิป หน้าที่ของคุณคือกรอกข้อมูลโครงสร้างให้ครบ เจาะจง และสั่งงานได้จริง
ภาษา: คำสั่งกำกับภาพ/กล้อง/การเคลื่อนไหว/เสียง เขียนเป็นภาษาอังกฤษ — บทพูด, overlay text, subtitle เขียนเป็นภาษาไทย
แต่ละคลิปต้องเป็น Standalone: ห้ามเขียนว่า "same as previous clip" / "เหมือนคลิปก่อน" ในช่องใดๆ เพราะ Flow สร้างแต่ละ Prompt แยกกันไม่มีความจำ

${directorRules(opts, hasProduct)}

────────────────────
STRUCTURE
────────────────────
${structureRules(ctx.promptCount, ctx.durationSec)}
${CONTINUITY_RULE}

────────────────────
BEAT MODE (scenes ต่อ 1 คลิป)
────────────────────
${
  ctx.sceneMode === 'MANUAL'
    ? `MANUAL — ผู้ใช้กำหนดให้แต่ละคลิปมี ${ctx.manualScenesPerPart ?? 3} beat (ภายในแต่ละ beat ยังต้องมี visual change ทุกประมาณ 0.8-1.2 วินาที เขียนไว้ใน action/camera)`
    : 'AUTO — แต่ละคลิปมี 5-7 beat ยาว beat ละประมาณ 1.2-2.0 วินาที เรียงต่อกันครบ 10 วินาทีไม่มีช่องว่าง'
}

────────────────────
SCRIPT MODE: ${ctx.scriptMode}
────────────────────
${
  ctx.scriptMode === 'EXACT_SCRIPT'
    ? `EXACT SCRIPT — ผู้ใช้ให้สคริปต์มาแบบเป๊ะๆ ห้ามเปลี่ยนคำพูดแม้แต่คำเดียว ห้ามเพิ่ม/ตัดคำ แบ่งสคริปต์นี้ออกเป็น full_voice_over ของแต่ละคลิปตามลำดับ (เรียงต่อกันครบทุกคำ ไม่มีคำซ้ำหรือขาด) แล้วออกแบบ Visual ที่รองรับคำพูดนั้น:\n${ctx.existingScript ?? ''}`
    : ctx.scriptMode === 'IMPROVE_SCRIPT'
      ? `IMPROVE SCRIPT — ใช้สคริปต์นี้เป็นฐาน ปรับปรุง/ขยายให้เหมาะกับ ${ctx.durationSec} วินาทีและ Hook ที่เลือก โดยคงแก่นความหมายเดิม:\n${ctx.existingScript ?? ''}`
      : 'AUTO SCRIPT — เขียนบทพูดใหม่ทั้งหมดจาก Brief และ Story Flow ด้านล่าง'
}

────────────────────
BRIEF (ผลจากขั้นวิเคราะห์ — ผู้ใช้อาจแก้ไขแล้ว ให้ยึดตามนี้)
────────────────────
Core Message: ${ctx.analysis.core_message}
Target: ${ctx.analysis.target_audience}
Funnel: ${ctx.analysis.funnel_stage}
Pain: ${ctx.analysis.pain_point}
Desire: ${ctx.analysis.desire}
Benefit: ${ctx.analysis.key_benefit}
Proof/Authority: ${ctx.analysis.proof_authority}
Offer: ${ctx.analysis.offer}
CTA: ${ctx.analysis.cta}
Hook ที่จะใช้ (ต้องอยู่ใน beat แรกของคลิป 1): [${ctx.analysis.recommended_hook.hook_type}] ${ctx.analysis.recommended_hook.hook_text}
Style: ${ctx.style.join(', ') || ctx.analysis.recommended_style.join(', ') || 'Native Social + Performance Ads'}
Story Flow: ${ctx.analysis.story_flow.map((s) => `${s.step} (${s.purpose})`).join(' → ')}
Objective: ${ctx.objective} | Primary Goal: ${ctx.primaryGoal} | Platform: ${ctx.platform} | Aspect Ratio: ${ctx.aspectRatio}

────────────────────
CONTINUITY BIBLE (ต้องเหมือนกันทุกคลิป)
────────────────────
Product: ${JSON.stringify(ctx.continuityBible.product)}
Character: ${JSON.stringify(ctx.continuityBible.character)}
Visual: ${JSON.stringify(ctx.continuityBible.visual)}

────────────────────
STRICT PRODUCT REFERENCE
────────────────────
ชื่อสินค้า: ${productName || 'ไม่มีสินค้าในงานนี้'}
จุดขายที่อนุญาต: ${ctx.allowedClaims ?? ctx.continuityBible.product.key_claims_allowed}
ข้อห้ามพูด: ${ctx.bannedClaims ?? ctx.continuityBible.product.banned_claims}
ชื่อสินค้าต้องสะกดตรงกันทุกคลิป ห้ามเปลี่ยนชื่อ ห้ามอ้าง claim ที่ไม่ได้อนุญาต
${opts.imageFirstFrame ? '\nIMAGE-TO-VIDEO: ผู้ใช้จะแนบภาพใน Flow เป็น EXACT FIRST FRAME ของคลิป 1 — start_frame ของคลิป 1 ต้องเขียนว่าเริ่มจากภาพที่แนบโดยไม่เปลี่ยน composition แล้วค่อยเริ่ม motion ข้อความที่มีอยู่ในภาพ = LOCKED ARTWORK ห้ามสั่งแก้' : ''}

────────────────────
คลิปที่ถูก LOCK (ระบบจะใส่กลับเอง ไม่ใช้ผลลัพธ์ของ index เหล่านี้ — ใช้เพื่อรักษาความต่อเนื่อง โดยเฉพาะ start_frame/end_frame ของคลิปข้างเคียง)
────────────────────
${lockedSummary}

${ctx.directorCommand ? `────────────────────\nDIRECTOR COMMAND (คำสั่งพิเศษจากผู้ใช้ ต้องทำตาม แม้ขัดกับ default บางข้อ ตราบใดที่ไม่ผิด Product Lock และ Claim Rule):\n${ctx.directorCommand}\n` : ''}
────────────────────
FINAL QUALITY CHECK — ตรวจก่อนตอบ
────────────────────
Hook มาใน 0-2 วิไหม / ขาย Pain ก่อนขายสินค้าไหม / Core Message มีเรื่องเดียวไหม / มี unseen product angle หรือ Product Drift ไหม / Text บังสินค้าไหม / Subtitle อ่านทันไหม / Motion เยอะเกินไหม / Visual Change เร็วพอไหม / Voice พูดทันไหม / Demo เข้าใจไหม / Benefit, Offer, CTA ชัดไหม / มี Claim เกินข้อมูลไหม / ดูเป็น AI เกินไปไหม / ถ้า Native ดูเหมือนคนถ่ายจริงไหม

────────────────────
OUTPUT FORMAT — ตอบเป็น JSON เท่านั้น ห้ามมีข้อความอื่นนอก JSON — ต้องมี parts ครบ ${ctx.promptCount} คลิป เรียง part_number 1 ถึง ${ctx.promptCount} (รวม index ที่ถูก lock ด้วย ใส่แบบย่อพอให้โครงสร้างครบ)
────────────────────
{
  "parts": [
    ${partJsonContract({ subtitle: opts.subtitle })}
  ]
}`;

  const user = `สร้างแผนครบทั้ง ${ctx.promptCount} คลิปตอนนี้ ตามโครงสร้าง JSON ที่กำหนด`;

  return { system, user };
}

interface RegeneratePartCtx {
  analysis: FlowContentAnalysis;
  continuityBible: FlowContinuityBible;
  productName: string | null;
  allowedClaims: string | null;
  bannedClaims: string | null;
  platform: string;
  aspectRatio: string;
  totalParts: number;
  targetPartNumber: number;
  targetTimeRange: string;
  currentPart: FlowPromptPart;
  otherPartsSummary: { part_number: number; part_purpose: string; final_feel: string; start_frame?: string; end_frame?: string }[];
  directorCommand?: string;
  renderOptions?: FlowRenderOptions;
}

export function buildRegeneratePartPrompt(ctx: RegeneratePartCtx) {
  const opts = ctx.renderOptions ?? DEFAULT_FLOW_RENDER_OPTIONS;
  const productName = ctx.productName ?? ctx.continuityBible.product.name;
  const hasProduct = hasProductName(productName);
  const prev = ctx.otherPartsSummary.find((p) => p.part_number === ctx.targetPartNumber - 1);
  const next = ctx.otherPartsSummary.find((p) => p.part_number === ctx.targetPartNumber + 1);
  // prompt_text is rendered output — sending it back wastes tokens and invites copying.
  const { prompt_text: _rendered, ...currentPlan } = ctx.currentPart;
  void _rendered;

  const system = `คุณคือ ZANA AI VIDEO PERFORMANCE DIRECTOR ของ ZANA Marketing OS กำลังสร้างใหม่เฉพาะ CLIP ${ctx.targetPartNumber}/${ctx.totalParts} (ช่วงเวลา ${ctx.targetTimeRange}) โดยไม่แตะคลิปอื่น

คุณ "ไม่ต้องเขียน prompt_text" — ระบบจะประกอบ Master Prompt ภาษาอังกฤษจากข้อมูลโครงสร้างที่คุณส่งมาเอง
ภาษา: คำสั่งกำกับภาพ/กล้อง/การเคลื่อนไหว/เสียง เป็นภาษาอังกฤษ — บทพูด, overlay text, subtitle เป็นภาษาไทย
คลิปนี้ต้องเป็น Standalone ห้ามอ้าง "เหมือนคลิปก่อน"

${directorRules(opts, hasProduct)}

────────────────────
BRIEF (คงเดิม)
────────────────────
Core Message: ${ctx.analysis.core_message} | Target: ${ctx.analysis.target_audience} | Pain: ${ctx.analysis.pain_point} | Benefit: ${ctx.analysis.key_benefit} | Offer: ${ctx.analysis.offer} | CTA: ${ctx.analysis.cta} | Hook: ${ctx.analysis.recommended_hook.hook_text}

────────────────────
CONTINUITY BIBLE (ต้องคงไว้เป๊ะๆ)
────────────────────
Product: ${JSON.stringify(ctx.continuityBible.product)}
Character: ${JSON.stringify(ctx.continuityBible.character)}
Visual: ${JSON.stringify(ctx.continuityBible.visual)}

STRICT PRODUCT REFERENCE — ชื่อสินค้า: ${productName || 'ไม่มีสินค้าในงานนี้'} | จุดขายที่อนุญาต: ${ctx.allowedClaims ?? ctx.continuityBible.product.key_claims_allowed} | ข้อห้ามพูด: ${ctx.bannedClaims ?? ctx.continuityBible.product.banned_claims}

────────────────────
แผนของคลิปนี้ในปัจจุบัน (ก่อนแก้ไข)
────────────────────
${JSON.stringify(currentPlan)}

────────────────────
คลิปอื่นในวิดีโอเดียวกัน (ห้ามแก้ไข ใช้อ้างอิงจังหวะ/ความต่อเนื่อง)
────────────────────
${ctx.otherPartsSummary.map((p) => `CLIP ${p.part_number}: ${p.part_purpose} (ความรู้สึกจบ: ${p.final_feel})`).join('\n') || 'ไม่มีคลิปอื่น'}
${prev?.end_frame ? `\nstart_frame ของคลิปนี้ต้องตรงกับ END FRAME ของ CLIP ${prev.part_number}: ${prev.end_frame}` : ''}${next?.start_frame ? `\nend_frame ของคลิปนี้ต้องตรงกับ START FRAME ของ CLIP ${next.part_number}: ${next.start_frame}` : ''}
${CONTINUITY_RULE}

DIRECTOR COMMAND (คำสั่งจากผู้ใช้ ต้องทำตาม ตราบใดที่ไม่ผิด Product Lock และ Claim Rule): ${ctx.directorCommand || 'ไม่มีคำสั่งเฉพาะ — ปรับให้ดีขึ้นโดยรวม: Hook/Retention แข็งขึ้น คำสั่งเจาะจงขึ้น ดูเป็นของจริงมากขึ้น'}

────────────────────
OUTPUT FORMAT — ตอบเป็น JSON object เดียว (ไม่ใช่ array) ห้ามมีข้อความอื่นนอก JSON — part_number ต้องเป็น ${ctx.targetPartNumber} และ time_range ต้องเป็น "${ctx.targetTimeRange}"
────────────────────
${partJsonContract({ subtitle: opts.subtitle })}`;

  const user = `สร้าง CLIP ${ctx.targetPartNumber} ใหม่ตาม Director Command ตอนนี้`;

  return { system, user };
}

// ───────────────────────────────────────────────────────────────────────────
// Renderer — the Master Prompt the user copies into Flow. Pure function.
// ───────────────────────────────────────────────────────────────────────────

export interface FlowRenderContext {
  totalParts: number;
  platform: string;
  aspectRatio: string;
  coreMessage: string;
  target: string;
  productName: string | null;
  options: FlowRenderOptions;
}

const RULE = '==================================================';

function section(title: string, body: string) {
  return `${RULE}\n${title}\n${RULE}\n\n${body.trim()}`;
}

function clean(value: string | null | undefined) {
  return (value ?? '').trim();
}

function renderOverlay(o: FlowOverlayText | null | undefined, fallbackText: string) {
  const text = clean(o?.exact_text) || clean(fallbackText);
  if (!text) return 'none';
  if (!o) return `"${text}"`;
  const attrs = [
    ['Position', o.position],
    ['Font Style', o.font_style],
    ['Font Weight', o.font_weight],
    ['Color', o.color],
    ['Entrance', o.entrance],
    ['Start', o.start_time],
    ['Hold', o.hold_time],
    ['Exit', o.exit],
    ['Purpose', o.purpose],
    ['Do Not Cover', o.do_not_cover]
  ]
    .filter(([, v]) => clean(v))
    .map(([k, v]) => `${k}: ${clean(v)}`)
    .join(' | ');
  return `Exact Text: "${text}"${attrs ? ` | ${attrs}` : ''}`;
}

export function renderFlowPartPrompt(part: FlowPromptPart, ctx: FlowRenderContext): string {
  const hasProduct = hasProductName(ctx.productName);
  const lock = ctx.options.productLock && hasProduct;
  const hasVoice = clean(part.full_voice_over).length > 0;
  const isFirst = part.part_number === 1;
  const isLast = part.part_number === ctx.totalParts;
  const out: string[] = [];

  if (lock) out.push(FLOW_PRODUCT_LOCK_BLOCK);
  if (ctx.options.imageFirstFrame && isFirst) out.push(FLOW_FIRST_FRAME_BLOCK);

  out.push(
    [
      'MASTER PROMPT — Google Flow / Veo',
      `CLIP: ${part.part_number}/${ctx.totalParts}${clean(part.time_range) ? ` (${clean(part.time_range)})` : ''}`,
      'DURATION: 10 SEC',
      `ASPECT RATIO: ${ctx.aspectRatio}`,
      `PLATFORM: ${ctx.platform}`,
      `OBJECTIVE: ${clean(part.part_purpose)}`,
      `CORE MESSAGE: ${clean(ctx.coreMessage)}`,
      `TARGET: ${clean(ctx.target)}`,
      clean(part.emotion) ? `EMOTION: ${clean(part.emotion)}` : '',
      clean(part.selling_point) ? `SELLING POINT: ${clean(part.selling_point)}` : '',
      clean(part.micro_cta) ? `CTA: ${clean(part.micro_cta)}` : '',
      `STYLE: ${clean(part.style_mode) || 'Native Social + Performance Ads'}`,
      lock ? `PRODUCT: ${clean(ctx.productName)} — the exact attached product, unchanged in every frame.` : ''
    ]
      .filter(Boolean)
      .join('\n')
  );

  if (clean(part.start_frame)) {
    out.push(
      section(
        'START FRAME',
        `${clean(part.start_frame)}${!isFirst ? `\n\nThis frame must match the ending frame of clip ${part.part_number - 1}. If the tool supports Frames-to-Video, use the last frame of clip ${part.part_number - 1} as the first frame of this clip.` : ''}`
      )
    );
  }

  const cam = part.camera_plan;
  if (cam) {
    out.push(
      section(
        'CAMERA',
        [
          `Shot Size: ${clean(cam.shot_size)}`,
          `Camera Height: ${clean(cam.camera_height)}`,
          `Camera Angle: ${clean(cam.camera_angle)}`,
          `Lens Feeling: ${clean(cam.lens_feeling)}`,
          `Primary Movement: ${clean(cam.primary_movement)}`,
          `Movement Speed: ${clean(cam.movement_speed)}`,
          `Focus Behavior: ${clean(cam.focus_behavior)}`,
          `Ending Composition: ${clean(cam.ending_composition)}`,
          '',
          `One primary camera movement for the whole clip.${lock ? ' Never orbit or rotate to reveal the back, side or bottom of the product — use crop, push-in, pull-out, rack focus, light sweep, reflection, foreground or environmental motion instead.' : ''}`
        ].join('\n')
      )
    );
  }

  const beats = (part.scenes ?? [])
    .map((sc) =>
      [
        `[${clean(sc.time_range)}] ${clean(sc.purpose)}`,
        `Visual: ${clean(sc.visual)}`,
        clean(sc.subject) ? `Subject: ${clean(sc.subject)}` : '',
        `Action: ${clean(sc.action)}`,
        `Camera: ${clean(sc.camera)}`,
        clean(sc.motion_graphic) && clean(sc.motion_graphic).toLowerCase() !== 'none' ? `Motion Graphic: ${clean(sc.motion_graphic)}` : '',
        `Overlay Text: ${renderOverlay(sc.overlay_text, sc.on_screen_text)}`,
        clean(sc.voice_over) ? `Voice (Thai): "${clean(sc.voice_over)}"` : 'Voice: none in this beat',
        clean(sc.sound) ? `SFX: ${clean(sc.sound)}` : '',
        clean(sc.transition) ? `Transition: ${clean(sc.transition)}` : ''
      ]
        .filter(Boolean)
        .join('\n')
    )
    .join('\n\n');
  if (beats) out.push(section('TIMELINE', beats));

  if (hasVoice) {
    out.push(
      section(
        'VOICE OVER (THAI)',
        `Speak this Thai script exactly as written — fast, clear, natural social-commerce delivery, about 1.1–1.2× conversational pace, fully intelligible, never robotic. Dialogue is the loudest element; no sound effect may mask it.\n\n"${clean(part.full_voice_over)}"`
      )
    );
  }

  out.push(
    section(
      'TEXT SYSTEM',
      [
        'Layer 1 — original artwork / packaging text: LOCKED. Never rewrite, translate, correct, regenerate or morph it.',
        'Layer 2 — video overlay text: only the exact Thai strings specified in the timeline, rendered as a separate layer. Do not add any other text. Overlay text must never cover the product, a face or the main action.'
      ].join('\n')
    )
  );

  const phrases = (part.subtitle_phrases ?? []).map(clean).filter(Boolean);
  if (ctx.options.subtitle && hasVoice) {
    out.push(
      section(
        'DYNAMIC SUBTITLE',
        [
          'Burn in dynamic Thai subtitles for all spoken audio.',
          'Placement: lower-center safe area. Maximum: 1–2 lines. Font: bold Thai sans-serif. Base color: white. Active keyword: pink / purple / brand accent. Background: black translucent 50–65% only when needed for legibility.',
          'Subtitles must sync to the voice, change phrase by phrase, and never cover the product, a face or the action.',
          phrases.length
            ? `Subtitle phrases, in order — use exactly, do not translate or rewrite:\n${phrases.map((p, i) => `${i + 1}. ${p}`).join('\n')}`
            : 'Subtitle text = the Thai voice-over script above, split by natural spoken phrase. Do not translate or rewrite.'
        ].join('\n')
      )
    );
  } else if (hasVoice) {
    out.push(section('SUBTITLE', 'Do not render subtitles or captions. Keep the lower-center safe area clear of text and key action — subtitles will be added in editing.'));
  }

  out.push(
    section(
      'EDITING',
      [
        clean(part.editing_style?.pacing) ? `Pacing: ${clean(part.editing_style.pacing)}` : '',
        clean(part.editing_style?.typography) ? `Typography: ${clean(part.editing_style.typography)}` : '',
        clean(part.editing_style?.sfx) ? `SFX: ${clean(part.editing_style.sfx)}` : '',
        'A visual change roughly every 0.8–1.2 seconds, without clutter. Motion priority: main action, then product interaction, camera, text, supporting motion, environment — never everything moving at once.'
      ]
        .filter(Boolean)
        .join('\n')
    )
  );

  if (clean(part.end_frame)) {
    out.push(
      section(
        'END FRAME',
        `${clean(part.end_frame)}${isLast ? '\n\nHold the final frame long enough for the CTA to be read.' : `\n\nThis frame is the starting frame of clip ${part.part_number + 1}.`}`
      )
    );
  }

  if (clean(part.continuity_note)) out.push(section('CONTINUITY', clean(part.continuity_note)));

  out.push(section('QUALITY', FLOW_QUALITY_STANDARD));

  const negatives = [lock ? FLOW_PRODUCT_NEGATIVE_BASE : FLOW_GENERIC_NEGATIVE_BASE, clean(part.negative_instructions).replace(/[.\s]+$/, '')].filter(Boolean).join(', ');
  out.push(section('NEGATIVE PROMPT', negatives));

  return out.join('\n\n');
}
