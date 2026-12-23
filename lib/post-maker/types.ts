// Post Maker — shared document shape (browser + server). A PostDoc is saved in
// studio_designs.content and holds a snapshot of the brand kit, so editing the
// Brand Card later never changes a post that was already approved.
import { z } from 'zod';

export const POST_BUCKET = 'post-maker';

export const POST_SIZES = {
  square: { w: 1080, h: 1080, label: 'จัตุรัส 1080×1080' },
  portrait: { w: 1080, h: 1350, label: 'แนวตั้ง 1080×1350' },
  story: { w: 1080, h: 1920, label: 'สตอรี่ 1080×1920' }
} as const;
export type PostSize = keyof typeof POST_SIZES;
export const SIZE_KEYS = Object.keys(POST_SIZES) as PostSize[];

export const TEMPLATES = { promo: 'โปรโมชันสินค้า', knowledge: 'ความรู้', review: 'รีวิวจริง' } as const;
export type PostTemplate = keyof typeof TEMPLATES;

// Design style. Posts saved before looks existed have no value and keep the
// original 'classic' drawing, so an approved post never changes its appearance.
export const LOOKS = { poster: 'เต็มภาพ', frame: 'กรอบโค้ง', classic: 'แบ่งช่อง (แบบเดิม)' } as const;
export type PostLook = keyof typeof LOOKS;

export const CATEGORIES = { kids_perfume: 'น้ำหอมเด็ก', teeth_whitening: 'ฟอกฟัน', other: 'อื่นๆ' } as const;
export type PostCategory = keyof typeof CATEGORIES;

export const POST_FONTS = {
  Sarabun: { label: 'Sarabun (ทางการ อ่านง่าย)', regular: 'Sarabun-Regular', bold: 'Sarabun-Bold' },
  Kanit: { label: 'Kanit (หนา ทันสมัย)', regular: 'Kanit-Regular', bold: 'Kanit-Bold' },
  Prompt: { label: 'Prompt (เรียบ อ่านง่าย)', regular: 'Prompt-Regular', bold: 'Prompt-Bold' },
  Mitr: { label: 'Mitr (มน เป็นกันเอง)', regular: 'Mitr-Regular', bold: 'Mitr-SemiBold' },
  'IBM Plex Sans Thai Looped': { label: 'IBM Plex Looped (มีหัว เหมาะกับ 50+)', regular: 'IBMPlexSansThaiLooped-Regular', bold: 'IBMPlexSansThaiLooped-Bold' }
} as const;
export type PostFont = keyof typeof POST_FONTS;
export const isPostFont = (v: unknown): v is PostFont => typeof v === 'string' && Object.prototype.hasOwnProperty.call(POST_FONTS, v);

export const MAX_POINTS = 4;
export const DEFAULT_KIT = { primary: '#9a4e32', background: '#fbf6ee', accent: '#c8452d', font: 'Kanit' as PostFont };

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const PATH_RE = new RegExp(`^${UUID}/(${UUID})/${UUID}\\.(png|jpg|webp)$`);
export const imagePathSchema = z.string().regex(PATH_RE);
// Second folder = client id, which is what keeps one brand's files out of another's posts.
export const pathClientId = (path: string) => PATH_RE.exec(path)?.[1] ?? null;

const focusSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  zoom: z.number().min(1).max(3)
});
export type Focus = z.infer<typeof focusSchema>;

const fontSchema = z.string().refine(isPostFont).transform((v) => v as PostFont);

