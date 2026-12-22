// Browser-only helpers for Post Maker: fonts, images, upload prep, export.
import { zipSync } from 'fflate';
import { createClient } from '@/lib/supabase/client';
import { fontFamily } from './render';
import { POST_BUCKET, POST_FONTS, POST_SIZES, type PostFont, type PostSize } from './types';

const fontJobs = new Map<PostFont, Promise<void>>();

// Rejects when a file fails, so we never draw (or export) with a fallback font.
export function loadPostFont(font: PostFont): Promise<void> {
  const cached = fontJobs.get(font);
  if (cached) return cached;
  const f = POST_FONTS[font];
  const job = Promise.all(
    ([['400', f.regular], ['700', f.bold]] as const).map(async ([weight, file]) => {
      const face = new FontFace(fontFamily(font), `url(/fonts/post-maker/${file}.ttf)`, { weight });
      await face.load();
      document.fonts.add(face);
    })
  ).then(() => undefined);
  fontJobs.set(font, job);
  job.catch(() => fontJobs.delete(font));
  return job;
}

function decode(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('เปิดไฟล์รูปไม่ได้ ใช้ไฟล์ JPG, PNG หรือ WebP'));
    };
    img.src = url;
  });
}

const imageJobs = new Map<string, Promise<HTMLImageElement>>();

// Signed URL → blob → same-origin object URL: the canvas is never tainted by
// the Storage domain, so export always works.
export function loadStorageImage(path: string): Promise<HTMLImageElement> {
  const cached = imageJobs.get(path);
  if (cached) return cached;
  const job = (async () => {
    const res = await fetch(`/api/post-maker?sign=${encodeURIComponent(path)}`);
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.url) throw new Error(json.error || 'โหลดรูปไม่สำเร็จ');
    const file = await fetch(json.url);
    if (!file.ok) throw new Error('โหลดรูปจาก Storage ไม่สำเร็จ');
    return decode(await file.blob());
  })();
  imageJobs.set(path, job);
  job.catch(() => imageJobs.delete(path));
  return job;
}

const MAX_SIDE = 2400;
const MAX_BYTES = 8 * 1024 * 1024;
const EXT: Record<string, 'png' | 'jpg' | 'webp'> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

export const toBlob = (canvas: HTMLCanvasElement, type = 'image/png', quality?: number) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('สร้างไฟล์ภาพไม่สำเร็จ'))), type, quality));

// Phone photos are far bigger than a 1080px post needs; shrink before upload.
export async function prepareUpload(file: File): Promise<{ blob: Blob; ext: 'png' | 'jpg' | 'webp' }> {
  const img = await decode(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  if (EXT[file.type] && scale === 1 && file.size <= MAX_BYTES) return { blob: file, ext: EXT[file.type] };
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  const keepAlpha = file.type === 'image/png' || file.type === 'image/webp';
  let blob = await toBlob(canvas, keepAlpha ? 'image/png' : 'image/jpeg', 0.92);
  if (blob.size > MAX_BYTES) blob = await toBlob(canvas, 'image/webp', 0.92);
  if (blob.size > 10 * 1024 * 1024 || !EXT[blob.type]) throw new Error('รูปใหญ่เกินไป ลดขนาดให้ต่ำกว่า 10 MB');
  return { blob, ext: EXT[blob.type] };
}

export async function uploadImage(clientId: string, file: File): Promise<string> {
  const { blob, ext } = await prepareUpload(file);
  const res = await fetch('/api/post-maker', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'upload', client_id: clientId, ext }) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || 'อัปโหลดไม่สำเร็จ');
  const { error } = await createClient().storage.from(POST_BUCKET).uploadToSignedUrl(json.path, json.token, blob, { contentType: blob.type });
  if (error) throw new Error('อัปโหลดรูปขึ้น Storage ไม่สำเร็จ: ' + error.message);
  return json.path as string;
}

export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export const fileBase = (title: string) => title.trim().replace(/[\\/:*?"<>|\s]+/g, '-').slice(0, 60) || 'post';
export const pngName = (title: string, size: PostSize) => `${fileBase(title)}_${POST_SIZES[size].w}x${POST_SIZES[size].h}.png`;

export async function zipCanvases(title: string, canvases: [PostSize, HTMLCanvasElement][]): Promise<Blob> {
  const files: Record<string, Uint8Array> = {};
  for (const [size, canvas] of canvases) files[pngName(title, size)] = new Uint8Array(await (await toBlob(canvas)).arrayBuffer());
  // PNG is already compressed: level 0 just packs the files.
  return new Blob([zipSync(files, { level: 0 }) as BlobPart], { type: 'application/zip' });
}
