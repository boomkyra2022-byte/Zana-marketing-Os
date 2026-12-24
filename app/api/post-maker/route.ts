import { NextResponse } from 'next/server';
import { z } from 'zod';
import { AIProviderError, callOpenAIJSON } from '@/lib/ai/openai';
import { requireNonViewer } from '@/lib/auth/guards';
import { checkRisk, issueKey, missingForApproval, safeHeadline } from '@/lib/post-maker/risk';
import { docFiles, docSchema, duplicateDoc, imagePathSchema, kitSchema, pathClientId, MAX_SLIDES, MIN_SLIDES, POST_BUCKET, type PostCategory, type PostDoc, type StudioDesign } from '@/lib/post-maker/types';
import { createClient } from '@/lib/supabase/server';
import { buildCarouselFix, buildCarouselPrompt, buildHeadlinePrompt, cleanDraft, readDraft, typedText } from '@/prompts/post-maker';
import type { StudioClient } from '@/types/database';

// Post Maker — one route.ts for designs, uploads, brand kit and AI headlines
// (keeps the Vercel function count down, same reasoning as content-studio).
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60; // a carousel draft can take two AI calls

const uuid = z.string().uuid();
const template = z.enum(['promo', 'knowledge', 'review']);
const category = z.enum(['kids_perfume', 'teeth_whitening', 'other']);
const title = z.string().trim().min(1).max(200);
const postSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('create'), client_id: uuid, title, template, category, content: docSchema }),
  z.object({ action: z.literal('duplicate'), id: uuid }),
  z.object({ action: z.literal('upload'), client_id: uuid, ext: z.enum(['png', 'jpg', 'webp']) }),
  z.object({ action: z.literal('kit'), client_id: uuid, kit: kitSchema }),
  z.object({
    action: z.literal('carousel'), client_id: uuid, category, pages: z.number().int().min(MIN_SLIDES).max(MAX_SLIDES),
    topic: z.string().trim().min(3).max(300), facts: z.string().trim().max(3000)
  }),
  z.object({ action: z.literal('headlines'), client_id: uuid, template, category, content: docSchema })
]);
const patchSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('save'), id: uuid, updated_at: z.string().min(1), title, template, category, content: docSchema }),
  z.object({ action: z.literal('approve'), id: uuid, updated_at: z.string().min(1), acknowledged: z.array(z.string().max(1000)).max(100) }),
  z.object({ action: z.literal('unapprove'), id: uuid, updated_at: z.string().min(1) })
]);

const fail = (error: string, status = 500) => NextResponse.json({ error }, { status });
function dbFail(message: string) {
  if (/studio_designs|logo_path|brand_|contact|bucket not found/i.test(message) && /does not exist|schema cache|could not find|not found/i.test(message)) {
    return fail('ยังไม่ได้รัน migration 0038_post_maker.sql ใน Supabase SQL Editor');
  }
  return fail(message);
}
const CONFLICT = 'งานนี้ถูกแก้จากที่อื่นแล้ว เปิดงานใหม่อีกครั้งก่อนบันทึก';
const WRONG_BRAND = 'รูปหรือโลโก้ไม่ใช่ของแบรนด์นี้';

// Every file used in a post must live in that brand's own folder.
const ownFiles = (doc: PostDoc, clientId: string) => docFiles(doc).every((p) => pathClientId(p) === clientId);

async function session() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return { supabase, user };
}
async function authorize() {
  const { supabase, user } = await session();
  if (!user) return { response: fail('กรุณาเข้าสู่ระบบ', 401) };
  const access = await requireNonViewer(supabase, user.id);
  if (!access.ok) return { response: fail(access.message, 403) };
  return { supabase, user };
}

// ?design= one saved post, ?sign= short-lived signed URL for one image
// (viewers may look at posts too).
export async function GET(request: Request) {
  const { supabase, user } = await session();
  if (!user) return fail('กรุณาเข้าสู่ระบบ', 401);
  const params = new URL(request.url).searchParams;
  if (params.has('design')) {
    const id = uuid.safeParse(params.get('design'));
    if (!id.success) return fail('ไม่พบงานนี้', 400);
    const { data, error } = await supabase.from('studio_designs').select('*').eq('id', id.data).maybeSingle();
    if (error) return dbFail(error.message);
    if (!data) return fail('ไม่พบงานนี้ อาจถูกลบไปแล้ว', 404);
    return NextResponse.json({ design: data });
  }
  const path = imagePathSchema.safeParse(params.get('sign'));
  if (!path.success) return fail('ที่อยู่ไฟล์ไม่ถูกต้อง', 400);
  const { data, error } = await supabase.storage.from(POST_BUCKET).createSignedUrl(path.data, 600);
  if (error) return dbFail(error.message);
  return NextResponse.json({ url: data.signedUrl });
}

