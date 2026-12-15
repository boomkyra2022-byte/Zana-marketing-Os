import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { CONTENT_LEVELS, SCORE_DIMENSIONS, dimensionMax, isContentLevel, type ContentLevel } from '@/prompts/creative-score';

// Read-only lookup for ZANA ERP (erpos.zanadynasty.com, Content Daily report).
// The content team analyzes each edited clip in Video Analyzer as usual
// (Google Drive link). When they submit the daily report in ERP with the same
// Drive link, ERP asks here for the score — no new AI call is made.
//
//   GET /api/integrations/erp/clip-scores?ids=<driveFileId>,<driveFileId>,...   (max 30)
//     Authorization: Bearer $ERP_LINK_SECRET
//   → { ok: true, results: { <id>: { found, status, score_total, verdict, analyzed_at, video_id, attempts, breakdown } } }
//
// `breakdown` = { <dimension key>: { score, max, what_hurts } } for the 7 Creative Score dimensions.
// `content_level` = 1 | 2 | 3 (Awareness / Consideration / Conversion) or null for
// clips analyzed before levels existed; `max` follows that level's weights.
// `level_name` = e.g. "Level 1 Awareness — ดึงคนใหม่", `level_fit` = { detected_level, matches, note } | null.
//
// `attempts` = how many times that Drive file was analyzed; the latest finished
// analysis is the one returned. Nothing is written.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_IDS = 30;
const ID_RE = /^[A-Za-z0-9_-]{10,200}$/;

function authorized(header: string | null) {
  const secret = process.env.ERP_LINK_SECRET;
  if (!secret || !header) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

type VideoRow = { id: string; status: string | null; source_url: string | null; created_at: string };
type AnalysisRow = {
  video_id: string;
  score_total: number | null;
  verdict: string | null;
  created_at: string;
  score_breakdown: Record<string, { score?: number; what_hurts?: string | null }> | null;
  metadata: { content_level?: unknown; level_fit?: { detected_level?: number; matches?: boolean; note?: string | null } | null } | null;
};

// keep only the numbers + a short 'what hurts' line per dimension
function slimBreakdown(raw: AnalysisRow['score_breakdown'], level: ContentLevel | null) {
  const max = dimensionMax(level);
  const out: Record<string, { score: number | null; max: number; what_hurts: string | null }> = {};
  for (const d of SCORE_DIMENSIONS) {
    const e = raw?.[d.key];
    out[d.key] = {
      score: typeof e?.score === 'number' ? e.score : null,
      max: max[d.key],
      what_hurts: e?.what_hurts ? String(e.what_hurts).slice(0, 200) : null
    };
  }
  return out;
}

export async function GET(request: Request) {
  if (!process.env.ERP_LINK_SECRET) return NextResponse.json({ error: 'ERP_LINK_SECRET is not set' }, { status: 500 });
  if (!authorized(request.headers.get('authorization'))) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const ids = Array.from(
    new Set(
      (new URL(request.url).searchParams.get('ids') || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
  if (!ids.length) return NextResponse.json({ error: 'ids is required' }, { status: 400 });
  if (ids.length > MAX_IDS) return NextResponse.json({ error: `max ${MAX_IDS} ids` }, { status: 400 });
  if (ids.some((id) => !ID_RE.test(id))) return NextResponse.json({ error: 'invalid id' }, { status: 400 });

  const supabase = createServiceRoleClient();
  const results: Record<string, unknown> = {};

  for (const id of ids) {
    // `_` is a LIKE wildcard — escape it so only this exact file id matches.
    const pattern = `%${id.replace(/_/g, '\\_')}%`;
    const { data: videos, error } = await supabase
      .from('videos')
      .select('id, status, source_url, created_at')
      .ilike('source_url', pattern)
      .order('created_at', { ascending: false })
      .limit(20);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    // ilike is a substring match: keep only links whose file id is exactly this one
    const rows = ((videos ?? []) as VideoRow[]).filter((v) =>
      new RegExp(`(^|[^A-Za-z0-9_-])${id.replace(/[-]/g, '\\-')}([^A-Za-z0-9_-]|$)`).test(v.source_url || '')
    );
    if (!rows.length) {
      results[id] = { found: false };
      continue;
    }

    const { data: analyses, error: aErr } = await supabase
      .from('video_analysis')
      .select('video_id, score_total, verdict, created_at, score_breakdown, metadata')
      .in('video_id', rows.map((v) => v.id))
      .not('score_total', 'is', null)
      .order('created_at', { ascending: false })
      .limit(1);
    if (aErr) return NextResponse.json({ error: aErr.message }, { status: 500 });

    const a = (analyses ?? [])[0] as AnalysisRow | undefined;
    if (!a) {
      results[id] = { found: true, status: rows[0].status, score_total: null, verdict: null, attempts: rows.length };
      continue;
    }
    const lv = a.metadata?.content_level;
    const level: ContentLevel | null = isContentLevel(lv) ? lv : null;
    const fit = a.metadata?.level_fit;
    results[id] = {
      found: true,
      status: 'DONE',
      content_level: level,
      level_name: level ? `Level ${level} ${CONTENT_LEVELS[level].name} — ${CONTENT_LEVELS[level].name_th}` : null,
      level_fit: fit ? { detected_level: fit.detected_level ?? null, matches: fit.matches ?? null, note: fit.note ? String(fit.note).slice(0, 200) : null } : null,
      score_total: Number(a.score_total),
      verdict: a.verdict,
      analyzed_at: a.created_at,
      video_id: a.video_id,
      attempts: rows.length,
      breakdown: slimBreakdown(a.score_breakdown, level)
    };
  }

  return NextResponse.json({ ok: true, results }, { headers: { 'Cache-Control': 'no-store' } });
}
