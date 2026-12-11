'use client';

// JANGZANA Style Library — gallery of the jangzana-video-editor clip styles
// with real demo clips, plus an order builder that writes the request to
// paste into Claude. Same design as the claude.ai artifact
// (claude.ai/artifact/H2G1mf5zfRRSjsjLKk9K6S), which this page replaces.
// Styles: lib/style-library/styles.ts · styles: ./style-library.css (.sl).

import { useEffect, useMemo, useRef, useState } from 'react';
import { CLIP_STYLES, type ClipStyle } from '@/lib/style-library/styles';
import './style-library.css';

type Filter = 'all' | 'demo' | 'ad' | 'zana' | 'noface';
const FILTERS: [Filter, string][] = [
  ['all', 'ทั้งหมด'],
  ['demo', 'มีคลิปตัวอย่าง'],
  ['ad', 'เหมาะกับแอด'],
  ['zana', 'ใช้กับ ZANA ได้'],
  ['noface', 'ไม่ต้องออกหน้า']
];
const PURPOSES = ['แอด', 'ออร์แกนิก', 'สอน / ความรู้'];
const LENGTHS = ['15 วิ', '30 วิ', '45 วิ', '60 วิ'];
const VOICES = ['พูดเอง (มีคลิป)', 'เสียง AI ElevenLabs', 'ไม่มีเสียงพูด (เพลง + เอฟเฟกต์)'];

function matches(s: ClipStyle, f: Filter) {
  if (f === 'demo') return !!s.video;
  if (f === 'ad') return s.ad;
  if (f === 'zana') return s.zana;
  if (f === 'noface') return !s.face;
  return true;
}

// Plays only while on screen (and never for reduced motion), so the page
// doesn't download and run every clip at once.
function DemoVideo({ s }: { s: ClipStyle }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) void el.play().catch(() => {});
        else el.pause();
      },
      { threshold: 0.35 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <video
      ref={ref}
      src={s.video}
      poster={s.poster}
      muted
      loop
      playsInline
      preload="none"
      controls={false}
      aria-label={`คลิปตัวอย่าง ${s.name}`}
    />
  );
}

function Card({ s, onUse }: { s: ClipStyle; onUse: () => void }) {
  return (
    <article className="sl-card">
      <div className="sl-media">
        {s.video ? (
          <DemoVideo s={s} />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={s.poster} alt={`ภาพตัวอย่าง ${s.name}`} loading="lazy" />
        )}
        <span className="sl-code">สไตล์ {s.code}</span>
        <span className="sl-demo-tag">{s.video ? 'คลิปจริง' : 'ภาพตัวอย่าง'}</span>
      </div>
      <div className="sl-body">
        <h3>{s.name}</h3>
        <p>{s.bestFor}</p>
        <div className="sl-kv">
          <b>ต้องมี: </b>
          {s.need}
        </div>
        <div className="sl-tags">
          {s.zana ? <span className="sl-tag zana">ใช้กับ ZANA ได้</span> : <span className="sl-tag nozana">ไม่ใช้กับสินค้าเด็ก ZANA</span>}
          {s.ad && <span className="sl-tag">แอด · ADS45</span>}
          {!s.face && <span className="sl-tag">ไม่ต้องออกหน้า</span>}
        </div>
        <button type="button" className="sl-use" onClick={onUse}>
          ใช้สไตล์นี้
        </button>
      </div>
    </article>
  );
}