export async function POST(request: Request) {
  const auth = await authorize();
  if (auth.response) return auth.response;
  const { supabase, user } = auth;
  const parsed = postSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail('ข้อมูลโพสต์ไม่ถูกต้อง', 400);
  const input = parsed.data;

  if (input.action === 'create') {
    if (!ownFiles(input.content, input.client_id)) return fail(WRONG_BRAND, 400);
    const { action, ...row } = input;
    const { data, error } = await supabase.from('studio_designs').insert(row).select('*').single();
    if (error) return dbFail(error.message);
    return NextResponse.json({ design: data }, { status: 201 });
  }

  if (input.action === 'duplicate') {
    const { data: src, error: readError } = await supabase.from('studio_designs').select('*').eq('id', input.id).maybeSingle();
    if (readError) return dbFail(readError.message);
    if (!src) return fail('ไม่พบงานนี้', 404);
    const s = src as StudioDesign;
    const { data, error } = await supabase
      .from('studio_designs')
      .insert({ client_id: s.client_id, title: `${s.title.slice(0, 190)} (สำเนา)`, template: s.template, category: s.category, content: duplicateDoc(s.content) })
      .select('*')
      .single();
    if (error) return dbFail(error.message);
    return NextResponse.json({ design: data }, { status: 201 });
  }

  if (input.action === 'upload') {
    const { data: owner, error: ownerError } = await supabase.from('studio_clients').select('id').eq('id', input.client_id).maybeSingle();
    if (ownerError) return dbFail(ownerError.message);
    if (!owner) return fail('ไม่พบแบรนด์', 404);
    const path = `${user.id}/${input.client_id}/${crypto.randomUUID()}.${input.ext}`;
    const { data, error } = await supabase.storage.from(POST_BUCKET).createSignedUploadUrl(path);
    if (error) return dbFail(error.message);
    return NextResponse.json({ path, token: data.token });
  }

  if (input.action === 'kit') {
    if (input.kit.logo_path && pathClientId(input.kit.logo_path) !== input.client_id) return fail(WRONG_BRAND, 400);
    const { data, error } = await supabase
      .from('studio_clients')
      .update({ ...input.kit, contact: input.kit.contact || null, updated_at: new Date().toISOString() })
      .eq('id', input.client_id)
      .select('*')
      .maybeSingle();
    if (error) return dbFail(error.message);
    if (!data) return fail('ไม่พบแบรนด์', 404);
    return NextResponse.json({ client: data });
  }

  const { data: client, error } = await supabase.from('studio_clients').select('*').eq('id', input.client_id).maybeSingle();
  if (error) return dbFail(error.message);
  if (!client) return fail('ไม่พบแบรนด์', 404);
  if (input.action === 'carousel') return draftCarousel(client as StudioClient, input);
  if (input.template === 'review' && !input.content.review.text.trim()) return fail('ใส่ข้อความรีวิวจริงก่อน AI จึงจะสรุปพาดหัวได้', 400);
  try {
    const prompt = buildHeadlinePrompt(client as StudioClient, input.content, input.template, input.category);
    const typed = typedText(input.content, input.template);
    const good: string[] = [];
    // Anything with an unknown number, an offer or a risky claim is dropped;
    // one more round only when that leaves fewer than three.
    for (let round = 0; round < 2 && good.length < 3; round++) {
      const { text } = await callOpenAIJSON({ ...prompt, temperature: 0.8, timeoutMs: 25000 });
      let list: unknown;
      try {
        list = JSON.parse(text)?.headlines;
      } catch {
        list = null;
      }
      for (const h of Array.isArray(list) ? list : []) {
        if (typeof h !== 'string') continue;
        const line = h.trim();
        if (line && line.length <= 120 && !good.includes(line) && safeHeadline(line, typed, input.category, (client as StudioClient).banned)) good.push(line);
      }
    }
    if (!good.length) return fail('AI เสนอพาดหัวที่ผ่านกฎเนื้อหาไม่ได้ ลองเพิ่มรายละเอียดจุดเด่นแล้วกดใหม่', 422);
    return NextResponse.json({ headlines: good.slice(0, 3) });
  } catch (err) {
    if (err instanceof AIProviderError) return fail(err.message, err.status);
    console.error('[post-maker headlines]', err);
    return fail('เกิดข้อผิดพลาด ลองอีกครั้ง');
  }
}

