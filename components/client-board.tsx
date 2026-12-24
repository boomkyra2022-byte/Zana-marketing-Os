'use client';

// All clients of the agency in one place: pick, search, add, and back up or
// restore Brand Cards as JSON. Same studio_clients rows as Content Studio.
import { useRef, useState } from 'react';
import { fileBase, loadStorageImage, saveBlob, uploadImage } from '@/lib/post-maker/browser';
import { buildBrandFile, CARD_KEYS, filledCard, MAX_IMPORT_BYTES, parseBrandFile, sameName, toFileItem, type BrandFileItem } from '@/lib/post-maker/brand-json';
import { brandSnapshot, displayName, type DesignMeta } from '@/lib/post-maker/types';
import type { StudioClient } from '@/types/database';

type Choice = 'new' | 'overwrite' | 'skip';
interface Pending { item: BrandFileItem; match: StudioClient | null; choice: Choice; done?: string; error?: string }
type Show = 'all' | 'draft' | 'setup';

async function send<T>(url: string, method: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error || `เกิดข้อผิดพลาด (${res.status})`);
  return json as T;
}
const CLIENTS = '/api/content-studio/clients';

async function logoData(path: string): Promise<string> {
  const img = await loadStorageImage(path);
  const s = Math.min(1, 1000 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * s));
  c.height = Math.max(1, Math.round(img.naturalHeight * s));
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}
function dataFile(url: string): File {
  const [head, data] = url.split(',');
  const type = head.slice(5, head.indexOf(';'));
  return new File([Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0))], 'logo', { type });
}
const missingKit = (c: StudioClient) => [!c.logo_path && 'โลโก้', !c.brand_primary && 'สี', !c.contact && 'ช่องทางติดต่อ'].filter(Boolean) as string[];

