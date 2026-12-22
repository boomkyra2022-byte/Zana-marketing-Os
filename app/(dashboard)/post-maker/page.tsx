import PostMakerClient from '@/components/post-maker-client';
import { requireNonViewer } from '@/lib/auth/guards';
import type { StudioDesign } from '@/lib/post-maker/types';
import { createClient } from '@/lib/supabase/server';
import type { StudioClient } from '@/types/database';

// Post Maker (migration 0038) — image posts in 3 sizes from the Content Studio Brand Card.
export default async function PostMakerPage() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const [clients, designs, access] = await Promise.all([
    supabase.from('studio_clients').select('*').order('name', { ascending: true }),
    supabase.from('studio_designs').select('*').order('updated_at', { ascending: false }).limit(500),
    user ? requireNonViewer(supabase, user.id) : Promise.resolve({ ok: false as const, message: '' })
  ]);
  const error = clients.error || designs.error;
  const notMigrated = !!designs.error && /does not exist|schema cache|could not find/i.test(designs.error.message);

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Post Maker</h1>
        <p className="text-gray-500">ทำภาพโพสต์ 3 ขนาดจาก Brand Card เดิม กรอกครั้งเดียว ตรวจคำเสี่ยง อนุมัติ แล้วดาวน์โหลด</p>
      </div>
      {error ? (
        <div className="card p-4 border-red-300 text-red-700 text-sm">
          {notMigrated ? 'ยังไม่ได้รัน migration 0038_post_maker.sql ใน Supabase SQL Editor' : `โหลดข้อมูลไม่สำเร็จ: ${error.message}`}
        </div>
      ) : (
        <PostMakerClient initialClients={(clients.data ?? []) as StudioClient[]} initialDesigns={(designs.data ?? []) as StudioDesign[]} canWrite={access.ok} />
      )}
    </div>
  );
}