export default function StyleLibraryClient() {
  const [filter, setFilter] = useState<Filter>('all');
  const [code, setCode] = useState('I');
  const [purpose, setPurpose] = useState(PURPOSES[0]);
  const [len, setLen] = useState('45 วิ');
  const [brand, setBrand] = useState('');
  const [voice, setVoice] = useState(VOICES[0]);
  const [material, setMaterial] = useState('');
  const [msg, setMsg] = useState('');
  const [music, setMusic] = useState('');
  const [copied, setCopied] = useState('');
  const builderRef = useRef<HTMLElement>(null);
  const outRef = useRef<HTMLPreElement>(null);

  const style = CLIP_STYLES.find((s) => s.code === code) ?? CLIP_STYLES[0];

  const order = [
    'ใช้สกิล jangzana-video-editor ตัดคลิปให้หน่อย',
    `สไตล์: ${style.code} · ${style.name}`,
    `ใช้ทำ: ${purpose}${purpose === 'แอด' ? ' (ใช้โครง ADS45: เสนอ 3 Angle ให้เลือกก่อน)' : ''}`,
    `แบรนด์/ลูกค้า: ${brand.trim() || '[ระบุ]'}`,
    `ความยาว: ${len}`,
    `วัตถุดิบที่มี: ${material.trim() || `[ระบุ — สไตล์นี้ต้องมี: ${style.need}]`}`,
    `เสียง: ${voice} · เพลง: ${music.trim() || 'ไม่ระบุ'}`,
    `ข้อความหลัก + ข้อเสนอ: ${msg.trim() || '[ระบุ]'}`,
    'เริ่มจากส่งแผน + ชุดเตรียมงานให้ดูก่อน ยังไม่ต้องตัด'
  ].join('\n');

  const warnings = useMemo(() => {
    const w: string[] = [];
    const b = brand.trim();
    if (!style.zana && /zana|ซาน่า/i.test(b) && !/จ้าง|jangzana/i.test(b)) w.push(`สไตล์ ${style.code} ไม่เหมาะกับสินค้าเด็ก ZANA — ลองสไตล์ A, B, E, G หรือ J`);
    if (/\d[\d,]*\s*(บาท|฿)/.test(msg) && !/\d{1,2}\s*(ม\.?ค|ก\.?พ|มี\.?ค|เม\.?ย|พ\.?ค|มิ\.?ย|ก\.?ค|ส\.?ค|ก\.?ย|ต\.?ค|พ\.?ย|ธ\.?ค)|\d{1,2}\/\d{1,2}/.test(msg))
      w.push('มีราคาแต่ยังไม่มีวันที่ยืนยัน — ใส่วันที่ของโปรล่าสุดด้วย');
    if (/รวย|ขายดีแน่|หายป่วย|การันตี|100%/.test(msg)) w.push('มีคำสัญญาผลลัพธ์ (รวย/การันตี/100%) — สกิลจะไม่ใส่คำเหล่านี้ในคลิป');
    return w;
  }, [brand, msg, style]);

  const use = (c: string) => {
    setCode(c);
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    builderRef.current?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth' });
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(order);
      setCopied('คัดลอกคำสั่งแล้ว');
    } catch {
      const el = outRef.current;
      if (el) {
        const r = document.createRange();
        r.selectNodeContents(el);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(r);
      }
      setCopied('เลือกข้อความให้แล้ว กด Ctrl+C');
    }
    window.setTimeout(() => setCopied(''), 2000);
  };

  return (
    <div className="sl">
      <div className="sl-wrap">
        <header className="sl-header">
          <h1>JANGZANA Style Library</h1>
          <p>คลังสไตล์คลิปของสกิล jangzana-video-editor · ดูตัวอย่างจริง เลือกสไตล์ แล้วสร้างคำสั่งด้านล่างไปวางใน Claude ได้เลย · คลิปแอดทุกสไตล์ใช้โครงเล่าเรื่อง ADS45 อัตโนมัติ</p>
        </header>

        <div className="sl-chips" role="group" aria-label="กรองสไตล์">
          {FILTERS.map(([id, label]) => (
            <button key={id} type="button" className="sl-chip" aria-pressed={filter === id} onClick={() => setFilter(id)}>
              {label}
            </button>
          ))}
        </div>

        <div className="sl-grid">
          {CLIP_STYLES.filter((s) => matches(s, filter)).map((s) => (
            <Card key={s.code} s={s} onUse={() => use(s.code)} />
          ))}
        </div>

        <section className="sl-builder" ref={builderRef} aria-labelledby="sl-builder-title">
          <h2 id="sl-builder-title">สร้างคำสั่งตัดต่อ</h2>
          <div className="sl-form">
            <label className="wide">
              สไตล์
              <select value={code} onChange={(e) => setCode(e.target.value)}>
                {CLIP_STYLES.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.code} · {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              ใช้ทำอะไร
              <select value={purpose} onChange={(e) => setPurpose(e.target.value)}>
                {PURPOSES.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
            <label>
              ความยาว
              <select value={len} onChange={(e) => setLen(e.target.value)}>
                {LENGTHS.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            </label>
            <label>
              แบรนด์ / ลูกค้า
              <input value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="เช่น ZANA, จ้างซาน่า, ร้านจักรยาน" />
            </label>
            <label>
              เสียง
              <select value={voice} onChange={(e) => setVoice(e.target.value)}>
                {VOICES.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label className="wide">
              วัตถุดิบที่มี
              <input value={material} onChange={(e) => setMaterial(e.target.value)} placeholder="เช่น คลิปพูด 1 ตัว, ภาพสินค้า 6 ภาพ, สกรีนช็อต 3 ภาพ" />
            </label>
            <label className="wide">
              ข้อความหลัก + ข้อเสนอ
              <textarea rows={3} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="เช่น ไม่ต้องพิมพ์บรีฟใหม่ทุกลูกค้า · โปร ... (ใส่วันที่ที่ยืนยันราคา)" />
            </label>
            <label className="wide">
              เพลง
              <input value={music} onChange={(e) => setMusic(e.target.value)} placeholder="ไฟล์เพลงที่มีสิทธิ์ใช้ / ไม่ใส่เพลง" />
            </label>
          </div>
          <div className="sl-out">
            <pre ref={outRef}>{order}</pre>
            {warnings.length > 0 && <div className="sl-warn">{warnings.join(' · ')}</div>}
            <div className="sl-copy-row">
              <button type="button" className="sl-copy" onClick={copy}>
                คัดลอกคำสั่ง
              </button>
              <span className="sl-copied" aria-live="polite">
                {copied}
              </span>
            </div>
          </div>
        </section>
        <p className="sl-foot">คลิปตัวอย่างสร้างด้วยสกิลนี้จริง · สไตล์ที่ยังไม่มีคลิปแสดงเป็นภาพตัวอย่าง · ชื่อลูกค้าในสกรีนช็อตเบลอไว้แล้ว</p>
      </div>
    </div>
  );
}