async function draftCarousel(client: StudioClient, input: { category: PostCategory; pages: number; topic: string; facts: string }) {
  const started = Date.now();
  try {
    const prompt = buildCarouselPrompt(client, input);
    const typed = `${input.topic}\n${input.facts}`;
    const ask = async (user: string) => readDraft((await callOpenAIJSON({ system: prompt.system, user, temperature: 0.7, timeoutMs: 25000 })).text, input.pages);
    const clean = (d: ReturnType<typeof readDraft>) => (d ? cleanDraft(d, typed, input.category, client.banned) : null);
    const first = await ask(prompt.user);
    let best = clean(first);
    // Lines with an unknown number, an offer or a risky claim are emptied. One
    // more round asks for a rewrite of exactly those lines.
    if ((!best || best.dropped.length) && Date.now() - started < 28000) {
      try {
        const second = clean(await ask(best && first ? buildCarouselFix(prompt.user, first, best.dropped) : prompt.user));
        if (second && (!best || second.dropped.length < best.dropped.length)) best = second;
      } catch (err) {
        if (!best) throw err; // the first draft is still usable
      }
    }
    if (!best || !best.draft.slides.some((s) => s.headline)) return fail('AI ร่าง Carousel ที่ผ่านกฎเนื้อหาไม่ได้ ลองเพิ่มข้อมูลจริงแล้วกดใหม่', 422);
    return NextResponse.json({ ...best.draft, dropped: best.dropped.length });
  } catch (err) {
    if (err instanceof AIProviderError) return fail(err.message, err.status);
    console.error('[post-maker carousel]', err);
    return fail('เกิดข้อผิดพลาด ลองอีกครั้ง');
  }
}

export async function PATCH(request: Request) {
  const auth = await authorize();
  if (auth.response) return auth.response;
  const { supabase } = auth;
  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail('ข้อมูลโพสต์ไม่ถูกต้อง', 400);
  const input = parsed.data;

  const { data: row, error: readError } = await supabase.from('studio_designs').select('*').eq('id', input.id).maybeSingle();
  if (readError) return dbFail(readError.message);
  if (!row) return fail('ไม่พบงานนี้', 404);
  const current = row as StudioDesign;

  let update: Record<string, unknown>;
  if (input.action === 'save') {
    if (!ownFiles(input.content, current.client_id)) return fail(WRONG_BRAND, 400);
    update = { title: input.title, template: input.template, category: input.category, content: input.content };
  } else if (input.action === 'unapprove') {
    update = { status: 'draft' };
  } else {
    // Re-check the saved content here, whatever the browser showed.
    const doc = docSchema.safeParse(current.content);
    if (!doc.success) return fail('ข้อมูลงานเสียหาย บันทึกใหม่อีกครั้งก่อนอนุมัติ', 400);
    const { data: client, error } = await supabase.from('studio_clients').select('banned').eq('id', current.client_id).maybeSingle();
    if (error) return dbFail(error.message);
    const missing = missingForApproval(doc.data, current.template);
    const issues = checkRisk(doc.data, current.template, current.category, client?.banned);
    const blocked = issues.filter((i) => i.level === 'block').map(issueKey);
    if (missing.length || blocked.length) return fail(['ยังอนุมัติไม่ได้', ...missing, ...blocked].join('\n'), 422);
    const warnings = issues.map(issueKey);
    if (warnings.some((w) => !input.acknowledged.includes(w))) return fail('มีคำเตือนที่ยังไม่ได้ติ๊กรับทราบ เปิดงานใหม่แล้วตรวจอีกครั้ง', 422);
    update = { status: 'approved', acknowledged: warnings };
  }

  const { data, error } = await supabase.from('studio_designs').update(update).eq('id', input.id).eq('updated_at', input.updated_at).select('*').maybeSingle();
  if (error) return dbFail(error.message);
  if (!data) return fail(CONFLICT, 409);
  return NextResponse.json({ design: data });
}

// Image files stay in Storage: a copy of this post may still use them.
export async function DELETE(request: Request) {
  const auth = await authorize();
  if (auth.response) return auth.response;
  const id = uuid.safeParse(new URL(request.url).searchParams.get('id'));
  if (!id.success) return fail('ไม่พบงานนี้', 400);
  const { error } = await auth.supabase.from('studio_designs').delete().eq('id', id.data);
  if (error) return dbFail(error.message);
  return NextResponse.json({ ok: true });
}
