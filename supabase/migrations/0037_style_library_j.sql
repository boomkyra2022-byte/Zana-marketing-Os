-- Style Library: add style J "สติกเกอร์คนบนพื้นพาสเทล" (jangzana-video-editor
-- v2.5, 2026-12-11). Person cut out of the talking clip as a colour sticker
-- (white outline + soft shadow) on a pastel gradient, word-by-word heavy text
-- instead of subtitles, chat-bubble props, two-choice A/B ending card.
begin;

alter table public.video_styles drop constraint if exists video_styles_code_check;
alter table public.video_styles
  add constraint video_styles_code_check check (code in ('A','B','C','D','E','F','G','H','I','J'));

insert into public.video_styles (code, name_th, best_for, material_needed, zana_ok, needs_face, ad_ok, order_template, sort)
values (
  'J',
  'สติกเกอร์คนบนพื้นพาสเทล',
  'เล่าปัญหาลูกค้า ข้อคิดสอนขาย ชวนคอมเมนต์',
  'คลิปพูด 1 ตัว (ตัดคนเป็นสติกเกอร์สี) หรือภาพคน AI 4–8 + บท',
  true, true, true,
  concat_ws(E'\n',
    'ใช้สกิล jangzana-video-editor ตัดคลิปให้หน่อย',
    'สไตล์: J สติกเกอร์คนบนพื้นพาสเทล',
    'ใช้ทำ: ออร์แกนิก',
    'ความยาว: 30 วิ',
    'แบรนด์: จ้างซาน่า',
    'เสียง: เสียงจากคลิป',
    'วัตถุดิบ: คลิปพูด 1 ตัว (ตัดคนเป็นสติกเกอร์สี) หรือภาพคน AI 4–8 + บท',
    'ข้อความหลัก / ข้อเสนอ: ลูกค้าถามราคาแล้วหาย เพราะโพสต์หรือเพราะวิธีตอบแชต?',
    'ลุค: คนสีจริงขอบขาวสติกเกอร์ พื้นพาสเทล ตัวหนังสือขึ้นทีละคำแทนซับ บับเบิลแชตเล่าเรื่อง ปิดด้วยคำถาม A/B',
    'เพลง: [ระบุไฟล์เพลงหรือไม่ใส่เพลง]',
    'เริ่มจากส่งแผน + ชุดเตรียมงานให้ดูก่อน ยังไม่ต้องตัด'
  ),
  10
)
on conflict (code) do nothing;

commit;
