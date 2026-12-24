import PostMakerClient from '@/components/post-maker-client';
import { requireNonViewer } from '@/lib/auth/guards';
import type { DesignMeta } from '@/lib/post-maker/types';
import { createClient } from '@/lib/supabase/server';
import type { StudioClient } from '@/types/database';

const PAGE = 1000; // PostgREST returns at most 1000 rows per request

// Titles and status only, for every client; the content is loaded on open.
async function loadDesigns(supabase: ReturnType<typeof createClient>) {
  const data: DesignMeta[] = [];
  for (let from = 0; from < PAGE * 10; from += PAGE) {
    const res = await supabase.from('studio_designs').select('id,client_id,title,template,status,updated_at,kind:content->carousel->>size').order('updated_at', { ascending: false }).order('id').range(from, from + PAGE - 1);
    if (res.error) return { data, error: res.error };
    data.push(...((res.data ?? []) as unknown as DesignMeta[]));
    if ((res.data ?? []).length < PAGE) break;
  }
  return { data, error: null };
}

// Post Maker (migration 0038) — image posts in 3 sizes and carousels from the Content Studio Brand Card.
export default async function PostMakerPage() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const [clients, designs, access] = await Promise.all([
    supabase.from('studio_clients').select('*').order('name', { ascending: true }),
    loadDesigns(supabase),
    user ? requireNonViewer(supabase, user.id) : Promise.resolve({ ok: false as const, message: '' })
  ]);
  const error = clients.error || designs.error;
  const notMigrated = !!designs.error && /does not exist|schema cache|could not find/i.test(designs.error.message);

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Post Maker</h1>
        <p className="text-gray-500">ทำภาพโพสต์ให้ลูกค้าทุกเจ้าในที่เดียว เลือกลูกค้า กรอกครั้งเดียวได้ 3 ขนาด ตรวจ อนุมัติ แล้วดาวน์โหลด</p>
      </div>
      {error ? (
        <div className="card p-4 border-red-300 text-red-700 text-sm">
          {notMigrated ? 'ยังไม่ได้รัน migration 0038_post_maker.sql ใน Supabase SQL Editor' : `โหลดข้อมูลไม่สำเร็จ: ${error.message}`}
        </div>
      ) : (
        <PostMakerClient initialClients={(clients.data ?? []) as StudioClient[]} initialDesigns={designs.data} canWrite={access.ok} />
      )}
    </div>
  );
}
