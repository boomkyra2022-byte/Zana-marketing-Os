// Post Maker renderer — draws one post on a real-size canvas. The preview IS
// this canvas (scaled down with CSS) and the PNG is exported from it, so the
// two cannot differ. All text and the logo are drawn here by code, never by AI.
// Every template has its own arrangement per size (see layoutFor); images are
// cropped or letterboxed, never stretched.
import { displayName, POST_SIZES, type PostCategory, type PostDoc, type PostSize, type PostTemplate } from './types';

export interface PostImages {
  photo: CanvasImageSource & { width: number; height: number } | null;
  logo: CanvasImageSource & { width: number; height: number } | null;
}
export interface RenderResult {
  overflow: string[]; // areas whose text does not fit even at the smallest readable size
  shrunk: string[]; // areas drawn smaller than requested so the text fits
}
interface Rect { x: number; y: number; w: number; h: number }
type BlockKey = 'number' | 'cards' | 'headline' | 'sub' | 'points' | 'steps' | 'price' | 'cta' | 'quote' | 'source' | 'contact';
interface Region { rect: Rect; blocks: BlockKey[]; bg: string; align?: 'left' | 'center'; valign?: 'top' | 'center' | 'bottom'; name: string }
interface Layout { fills: { rect: Rect; color: string; radius?: number }[]; image: (Rect & { radius?: number }) | null; logo: Rect; logoAlign: 'left' | 'center'; regions: Region[] }
interface Block { h: number; lines?: number; draw: (x: number, y: number) => void }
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