export default function ClientBoard({ clients, designs, currentId, canWrite, locked, onOpen, onChanged }: {
  clients: StudioClient[];
  designs: DesignMeta[];
  currentId: string;
  canWrite: boolean;
  locked: boolean;
  onOpen: (c: StudioClient) => void;
  onChanged: (list: StudioClient[]) => void;
}) {
  const [query, setQuery] = useState('');
  const [show, setShow] = useState<Show>('all');
  const [adding, setAdding] = useState<{ name: string; business: string } | null>(null);
  const [pending, setPending] = useState<Pending[] | null>(null);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  const count = (id: string, status: DesignMeta['status']) => designs.filter((d) => d.client_id === id && d.status === status).length;
  const q = query.trim().toLowerCase();
  const list = clients.filter((c) => (!q || `${c.name} ${c.business ?? ''}`.toLowerCase().includes(q)) && (show === 'all' || (show === 'draft' ? count(c.id, 'draft') > 0 : missingKit(c).length > 0)));
  const current = clients.find((c) => c.id === currentId);

  async function job(label: string, work: () => Promise<void>) {
    setBusy(label);
    setNote(null);
    try {
      await work();
    } catch (e: any) {
      setNote({ ok: false, text: e.message });
    }
    setBusy('');
  }

  const add = () => adding && job('กำลังเพิ่มลูกค้า…', async () => {
    const name = adding.name.trim();
    if (!name) throw new Error('ใส่ชื่อแบรนด์ก่อน');
    if (clients.some((c) => sameName(c.name, name))) throw new Error(`มีลูกค้าชื่อ “${name}” อยู่แล้ว`);
    const { client } = await send<{ client: StudioClient }>(CLIENTS, 'POST', { name, business: adding.business.trim() || null });
    onChanged([client]);
    setAdding(null);
    onOpen(client);
    setNote({ ok: true, text: `เพิ่ม “${name}” แล้ว ใส่โลโก้ สี และช่องทางติดต่อต่อได้ที่ “ชุดแบรนด์” ด้านล่าง` });
  });

  const exportCards = (which: StudioClient[], name: string) => job('กำลังสร้างไฟล์…', async () => {
    const items: BrandFileItem[] = [];
    for (const c of which) {
      // A backup that silently lacks a logo is worse than an error.
      const logo = c.logo_path
        ? await logoData(c.logo_path).catch(() => {
            throw new Error(`โหลดโลโก้ของ “${c.name}” ไม่ได้ ยังไม่ได้สร้างไฟล์ ลองอีกครั้ง`);
          })
        : null;
      items.push(toFileItem(c, logo));
    }
    saveBlob(new Blob([buildBrandFile(items)], { type: 'application/json' }), `brand-card_${fileBase(name)}_${new Date().toLocaleDateString('sv-SE')}.json`);
    setNote({ ok: true, text: `ส่งออก ${items.length} แบรนด์แล้ว ไฟล์มีข้อมูลลูกค้า เก็บในที่ปลอดภัย` });
  });

  const read = (file: File | undefined) => file && job('กำลังอ่านไฟล์…', async () => {
    if (file.size > MAX_IMPORT_BYTES) throw new Error('ไฟล์ใหญ่เกิน 60 MB');
    const items = parseBrandFile(await file.text());
    setPending(items.map((item) => {
      const match = clients.find((c) => sameName(c.name, item.name)) ?? null;
      return { item, match, choice: match ? 'skip' : 'new' };
    }));
  });

  const runImport = () => pending && job('กำลังนำเข้า…', async () => {
    const rows = [...pending];
    for (let i = 0; i < rows.length; i++) {
      const { item, choice, done } = rows[i];
      if (choice === 'skip' || done) continue;
      let saved = rows[i].match;
      try {
        const body = { name: item.name, ...filledCard(item) };
        const { client } = choice === 'overwrite' && saved
          ? await send<{ client: StudioClient }>(CLIENTS, 'PATCH', { id: saved.id, ...body })
          : await send<{ client: StudioClient }>(CLIENTS, 'POST', body);
        // From here a retry must update this row, not create a second one.
        saved = client;
        rows[i] = { ...rows[i], match: client, choice: 'overwrite' };
        onChanged([client]);
        const now = brandSnapshot(client);
        const logo_path = item.logo ? await uploadImage(client.id, dataFile(item.logo)) : now.logo_path;
        if (logo_path || Object.values(item.kit).some(Boolean)) {
          const res = await send<{ client: StudioClient }>('/api/post-maker', 'POST', {
            action: 'kit',
            client_id: client.id,
            kit: { logo_path, brand_primary: item.kit.primary ?? now.primary, brand_background: item.kit.background ?? now.background, brand_accent: item.kit.accent ?? now.accent, brand_font: item.kit.font ?? now.font, contact: item.kit.contact || now.contact }
          });
          onChanged([res.client]);
        }
        rows[i] = { ...rows[i], done: 'นำเข้าแล้ว', error: undefined };
      } catch (e: any) {
        rows[i] = { ...rows[i], error: e.message };
      }
      setPending([...rows]);
    }
    const bad = rows.filter((r) => r.error).length;
    const ok = rows.filter((r) => r.done).length;
    if (!bad) setPending(null);
    setNote({ ok: !bad, text: bad ? `นำเข้าได้ ${ok} แบรนด์ ไม่สำเร็จ ${bad} แบรนด์ กดนำเข้าอีกครั้งเพื่อลองเฉพาะที่เหลือ` : `นำเข้าแล้ว ${ok} แบรนด์` });
  });

  const off = !!busy || locked;
  const tab = (k: Show, label: string) => (
    <button type="button" aria-pressed={show === k} className={`rounded-full px-3 py-1 text-sm border border-[var(--border)] ${show === k ? 'bg-[var(--accent-terracotta-tint)] font-semibold' : ''}`} onClick={() => setShow(k)}>
      {label}
    </button>
  );

  return (
    <section className="card p-4 flex flex-col gap-3" aria-label="ลูกค้าทั้งหมด">
      <div className="flex items-center gap-2 flex-wrap">
        <h2 className="font-semibold flex-1 min-w-[10rem]">ลูกค้าทั้งหมด ({clients.length})</h2>
        {canWrite && (
          <button type="button" className="btn-primary" disabled={off} onClick={() => setAdding(adding ? null : { name: '', business: '' })}>
            + เพิ่มลูกค้า
          </button>
        )}
      </div>

      {adding && (
        <form
          className="grid gap-3 sm:grid-cols-2 rounded-lg border border-[var(--border)] p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <label>
            <span className="field-label">ชื่อลูกค้า / แบรนด์</span>
            <input data-new-client="name" value={adding.name} maxLength={200} onChange={(e) => setAdding({ ...adding, name: e.target.value })} />
          </label>
          <label>
            <span className="field-label">ธุรกิจ / สินค้าหลัก</span>
            <input data-new-client="business" value={adding.business} maxLength={2000} placeholder="เช่น ร้านทำเล็บ" onChange={(e) => setAdding({ ...adding, business: e.target.value })} />
          </label>
          <div className="flex gap-2">
            <button type="submit" className="btn-primary" disabled={off}>บันทึกลูกค้า</button>
            <button type="button" className="btn-secondary" onClick={() => setAdding(null)}>ยกเลิก</button>
          </div>
        </form>
      )}

      {clients.length > 0 && (
        <div className="flex gap-2 flex-wrap items-center">
          <input type="search" aria-label="ค้นหาลูกค้า" placeholder="ค้นหาชื่อหรือธุรกิจ" value={query} onChange={(e) => setQuery(e.target.value)} style={{ maxWidth: 260 }} />
          {tab('all', 'ทั้งหมด')}
          {tab('draft', `มีงานรออนุมัติ (${clients.filter((c) => count(c.id, 'draft')).length})`)}
          {tab('setup', `ชุดแบรนด์ไม่ครบ (${clients.filter((c) => missingKit(c).length).length})`)}
        </div>
      )}

      <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3 max-h-80 overflow-y-auto">
        {list.map((c) => {
          const drafts = count(c.id, 'draft');
          const lack = missingKit(c);
          return (
            <li key={c.id}>
              <button
                type="button"
                data-client={c.id}
                disabled={off}
                aria-current={c.id === currentId}
                onClick={() => onOpen(c)}
                className={`w-full h-full text-left rounded-lg border p-3 flex gap-3 ${c.id === currentId ? 'border-[var(--accent-terracotta)] bg-[var(--accent-terracotta-tint)]' : 'border-[var(--border)]'}`}
              >
                <span aria-hidden className="shrink-0 rounded-full" style={{ width: 14, height: 14, marginTop: 5, background: c.brand_primary ?? 'transparent', border: '1px solid var(--border)' }} />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold truncate">{displayName(c.name)}</span>
                  <span className="block text-xs text-[var(--text-muted)]">
                    รออนุมัติ {drafts} · อนุมัติแล้ว {count(c.id, 'approved')}
                  </span>
                  {lack.length > 0 && <span className="block text-xs text-amber-700">ยังไม่มี: {lack.join(', ')}</span>}
                </span>
              </button>
            </li>
          );
        })}
        {!list.length && <li className="text-sm text-[var(--text-muted)]">{clients.length ? 'ไม่พบลูกค้าตามที่ค้นหา' : 'ยังไม่มีลูกค้า เพิ่มรายแรกหรือนำเข้าไฟล์ JSON ได้เลย'}</li>}
      </ul>

      <div className="flex gap-2 flex-wrap items-center">
        {current && (
          <button type="button" className="btn-secondary" disabled={off} onClick={() => exportCards([current], displayName(current.name))}>ส่งออกแบรนด์นี้ (JSON)</button>
        )}
        {clients.length > 0 && (
          <button type="button" className="btn-secondary" disabled={off} onClick={() => exportCards(clients, 'ทุกแบรนด์')}>ส่งออกทุกแบรนด์</button>
        )}
        {canWrite && (
          <>
            <button type="button" className="btn-secondary" disabled={off} onClick={() => picker.current?.click()}>นำเข้า JSON</button>
            <input
              ref={picker}
              data-import
              type="file"
              accept="application/json,.json"
              aria-label="ไฟล์ Brand Card"
              style={{ display: 'none' }}
              onChange={(e) => {
                void read(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </>
        )}
        {busy && <span className="text-sm">{busy}</span>}
      </div>
      {note && <p role="status" className={`text-sm ${note.ok ? 'text-green-700' : 'text-red-700'}`}>{note.text}</p>}

      {pending && (
        <div data-import-list className="rounded-lg border border-[var(--border)] p-3 flex flex-col gap-2">
          <div className="font-semibold text-sm">ตรวจก่อนนำเข้า {pending.length} แบรนด์</div>
          <p className="text-xs text-[var(--text-muted)]">“เขียนทับ” จะแทนที่เฉพาะช่องที่มีข้อมูลในไฟล์ ช่องว่างในไฟล์ไม่ลบของเดิม</p>
          <ul className="flex flex-col gap-2 max-h-64 overflow-y-auto">
            {pending.map((p, i) => (
              <li key={i} className="flex gap-2 items-center flex-wrap text-sm">
                <span className="flex-1 min-w-[9rem]">
                  {p.item.name}
                  <span className="text-xs text-[var(--text-muted)]"> · {CARD_KEYS.filter((k) => p.item.card[k]?.trim()).length} ช่อง{p.item.logo ? ' + โลโก้' : ''}</span>
                </span>
                {p.done ? <span className="text-green-700">{p.done}</span> : (
                  <select aria-label={`วิธีนำเข้า ${p.item.name}`} style={{ width: 'auto' }} value={p.choice} disabled={off} onChange={(e) => setPending(pending.map((x, j) => (j === i ? { ...x, choice: e.target.value as Choice } : x)))}>
                    {p.match ? <option value="overwrite">เขียนทับของเดิม</option> : <option value="new">เพิ่มเป็นลูกค้าใหม่</option>}
                    <option value="skip">{p.match ? 'ข้าม (มีชื่อนี้แล้ว)' : 'ข้าม'}</option>
                  </select>
                )}
                {p.error && <span className="text-red-700 w-full">{p.error}</span>}
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <button type="button" className="btn-primary" disabled={off || !pending.some((p) => p.choice !== 'skip' && !p.done)} onClick={runImport}>ยืนยันนำเข้า</button>
            <button type="button" className="btn-secondary" disabled={off} onClick={() => setPending(null)}>ปิด</button>
          </div>
        </div>
      )}
    </section>
  );
}