export const docSchema = z.object({
  v: z.literal(1),
  look: z.enum(['poster', 'frame', 'classic']).optional(),
  brand: z.object({
    name: z.string().max(200),
    logo_path: imagePathSchema.nullable(),
    primary: hex,
    background: hex,
    accent: hex,
    font: fontSchema,
    contact: z.string().max(300)
  }),
  headline: z.string().max(300),
  sub: z.string().max(400),
  points: z.array(z.string().max(300)).max(MAX_POINTS),
  price: z.string().max(100),
  promo: z.string().max(200),
  price_confirmed: z.boolean(),
  cta: z.string().max(100),
  review: z.object({ text: z.string().max(1000), source: z.string().max(200), consent: z.boolean() }),
  senior: z.boolean(),
  headline_scale: z.number().min(0.7).max(1.5),
  body_scale: z.number().min(0.7).max(1.5),
  image_path: imagePathSchema.nullable(),
  image_fit: z.enum(['cover', 'contain']),
  focus: z.object({ square: focusSchema, portrait: focusSchema, story: focusSchema })
});
export type PostDoc = z.infer<typeof docSchema>;

export const kitSchema = z.object({
  logo_path: imagePathSchema.nullable(),
  brand_primary: hex,
  brand_background: hex,
  brand_accent: hex,
  brand_font: fontSchema,
  contact: z.string().trim().max(300)
});

export interface StudioDesign {
  id: string;
  client_id: string;
  title: string;
  template: PostTemplate;
  category: PostCategory;
  content: PostDoc;
  status: 'draft' | 'approved';
  acknowledged: string[] | null;
  approved_by: string | null;
  approved_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

// What the lists need. The content of a post is loaded when it is opened.
export type DesignMeta = Pick<StudioDesign, 'id' | 'client_id' | 'title' | 'template' | 'status' | 'updated_at'>;

export interface BrandSource {
  name: string;
  logo_path?: string | null;
  brand_primary?: string | null;
  brand_background?: string | null;
  brand_accent?: string | null;
  brand_font?: string | null;
  contact?: string | null;
}

// Brand Card names can carry an internal note, e.g. "Aura (ชื่อทางการรอยืนยัน)".
// That note must never be printed on a post.
export const displayName = (name: string) => name.replace(/\s*[(（][^)）]*(?:ชื่อ|รอ|ยืนยัน|หมายเหตุ|ชั่วคราว|TBC|draft)[^)）]*[)）]/gi, '').trim() || name.trim();

export function brandSnapshot(c: BrandSource): PostDoc['brand'] {
  return {
    name: displayName(c.name),
    logo_path: c.logo_path ?? null,
    primary: c.brand_primary ?? DEFAULT_KIT.primary,
    background: c.brand_background ?? DEFAULT_KIT.background,
    accent: c.brand_accent ?? DEFAULT_KIT.accent,
    font: isPostFont(c.brand_font) ? c.brand_font : DEFAULT_KIT.font,
    contact: c.contact ?? ''
  };
}

export function emptyDoc(c: BrandSource): PostDoc {
  const f = () => ({ x: 0.5, y: 0.5, zoom: 1 });
  return {
    v: 1,
    look: 'poster',
    brand: brandSnapshot(c),
    headline: '',
    sub: '',
    points: ['', '', ''],
    price: '',
    promo: '',
    price_confirmed: false,
    cta: '',
    review: { text: '', source: '', consent: false },
    senior: false,
    headline_scale: 1,
    body_scale: 1,
    image_path: null,
    image_fit: 'cover',
    focus: { square: f(), portrait: f(), story: f() }
  };
}

// A copy starts without price/promo: those must be typed in again every time.
export function duplicateDoc(doc: PostDoc): PostDoc {
  return { ...doc, price: '', promo: '', price_confirmed: false };
}

export function guessCategory(c: { name: string; business?: string | null }): PostCategory {
  const t = `${c.name} ${c.business ?? ''}`;
  if (/ฟอกฟัน|ฟอกสีฟัน|ฟันขาว/.test(t)) return 'teeth_whitening';
  if (/(น้ำหอม|โคโลญ)[^\n]*(เด็ก|kid)|(เด็ก|kid)[^\n]*(น้ำหอม|โคโลญ)/i.test(t)) return 'kids_perfume';
  return 'other';
}