// Same number of lines, but the narrowest box that still gives it: avoids a
// headline that ends in one lonely word.
export function balanceText(measure: (s: string) => number, text: string, width: number): string[] {
  const full = wrapText(measure, text, width);
  if (full.length < 2) return full;
  let lo = width / full.length / 1.5;
  let hi = width;
  let best = full;
  for (let i = 0; i < 9; i++) {
    const mid = (lo + hi) / 2;
    const lines = wrapText(measure, text, mid);
    if (lines.length === full.length && lines.every((l) => measure(l) <= mid)) {
      best = lines;
      hi = mid;
    } else lo = mid;
  }
  return best;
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

const rgba = (hex: string, a: number) => `rgba(${rgb(hex).join(',')},${a})`;

function archPath(ctx: Ctx, r: Rect) {
  const k = r.w / 2;
  ctx.beginPath();
  ctx.moveTo(r.x, r.y + r.h);
  ctx.lineTo(r.x, r.y + k);
  ctx.arc(r.x + k, r.y + k, k, Math.PI, 0);
  ctx.lineTo(r.x + r.w, r.y + r.h);
  ctx.closePath();
}
function sparkle(ctx: Ctx, x: number, y: number, r: number, color: string) {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fillStyle = color;
  ctx.fill();
}
// A round logo saved on a square backing has four matching corners that differ
// from the middle of each side. Those corners are cut off when it is drawn.
function isRoundLogo(ctx: Ctx, logo: NonNullable<PostImages['logo']>) {
  if (Math.abs(logo.width / logo.height - 1) > 0.1) return false;
  ctx.clearRect(0, 0, 64, 64);
  ctx.drawImage(logo, 0, 0, 64, 64);
  const d = ctx.getImageData(0, 0, 64, 64).data;
  ctx.clearRect(0, 0, 64, 64);
  const at = (x: number, y: number) => Array.from(d.slice((y * 64 + x) * 4, (y * 64 + x) * 4 + 4));
  const far = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  const corners = [at(3, 3), at(60, 3), at(3, 60), at(60, 60)];
  const sides = [at(32, 4), at(59, 32), at(32, 59), at(4, 32)];
  return corners.every((c) => far(c, corners[0]) < 45) && sides.filter((s) => far(s, corners[0]) > 60).length >= 3;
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

// One page of a carousel. The cover and the CTA page are drawn like a post.
export interface PageInfo { index: number; total: number; numbered: boolean }

export function renderPost(ctx: Ctx, args: { doc: PostDoc; template: PostTemplate; category: PostCategory; size: PostSize; images: PostImages; page?: PageInfo }): RenderResult {
  const { doc, template, category, size, images, page } = args;
  const last = !!page && page.index === page.total - 1;
  const inner = !!page && page.index > 0 && !last; // content page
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

  const look = doc.look ?? 'classic';
  const modern = look !== 'classic';
  const dark = look === 'poster' && !inner; // text sits on the deep brand color

  const setFont = (px: number, bold: boolean) => {
    ctx.font = `${bold ? 700 : 400} ${px}px "${family}"`;
  };

  function textBlock(text: string, o: { px: number; min: number; f: number; bold?: boolean; color: string; width: number; align?: 'left' | 'center'; title?: string }): Block & { width: number } {
    const px = Math.round(Math.max(o.min, o.px * o.f));
    setFont(px, !!o.bold);
    const lines = (o.title ? balanceText : wrapText)((s) => ctx.measureText(s).width, text, o.width);
    // Line box = the font's own ascent + descent, so stacked vowels and tone
    // marks (ที่ ปู่ ฟื้น) never touch the line above or get cut off.
    const m = ctx.measureText('ปี่ฟื้นกฎุ');
    // Big titles use the measured ink of the tallest marks instead: tighter, still no collision.
    const asc = o.title ? m.actualBoundingBoxAscent * 1.03 : Math.max(m.fontBoundingBoxAscent || px * 1.1, m.actualBoundingBoxAscent);
    const desc = o.title ? m.actualBoundingBoxDescent * 1.03 : Math.max(m.fontBoundingBoxDescent || px * 0.4, m.actualBoundingBoxDescent);
    const lh = asc + desc;
    const width = Math.max(0, ...lines.map((l) => ctx.measureText(l).width));
    return {
      h: lines.length * lh,
      lines: lines.length,
      width,
      draw: (x, y) => {
        setFont(px, !!o.bold);
        ctx.fillStyle = o.color;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        lines.forEach((l, i) => {
          const dx = o.align === 'center' ? (o.width - ctx.measureText(l).width) / 2 : 0;
          // `title` = color of the closing line, for a two-tone headline
          if (o.title && lines.length > 1 && i === lines.length - 1) ctx.fillStyle = o.title;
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
      if (modern) {
        const px = template === 'review' ? 62 : narrow ? 80 : size === 'square' ? 88 : 98;
        return textBlock(doc.headline, { px: px * hs, min: doc.senior ? 48 : 42, f, bold: true, color: dark ? ink : readable(doc.brand.primary, region.bg, Math.max(ratio, 6)), title: readable(doc.brand.accent, region.bg, ratio), width: w, align });
      }
      const base = template === 'review' ? 52 : narrow ? 66 : size === 'story' ? 88 : 80;
      const color = region.bg === primary ? ink : readable(doc.brand.primary, region.bg, ratio);
      return textBlock(doc.headline, { px: base * hs, min: doc.senior ? 48 : 40, f, bold: true, color, width: w, align });
    }
    if (key === 'sub') {
      if (!doc.sub.trim()) return null;
      return textBlock(doc.sub, { px: 36 * bs, min: minBody, f, color: ink, width: w, align });
    }
    if (key === 'number') {
      if (!inner || !page?.numbered) return null;
      const text = String(page.index).padStart(2, '0');
      const px = Math.round((narrow ? 130 : 170) * f);
      setFont(px, true);
      const m = ctx.measureText('0');
      const asc = m.actualBoundingBoxAscent;
      const tw = ctx.measureText(text).width;
      return {
        h: asc + 12,
        draw: (x, y) => {
          setFont(px, true);
          ctx.fillStyle = readable(doc.brand.accent, region.bg, 3);
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
          ctx.fillText(text, align === 'center' ? x + (w - tw) / 2 : x, y + asc);
        }
      };
    }
    if (key === 'points' || key === 'steps' || key === 'cards') {
      const items = doc.points.filter((p) => p.trim());
      if (!items.length) return null;
      const numbered = key === 'steps';
      const boxed = key !== 'points';
      const mark = (numbered ? 60 : 44) * Math.max(1, Math.min(bs, 1.3)) * Math.max(f, 0.75);
      const pad = boxed ? 20 * f : 0;
      const gap = (boxed ? 16 : 10) * f;
      const textW = w - mark - 20 - pad * 2;
      const rows = items.map((t) => textBlock(t, { px: (numbered ? 38 : 36) * bs, min: minBody, f, bold: numbered, color: boxed ? inkOn(cardColor) : ink, width: textW }));
      const hOf = (b: Block) => Math.max(b.h, mark) + pad * 2;
      return {
        h: rows.reduce((a, b) => a + hOf(b), 0) + gap * (rows.length - 1),
        draw: (x, y) => {
          if (align === 'center' && !boxed) x += Math.max(0, (textW - Math.max(...rows.map((b) => b.width))) / 2);
          rows.forEach((b, i) => {
            const h = hOf(b);
            if (boxed) {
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
      const promo = doc.promo.trim() ? textBlock(doc.promo, { px: 36 * bs, min: minBody, f, bold: true, color: readable(doc.brand.accent, region.bg, ratio), width: w, align }) : null;
      const pad = 28 * f;
      const price = doc.price.trim() ? textBlock(doc.price, { px: (narrow ? 60 : 72) * bs, min: doc.senior ? 46 : 38, f, bold: true, color: inkOn(accent), width: w - pad * 2 }) : null;
      const gap = promo && price ? 8 : 0;
      return {
        h: (promo?.h ?? 0) + gap + (price ? price.h + 12 : 0),
        draw: (x, y) => {
          promo?.draw(x, y);
          if (!price) return;
          const py = y + (promo?.h ?? 0) + gap;
          if (align === 'center') x += (w - price.width - pad * 2) / 2;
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
      const fill = dark ? accent : primary;
      const t = textBlock(doc.cta, { px: 38 * bs, min: minBody, f, bold: true, color: inkOn(fill), width: w - pad * 2 });
      const bw = t.width + pad * 2;
      const h = t.h + 24 * f;
      return {
        h,
        draw: (x, y) => {
          const bx = align === 'center' ? x + (w - bw) / 2 : x;
          roundRect(ctx, { x: bx, y, w: bw, h }, h / 2);
          ctx.fillStyle = fill;
          ctx.fill();
          t.draw(bx + pad, y + 12 * f);
        }
      };
    }
    if (key === 'quote') {
      if (!doc.review.text.trim()) return null;
      const markH = 70 * f;
      const t = textBlock(doc.review.text, { px: (narrow ? 40 : 46) * bs, min: doc.senior ? 36 : 28, f, color: ink, width: w, align });
      return {
        h: markH + 12 + t.h,
        draw: (x, y) => {
          const qx = align === 'center' ? x + (w - markH * 1.1) / 2 : x;
          ctx.fillStyle = modern ? readable(doc.brand.accent, region.bg, 3) : accent;
          for (const dx of [0, markH * 0.62]) {
            ctx.beginPath();
            ctx.arc(qx + dx + markH * 0.24, y + markH * 0.62, markH * 0.24, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.moveTo(qx + dx, y + markH * 0.62);
            ctx.quadraticCurveTo(qx + dx, y + markH * 0.12, qx + dx + markH * 0.42, y + markH * 0.06);
            ctx.lineTo(qx + dx + markH * 0.42, y + markH * 0.2);
            ctx.quadraticCurveTo(qx + dx + markH * 0.2, y + markH * 0.28, qx + dx + markH * 0.24, y + markH * 0.5);
            ctx.closePath();
            ctx.fill();
          }
          t.draw(x, y + markH + 12);
        }
      };
    }
    if (key === 'source') {
      if (!doc.review.source.trim()) return null;
      return textBlock(`รีวิวจาก ${doc.review.source.trim()}`, { px: 32 * bs, min: minBody, f, bold: true, color: readable(doc.brand.primary, region.bg, ratio), width: w, align });
    }
    // contact footer + the fixed age line for kids' perfume
    const parts: Block[] = [];
    const contact = page && !last ? `เลื่อนอ่านต่อ  ${page.index + 1}/${page.total}  »` : doc.brand.contact.trim() || (modern ? displayName(doc.brand.name) : doc.brand.name.trim());
    if (contact) parts.push(textBlock(contact, { px: (modern ? 30 : 34) * seniorK, min: 26, f, bold: true, color: ink, width: w, align: modern ? align : 'center' }));
    if (category === 'kids_perfume') parts.push(textBlock('สำหรับเด็กอายุ 2 ปีขึ้นไป', { px: 28 * seniorK, min: 26, f, color: ink, width: w, align: modern ? align : 'center' }));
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

  if (inner && look === 'poster') return drawSlide();
  if (modern) return drawLook();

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

  // ---- 'poster' and 'frame' looks ----
  function drawLook(): RenderResult {
    const poster = look === 'poster';
    const story = size === 'story';
    const photo = images.photo;
    const round = !!images.logo && isRoundLogo(ctx, images.logo);
    // Text on a photo sits on this color; it is dense enough behind the text to
    // keep the contrast even over a white picture.
    const deep = doc.senior ? '#ffffff' : mix(doc.brand.primary, '#0d0508', 0.72);
    const ground = poster ? deep : bg;
    const soft = mix(bg, doc.brand.primary, doc.senior ? 0.08 : 0.2);
    const tint = poster ? mix(deep, doc.brand.primary, doc.senior ? 0.1 : 0.28) : soft;
    // Colors are checked against the worst background a letter can land on.
    const behind = poster && photo ? mix(deep, doc.senior ? '#000000' : '#ffffff', 0.14) : tint;
    const keys: BlockKey[] = inner ? ['number', 'headline', 'sub', 'cards'] : template === 'promo' ? ['headline', 'sub', 'points', 'price', 'cta'] : template === 'knowledge' ? ['headline', 'sub', 'steps', 'cta'] : ['headline', 'sub', 'quote', 'source', 'cta'];
    // Story: keep everything out of the top 250px and bottom 300px.
    const bottom = story ? 1600 : H - 44;
    const side = !poster && size === 'square' && !!photo;
    const align = poster && photo ? 'left' : side ? 'left' : 'center';
    const arch: Rect | null = poster || !photo ? null
      : side ? { x: 600, y: 84, w: 420, h: H - 84 }
      : story ? { x: 150, y: 256, w: 780, h: 640 } : { x: 170, y: 64, w: 740, h: doc.senior ? 470 : 560 };

    ctx.save();
    ctx.clearRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // contact line first: the main text stacks on top of it
    const footRegion: Region = { name: 'ช่องทางติดต่อ', rect: { x: 64, y: 0, w: side ? 500 : W - 128, h: 130 }, blocks: ['contact'], bg: behind, align };
    let ff = 1;
    let foot = makeBlock('contact', footRegion, ff);
    while (foot && foot.h > footRegion.rect.h && ff > 0.6) foot = makeBlock('contact', footRegion, (ff -= 0.05));
    if (foot && foot.h > footRegion.rect.h) overflow.push(footRegion.name);
    const footY = bottom - (foot?.h ?? 0);

    const logoH = side ? 128 : 132;
    let logoY = poster ? (story ? 262 : 48) : arch && !side ? arch.y + arch.h - logoH / 2 : story ? 270 : 60;
    let top = poster && photo ? (story ? 640 : size === 'square' ? 300 : 420) : logoY + logoH + 24;
    const textBottom = footY - 34;
    const region: Region = { name: 'เนื้อหาหลัก', rect: { x: 64, y: top, w: side ? 500 : W - 128, h: textBottom - top }, blocks: keys, bg: behind, align };
    const gap = 20;
    const build = (f: number) => {
      const blocks = keys.map((k) => makeBlock(k, region, f)).filter((b): b is Block => !!b);
      return { blocks, h: blocks.reduce((a, b) => a + b.h, 0) + gap * Math.max(0, blocks.length - 1) };
    };
    let f = 1;
    let main = build(f);
    const fit = () => {
      f = 1;
      main = build(f);
      while (main.h > region.rect.h && f > 0.5) main = build((f -= 0.04));
    };
    fit();
    // A lot of text: give it room from the picture before the letters get small.
    while (arch && !side && f < 0.86 && arch.h - 40 >= arch.w / 2 + 10) {
      arch.h -= 40;
      logoY -= 40;
      top -= 40;
      region.rect.y = top;
      region.rect.h = textBottom - top;
      fit();
    }
    // Little text: let it grow, so a headline on its own still fills the post.
    if (f === 1) {
      for (let g = 1.05; g <= 1.4; g += 0.05) {
        const next = build(g);
        if (next.h > region.rect.h * (poster && photo ? 0.55 : 0.62) || (last ? false : page ? next.blocks.some((b, i) => b.lines !== main.blocks[i]?.lines) : next.blocks[0]?.lines !== main.blocks[0]?.lines)) break;
        main = next;
      }
    }
    if (main.h > region.rect.h + 0.5) overflow.push(region.name);
    else if (f < 0.99) shrunk.push(region.name);
    const textY = poster && photo ? textBottom - main.h : region.rect.y + Math.max(0, (region.rect.h - main.h) / 2);

    // background
    if (poster && photo) {
      ctx.fillStyle = deep;
      ctx.fillRect(0, 0, W, H);
      // "whole picture" mode fits the photo into the part the text leaves free
      const box = doc.image_fit === 'cover' ? { x: 0, y: 0, w: W, h: H } : { x: 0, y: 0, w: W, h: Math.max(H * 0.35, textY - 20) };
      const p = placeImage(photo.width, photo.height, box, doc.focus[size], doc.image_fit);
      ctx.save();
      ctx.beginPath();
      ctx.rect(box.x, box.y, box.w, box.h);
      ctx.clip();
      ctx.drawImage(photo, p.x, p.y, p.w, p.h);
      ctx.restore();
      const fade = 240;
      const start = Math.max(0, textY - fade);
      const g = ctx.createLinearGradient(0, start, 0, H);
      const at = (y: number) => Math.min(1, Math.max(0, (y - start) / (H - start)));
      g.addColorStop(0, rgba(deep, 0));
      g.addColorStop(at(textY - 100), rgba(deep, 0.5));
      g.addColorStop(at(textY - 8), rgba(deep, 0.86));
      g.addColorStop(1, rgba(deep, 0.97));
      ctx.fillStyle = g;
      ctx.fillRect(0, start, W, H - start);
    } else {
      ctx.fillStyle = ground;
      ctx.fillRect(0, 0, W, H);
      const dots: [number, number, number][] = side ? [[W - 120, H - 260, 520]] : [[W * 0.98, H * 0.1, W * 0.42], [W * 0.02, H * 0.96, W * 0.36]];
      ctx.fillStyle = tint;
      for (const [x, y, r] of dots) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (arch && photo) {
      archPath(ctx, { x: arch.x - 20, y: arch.y - 20, w: arch.w + 40, h: arch.h + (side ? 40 : 20) });
      ctx.strokeStyle = accent;
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.save();
      archPath(ctx, arch);
      ctx.clip();
      ctx.fillStyle = soft;
      ctx.fillRect(arch.x, arch.y, arch.w, arch.h);
      const p = placeImage(photo.width, photo.height, arch, doc.focus[size], doc.image_fit);
      ctx.drawImage(photo, p.x, p.y, p.w, p.h);
      ctx.restore();
      const star = readable(doc.brand.accent, bg, 2);
      sparkle(ctx, arch.x + 14, arch.y + 60, 40, star);
      sparkle(ctx, arch.x - 34, arch.y + 124, 20, star);
      if (!side) sparkle(ctx, arch.x + arch.w + 30, arch.y + arch.h - 90, 30, star);
    }

    drawLogo(logoY, logoH, !(poster && photo) && !side, round);
    ctx.save();
    ctx.beginPath();
    ctx.rect(region.rect.x - 12, region.rect.y - 12, region.rect.w + 24, region.rect.h + 24);
    ctx.clip();
    let y = textY;
    for (const b of main.blocks) {
      b.draw(region.rect.x, y);
      y += b.h + gap;
    }
    ctx.restore();

    if (foot) {
      const line = align === 'center' ? { x: W / 2 - 60, w: 120 } : { x: 64, w: 96 };
      ctx.fillStyle = readable(doc.brand.accent, behind, 3);
      ctx.fillRect(line.x, footY - 14, line.w, 5);
      foot.draw(footRegion.rect.x, footY);
    }
    ctx.restore();
    return { overflow, shrunk };
  }

  function drawLogo(logoY: number, logoH: number, mid: boolean, round: boolean) {
    if (images.logo) {
      const plate = round ? 6 : 14;
      const s = Math.min(((round ? logoH : 360) - plate * 2) / images.logo.width, (logoH - plate * 2) / images.logo.height);
      const lw = images.logo.width * s;
      const lh = images.logo.height * s;
      const pw = lw + plate * 2;
      const ph = round ? pw : lh + plate * 2;
      const x = mid ? (W - pw) / 2 : 56;
      const y = logoY + (mid ? (logoH - ph) / 2 : 0);
      ctx.save();
      ctx.shadowColor = 'rgba(20,10,10,0.25)';
      ctx.shadowBlur = 20;
      ctx.shadowOffsetY = 4;
      roundRect(ctx, { x, y, w: pw, h: ph }, round ? pw : 22);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.restore();
      ctx.save();
      if (round) {
        ctx.beginPath();
        ctx.arc(x + pw / 2, y + ph / 2, (Math.min(lw, lh) / 2) * 0.97, 0, Math.PI * 2);
        ctx.clip();
      }
      ctx.drawImage(images.logo, x + plate, y + plate, lw, lh);
      ctx.restore();
    } else if (displayName(doc.brand.name)) {
      const o = { px: 38, min: 20, bold: true, color: readable(doc.brand.primary, '#ffffff', ratio), width: 380 };
      let nf = 1;
      let t = textBlock(displayName(doc.brand.name), { ...o, f: nf });
      while (t.h > logoH - 24 && nf > 0.55) t = textBlock(displayName(doc.brand.name), { ...o, f: (nf -= 0.05) });
      if (t.h > logoH) overflow.push('ชื่อแบรนด์');
      const pw = t.width + 56;
      const ph = t.h + 20;
      const x = mid ? (W - pw) / 2 : 56;
      const y = logoY + (mid ? (logoH - ph) / 2 : 0);
      roundRect(ctx, { x, y, w: pw, h: ph }, ph / 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      t.draw(x + 28, y + 10);
    }
  }

  // ---- 'poster' look, content page of a carousel: light, one idea per page ----
  function drawSlide(): RenderResult {
    const story = size === 'story';
    const square = size === 'square';
    const photo = images.photo;
    const round = !!images.logo && isRoundLogo(ctx, images.logo);
    const { index, total } = page!;
    const tint = mix(bg, doc.brand.primary, doc.senior ? 0.05 : 0.14);
    const side = square && !!photo;
    const footY = story ? 1560 : H - 84;
    const pic: Rect | null = !photo ? null : side ? { x: 620, y: 0, w: W - 620, h: H } : { x: 0, y: 0, w: W, h: story ? 860 : 600 };
    const logoY = story ? 262 : 48;
    const logoH = photo ? 116 : 104;
    const w = side ? 500 : W - 128;

    ctx.save();
    ctx.clearRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const age = category === 'kids_perfume' ? textBlock('สำหรับเด็กอายุ 2 ปีขึ้นไป', { px: 28 * seniorK, min: 26, f: 1, color: doc.senior ? '#000000' : inkOn(tint), width: w }) : null;
    const textBottom = footY - 28 - (age ? age.h + 8 : 0);

    const region: Region = { name: 'เนื้อหาหลัก', rect: { x: 64, y: 0, w, h: 0 }, blocks: ['number', 'headline', 'sub', 'cards'], bg: tint };
    const place = () => {
      region.rect.y = pic && !side ? pic.h + 36 : logoY + logoH + 32;
      region.rect.h = textBottom - region.rect.y;
    };
    place();
    const gap = 22;
    const build = (f: number) => {
      const blocks = region.blocks.map((k) => makeBlock(k, region, f)).filter((b): b is Block => !!b);
      return { blocks, h: blocks.reduce((a, b) => a + b.h, 0) + gap * Math.max(0, blocks.length - 1) };
    };
    let f = 1;
    let main = build(f);
    const fit = () => {
      f = 1;
      main = build(f);
      while (main.h > region.rect.h && f > 0.5) main = build((f -= 0.04));
    };
    fit();
    while (pic && !side && f < 0.98 && pic.h - 40 >= (story ? 480 : 320)) {
      pic.h -= 40;
      place();
      fit();
    }
    if (f === 1) {
      for (let g = 1.05; g <= 1.5; g += 0.05) {
        const next = build(g);
        if (next.h > region.rect.h * 0.8) break;
        main = next;
      }
    }
    if (main.h > region.rect.h + 0.5) overflow.push(region.name);
    else if (f < 0.99) shrunk.push(region.name);

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    // Each circle is cut by the page edge and finished on the next page, so
    // the set reads as one long picture while swiping.
    ctx.fillStyle = tint;
    const circle = (seam: number, x: number) => {
      if (seam < 1 || seam > total - 3) return; // content pages only
      ctx.beginPath();
      ctx.arc(x, H * (seam % 2 ? 0.78 : 0.3), W * 0.34, 0, Math.PI * 2);
      ctx.fill();
    };
    circle(index - 1, 0);
    circle(index, W);

    if (pic && photo) {
      ctx.save();
      if (side) roundRect(ctx, { x: pic.x, y: 0, w: pic.w + 80, h: H }, 0);
      else roundRect(ctx, { x: 0, y: -80, w: W, h: pic.h + 80 }, 56);
      ctx.clip();
      ctx.fillStyle = mix(bg, doc.brand.primary, 0.2);
      ctx.fillRect(pic.x, pic.y, pic.w, pic.h);
      const p = placeImage(photo.width, photo.height, pic, doc.focus[size], doc.image_fit);
      ctx.drawImage(photo, p.x, p.y, p.w, p.h);
      ctx.restore();
    }
    drawLogo(logoY, logoH, false, round);

    ctx.save();
    ctx.beginPath();
    ctx.rect(region.rect.x - 12, region.rect.y - 12, w + 24, region.rect.h + 24);
    ctx.clip();
    let y = region.rect.y + Math.max(0, (region.rect.h - main.h) / 2);
    for (const b of main.blocks) {
      b.draw(region.rect.x, y);
      y += b.h + gap;
    }
    ctx.restore();

    // progress line + arrow
    age?.draw(64, footY - 20 - age.h);
    const barW = w - 90;
    const step = barW / total;
    for (let i = 0; i < total; i++) {
      roundRect(ctx, { x: 64 + i * step, y: footY + 18, w: step - 8, h: 8 }, 4);
      ctx.fillStyle = i <= index ? readable(doc.brand.accent, tint, 3) : mix(tint, doc.brand.primary, 0.3);
      ctx.fill();
    }
    const ax = 64 + w - 8;
    ctx.beginPath();
    ctx.moveTo(ax - 50, footY + 22);
    ctx.lineTo(ax, footY + 22);
    ctx.moveTo(ax - 18, footY + 6);
    ctx.lineTo(ax, footY + 22);
    ctx.lineTo(ax - 18, footY + 38);
    ctx.strokeStyle = readable(doc.brand.primary, tint, 4.5);
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
    return { overflow, shrunk };
  }
}
