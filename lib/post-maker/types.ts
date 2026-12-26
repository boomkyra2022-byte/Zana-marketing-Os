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

// Carousel: first page = cover, last page = CTA, content pages in between. It is
// stored inside the post's own content (template 'knowledge'), so approval,
// copies and access rules are the ones every other post already has.
export const MIN_SLIDES = 3;
export const MAX_SLIDES = 10;
const slideSchema = z.object({
  headline: z.string().max(300),
  sub: z.string().max(400),
  points: z.array(z.string().max(300)).max(MAX_POINTS),
  image_path: imagePathSchema.nullable(),
  image_fit: z.enum(['cover', 'contain']),
  focus: focusSchema
});
export type Slide = z.infer<typeof slideSchema>;
export const carouselSchema = z.object({
  size: z.enum(['square', 'portrait', 'story']), // every page of one set has the same size
  numbered: z.boolean(),
  slides: z.array(slideSchema).min(MIN_SLIDES).max(MAX_SLIDES)
});
export type Carousel = z.infer<typeof carouselSchema>;

export const docSchema = z.object({
  v: z.literal(1),
  carousel: carouselSchema.optional(),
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
// `kind` is filled only for a carousel.
export type DesignMeta = Pick<StudioDesign, 'id' | 'client_id' | 'title' | 'template' | 'status' | 'updated_at'> & { kind?: string | null };
export const metaOf = (d: StudioDesign): DesignMeta => ({ id: d.id, client_id: d.client_id, title: d.title, template: d.template, status: d.status, updated_at: d.updated_at, kind: d.content.carousel?.size ?? null });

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

export const emptySlide = (): Slide => ({ headline: '', sub: '', points: [], image_path: null, image_fit: 'cover', focus: { x: 0.5, y: 0.5, zoom: 1 } });
export const emptyCarousel = (pages = 8): Carousel => ({ size: 'portrait', numbered: true, slides: Array.from({ length: pages }, emptySlide) });
export const pageName = (i: number, total: number) => (i === 0 ? 'ปก' : i === total - 1 ? 'CTA' : 'เนื้อหา');
export const docFiles = (doc: PostDoc) => [doc.brand.logo_path, doc.image_path, ...(doc.carousel?.slides ?? []).map((s) => s.image_path)].filter((p): p is string => !!p);

// One page as an ordinary post, so the renderer has a single input shape.
// Price, promo and CTA belong to the last page only.
export function slideDoc(doc: PostDoc, i: number): PostDoc {
  const { slides } = doc.carousel!;
  const s = slides[i];
  const last = i === slides.length - 1;
  return {
    ...doc,
    carousel: undefined,
    look: doc.look === 'frame' ? 'frame' : 'poster',
    headline: s.headline,
    sub: s.sub,
    points: s.points,
    price: last ? doc.price : '',
    promo: last ? doc.promo : '',
    cta: last ? doc.cta : '',
    image_path: s.image_path,
    image_fit: s.image_fit,
    focus: { square: s.focus, portrait: s.focus, story: s.focus }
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
