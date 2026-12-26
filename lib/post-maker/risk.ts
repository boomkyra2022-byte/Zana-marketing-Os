// Post Maker content rules. Runs in the browser (live warnings) and again on
// the server when somebody presses approve, so the UI cannot skip it.
//   block = must be reworded before the post can be approved
//   warn  = the approver has to tick that they checked it
import type { PostCategory, PostDoc, PostTemplate } from './types';

export interface RiskIssue {
  level: 'block' | 'warn';
  field: string;
  match: string;
  message: string;
}

export function normalizeThai(s: string): string {
  return s
    .replace(/[\u200b-\u200d\u2060\ufeff\u00ad]/g, '')
    .replace(/\u0e4d([\u0e48-\u0e4b]?)\u0e32/g, '$1\u0e33') // decomposed sara am
    .replace(/[๐-๙]/g, (d) => String(d.charCodeAt(0) - 0x0e50))
    .replace(/[ \t\u00a0]+/g, ' ');
}

// "ห้ามใช้กับทารก" is a safety notice, not a claim. Only a negation that sits
// right in front of the match counts: "ห้ามพลาด ทารกก็ใช้ได้" is still a claim.
const NOT_FOR = /(ห้ามใช้|ไม่เหมาะ|ไม่ควรใช้|ไม่ใช้|ไม่แนะนำ(?:ให้ใช้)?|งดใช้)\s*(กับ|สำหรับ|ใน|แก่)?\s*(เด็ก)?\s*$/;
const NOT_CLAIM = /(ไม่|ไม่ได้|ไม่ใช่(?:การ)?|ไม่สามารถ|ไม่ทำให้(?:ฟัน)?)\s*$/;

interface Rule {
  re: RegExp;
  negation?: RegExp;
  message: string;
}

const INFANT_MSG = 'น้ำหอมเด็กใช้กับเด็ก 2 ปีขึ้นไป ห้ามสื่อถึงทารก';
const AGE = '(?:เด็ก|ลูก|น้อง|หนู|วัย|อายุ|ตั้งแต่)[^\\n\\d]{0,12}';
const INFANT: Rule[] = [
  { re: /ทารก|แรกเกิด|เพิ่งเกิด|ตั้งแต่เกิด|เบบี๋|เบบี้|แบเบาะ|ขวบปีแรก|baby|babies|infant|newborn/gi, negation: NOT_FOR, message: INFANT_MSG },
  { re: /(?<!\d)(?:[01]|หนึ่ง)\s*ขวบ/g, negation: NOT_FOR, message: INFANT_MSG },
  { re: new RegExp(`${AGE}(?<!\\d)[01]\\s*(?:ปี|-\\s*\\d+\\s*(?:ปี|ขวบ))`, 'g'), negation: NOT_FOR, message: INFANT_MSG },
  { re: new RegExp(`${AGE}(?<!\\d)(?:\\d|1\\d|2[0-3])\\s*เดือน`, 'g'), negation: NOT_FOR, message: INFANT_MSG }
];

const TEETH_MSG = 'ห้ามเคลมว่าฟันขาวทันที ขาวถาวร หรือการันตีผล';
const TEETH: Rule[] = [
  { re: /ขาว[^\n]{0,14}?(?:ทันที|ทันใจ|ทันตา|ข้ามคืน|ใน(?:ครั้ง|ข้าม|วัน)เดียว|ครั้งเดียว|ครั้งแรก|(?:ใน|ภายใน)\s*\d+\s*(?:วินาที|นาที|ชั่วโมง|ชม|วัน|ครั้ง))/g, negation: NOT_CLAIM, message: TEETH_MSG },
  { re: /(?:ทันที|ครั้งแรก|ครั้งเดียว|ข้ามคืน|\d+\s*(?:นาที|วัน|ครั้ง))[^\n]{0,14}?ขาว/g, negation: NOT_CLAIM, message: TEETH_MSG },
  { re: /เห็นผล[^\n]{0,10}?(?:ทันที|ครั้งแรก|ครั้งเดียว|แน่นอน|\d+\s*(?:นาที|วัน|ครั้ง))/g, negation: NOT_CLAIM, message: TEETH_MSG },
  { re: /ถาวร|ขาวตลอด(?:ไป|กาล|ชีวิต)|permanent(?:ly)?/gi, negation: NOT_CLAIM, message: TEETH_MSG },
  { re: /การันตี|รับประกัน\s*(?:ผล|ความขาว|ว่า|ขาว|เห็นผล|ฟัน)|ขาว(?:แน่นอน|ชัวร์|แน่ๆ|100\s*%)|guarantee[ds]?|instant(?:ly)?/gi, negation: NOT_CLAIM, message: TEETH_MSG }
];

