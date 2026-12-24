'use client';

// Carousel part of Post Maker: AI draft for the whole set, page order, and the
// text of the page being edited. The photo controls live in post-maker-client.
import { useState } from 'react';
import { hasPriceTalk } from '@/lib/post-maker/risk';
import { emptySlide, MAX_POINTS, MAX_SLIDES, MIN_SLIDES, pageName, POST_SIZES, SIZE_KEYS, type Carousel, type PostDoc, type PostSize, type Slide } from '@/lib/post-maker/types';

interface Props {
  doc: PostDoc;
  page: number;
  drafting: boolean;
  onPage: (i: number) => void;
  onChange: (p: Partial<PostDoc>) => void;
  onDraft: (topic: string, facts: string) => void;
}

export default function CarouselFields({ doc, page, drafting, onPage, onChange, onDraft }: Props) {
  const [topic, setTopic] = useState('');
  const [facts, setFacts] = useState('');
  const c = doc.carousel!;
  const total = c.slides.length;
  const slide = c.slides[page];
  const isLast = page === total - 1;
  const content = page > 0 && !isLast; // cover and CTA keep their places

  const set = (p: Partial<Carousel>) => onChange({ carousel: { ...c, ...p } });
  function edit(p: Partial<Slide>) {
    const talk = hasPriceTalk([p.headline, p.sub, ...(p.points ?? [])].filter(Boolean).join('\n'));
    onChange({ carousel: { ...c, slides: c.slides.map((s, i) => (i === page ? { ...s, ...p } : s)) }, ...(talk ? { price_confirmed: false } : {}) });
  }
  function move(by: number) {
    const slides = [...c.slides];
    [slides[page], slides[page + by]] = [slides[page + by], slides[page]];
    set({ slides });
    onPage(page + by);
  }
  function add() {
    const at = isLast ? page : page + 1;
    set({ slides: [...c.slides.slice(0, at), emptySlide(), ...c.slides.slice(at)] });
    onPage(at);
  }
  function remove() {
    const used = slide.headline || slide.sub || slide.points.some(Boolean) || slide.image_path;
    if (used && !window.confirm(`ลบหน้า ${page + 1} ไหม?`)) return;
    set({ slides: c.slides.filter((_, i) => i !== page) });
  }

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          <span className="field-label">ขนาดทั้งชุด</span>
          <select value={c.size} onChange={(e) => set({ size: e.target.value as PostSize })}>
            {SIZE_KEYS.map((s) => (
              <option key={s} value={s}>
                {POST_SIZES[s].label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm sm:pt-6">
          <input type="checkbox" checked={c.numbered} onChange={(e) => set({ numbered: e.target.checked })} />
          ใส่เลขข้อในหน้าเนื้อหา
        </label>
      </div>

      <details open={!c.slides.slice(1).some((s) => s.headline)} className="rounded-lg border border-[var(--border)] p-3">
        <summary className="cursor-pointer text-sm font-semibold">✦ AI ร่างข้อความทั้ง {total} หน้า</summary>
        <div className="pt-3 flex flex-col gap-3">
          <label>
            <span className="field-label">หัวข้อ</span>
            <input value={topic} maxLength={300} placeholder="เช่น วิธีฉีดน้ำหอมให้กลิ่นอยู่ได้นาน" onChange={(e) => setTopic(e.target.value)} />
          </label>
          <label>
            <span className="field-label">ข้อมูลจริงที่ให้ AI ใช้ได้</span>
            <textarea rows={3} value={facts} maxLength={3000} placeholder="ตัวเลข ราคา หรือโปรที่ไม่ได้พิมพ์ตรงนี้ AI จะใส่ไม่ได้" onChange={(e) => setFacts(e.target.value)} />
          </label>
          <div>
            <button type="button" className="btn-secondary" disabled={topic.trim().length < 3} onClick={() => onDraft(topic.trim(), facts.trim())}>
              {drafting ? 'AI กำลังร่าง…' : 'ร่างทั้งชุด'}
            </button>
          </div>
        </div>
      </details>

      <div className="flex flex-col gap-2">
        <span className="field-label">3. ข้อความทีละหน้า</span>
        <div className="flex gap-1 flex-wrap" role="group" aria-label="เลือกหน้าที่จะแก้">
          {c.slides.map((s, i) => (
            <button key={i} type="button" data-page={i} aria-pressed={page === i} title={s.headline || 'ยังว่าง'} onClick={() => onPage(i)} className={`rounded-lg border border-[var(--border)] px-3 py-2 text-sm ${page === i ? 'bg-[var(--accent-terracotta-tint)] font-semibold' : ''}`}>
              {i + 1}
              {i === 0 || i === total - 1 ? ` ${pageName(i, total)}` : ''}
              {!s.headline.trim() && <span className="text-amber-700"> •</span>}
            </button>
          ))}
        </div>
        <div className="flex gap-3 flex-wrap text-sm">
          <button type="button" className="underline py-1 disabled:opacity-40" disabled={!content || page === 1} onClick={() => move(-1)}>
            ← เลื่อนไปก่อน
          </button>
          <button type="button" className="underline py-1 disabled:opacity-40" disabled={!content || page === total - 2} onClick={() => move(1)}>
            เลื่อนไปหลัง →
          </button>
          <button type="button" className="underline py-1 disabled:opacity-40" disabled={total >= MAX_SLIDES} onClick={add}>
            + เพิ่มหน้า
          </button>
          <button type="button" className="underline py-1 text-red-700 disabled:opacity-40" disabled={!content || total <= MIN_SLIDES} onClick={remove}>
            ลบหน้านี้
          </button>
        </div>
      </div>

      <label>
        <span className="field-label">
          พาดหัวหน้า {page + 1} ({pageName(page, total)})
        </span>
        <textarea rows={2} maxLength={300} value={slide.headline} onChange={(e) => edit({ headline: e.target.value })} />
      </label>
      <label>
        <span className="field-label">ข้อความรองหน้า {page + 1}</span>
        <textarea rows={2} maxLength={400} value={slide.sub} onChange={(e) => edit({ sub: e.target.value })} />
      </label>
      <div className="flex flex-col gap-2">
        {slide.points.map((p, i) => (
          <div key={i} className="flex gap-2 items-center">
            <input aria-label={`ข้อ ${i + 1}`} placeholder={`ข้อ ${i + 1}`} maxLength={300} value={p} onChange={(e) => edit({ points: slide.points.map((x, j) => (j === i ? e.target.value : x)) })} />
            <button type="button" className="text-sm underline p-2 shrink-0" aria-label={`ลบข้อ ${i + 1}`} onClick={() => edit({ points: slide.points.filter((_, j) => j !== i) })}>
              ลบ
            </button>
          </div>
        ))}
        {slide.points.length < MAX_POINTS && (
          <button type="button" className="text-sm underline self-start py-1" onClick={() => edit({ points: [...slide.points, ''] })}>
            + เพิ่มข้อย่อย
          </button>
        )}
      </div>
    </>
  );
}
