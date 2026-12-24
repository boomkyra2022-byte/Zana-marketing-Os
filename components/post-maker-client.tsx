'use client';

// Post Maker — brand → template → text/photo → live preview → approve → PNG/ZIP.
// The three canvases below are the real export files (1080px wide), scaled
// down with CSS, so the download is always exactly what the preview shows.
import { useEffect, useMemo, useRef, useState } from 'react';
import CarouselFields from '@/components/carousel-fields';
import ClientBoard from '@/components/client-board';
import BrandKitForm, { StoragePreview } from '@/components/brand-kit-form';
import { loadPostFont, loadStorageImage, pngName, fileBase, saveBlob, toBlob, uploadImage, zipCanvases } from '@/lib/post-maker/browser';
import { renderPost, type PageInfo, type RenderResult } from '@/lib/post-maker/render';
import { checkRisk, hasPriceTalk, issueKey, missingForApproval } from '@/lib/post-maker/risk';
import {
  brandSnapshot, CATEGORIES, docFiles, emptyCarousel, emptyDoc, guessCategory, isPostFont, LOOKS, MAX_POINTS, metaOf, pageName, slideDoc, POST_FONTS, POST_SIZES, SIZE_KEYS, TEMPLATES,
  type DesignMeta, type Focus, type PostCategory, type PostDoc, type PostFont, type PostLook, type PostSize, type PostTemplate, type Slide, type StudioDesign
} from '@/lib/post-maker/types';
import type { StudioClient } from '@/types/database';

interface Work {
  row: StudioDesign | null; // null = not saved yet
  title: string;
  template: PostTemplate;
  category: PostCategory;
  doc: PostDoc;
}

async function api<T>(method: string, body?: unknown, query = ''): Promise<T> {
  const res = await fetch('/api/post-maker' + query, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error || `เกิดข้อผิดพลาด (${res.status})`);
  return json as T;
}

const newWork = (c: StudioClient): Work => ({ row: null, title: '', template: 'promo', category: guessCategory(c), doc: emptyDoc(c) });
const fromRow = (row: StudioDesign): Work => ({ row, title: row.title, template: row.template, category: row.category, doc: row.content });
// Everything that gets drawn: three sizes of one post, or every page of a carousel.
interface Frame { id: string; label: string; size: PostSize; doc: PostDoc; page?: PageInfo }
function framesOf({ doc }: Work): Frame[] {
  if (!doc.carousel) return SIZE_KEYS.map((s) => ({ id: s, label: POST_SIZES[s].label, size: s, doc }));
  const { slides, size, numbered } = doc.carousel;
  return slides.map((_, i) => ({ id: `p${i}`, label: `หน้า ${i + 1} ${pageName(i, slides.length)}`, size, doc: slideDoc(doc, i), page: { index: i, total: slides.length, numbered } }));
}
const hasText = (s: Slide) => !!(s.headline.trim() || s.sub.trim() || s.points.some((p) => p.trim()));
const keyOf = (w: Work) => JSON.stringify([w.template, w.category, w.doc]);