const GENERAL: Rule[] = [
  { re: /การันตี|รับประกัน\s*(?:ผล|ว่า|เห็นผล)|100\s*%|เห็นผล\s*(?:ทันที|แน่นอน|ชัวร์|ใน)/g, negation: NOT_CLAIM, message: 'คำสัญญาผลลัพธ์ ต้องมีหลักฐานรองรับ' },
  { re: /รักษา|หายขาด|หายป่วย|ฆ่าเชื้อ|ป้องกันโรค/g, message: 'คำเชิงการแพทย์ ต้องมีใบอนุญาตหรือหลักฐาน' },
  { re: /ดีที่สุด|อันดับ\s*1|ที่ 1 ใน|ถูกที่สุด|เจ้าเดียว|เจ้าแรก/g, message: 'คำเปรียบเทียบขั้นสูงสุด ต้องมีหลักฐานรองรับ' },
  { re: /ไม่มีผลข้างเคียง|ไม่แพ้|ปลอดภัย\s*(?:ที่สุด|แน่นอน)|ไร้สาร/g, message: 'คำยืนยันความปลอดภัย ต้องมีผลทดสอบรองรับ' }
];

const PRICE_RE = /\d[\d,.]*\s*(?:บาท|฿|\.-|,-)|฿\s*\d|\d+\s*%|ส่วนลด|ลดราคา|ลดเหลือ|ลดทันที|ลด\s*\d|\d+\s*แถม\s*\d+|แถมฟรี|ส่งฟรี|ฟรี/g;
export const hasPriceTalk = (s: string) => normalizeThai(s).search(PRICE_RE) >= 0;
export const stripPriceTalk = (s: string) => normalizeThai(s).replace(PRICE_RE, ' ');

function run(rules: Rule[], level: RiskIssue['level'], field: string, text: string): RiskIssue[] {
  const out: RiskIssue[] = [];
  for (const r of rules) {
    for (const m of text.matchAll(r.re)) {
      if (r.negation?.test(text.slice(0, m.index))) continue;
      out.push({ level, field, match: m[0].trim(), message: r.message });
      break; // one hit per rule per field is enough to act on
    }
  }
  return out;
}

