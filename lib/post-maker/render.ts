// Post Maker renderer — draws one post on a real-size canvas. The preview IS
// this canvas (scaled down with CSS) and the PNG is exported from it, so the
// two cannot differ. All text and the logo are drawn here by code, never by AI.
// Every template has its own arrangement per size (see layoutFor); images are
// cropped or letterboxed, never stretched.
import { POST_SIZES, type PostCategory, type PostDoc, type PostSize, type PostTemplate } from './types';

export interface PostImages {
  photo: CanvasImageSource & { width: number; height: number } | null;
  logo: CanvasImageSource & { width: number; height: number } | null;
}
export interface RenderResult {
  overflow: string[]; // areas whose text does not fit even at the smallest readable size
  shrunk: string[]; // areas drawn smaller than requested so the text fits
}
interface Rect { x: number; y: number; w: number; h: number }
type BlockKey = 'headline' | 'sub' | 'points' | 'steps' | 'price' | 'cta' | 'quote' | 'source' | 'contact';
interface Region { rect: Rect; blocks: BlockKey[]; bg: string; align?: 'left' | 'center'; valign?: 'top' | 'center'; name: string }
interface Layout { fills: { rect: Rect; color: string; radius?: number }[]; image: (Rect & { radius?: number }) | null; logo: Rect; logoAlign: 'left' | 'center'; regions: Region[] }
interface Block { h: number; draw: (x: number, y: number) => void }
type Ctx = CanvasRenderingContext2D;

export const fontFamily = (font: string) => `PM ${font}`;

// ---- color ----
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
function luminance(hex: string) {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
const mix = (a: string, b: string, t: number) => {
  const [p, q] = [rgb(a), rgb(b)];
  return '#' + p.map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, '0')).join('');
};
const inkOn = (bg: string) => (contrast('#ffffff', bg) >= contrast('#1a1410', bg) ? '#ffffff' : '#1a1410');
// Keeps the brand hue but moves it toward black/white until it is readable.
export function readable(fg: string, bg: string, ratio: number) {
  const target = contrast('#ffffff', bg) >= contrast('#000000', bg) ? '#ffffff' : '#000000';
  for (let t = 0; t < 1; t += 0.1) {
    const c = mix(fg, target, t);
    if (contrast(c, bg) >= ratio) return c;
  }
  return target;
}
// Mid-tone fills cannot reach a high ratio with any ink, so move the fill too.
export function strongFill(fill: string, ratio: number) {
  const target = inkOn(fill) === '#ffffff' ? '#000000' : '#ffffff';
  for (let t = 0; t < 1; t += 0.05) {
    const c = mix(fill, target, t);
    if (contrast(inkOn(c), c) >= ratio) return c;
  }
  return target;
}

// ---- Thai line breaking ----
const segmenter = (granularity: 'word' | 'grapheme') => (typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('th', { granularity }) : null);
const wordSeg = segmenter('word');
const charSeg = segmenter('grapheme');
// Fallback cluster = base character + every vowel/tone mark that hangs on it.
export const graphemes = (s: string) =>
  charSeg ? Array.from(charSeg.segment(s), (x) => x.segment) : s.match(/[\s\S][\u0e31\u0e33-\u0e3a\u0e47-\u0e4e\u0300-\u036f]*/g) ?? [];
const words = (s: string) => {
  const raw = wordSeg ? Array.from(wordSeg.segment(s), (x) => x.segment) : graphemes(s);
  const out: string[] = [];
  for (const w of raw) {
    // never start a line with ๆ / closing punctuation, never end one with an opener
    if (out.length && (/^[ๆฯ!?.,:;%)\]”’"…]/.test(w) || /[(["“‘฿]$/.test(out[out.length - 1]))) out[out.length - 1] += w;
    else out.push(w);
  }
  return out;
};