export default function PostMakerClient({ initialClients, initialDesigns, canWrite }: { initialClients: StudioClient[]; initialDesigns: DesignMeta[]; canWrite: boolean }) {
  const [clients, setClients] = useState(initialClients);
  const [designs, setDesigns] = useState(initialDesigns);
  const [clientId, setClientId] = useState(initialClients[0]?.id ?? '');
  const [work, setWork] = useState<Work | null>(initialClients[0] ? newWork(initialClients[0]) : null);
  const [savedKey, setSavedKey] = useState(() => (initialClients[0] ? keyOf(newWork(initialClients[0])) : ''));
  const [kitVersion, setKitVersion] = useState(0); // remounts the kit form after an import
  const [size, setSize] = useState<PostSize>('square');
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [ideas, setIdeas] = useState<string[]>([]);
  const [acks, setAcks] = useState<Record<string, boolean>>({});
  const [rendered, setRendered] = useState<{ key: string; results: Record<string, RenderResult> } | null>(null);
  const [renderErr, setRenderErr] = useState('');
  const [page, setPage] = useState(0); // carousel page being edited
  const [showAll, setShowAll] = useState(false);
  const canvases = useRef<Record<string, HTMLCanvasElement | null>>({});
  const drawn = useRef<Record<string, { canvas: HTMLCanvasElement; key: string; result: RenderResult }>>({});
  const sessionRef = useRef(0); // bumps on every open/switch so late replies are ignored

  const client = clients.find((c) => c.id === clientId) ?? null;
  const key = work ? keyOf(work) : '';
  const dirty = !!work && (key !== savedKey || (work.row ? work.title !== work.row.title : false));
  const approved = work?.row?.status === 'approved' && !dirty;
  const ready = !!rendered && rendered.key === key && !renderErr;

  const frames = useMemo(() => (work ? framesOf(work) : []), [work]);
  const carousel = work?.doc.carousel;
  const at = carousel ? Math.min(page, carousel.slides.length - 1) : 0;
  const current = carousel ? `p${at}` : size;

  // ---- draw every frame that changed ----
  useEffect(() => {
    if (!work) return;
    let live = true;
    const timer = window.setTimeout(async () => {
      try {
        const { doc, template, category } = work;
        const paths = [...new Set(docFiles(doc))];
        const [images] = await Promise.all([Promise.all(paths.map(loadStorageImage)), loadPostFont(doc.brand.font)]);
        const image = (p: string | null) => (p ? images[paths.indexOf(p)] : null);
        if (!live) return;
        const results: Record<string, RenderResult> = {};
        for (const f of frames) {
          const canvas = canvases.current[f.id];
          const ctx = canvas?.getContext('2d');
          if (!canvas || !ctx) throw new Error('เบราว์เซอร์นี้วาดภาพไม่ได้');
          const frameKey = JSON.stringify([f.doc, f.size, f.page, template, category]);
          const old = drawn.current[f.id];
          if (old?.canvas !== canvas || old.key !== frameKey) {
            const result = renderPost(ctx, { doc: f.doc, template: f.page ? 'promo' : template, category, size: f.size, images: { photo: image(f.doc.image_path), logo: image(f.doc.brand.logo_path) }, page: f.page });
            drawn.current[f.id] = { canvas, key: frameKey, result };
          }
          results[f.id] = drawn.current[f.id].result;
        }
        setRendered({ key, results });
        setRenderErr('');
      } catch (e: any) {
        if (live) setRenderErr(e?.message || 'โหลดฟอนต์หรือรูปไม่สำเร็จ');
      }
    }, 80);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
    // `key` covers template, category and doc.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const issues = useMemo(() => (work ? checkRisk(work.doc, work.template, work.category, client?.banned) : []), [work, client?.banned]);
  const missing = useMemo(() => (work ? missingForApproval(work.doc, work.template) : []), [work]);
  const blocks = issues.filter((i) => i.level === 'block');
  const warns = issues.filter((i) => i.level === 'warn');
  const overflow = ready ? frames.flatMap((f) => (rendered!.results[f.id]?.overflow ?? []).map((a) => ({ id: f.id, label: f.label, a }))) : [];
  const shrunk = ready ? rendered!.results[current]?.shrunk ?? [] : [];
  const allAcked = warns.every((w) => acks[issueKey(w)]);
  const canApprove = canWrite && !busy && ready && !missing.length && !blocks.length && !overflow.length && allAcked;

  function load(w: Work) {
    sessionRef.current++;
    setWork(w);
    setPage(0);
    setSavedKey(keyOf(w));
    setIdeas([]);
    setAcks(Object.fromEntries((w.row?.acknowledged ?? []).map((k) => [k, true])));
    setErr('');
  }
  const okToLeave = () => !dirty || window.confirm('งานนี้ยังไม่ได้บันทึก ออกเลยไหม?');
  function flash(m: string) {
    setMsg(m);
    window.setTimeout(() => setMsg(''), 3000);
  }
  function openClient(c: StudioClient) {
    if (c.id === clientId || !okToLeave()) return;
    setClientId(c.id);
    load(newWork(c));
  }
  function switchBrand(id: string) {
    const c = clients.find((x) => x.id === id);
    if (c) openClient(c);
  }
  function mergeClients(list: StudioClient[]) {
    setClients((cs) => [...cs.filter((x) => !list.some((c) => c.id === x.id)), ...list].sort((a, b) => a.name.localeCompare(b.name, 'th')));
    // A post that was never saved follows the Brand Card; saved ones keep their own copy.
    const mine = list.find((c) => c.id === clientId);
    if (mine) setWork((w) => (w && !w.row ? { ...w, doc: { ...w.doc, brand: brandSnapshot(mine) } } : w));
  }
  const patch = (p: Partial<Work>) => setWork((w) => (w ? { ...w, ...p } : w));
  // Typing a price or offer into any text box also needs a fresh confirmation.
  const patchDoc = (p: Partial<PostDoc>) => {
    const talk = hasPriceTalk([p.headline, p.sub, p.cta, ...(p.points ?? [])].filter(Boolean).join('\n'));
    setWork((w) => (w ? { ...w, doc: { ...w.doc, ...(talk ? { price_confirmed: false } : {}), ...p } } : w));
  };
  // A new price or offer has to be confirmed again.
  const patchPrice = (p: Partial<Pick<PostDoc, 'price' | 'promo'>>) => patchDoc({ ...p, price_confirmed: false });
  const patchBrand = (p: Partial<PostDoc['brand']>) => setWork((w) => (w ? { ...w, doc: { ...w.doc, brand: { ...w.doc.brand, ...p } } } : w));
  const patchSlide = (i: number, p: Partial<Slide>) =>
    setWork((w) => (w?.doc.carousel ? { ...w, doc: { ...w.doc, carousel: { ...w.doc.carousel, slides: w.doc.carousel.slides.map((s, j) => (j === i ? { ...s, ...p } : s)) } } } : w));
  const patchPhoto = (p: Partial<Pick<PostDoc, 'image_path' | 'image_fit'>>) => (carousel ? patchSlide(at, p) : patchDoc(p));
  const patchFocus = (p: Partial<Focus>, all = false) =>
    setWork((w) => {
      if (!w) return w;
      if (w.doc.carousel) {
        const slides = w.doc.carousel.slides.map((s, i) => (i === at ? { ...s, focus: { ...s.focus, ...p } } : s));
        return { ...w, doc: { ...w.doc, carousel: { ...w.doc.carousel, slides } } };
      }
      const focus = { ...w.doc.focus };
      for (const s of all ? SIZE_KEYS : [size]) focus[s] = { ...focus[all ? size : s], ...p };
      return { ...w, doc: { ...w.doc, focus } };
    });

  function keep(row: StudioDesign) {
    setDesigns((ds) => [metaOf(row), ...ds.filter((d) => d.id !== row.id)]);
  }
  function chooseTemplate(t: PostTemplate | 'carousel') {
    if (!work) return;
    const { carousel: set, ...rest } = work.doc;
    if (t === 'carousel') {
      if (set) return;
      const first = emptyCarousel();
      first.slides[0] = { ...first.slides[0], headline: rest.headline, sub: rest.sub, image_path: rest.image_path, image_fit: rest.image_fit, focus: rest.focus.portrait };
      setPage(0);
      patch({ template: 'knowledge', doc: { ...rest, look: rest.look === 'frame' ? 'frame' : 'poster', carousel: first } });
      return;
    }
    if (set?.slides.some(hasText) && !window.confirm('เปลี่ยนเป็นโพสต์หน้าเดียว ข้อความในหน้าอื่นของ Carousel จะหายไป เปลี่ยนเลยไหม?')) return;
    patch({ template: t, doc: set ? { ...rest, headline: set.slides[0].headline, sub: set.slides[0].sub, image_path: set.slides[0].image_path } : rest });
  }
  async function run(name: string, job: (still: () => boolean) => Promise<void>) {
    const at = sessionRef.current;
    const still = () => sessionRef.current === at;
    setBusy(name);
    setErr('');
    try {
      await job(still);
    } catch (e: any) {
      if (still()) setErr(e.message);
    }
    setBusy(null);
  }

  async function persist(w: Work): Promise<StudioDesign> {
    const title = w.title.trim() || (w.doc.carousel?.slides[0] ?? w.doc).headline.trim().slice(0, 80) || (w.doc.carousel ? 'Carousel' : TEMPLATES[w.template]);
    const body = { title, template: w.template, category: w.category, content: w.doc };
    const { design } = w.row
      ? await api<{ design: StudioDesign }>('PATCH', { action: 'save', id: w.row.id, updated_at: w.row.updated_at, ...body })
      : await api<{ design: StudioDesign }>('POST', { action: 'create', client_id: clientId, ...body });
    keep(design);
    setWork((cur) => (cur ? { ...cur, row: design, title: cur.title === w.title ? design.title : cur.title } : cur));
    setSavedKey(keyOf(w));
    return design;
  }
  const save = () => run('save', async () => {
    if (!work) return;
    await persist(work);
    flash('บันทึกแล้ว');
  });
  const approve = () => run('approve', async () => {
    if (!work) return;
    const row = dirty || !work.row ? await persist(work) : work.row;
    const { design } = await api<{ design: StudioDesign }>('PATCH', { action: 'approve', id: row.id, updated_at: row.updated_at, acknowledged: warns.map(issueKey) });
    keep(design);
    setWork((cur) => (cur ? { ...cur, row: design } : cur));
    flash('อนุมัติแล้ว ดาวน์โหลดได้เลย');
  });
  const unapprove = () => run('approve', async () => {
    if (!work?.row) return;
    const { design } = await api<{ design: StudioDesign }>('PATCH', { action: 'unapprove', id: work.row.id, updated_at: work.row.updated_at });
    keep(design);
    setWork((cur) => (cur ? { ...cur, row: design } : cur));
  });
  const open = (d: DesignMeta) => okToLeave() && run('open', async (still) => {
    const { design } = await api<{ design: StudioDesign }>('GET', undefined, `?design=${d.id}`);
    if (still()) load(fromRow(design));
  });
  const duplicate = (d: DesignMeta) => okToLeave() && run('dup', async () => {
    const { design } = await api<{ design: StudioDesign }>('POST', { action: 'duplicate', id: d.id });
    keep(design);
    load(fromRow(design));
    flash('ทำสำเนาแล้ว ราคา/โปรถูกล้าง ให้กรอกใหม่');
  });
  const remove = (d: DesignMeta) => window.confirm(`ลบงาน "${d.title}" ถาวรไหม?`) && run('del', async () => {
    await api('DELETE', undefined, `?id=${d.id}`);
    setDesigns((ds) => ds.filter((x) => x.id !== d.id));
    if (work?.row?.id === d.id && client) load(newWork(client));
  });
  const pickPhoto = (file: File | undefined) => file && run('photo', async (still) => {
    const path = await uploadImage(clientId, file);
    if (still()) patchPhoto({ image_path: path });
  });
  const askAI = () => run('ai', async (still) => {
    if (!work) return;
    setIdeas([]);
    const { headlines } = await api<{ headlines: string[] }>('POST', { action: 'headlines', client_id: clientId, template: work.template, category: work.category, content: work.doc });
    if (still()) setIdeas(headlines);
  });
  const draftSet = (topic: string, facts: string) => {
    if (!carousel || (carousel.slides.some(hasText) && !window.confirm('ข้อความเดิมทุกหน้าจะถูกแทนที่ รูปยังอยู่ ร่างใหม่เลยไหม?'))) return;
    return run('draft', async (still) => {
      const res = await api<{ slides: Pick<Slide, 'headline' | 'sub' | 'points'>[]; cta: string; dropped: number }>('POST', { action: 'carousel', client_id: clientId, category: work!.category, pages: carousel.slides.length, topic, facts });
      if (!still()) return;
      setWork((w) => (w?.doc.carousel ? { ...w, doc: { ...w.doc, price_confirmed: false, cta: res.cta || w.doc.cta, carousel: { ...w.doc.carousel, slides: w.doc.carousel.slides.map((s, i) => ({ ...s, ...res.slides[i] })) } } } : w));
      setPage(0);
      flash(res.dropped ? `ร่างแล้ว ตัดออก ${res.dropped} บรรทัดที่มีตัวเลขหรือคำเคลมที่คุณไม่ได้กรอก อ่านทวนทุกหน้าก่อนอนุมัติ` : 'ร่างแล้ว อ่านทวนทุกหน้าก่อนอนุมัติ');
    });
  };
  // Carousel pages are numbered so they sort in posting order.
  const fileName = (f: Frame) => (f.page ? `${String(f.page.index + 1).padStart(2, '0')}_` : '') + pngName(work?.title || client?.name || 'post', f.size);
  const downloadOne = () => run('dl', async () => {
    const f = frames.find((x) => x.id === current);
    const c = canvases.current[current];
    if (c && f) saveBlob(await toBlob(c), fileName(f));
  });
  const downloadAll = () => run('dl', async () => {
    if (!work) return;
    const list = frames.map((f) => [fileName(f), canvases.current[f.id]] as const).filter((x): x is [string, HTMLCanvasElement] => !!x[1]);
    saveBlob(await zipCanvases(list), `${fileBase(work.title || client?.name || 'post')}.zip`);
  });

  const board = (
    <ClientBoard
      clients={clients}
      designs={designs}
      currentId={clientId}
      canWrite={canWrite}
      locked={!!busy}
      onOpen={openClient}
      onChanged={(list) => {
        mergeClients(list);
        setKitVersion((v) => v + 1);
      }}
    />
  );
  if (!client || !work) return board;

  const { doc, template } = work;
  const mine = designs.filter((d) => d.client_id === clientId);
  const photo = carousel ? carousel.slides[at] : { image_path: doc.image_path, image_fit: doc.image_fit, focus: doc.focus[size] };
  const focus = photo.focus;
  const canDownload = approved && ready && !overflow.length && !busy;
  const priceTalk = template === 'promo' ? !!(doc.price.trim() || doc.promo.trim()) || hasPriceTalk([doc.headline, doc.sub, ...doc.points, doc.cta].join('\n')) : missing.some((m) => m.includes('ราคา')) || doc.price_confirmed;
  const slider = (label: string, value: number, min: number, max: number, onChange: (v: number) => void) => (
    <label className="text-sm">
      <span className="field-label">
        {label} {Math.round(value * 100)}%
      </span>
      <input type="range" min={min} max={max} step={0.05} value={value} style={{ padding: 0 }} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
  const color = (k: 'primary' | 'background' | 'accent', label: string) => (
    <label className="flex items-center gap-2 text-sm">
      <input type="color" value={doc.brand[k]} onChange={(e) => patchBrand({ [k]: e.target.value })} style={{ width: 48, height: 40, padding: 4 }} />
      {label}
    </label>
  );

  return (
    <div className="flex flex-col gap-4">
      {!canWrite && <div className="card p-3 text-sm">บัญชี Viewer: เปิดดูและดาวน์โหลดงานที่อนุมัติแล้วได้ แต่แก้ไขไม่ได้</div>}
      {board}

      <div className="card p-4 flex flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            <span className="field-label">1. แบรนด์</span>
            <select value={clientId} disabled={!!busy} onChange={(e) => switchBrand(e.target.value)}>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="field-label">หมวดสินค้า (ใช้เลือกกฎตรวจคำ)</span>
            <select value={work.category} disabled={!canWrite || !!busy} onChange={(e) => patch({ category: e.target.value as PostCategory })}>
              {Object.entries(CATEGORIES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        </div>
        <details>
          <summary className="cursor-pointer text-sm font-semibold">ชุดแบรนด์: โลโก้ สี ฟอนต์ ช่องทางติดต่อ</summary>
          <div className="pt-3">
            <BrandKitForm
              key={`${client.id}:${kitVersion}`}
              client={client}
              canWrite={canWrite}
              onSaved={(c) => mergeClients([c])}
            />
          </div>
        </details>
        <details open={mine.length > 0}>
          <summary className="cursor-pointer text-sm font-semibold">งานที่บันทึกไว้ ({mine.length})</summary>
          <ul className="pt-2 flex flex-col gap-1 max-h-64 overflow-y-auto">
            {mine.map((d) => (
              <li key={d.id} className={`flex items-center gap-2 flex-wrap rounded-lg px-2 py-1 ${d.id === work.row?.id ? 'bg-[var(--accent-terracotta-tint)]' : ''}`}>
                <button type="button" disabled={!!busy} className="text-left flex-1 min-w-[10rem] truncate py-1" onClick={() => open(d)}>
                  {d.title} <span className="text-xs text-[var(--text-muted)]">· {d.kind ? 'Carousel' : TEMPLATES[d.template]}</span>
                </button>
                <span className={`text-xs rounded-full px-2 py-0.5 ${d.status === 'approved' ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-700'}`}>{d.status === 'approved' ? 'อนุมัติแล้ว' : 'ร่าง'}</span>
                {canWrite && (
                  <>
                    <button type="button" disabled={!!busy} className="text-sm underline p-1" onClick={() => duplicate(d)}>
                      ทำสำเนา
                    </button>
                    <button type="button" disabled={!!busy} className="text-sm underline p-1 text-red-700" onClick={() => remove(d)}>
                      ลบ
                    </button>
                  </>
                )}
              </li>
            ))}
            {!mine.length && <li className="text-sm text-[var(--text-muted)]">ยังไม่มีงานของแบรนด์นี้</li>}
          </ul>
        </details>
        {canWrite && work.row && (
          <div>
            <button type="button" className="btn-secondary" disabled={!!busy} onClick={() => okToLeave() && load(newWork(client))}>
              + เริ่มงานใหม่
            </button>
          </div>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(320px,420px)] items-start">
        <fieldset disabled={!canWrite || !!busy} className="card p-4 flex flex-col gap-4 min-w-0">
          <div>
            <span className="field-label">2. เทมเพลต</span>
            <div className="flex gap-2 flex-wrap">
              {(Object.keys(TEMPLATES) as PostTemplate[]).map((t) => (
                <button key={t} type="button" aria-pressed={!carousel && template === t} className={!carousel && template === t ? 'btn-primary' : 'btn-secondary'} onClick={() => chooseTemplate(t)}>
                  {TEMPLATES[t]}
                </button>
              ))}
              <button type="button" aria-pressed={!!carousel} className={carousel ? 'btn-primary' : 'btn-secondary'} onClick={() => chooseTemplate('carousel')}>
                Carousel หลายหน้า
              </button>
            </div>
          </div>

          <div>
            <span className="field-label">ดีไซน์</span>
            <div className="flex gap-2 flex-wrap">
              {(Object.keys(LOOKS) as PostLook[]).filter((l) => !carousel || l !== 'classic').map((l) => (
                <button key={l} type="button" aria-pressed={(doc.look ?? 'classic') === l} className={(doc.look ?? 'classic') === l ? 'btn-primary' : 'btn-secondary'} onClick={() => patchDoc({ look: l })}>
                  {LOOKS[l]}
                </button>
              ))}
            </div>
          </div>
          <label>
            <span className="field-label">ชื่องาน (ใช้เป็นชื่อไฟล์)</span>
            <input value={work.title} maxLength={200} placeholder="เว้นว่างได้ ระบบใช้พาดหัวแทน" onChange={(e) => patch({ title: e.target.value })} />
          </label>

          {carousel ? (
            <CarouselFields key={clientId} doc={doc} page={at} drafting={busy === 'draft'} onPage={setPage} onChange={patchDoc} onDraft={draftSet} />
          ) : (
          <>
          <div className="flex flex-col gap-2">
            <label>
              <span className="field-label">3. พาดหัว</span>
              <textarea rows={2} maxLength={300} value={doc.headline} onChange={(e) => patchDoc({ headline: e.target.value })} />
            </label>
            <div>
              <button type="button" className="btn-secondary" onClick={askAI}>
                {busy === 'ai' ? 'AI กำลังเขียน…' : '✦ AI ช่วยเขียนพาดหัว 3 แบบ'}
              </button>
            </div>
            {ideas.length > 0 && (
              <div className="flex flex-col gap-2">
                {ideas.map((h) => (
                  <button key={h} type="button" className="btn-secondary text-left" onClick={() => patchDoc({ headline: h })}>
                    {h}
                  </button>
                ))}
                {ideas.length < 3 && <p className="text-xs text-[var(--text-muted)]">แบบที่มีตัวเลขหรือคำเคลมที่คุณไม่ได้กรอกถูกตัดออก</p>}
              </div>
            )}
          </div>

          <label>
            <span className="field-label">ข้อความรอง</span>
            <input value={doc.sub} maxLength={400} onChange={(e) => patchDoc({ sub: e.target.value })} />
          </label>

          {template === 'review' ? (
            <>
              <label>
                <span className="field-label">ข้อความรีวิวจริง (คัดลอกคำของลูกค้า)</span>
                <textarea rows={4} maxLength={1000} value={doc.review.text} onChange={(e) => patchDoc({ review: { ...doc.review, text: e.target.value, consent: false } })} />
              </label>
              <label>
                <span className="field-label">ที่มา เช่น คุณ A · LINE OA</span>
                <input value={doc.review.source} maxLength={200} onChange={(e) => patchDoc({ review: { ...doc.review, source: e.target.value, consent: false } })} />
              </label>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" checked={doc.review.consent} onChange={(e) => patchDoc({ review: { ...doc.review, consent: e.target.checked } })} />
                ยืนยันว่าเป็นรีวิวจริงของลูกค้า และได้รับอนุญาตให้เผยแพร่แล้ว
              </label>
            </>
          ) : (
            <div className="flex flex-col gap-2">
              <span className="field-label">{template === 'promo' ? 'จุดเด่น' : 'ข้อความรู้'} (สูงสุด {MAX_POINTS} ข้อ)</span>
              {doc.points.map((p, i) => (
                <input key={i} aria-label={`ข้อ ${i + 1}`} placeholder={`ข้อ ${i + 1}`} maxLength={300} value={p} onChange={(e) => patchDoc({ points: doc.points.map((x, j) => (j === i ? e.target.value : x)) })} />
              ))}
              {doc.points.length < MAX_POINTS && (
                <button type="button" className="text-sm underline self-start py-1" onClick={() => patchDoc({ points: [...doc.points, ''] })}>
                  + เพิ่มข้อ
                </button>
              )}
            </div>
          )}

          </>
          )}

          {(template === 'promo' || (carousel && at === carousel.slides.length - 1)) && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label>
                <span className="field-label">ราคา (กรอกเองทุกครั้ง)</span>
                <input value={doc.price} maxLength={100} placeholder="เช่น 199 บาท" onChange={(e) => patchPrice({ price: e.target.value })} />
              </label>
              <label>
                <span className="field-label">โปร (กรอกเองทุกครั้ง)</span>
                <input value={doc.promo} maxLength={200} onChange={(e) => patchPrice({ promo: e.target.value })} />
              </label>
            </div>
          )}
          {priceTalk && (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={doc.price_confirmed} onChange={(e) => patchDoc({ price_confirmed: e.target.checked })} />
              ยืนยันว่าราคา/โปรในโพสต์นี้เป็นปัจจุบัน
            </label>
          )}

          <label>
            <span className="field-label">CTA{carousel ? ' (อยู่หน้าสุดท้าย)' : ''}</span>
            <input value={doc.cta} maxLength={100} placeholder="เช่น ทักแชทสั่งซื้อ" onChange={(e) => patchDoc({ cta: e.target.value })} />
          </label>
          <label>
            <span className="field-label">ชื่อแบรนด์บนภาพนี้ (ใช้เมื่อไม่มีโลโก้หรือช่องทางติดต่อ)</span>
            <input value={doc.brand.name} maxLength={200} onChange={(e) => patchBrand({ name: e.target.value })} />
          </label>
          <label>
            <span className="field-label">ช่องทางติดต่อบนภาพนี้</span>
            <input value={doc.brand.contact} maxLength={300} onChange={(e) => patchBrand({ contact: e.target.value })} />
          </label>

          <div className="flex flex-col gap-2">
            <label>
              <span className="field-label">{carousel ? `รูปของหน้า ${at + 1}` : 'รูปสินค้า / รูปประกอบ'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  void pickPhoto(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
            {busy === 'photo' && <p className="text-sm">กำลังอัปโหลดรูป…</p>}
            {carousel && at > 0 && !photo.image_path && carousel.slides[0].image_path && (
              <button type="button" className="text-sm underline self-start py-1" onClick={() => patchPhoto({ image_path: carousel.slides[0].image_path })}>
                ใช้รูปเดียวกับหน้าปก
              </button>
            )}
            {photo.image_path && (
              <div className="flex gap-3 flex-wrap items-start">
                <StoragePreview path={photo.image_path} alt="รูปในโพสต์" className="h-20 rounded-lg" />
                <div className="flex-1 min-w-[14rem] flex flex-col gap-2">
                  <div className="text-sm font-semibold">ตำแหน่งรูป: {carousel ? `หน้า ${at + 1}` : POST_SIZES[size].label}</div>
                  <select aria-label="วิธีวางรูป" value={photo.image_fit} onChange={(e) => patchPhoto({ image_fit: e.target.value as PostDoc['image_fit'] })}>
                    <option value="cover">เต็มกรอบ (ตัดขอบส่วนเกิน)</option>
                    <option value="contain">เห็นทั้งรูป</option>
                  </select>
                  {slider('ซ้าย–ขวา', focus.x, 0, 1, (x) => patchFocus({ x }))}
                  {slider('บน–ล่าง', focus.y, 0, 1, (y) => patchFocus({ y }))}
                  {slider('ซูม', focus.zoom, 1, 3, (zoom) => patchFocus({ zoom }))}
                  <div className="flex gap-3 text-sm">
                    {!carousel && (
                      <button type="button" className="underline py-1" onClick={() => patchFocus({}, true)}>
                        ใช้ตำแหน่งนี้ทุกขนาด
                      </button>
                    )}
                    <button type="button" className="underline py-1" onClick={() => patchPhoto({ image_path: null })}>
                      เอารูปออก
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-3">
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={doc.senior} onChange={(e) => patchDoc({ senior: e.target.checked })} />
              โหมดผู้อ่าน 50+ (ตัวใหญ่ พื้นขาว คอนทราสต์สูง)
            </label>
            <div className="flex gap-4 flex-wrap">
              {color('primary', 'สีหลัก')}
              {color('background', 'สีพื้น')}
              {color('accent', 'สีเน้น')}
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-sm">
                <span className="field-label">ฟอนต์</span>
                <select value={doc.brand.font} onChange={(e) => isPostFont(e.target.value) && patchBrand({ font: e.target.value })}>
                  {(Object.keys(POST_FONTS) as PostFont[]).map((f) => (
                    <option key={f} value={f}>
                      {POST_FONTS[f].label}
                    </option>
                  ))}
                </select>
              </label>
              {slider('ขนาดพาดหัว', doc.headline_scale, 0.7, 1.5, (v) => patchDoc({ headline_scale: v }))}
              {slider('ขนาดเนื้อหา', doc.body_scale, 0.7, 1.5, (v) => patchDoc({ body_scale: v }))}
            </div>
            <button type="button" className="text-sm underline self-start py-1" onClick={() => patchDoc({ brand: brandSnapshot(client) })}>
              ใช้ค่าล่าสุดจาก Brand Card
            </button>
          </div>
        </fieldset>

        <div className="flex flex-col gap-4 lg:sticky lg:top-4 min-w-0">
          <div className="card p-4 flex flex-col gap-3">
            <div className="flex gap-1 flex-wrap" role="tablist" aria-label={carousel ? 'หน้า' : 'ขนาดภาพ'}>
              {frames.map((f, i) => (
                <button
                  key={f.id}
                  type="button"
                  role="tab"
                  aria-selected={current === f.id}
                  aria-label={f.label}
                  onClick={() => (carousel ? setPage(i) : setSize(f.size))}
                  className={`flex-1 rounded-lg px-2 py-2 text-sm ${current === f.id ? 'bg-[var(--accent-terracotta-tint)] font-semibold' : ''}`}
                >
                  {carousel ? i + 1 : f.label}
                  {overflow.some((o) => o.id === f.id) && <span className="text-red-700"> · ล้น</span>}
                </button>
              ))}
            </div>
            {carousel && (
              <button type="button" className="text-sm underline self-start py-1" onClick={() => setShowAll((v) => !v)}>
                {showAll ? 'ดูทีละหน้า' : 'ดูทั้งชุดพร้อมกัน'}
              </button>
            )}
            <div className={carousel && showAll ? 'grid grid-cols-3 gap-2' : ''}>
              {frames.map((f, i) => (
                <canvas
                  key={`${f.id}-${f.size}`} // a new size is a new canvas: resizing one would blank it
                  ref={(el) => {
                    canvases.current[f.id] = el;
                  }}
                  data-size={f.id}
                  width={POST_SIZES[f.size].w}
                  height={POST_SIZES[f.size].h}
                  role="img"
                  aria-label={`ตัวอย่างภาพ ${f.label}`}
                  onClick={() => carousel && setPage(i)}
                  className={`rounded-lg border mx-auto ${carousel && showAll && f.id === current ? 'border-[var(--accent-terracotta)]' : 'border-[var(--border)]'}`}
                  style={{ display: (carousel && showAll) || f.id === current ? 'block' : 'none', maxWidth: '100%', maxHeight: '70vh', width: 'auto', height: 'auto' }}
                />
              ))}
            </div>
            {renderErr && <p className="text-sm text-red-700">สร้างตัวอย่างไม่ได้: {renderErr}</p>}
            {!ready && !renderErr && <p className="text-sm text-[var(--text-muted)]">กำลังวาดภาพ…</p>}
            {overflow.map((o) => (
              <p key={o.id + o.a} className="text-sm text-red-700">
                {o.label}: ข้อความส่วน “{o.a}” ยาวเกินพื้นที่ ย่อข้อความหรือลดขนาดฟอนต์
              </p>
            ))}
            {shrunk.length > 0 && <p className="text-xs text-[var(--text-muted)]">{carousel ? 'หน้า' : 'ขนาด'}นี้ย่อตัวอักษรส่วน “{shrunk.join(', ')}” ให้พอดีพื้นที่แล้ว</p>}
          </div>

          <div className="card p-4 flex flex-col gap-3">
            <div className="font-semibold">4. ตรวจและอนุมัติ</div>
            {missing.map((m) => (
              <p key={m} className="text-sm text-amber-700">
                • {m}
              </p>
            ))}
            {blocks.map((i) => (
              <p key={issueKey(i)} className="text-sm text-red-700">
                ต้องแก้ · {i.field}: “{i.match}” {i.message}
              </p>
            ))}
            {warns.map((i) => {
              const k = issueKey(i);
              return (
                <label key={k} className="flex items-start gap-2 text-sm text-amber-700">
                  <input type="checkbox" disabled={!canWrite || approved} checked={!!acks[k]} onChange={(e) => setAcks((a) => ({ ...a, [k]: e.target.checked }))} />
                  <span>
                    ตรวจแล้ว · {i.field}: “{i.match}” {i.message}
                  </span>
                </label>
              );
            })}
            {!missing.length && !issues.length && !overflow.length && <p className="text-sm text-green-700">ไม่พบคำเสี่ยงตามกฎที่ตั้งไว้</p>}
            {err && <p className="text-sm text-red-700 whitespace-pre-line" role="alert">{err}</p>}
            {msg && <p className="text-sm text-green-700" role="status">{msg}</p>}
            {canWrite && (
              <div className="flex gap-2 flex-wrap">
                <button type="button" className="btn-secondary" disabled={!!busy || !dirty} onClick={save}>
                  {busy === 'save' ? 'กำลังบันทึก…' : 'บันทึกร่าง'}
                </button>
                {approved ? (
                  <button type="button" className="btn-secondary" disabled={!!busy} onClick={unapprove}>
                    ยกเลิกอนุมัติ
                  </button>
                ) : (
                  <button type="button" className="btn-primary" disabled={!canApprove} onClick={approve}>
                    {busy === 'approve' ? 'กำลังอนุมัติ…' : 'อนุมัติโพสต์นี้'}
                  </button>
                )}
              </div>
            )}
            <div className="flex gap-2 flex-wrap">
              <button type="button" className="btn-success disabled:opacity-50" disabled={!canDownload} onClick={downloadOne}>
                ดาวน์โหลด PNG {carousel ? 'หน้านี้' : 'ขนาดนี้'}
              </button>
              <button type="button" className="btn-secondary disabled:opacity-50" disabled={!canDownload} onClick={downloadAll}>
                ดาวน์โหลด ZIP {carousel ? `${frames.length} หน้า` : '3 ขนาด'}
              </button>
            </div>
            {!approved && <p className="text-xs text-[var(--text-muted)]">{work.row?.status === 'approved' ? 'แก้ไขหลังอนุมัติ ต้องอนุมัติใหม่ก่อนดาวน์โหลด' : 'ดาวน์โหลดได้หลังอนุมัติ'}</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