export function bannedTerms(banned: string | null | undefined): string[] {
  return (banned ?? '')
    .split(/[\n,;•|/]+/)
    .map((t) => normalizeThai(t).trim().replace(/^[-–*\d.)\s]+/, '').replace(/^(ห้าม(?:พูด|ใช้|เคลม|บอก)?(?:คำ)?(?:ว่า)?)\s*/, '').replace(/^["'“”‘’\s]+|["'“”‘’\s]+$/g, ''))
    .filter((t) => t.length >= 3 && t.length <= 40);
}

export function docFields(doc: PostDoc, template: PostTemplate): { field: string; text: string }[] {
  if (doc.carousel) {
    return [
      ...doc.carousel.slides.flatMap((s, i) => [
        { field: `หน้า ${i + 1} พาดหัว`, text: s.headline },
        { field: `หน้า ${i + 1} ข้อความรอง`, text: s.sub },
        ...s.points.map((text, j) => ({ field: `หน้า ${i + 1} จุดเด่นข้อ ${j + 1}`, text }))
      ]),
      { field: 'CTA', text: doc.cta },
      { field: 'ราคา', text: doc.price },
      { field: 'โปร', text: doc.promo },
      { field: 'ช่องทางติดต่อ', text: doc.brand.contact }
    ].filter((x) => x.text.trim());
  }
  const f = [
    { field: 'พาดหัว', text: doc.headline },
    { field: 'ข้อความรอง', text: doc.sub },
    { field: 'CTA', text: doc.cta },
    { field: 'ช่องทางติดต่อ', text: doc.brand.contact }
  ];
  if (template === 'review') f.push({ field: 'ข้อความรีวิว', text: doc.review.text }, { field: 'ที่มาของรีวิว', text: doc.review.source });
  else doc.points.forEach((text, i) => f.push({ field: `จุดเด่นข้อ ${i + 1}`, text }));
  if (template === 'promo') f.push({ field: 'ราคา', text: doc.price }, { field: 'โปร', text: doc.promo });
  return f.filter((x) => x.text.trim());
}

export function checkText(field: string, raw: string, category: PostCategory, banned?: string | null): RiskIssue[] {
  const text = normalizeThai(raw);
  const teeth = category === 'teeth_whitening' || /ฟอกฟัน|ฟอกสีฟัน|ฟันขาว/.test(text);
  const out = [
    ...run(INFANT, category === 'kids_perfume' || /น้ำหอม|โคโลญ/.test(text) ? 'block' : 'warn', field, text),
    ...(teeth ? run(TEETH, 'block', field, text) : []),
    ...run(GENERAL, 'warn', field, text)
  ];
  if (category === 'kids_perfume') {
    out.push(...run([{ re: /ทุก(?:ช่วง)?วัย|ทุกเพศทุกวัย|ทุกคนในบ้าน/g, message: 'อาจตีความว่ารวมทารก ควรระบุ 2 ปีขึ้นไป' }], 'warn', field, text));
  }
  if (category === 'teeth_whitening') {
    const rest = text.replace(/(?:สั่ง|ทัก|ซื้อ|จอง|แชท|โทร|แอด)[^\n]{0,10}ทันที/g, '');
    out.push(...run([{ re: /ทันที/g, negation: NOT_CLAIM, message: 'ตรวจว่าไม่ได้สื่อว่าฟันขาวทันที' }], 'warn', field, rest));
  }
  for (const t of bannedTerms(banned)) {
    if (text.toLowerCase().includes(t.toLowerCase())) out.push({ level: 'warn', field, match: t, message: 'ตรงกับข้อห้ามใน Brand Card' });
  }
  // A blocked phrase does not need a second, softer warning for the same words.
  return out.filter((i) => i.level === 'block' || !out.some((b) => b.level === 'block' && (b.match.includes(i.match) || i.match.includes(b.match))));
}

export function checkRisk(doc: PostDoc, template: PostTemplate, category: PostCategory, banned?: string | null): RiskIssue[] {
  const fields = docFields(doc, template);
  const out = fields.flatMap((f) => checkText(f.field, f.text, category, banned));
  if (category === 'teeth_whitening' && !out.some((i) => i.level === 'block')) {
    // Claims split over two boxes: "ฟันขาว" + "ภายใน 3 วัน"
    const joined = fields.filter((f) => /พาดหัว|รอง|จุดเด่น/.test(f.field)).map((f) => f.text).join(' ');
    out.push(...run(TEETH, 'warn', 'หลายช่องรวมกัน', normalizeThai(joined)));
  }
  return out;
}

export const issueKey = (i: RiskIssue) => `${i.field}: ${i.match} — ${i.message}`;

// Missing facts that stop approval no matter what the wording says.
export function missingForApproval(doc: PostDoc, template: PostTemplate): string[] {
  const out: string[] = [];
  if (doc.carousel) {
    const empty = doc.carousel.slides.flatMap((s, i) => (s.headline.trim() ? [] : [i + 1]));
    if (empty.length) out.push(`ยังไม่ได้ใส่พาดหัวหน้า ${empty.join(', ')}`);
  } else if (!doc.headline.trim()) out.push('ยังไม่ได้ใส่พาดหัว');
  if (!doc.carousel && template === 'review') {
    if (!doc.review.text.trim()) out.push('ยังไม่ได้ใส่ข้อความรีวิวจริง');
    if (!doc.review.source.trim()) out.push('ยังไม่ได้ระบุที่มาของรีวิว');
    if (!doc.review.consent) out.push('ยังไม่ได้ยืนยันว่าเป็นรีวิวจริงและได้รับอนุญาต');
  }
  if (docFields(doc, template).some((f) => (f.field === 'ราคา' || f.field === 'โปร' || hasPriceTalk(f.text))) && !doc.price_confirmed) {
    out.push('ยังไม่ได้ยืนยันว่าราคา/โปรในโพสต์เป็นปัจจุบัน');
  }
  return out;
}

// AI headlines: drop anything carrying a number or offer the user did not type.
export function safeHeadline(h: string, typed: string, category: PostCategory, banned?: string | null): boolean {
  const text = normalizeThai(h);
  const src = normalizeThai(typed);
  const nums = (s: string) => (s.match(/\d[\d,.]*/g) ?? []).map((n) => n.replace(/[,.]+$/, '').replace(/,/g, ''));
  const known = new Set(nums(src));
  if (nums(text).some((n) => !known.has(n) && !(category === 'kids_perfume' && n === '2' && /2\s*(ปี|ขวบ)/.test(text)))) return false;
  for (const w of text.match(/ลดราคา|ส่วนลด|ลดเหลือ|แถม|ฟรี|โปร(?!ด)|ราคา|บาท|฿|%|เปอร์เซ็นต์|ครึ่งราคา/g) ?? []) if (!src.includes(w)) return false;
  return checkText('พาดหัว', h, category, banned).length === 0;
}
