// JANGZANA Style Library — the clip styles of the jangzana-video-editor
// skill (source: ~/.claude/skills/jangzana-video-editor/references/styles.md).
// When a style is added or changed there, update this list too.
//
// Demo clips: public/style-library/<code>.mp4 (720p muted re-encodes of the
// Desktop/jangzana-video-editor/style-library-demos set) + <code>.jpg poster.
// A style with only a still mockup has `poster` and no `video`.

export interface ClipStyle {
  code: string;
  name: string;
  bestFor: string;
  need: string;
  zana: boolean;
  face: boolean;
  ad: boolean;
  video?: string;
  poster: string;
}

const v = (c: string) => ({ video: `/style-library/${c}.mp4`, poster: `/style-library/${c}.jpg` });

export const CLIP_STYLES: ClipStyle[] = [
  { code: 'A', name: 'พูดหน้ากล้อง + การ์ด', bestFor: 'สอน/เล่า/ขายด้วยตัวเอง เจ้าของแบรนด์พูด', need: 'คลิปพูด 1 ตัว', zana: true, face: true, ad: true, ...v('A') },
  { code: 'B', name: 'จอแยกบน–ล่าง', bestFor: 'อธิบายพร้อมภาพประกอบ รีวิวสินค้า', need: 'คลิปพูด + ภาพ 5–10 ภาพ', zana: true, face: true, ad: true, ...v('B') },
  { code: 'C', name: 'มีมตัดไว', bestFor: 'คลิปตลก ไวรัล เพจข่าว/บันเทิง', need: 'เสียงพากย์ + มีม', zana: false, face: false, ad: false, ...v('C') },
  { code: 'D', name: 'Faceless อธิบาย', bestFor: 'ความรู้ ขั้นตอน ไม่อยากออกหน้า', need: 'เสียงพากย์ (ตัวเองหรือ AI)', zana: true, face: false, ad: true, ...v('D') },
  { code: 'E', name: 'พรีเซนต์สินค้า 60 วิ', bestFor: 'เปิดตัวสินค้า แคมเปญ', need: 'โลโก้ + ภาพสินค้าตัดพื้น + facts', zana: true, face: false, ad: true, ...v('E') },
  { code: 'F', name: 'ครึ่งบนโมชัน ครึ่งล่างคนพูด', bestFor: 'สอนเชิงข้อมูล ตัวเลข กราฟ', need: 'คลิปพูด + บท', zana: true, face: true, ad: true, ...v('F') },
  { code: 'G', name: 'พูดหน้ากล้อง + fx10', bestFor: 'โชว์ผลงาน/พอร์ต เอเจนซี่ ครีเอเตอร์', need: 'คลิปพูด + ภาพผลงาน 4–8 ภาพ', zana: true, face: true, ad: true, ...v('G') },
  { code: 'H', name: 'AI เล่าเรื่อง', bestFor: 'ตำนาน เรื่องเล่า ข่าว เพจความรู้ faceless', need: 'บทอย่างเดียว (+ รูปพรีเซนเตอร์) · ใช้ API ElevenLabs + gpt-image', zana: false, face: false, ad: false, ...v('H') },
  { code: 'I', name: 'Neon 3D โมชันกราฟิก', bestFor: 'ขายระบบ บริการ คอร์ส แอป', need: 'สกรีนช็อตระบบ 3–6 ภาพ + บท', zana: false, face: false, ad: true, ...v('I') },
  {
    code: 'J', name: 'สติกเกอร์คนบนพื้นพาสเทล', bestFor: 'เล่าปัญหาลูกค้า ข้อคิดสอนขาย ปิดด้วยคำถาม A/B ชวนคอมเมนต์',
    need: 'คลิปพูด 1 ตัว (ตัดคนเป็นสติกเกอร์สี) หรือภาพคน AI 4–8 ภาพ + บท', zana: true, face: true, ad: true,
    poster: '/style-library/J.jpg'
  }
];