export function wrapText(measure: (s: string) => number, text: string, width: number): string[] {
  const lines: string[] = [];
  for (const para of text.replace(/\r/g, '').trim().split('\n')) {
    let line = '';
    for (const word of words(para.trim())) {
      if (measure((line + word).trimEnd()) <= width) {
        line += word;
        continue;
      }
      if (line.trim()) lines.push(line.trimEnd());
      line = '';
      if (measure(word.trim()) <= width) {
        line = word.trimStart();
        continue;
      }
      for (const g of graphemes(word)) {
        if (line && measure(line + g) > width) {
          lines.push(line);
          line = '';
        }
        line += g;
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

// ---- drawing helpers ----
function roundRect(ctx: Ctx, r: Rect, radius: number) {
  const k = Math.min(radius, r.w / 2, r.h / 2);
  ctx.beginPath();
  ctx.moveTo(r.x + k, r.y);
  ctx.arcTo(r.x + r.w, r.y, r.x + r.w, r.y + r.h, k);
  ctx.arcTo(r.x + r.w, r.y + r.h, r.x, r.y + r.h, k);
  ctx.arcTo(r.x, r.y + r.h, r.x, r.y, k);
  ctx.arcTo(r.x, r.y, r.x + r.w, r.y, k);
  ctx.closePath();
}

// One scale factor for both axes — this is what guarantees "no stretching".
export function placeImage(iw: number, ih: number, box: Rect, focus: { x: number; y: number; zoom: number }, fit: 'cover' | 'contain'): Rect {
  const scale = (fit === 'cover' ? Math.max(box.w / iw, box.h / ih) : Math.min(box.w / iw, box.h / ih)) * focus.zoom;
  const w = iw * scale;
  const h = ih * scale;
  return { x: box.x + (box.w - w) * focus.x, y: box.y + (box.h - h) * focus.y, w, h };
}

const FOOTER = 120;

function layoutFor(template: PostTemplate, size: PostSize, hasImage: boolean, c: { primary: string; bg: string; card: string }): Layout {
  const { w: W, h: H } = POST_SIZES[size];
  const story = size === 'story';
  // Story: Instagram/Facebook cover the top ~250px and bottom ~300px with UI.
  const footY = story ? 1560 : H - FOOTER;
  const footer: Region = { name: 'ช่องทางติดต่อ', rect: { x: 48, y: footY + 6, w: W - 96, h: FOOTER - 12 }, blocks: ['contact'], bg: c.primary, align: 'center', valign: 'center' };
  const footFill = { rect: { x: 0, y: footY, w: W, h: H - footY }, color: c.primary };
  const bgFill = { rect: { x: 0, y: 0, w: W, h: H }, color: c.bg };
  const main = 'เนื้อหาหลัก';
  const head = 'พาดหัว';

  if (template === 'promo') {
    const blocks: BlockKey[] = ['headline', 'sub', 'points', 'price', 'cta'];
    if (size === 'square') {
      const w = hasImage ? 520 : 952;
      return {
        fills: [bgFill, footFill],
        image: hasImage ? { x: 632, y: 0, w: 448, h: footY } : null,
        logo: { x: 64, y: 44, w: 300, h: 84 }, logoAlign: 'left',
        regions: [{ name: main, rect: { x: 64, y: 148, w, h: footY - 148 - 28 }, blocks, bg: c.bg, valign: 'center' }, footer]
      };
    }
    const top = story ? 720 : 460;
    const y = hasImage ? top + 36 : story ? 380 : 200;
    return {
      fills: [bgFill, footFill],
      image: hasImage ? { x: 0, y: 0, w: W, h: top } : null,
      logo: { x: 56, y: story ? 262 : 48, w: 340, h: 96 }, logoAlign: 'left',
      regions: [{ name: main, rect: { x: 72, y, w: W - 144, h: footY - y - 32 }, blocks, bg: c.bg, valign: 'center' }, footer]
    };
  }

  if (template === 'knowledge') {
    const band = size === 'square' ? 330 : story ? 660 : 420;
    const top = story ? 256 : 44;
    const logoH = 80;
    const headRegion: Region = { name: head, rect: { x: 64, y: top + logoH + 16, w: W - 128, h: band - top - logoH - 16 - 28 }, blocks: ['headline', 'sub'], bg: c.primary, valign: 'center' };
    const imgH = story ? 300 : 270;
    const image = !hasImage ? null
      : size === 'square' ? { x: 704, y: band + 32, w: 312, h: footY - band - 64, radius: 28 }
      : { x: 64, y: band + 32, w: W - 128, h: imgH, radius: 28 };
    const y = band + 32 + (hasImage && size !== 'square' ? imgH + 28 : 0);
    return {
      fills: [bgFill, { rect: { x: 0, y: 0, w: W, h: band }, color: c.primary }, footFill],
      image,
      logo: { x: 64, y: top, w: 320, h: logoH }, logoAlign: 'left',
      regions: [headRegion, { name: main, rect: { x: 64, y, w: hasImage && size === 'square' ? 608 : W - 128, h: footY - y - 28 }, blocks: ['steps', 'cta'], bg: c.bg, valign: 'center' }, footer]
    };
  }

  // review: the customer's words sit on a white card
  const card = (r: Rect, blocks: BlockKey[] = ['quote', 'source']): [{ rect: Rect; color: string; radius: number }, Region] => [
    { rect: r, color: c.card, radius: 40 },
    { name: 'ข้อความรีวิว', rect: { x: r.x + 44, y: r.y + 32, w: r.w - 88, h: r.h - 64 }, blocks, bg: c.card, valign: 'center' }
  ];
  if (size === 'square') {
    const x = hasImage ? 440 : 64;
    const w = W - x - (hasImage ? 40 : 64);
    const [fill, region] = card({ x, y: 336, w, h: footY - 336 - 32 }, ['quote', 'source', 'cta']);
    return {
      fills: [bgFill, footFill, fill],
      image: hasImage ? { x: 0, y: 0, w: 400, h: footY } : null,
      logo: { x, y: 40, w: 300, h: 80 }, logoAlign: 'left',
      regions: [{ name: head, rect: { x, y: 136, w, h: 184 }, blocks: ['headline', 'sub'], bg: c.bg, valign: 'center' }, region, footer]
    };
  }
  const imgH = story ? 760 : 460;
  const headH = story ? 230 : 210;
  const cardY = hasImage ? imgH - 60 : story ? 380 : 170;
  const headY = footY - headH - 24;
  const [fill, region] = card({ x: 56, y: cardY, w: W - 112, h: headY - cardY - 24 });
  return {
    fills: [bgFill, footFill, fill],
    image: hasImage ? { x: 0, y: 0, w: W, h: imgH } : null,
    logo: { x: 56, y: story ? 262 : 40, w: 340, h: 96 }, logoAlign: 'left',
    regions: [region, { name: head, rect: { x: 72, y: headY, w: W - 144, h: headH }, blocks: ['headline', 'sub', 'cta'], bg: c.bg, align: 'center', valign: 'center' }, footer]
  };
}

export function renderPost(ctx: Ctx, args: { doc: PostDoc; template: PostTemplate; category: PostCategory; size: PostSize; images: PostImages }): RenderResult {
  const { doc, template, category, size, images } = args;
  const { w: W, h: H } = POST_SIZES[size];
  const ratio = doc.senior ? 7 : 4.5;
  const bg = doc.senior ? '#ffffff' : doc.brand.background;
  const primary = strongFill(doc.brand.primary, ratio);
  const accent = strongFill(doc.brand.accent, ratio);
  const cardColor = '#ffffff';
  const family = fontFamily(doc.brand.font);
  const seniorK = doc.senior ? 1.2 : 1;
  const overflow: string[] = [];
  const shrunk: string[] = [];

  const setFont = (px: number, bold: boolean) => {
    ctx.font = `${bold ? 700 : 400} ${px}px "${family}"`;
  };

  function textBlock(text: string, o: { px: number; min: number; f: number; bold?: boolean; color: string; width: number; align?: 'left' | 'center' }): Block & { width: number } {
    const px = Math.round(Math.max(o.min, o.px * o.f));
    setFont(px, !!o.bold);
    const lines = wrapText((s) => ctx.measureText(s).width, text, o.width);
    // Line box = the font's own ascent + descent, so stacked vowels and tone
    // marks (ที่ ปู่ ฟื้น) never touch the line above or get cut off.
    const m = ctx.measureText('ปี่ฟื้นกฎุ');
    const asc = Math.max(m.fontBoundingBoxAscent || px * 1.1, m.actualBoundingBoxAscent);
    const desc = Math.max(m.fontBoundingBoxDescent || px * 0.4, m.actualBoundingBoxDescent);
    const lh = asc + desc;
    const width = Math.max(0, ...lines.map((l) => ctx.measureText(l).width));
    return {
      h: lines.length * lh,
      width,
      draw: (x, y) => {
        setFont(px, !!o.bold);
        ctx.fillStyle = o.color;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        lines.forEach((l, i) => {
          const dx = o.align === 'center' ? (o.width - ctx.measureText(l).width) / 2 : 0;
          ctx.fillText(l, x + dx, y + i * lh + asc);
        });
      }
    };
  }

  function makeBlock(key: BlockKey, region: Region, f: number): Block | null {
    const { w } = region.rect;
    const align = region.align ?? 'left';
    const ink = doc.senior ? (inkOn(region.bg) === '#ffffff' ? '#ffffff' : '#000000') : inkOn(region.bg);
    const hs = doc.headline_scale * seniorK;
    const bs = doc.body_scale * seniorK;
    const minBody = doc.senior ? 34 : 26;
    const narrow = w < 640;

    if (key === 'headline') {
      if (!doc.headline.trim()) return null;
      const base = template === 'review' ? 52 : narrow ? 66 : size === 'story' ? 88 : 80;
      const color = region.bg === primary ? ink : readable(doc.brand.primary, region.bg, ratio);
      return textBlock(doc.headline, { px: base * hs, min: doc.senior ? 48 : 40, f, bold: true, color, width: w, align });
    }
    if (key === 'sub') {
      if (!doc.sub.trim()) return null;
      return textBlock(doc.sub, { px: 36 * bs, min: minBody, f, color: ink, width: w, align });
    }
    if (key === 'points' || key === 'steps') {
      const items = doc.points.filter((p) => p.trim());
      if (!items.length) return null;
      const numbered = key === 'steps';
      const mark = (numbered ? 60 : 44) * Math.max(1, Math.min(bs, 1.3)) * Math.max(f, 0.75);
      const pad = numbered ? 20 * f : 0;
      const gap = (numbered ? 16 : 10) * f;
      const inner = w - mark - 20 - pad * 2;
      const rows = items.map((t) => textBlock(t, { px: (numbered ? 38 : 36) * bs, min: minBody, f, bold: numbered, color: numbered ? inkOn(cardColor) : ink, width: inner }));
      const hOf = (b: Block) => Math.max(b.h, mark) + pad * 2;
      return {
        h: rows.reduce((a, b) => a + hOf(b), 0) + gap * (rows.length - 1),
        draw: (x, y) => {
          rows.forEach((b, i) => {
            const h = hOf(b);
            if (numbered) {
              roundRect(ctx, { x, y, w, h }, 24);
              ctx.fillStyle = cardColor;
              ctx.fill();
              ctx.strokeStyle = mix(primary, '#ffffff', 0.6);
              ctx.lineWidth = 3;
              ctx.stroke();
            }
            const cx = x + pad + mark / 2;
            const cy = y + h / 2;
            ctx.beginPath();
            ctx.arc(cx, cy, mark / 2, 0, Math.PI * 2);
            ctx.fillStyle = accent;
            ctx.fill();
            if (numbered) {
              setFont(Math.round(mark * 0.58), true);
              ctx.fillStyle = inkOn(accent);
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(String(i + 1), cx, cy + mark * 0.03);
            } else {
              ctx.beginPath();
              ctx.moveTo(cx - mark * 0.22, cy + mark * 0.02);
              ctx.lineTo(cx - mark * 0.05, cy + mark * 0.19);
              ctx.lineTo(cx + mark * 0.24, cy - mark * 0.17);
              ctx.strokeStyle = inkOn(accent);
              ctx.lineWidth = mark * 0.12;
              ctx.lineCap = 'round';
              ctx.lineJoin = 'round';
              ctx.stroke();
            }
            b.draw(x + pad + mark + 20, y + (h - b.h) / 2);
            y += h + gap;
          });
        }
      };
    }
    if (key === 'price') {
      if (!doc.price.trim() && !doc.promo.trim()) return null;
      const promo = doc.promo.trim() ? textBlock(doc.promo, { px: 36 * bs, min: minBody, f, bold: true, color: readable(doc.brand.accent, region.bg, ratio), width: w }) : null;
      const pad = 28 * f;
      const price = doc.price.trim() ? textBlock(doc.price, { px: (narrow ? 60 : 72) * bs, min: doc.senior ? 46 : 38, f, bold: true, color: inkOn(accent), width: w - pad * 2 }) : null;
      const gap = promo && price ? 8 : 0;
      return {
        h: (promo?.h ?? 0) + gap + (price ? price.h + 12 : 0),
        draw: (x, y) => {
          promo?.draw(x, y);
          if (!price) return;
          const py = y + (promo?.h ?? 0) + gap;
          roundRect(ctx, { x, y: py, w: price.width + pad * 2, h: price.h + 12 }, 24);
          ctx.fillStyle = accent;
          ctx.fill();
          price.draw(x + pad, py + 6);
        }
      };
    }
    if (key === 'cta') {
      if (!doc.cta.trim()) return null;
      const pad = 36 * f;
      const t = textBlock(doc.cta, { px: 38 * bs, min: minBody, f, bold: true, color: inkOn(primary), width: w - pad * 2 });
      const bw = t.width + pad * 2;
      const h = t.h + 24 * f;
      return {
        h,
        draw: (x, y) => {
          const bx = align === 'center' ? x + (w - bw) / 2 : x;
          roundRect(ctx, { x: bx, y, w: bw, h }, h / 2);
          ctx.fillStyle = primary;
          ctx.fill();
          t.draw(bx + pad, y + 12 * f);
        }
      };
    }
    if (key === 'quote') {
      if (!doc.review.text.trim()) return null;
      const markH = 70 * f;
      const t = textBlock(doc.review.text, { px: (narrow ? 40 : 46) * bs, min: doc.senior ? 36 : 28, f, color: ink, width: w });
      return {
        h: markH + 12 + t.h,
        draw: (x, y) => {
          ctx.fillStyle = accent;
          for (const dx of [0, markH * 0.62]) {
            ctx.beginPath();
            ctx.arc(x + dx + markH * 0.24, y + markH * 0.62, markH * 0.24, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.moveTo(x + dx, y + markH * 0.62);
            ctx.quadraticCurveTo(x + dx, y + markH * 0.12, x + dx + markH * 0.42, y + markH * 0.06);
            ctx.lineTo(x + dx + markH * 0.42, y + markH * 0.2);
            ctx.quadraticCurveTo(x + dx + markH * 0.2, y + markH * 0.28, x + dx + markH * 0.24, y + markH * 0.5);
            ctx.closePath();
            ctx.fill();
          }
          t.draw(x, y + markH + 12);
        }
      };
    }
    if (key === 'source') {
      if (!doc.review.source.trim()) return null;
      return textBlock(`รีวิวจาก ${doc.review.source.trim()}`, { px: 32 * bs, min: minBody, f, bold: true, color: readable(doc.brand.primary, region.bg, ratio), width: w });
    }
    // contact footer + the fixed age line for kids' perfume
    const parts: Block[] = [];
    const contact = doc.brand.contact.trim() || doc.brand.name.trim();
    if (contact) parts.push(textBlock(contact, { px: 34 * seniorK, min: 26, f, bold: true, color: ink, width: w, align: 'center' }));
    if (category === 'kids_perfume') parts.push(textBlock('สำหรับเด็กอายุ 2 ปีขึ้นไป', { px: 28 * seniorK, min: 26, f, color: ink, width: w, align: 'center' }));
    return {
      h: parts.reduce((a, b) => a + b.h, 0),
      draw: (x, y) => {
        for (const p of parts) {
          p.draw(x, y);
          y += p.h;
        }
      }
    };
  }

  const layout = layoutFor(template, size, !!images.photo, { primary, bg, card: cardColor });

  ctx.save();
  ctx.clearRect(0, 0, W, H);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const paint = (f: Layout['fills'][number]) => {
    ctx.fillStyle = f.color;
    if (f.radius) {
      ctx.save();
      ctx.shadowColor = 'rgba(30,20,10,0.14)';
      ctx.shadowBlur = 28;
      ctx.shadowOffsetY = 8;
      roundRect(ctx, f.rect, f.radius);
      ctx.fill();
      ctx.restore();
    } else ctx.fillRect(f.rect.x, f.rect.y, f.rect.w, f.rect.h);
  };
  layout.fills.filter((f) => !f.radius).forEach(paint);

  if (layout.image && images.photo) {
    const box = layout.image;
    ctx.save();
    roundRect(ctx, box, box.radius ?? 0);
    ctx.clip();
    ctx.fillStyle = mix(doc.brand.primary, '#ffffff', 0.86);
    ctx.fillRect(box.x, box.y, box.w, box.h);
    const p = placeImage(images.photo.width, images.photo.height, box, doc.focus[size], doc.image_fit);
    ctx.drawImage(images.photo, p.x, p.y, p.w, p.h);
    ctx.restore();
  }
  layout.fills.filter((f) => f.radius).forEach(paint);

  // Logo on a white plate so it stays visible on any photo or brand color.
  const L = layout.logo;
  if (images.logo) {
    const pad = 12;
    const s = Math.min((L.w - pad * 2) / images.logo.width, (L.h - pad * 2) / images.logo.height);
    const lw = images.logo.width * s;
    const lh = images.logo.height * s;
    roundRect(ctx, { x: L.x, y: L.y, w: lw + pad * 2, h: L.h }, 18);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.drawImage(images.logo, L.x + pad, L.y + (L.h - lh) / 2, lw, lh);
  } else if (doc.brand.name.trim()) {
    let f = 1;
    let t = textBlock(doc.brand.name.trim(), { px: 36, min: 20, f, bold: true, color: readable(doc.brand.primary, '#ffffff', ratio), width: L.w - 40 });
    while (t.h > L.h && f > 0.55) t = textBlock(doc.brand.name.trim(), { px: 36, min: 20, f: (f -= 0.05), bold: true, color: readable(doc.brand.primary, '#ffffff', ratio), width: L.w - 40 });
    if (t.h > L.h) overflow.push('ชื่อแบรนด์');
    roundRect(ctx, { x: L.x, y: L.y, w: t.width + 40, h: L.h }, 18);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.save();
    ctx.clip();
    t.draw(L.x + 20, L.y + (L.h - t.h) / 2);
    ctx.restore();
  }

  for (const region of layout.regions) {
    const { rect } = region;
    const minGap = 12;
    const build = (f: number) => {
      const blocks = region.blocks.map((k) => makeBlock(k, region, f)).filter((b): b is Block => !!b);
      return { blocks, h: blocks.reduce((a, b) => a + b.h, 0) + minGap * Math.max(0, blocks.length - 1) };
    };
    let f = 1;
    let built = build(f);
    while (built.h > rect.h && f > 0.5) built = build((f -= 0.04));
    if (!built.blocks.length) continue;
    if (built.h > rect.h + 0.5) overflow.push(region.name);
    else if (f < 0.99) shrunk.push(region.name);

    const n = built.blocks.length;
    const spare = Math.max(0, rect.h - built.h);
    const gap = minGap + (n > 1 ? Math.min(24, spare / (n + 1)) : 0);
    const total = built.h + (gap - minGap) * (n - 1);
    let y = rect.y + (region.valign === 'center' ? Math.max(0, (rect.h - total) / 2) : 0);
    ctx.save();
    ctx.beginPath();
    ctx.rect(rect.x - 8, rect.y - 4, rect.w + 16, rect.h + 8);
    ctx.clip();
    for (const b of built.blocks) {
      b.draw(rect.x, y);
      y += b.h + gap;
    }
    ctx.restore();
  }
  ctx.restore();
  return { overflow, shrunk };
}
