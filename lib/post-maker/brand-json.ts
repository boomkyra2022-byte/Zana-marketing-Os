// Brand Card backup file (JSON). The logo travels inside the file as a data
// URL, because Storage paths mean nothing in another project or account.
import { z } from 'zod';
import type { StudioClient } from '@/types/database';
import { isPostFont } from './types';

export const CARD_KEYS = ['business', 'audience', 'pains', 'usp', 'positioning', 'offer', 'voice', 'pillars', 'cta', 'banned', 'examples', 'notes'] as const;
const FILE_TYPE = 'zana-brand-cards';
export const MAX_IMPORT_BYTES = 60 * 1024 * 1024;

const text = z.string().max(20000).nullish();
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/).nullish();
const brandSchema = z.object({
  name: z.string().trim().min(1).max(200),
  card: z.object(Object.fromEntries(CARD_KEYS.map((k) => [k, text])) as Record<(typeof CARD_KEYS)[number], typeof text>),
  kit: z.object({
    primary: hex,
    background: hex,
    accent: hex,
    font: z.string().nullish().transform((v) => (isPostFont(v) ? v : null)),
    contact: z.string().trim().max(300).nullish()
  }),
  logo: z.string().regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/).nullish()
});
const fileSchema = z.object({ type: z.literal(FILE_TYPE), version: z.literal(1), brands: z.array(brandSchema).min(1).max(500) });
export type BrandFileItem = z.infer<typeof brandSchema>;

export function toFileItem(c: StudioClient, logo: string | null): BrandFileItem {
  return {
    name: c.name,
    card: Object.fromEntries(CARD_KEYS.map((k) => [k, c[k] ?? null])) as BrandFileItem['card'],
    kit: { primary: c.brand_primary ?? null, background: c.brand_background ?? null, accent: c.brand_accent ?? null, font: isPostFont(c.brand_font) ? c.brand_font : null, contact: c.contact ?? null },
    logo
  };
}
export const buildBrandFile = (brands: BrandFileItem[]) => JSON.stringify({ type: FILE_TYPE, version: 1, exported_at: new Date().toISOString(), brands }, null, 2);

export function parseBrandFile(raw: string): BrandFileItem[] {
  let json: unknown;
  try {
    json = JSON.parse(raw.replace(/^\ufeff/, ''));
  } catch {
    throw new Error('ไฟล์นี้ไม่ใช่ JSON หรือไฟล์เสียหาย');
  }
  if ((json as { type?: unknown } | null)?.type !== FILE_TYPE) throw new Error('ไฟล์นี้ไม่ใช่ Brand Card ที่ส่งออกจากหน้านี้');
  const parsed = fileSchema.safeParse(json);
  if (!parsed.success) {
    const at = parsed.error.issues[0]?.path ?? [];
    throw new Error(`ข้อมูลในไฟล์ไม่ถูกต้อง${typeof at[1] === 'number' ? ` (แบรนด์ลำดับที่ ${at[1] + 1}: ${at.slice(2).join('.')})` : ''}`);
  }
  return parsed.data.brands;
}

export const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// Empty boxes in the file are left out, so overwriting never erases a field.
export const filledCard = (item: BrandFileItem) => Object.fromEntries(Object.entries(item.card).filter(([, v]) => typeof v === 'string' && v.trim()));
