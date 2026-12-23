'use client';

// Logo, colors, font and contact line of one Brand Card (migration 0038).
// Saved on its own so the original Content Studio card form is untouched.
import { useEffect, useState } from 'react';
import { loadStorageImage, uploadImage } from '@/lib/post-maker/browser';
import { brandSnapshot, isPostFont, POST_FONTS, type PostFont } from '@/lib/post-maker/types';
import type { StudioClient } from '@/types/database';

export function StoragePreview({ path, alt, className }: { path: string; alt: string; className?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setUrl(null);
    loadStorageImage(path)
      .then((img) => {
        const c = document.createElement('canvas');
        const s = Math.min(1, 240 / Math.max(img.naturalWidth, img.naturalHeight));
        c.width = Math.max(1, Math.round(img.naturalWidth * s));
        c.height = Math.max(1, Math.round(img.naturalHeight * s));
        c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
        if (live) setUrl(c.toDataURL());
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [path]);
  // eslint-disable-next-line @next/next/no-img-element
  return url ? <img src={url} alt={alt} className={className} /> : <span className="text-xs text-[var(--text-muted)]">กำลังโหลดรูป…</span>;
}

export default function BrandKitForm({ client, canWrite, onSaved }: { client: StudioClient; canWrite: boolean; onSaved: (c: StudioClient) => void }) {
  const [kit, setKit] = useState(() => brandSnapshot(client));
  const [busy, setBusy] = useState<'logo' | 'save' | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const set = (p: Partial<typeof kit>) => setKit((k) => ({ ...k, ...p }));

  async function pickLogo(file: File | undefined) {
    if (!file) return;
    setBusy('logo');
    setNote(null);
    try {
      set({ logo_path: await uploadImage(client.id, file) });
      setNote({ ok: true, text: 'อัปโหลดโลโก้แล้ว กดบันทึกเพื่อใช้งาน' });
    } catch (e: any) {
      setNote({ ok: false, text: e.message });
    }
    setBusy(null);
  }

  async function save() {
    setBusy('save');
    setNote(null);
    try {
      const res = await fetch('/api/post-maker', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'kit',
          client_id: client.id,
          kit: { logo_path: kit.logo_path, brand_primary: kit.primary, brand_background: kit.background, brand_accent: kit.accent, brand_font: kit.font, contact: kit.contact }
        })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'บันทึกไม่สำเร็จ');
      onSaved(json.client);
      setNote({ ok: true, text: 'บันทึกชุดแบรนด์แล้ว' });
    } catch (e: any) {
      setNote({ ok: false, text: e.message });
    }
    setBusy(null);
  }

  const color = (key: 'primary' | 'background' | 'accent', label: string) => (
    <label className="flex items-center gap-2 text-sm">
      <input type="color" value={kit[key]} onChange={(e) => set({ [key]: e.target.value })} style={{ width: 48, height: 40, padding: 4 }} />
      {label}
    </label>
  );

  return (
    <fieldset disabled={!canWrite || !!busy} className="flex flex-col gap-3 min-w-0">
      <div className="flex items-center gap-3 flex-wrap">
        <div className="h-16 min-w-[4rem] px-2 rounded-lg border border-[var(--border)] bg-white flex items-center justify-center">
          {kit.logo_path ? <StoragePreview path={kit.logo_path} alt={`โลโก้ ${client.name}`} className="max-h-14 max-w-[10rem]" /> : <span className="text-xs text-[var(--text-muted)]">ยังไม่มีโลโก้</span>}
        </div>
        <label className="text-sm min-w-0 flex-1">
          <span className="field-label">โลโก้ (PNG พื้นใสดีที่สุด)</span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              void pickLogo(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>
        {kit.logo_path && (
          <button type="button" className="text-sm underline" onClick={() => set({ logo_path: null })}>
            เอาโลโก้ออก
          </button>
        )}
      </div>
      <div className="flex gap-4 flex-wrap">
        {color('primary', 'สีหลัก')}
        {color('background', 'สีพื้น')}
        {color('accent', 'สีเน้น (ราคา)')}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          <span className="field-label">ฟอนต์บนภาพ</span>
          <select value={kit.font} onChange={(e) => isPostFont(e.target.value) && set({ font: e.target.value })}>
            {(Object.keys(POST_FONTS) as PostFont[]).map((f) => (
              <option key={f} value={f}>
                {POST_FONTS[f].label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="field-label">ช่องทางติดต่อ (แถบล่างของภาพ)</span>
          <input value={kit.contact} maxLength={300} placeholder="เช่น LINE @zana · โทร 08x-xxx-xxxx" onChange={(e) => set({ contact: e.target.value })} />
        </label>
      </div>
      {note && <p className={`text-sm ${note.ok ? 'text-green-700' : 'text-red-700'}`}>{note.text}</p>}
      {canWrite && (
        <div>
          <button type="button" className="btn-secondary" onClick={save}>
            {busy === 'save' ? 'กำลังบันทึก…' : busy === 'logo' ? 'กำลังอัปโหลด…' : 'บันทึกชุดแบรนด์'}
          </button>
        </div>
      )}
    </fieldset>
  );
}
