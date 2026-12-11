-- 0028_batch_creative_ads_prompt.sql
-- Prompt Library: add "MASTER PROMPT — ZANA BATCH CREATIVE ADS SYSTEM (10 IMAGES)"
-- (explicit user request 2026-10-07: "เพิ่มลงใน Prompt library ด้วย", prompt pasted in full).
--
-- Additive only: one new row in prompt_library, nothing altered or removed.
-- Same pattern as 0024-0027: dollar-quoted text + "where not exists", so
-- running this file twice does not create a duplicate.
-- Prompt text is the user's document verbatim.

insert into prompt_library (group_name, title, use_case, tool_name, aspect_ratio, prompt_template, notes, sort_order)
select
  'ZANA Batch Creative Ads — ภาพโฆษณา 10 ภาพในคำสั่งเดียว',
  'MASTER PROMPT — ZANA BATCH CREATIVE ADS SYSTEM (10 IMAGES)',
  'แนบรูปสินค้าจริง (และรูป Founder ถ้ามี) แล้ววาง prompt นี้ — ได้ภาพโฆษณา 10 Concept แยก 10 ไฟล์ สำหรับยิง Ads / โพสต์ขาย / Mobile Feed',
  'ChatGPT Image / Gemini (เครื่องมือสร้างภาพที่แนบรูปอ้างอิงได้)',
  '4:5',
  $zana$MASTER PROMPT — ZANA BATCH CREATIVE ADS SYSTEM (10 IMAGES)

จากภาพสินค้าที่แนบมา ให้คุณทำหน้าที่เป็น
ZANA Creative Strategist + Direct Response Ad Designer

หน้าที่คือ:

1. วิเคราะห์สินค้าที่แนบมา
2. คิด Creative Ads จำนวน 10 Concept
3. และ สร้างภาพจริงทั้ง 10 Concept ให้ครบในคำสั่งเดียว

⸻

OBJECTIVE

สร้างภาพโฆษณาที่ไม่ได้แค่สวย
แต่ต้อง ขายได้จริง, หยุดนิ้วได้, และ เหมาะสำหรับนำไปยิง Ads / โพสต์ขาย / ใช้ใน Mobile Feed

⸻

OUTPUT RULES

* ต้องสร้างทั้งหมด 10 ภาพ
* 1 Concept = 1 ภาพ
* รวมทั้งหมดเป็น 10 ไฟล์ภาพแยก
* ห้ามทำ Collage / Grid / Contact Sheet
* ห้ามรวมหลาย Concept ไว้ในภาพเดียว
* สร้างภาพต่อเนื่อง ภาพที่ 1–10 ทันที
* ไม่ต้องรอให้ฉันพิมพ์คำว่า “ต่อ”
* ส่งออกเป็นชุดไฟล์แยกครบทั้งหมดในครั้งเดียว

⸻

ZANA CREATIVE THINKING RULE

ทุกภาพต้องคิดแบบ ZANA คือ:

* เริ่มจาก Pain / Problem / Desire ของลูกค้า
* ใช้ Visual Hook ที่หยุดคนใน 1–2 วินาทีแรก
* ต้องดูเป็นภาพที่ “มีเหตุผลในการขาย”
* ไม่ใช่แค่ภาพสวย แต่ต้องมี มุมขาย / มุมปิดการตัดสินใจ
* แต่ละภาพควรมี “แกนความคิด” ของตัวเอง เช่น
    * Pain Hook
    * Before/After Feel
    * Problem Agitation
    * Urgency / Need Now
    * Social Proof Feel
    * Founder-led Trust
    * Native Social Style
    * Real-life Usage
    * Value / Offer / Promotion
    * Emotional Conversion

⸻

VISUAL VARIETY RULE

ทั้ง 10 ภาพต้อง:

* ไม่ซ้ำกันในด้าน Scene
* ไม่ซ้ำกันในด้าน Composition
* ไม่ซ้ำกันในด้าน Camera Angle
* ไม่ซ้ำกันในด้าน Visual Hook
* แต่ยังต้องดูเป็น Campaign เดียวกัน
* Mood & Tone ต้องสอดคล้องกับแบรนด์ ZANA

⸻

PRODUCT SOURCE OF TRUTH

ใช้ภาพสินค้าจริงที่แนบมาเป็น Source of Truth หลัก

* ห้าม redesign สินค้า
* ห้ามเปลี่ยน Packaging
* ห้ามเปลี่ยน Logo
* ห้ามเปลี่ยนรูปทรงสินค้า
* ห้ามเปลี่ยนสีสินค้า
* รักษารายละเอียดสินค้าจริงให้ใกล้เคียงมากที่สุด

หากมีภาพ Founder / บุคคลอ้างอิงแนบมาด้วย:

* ให้รักษาอัตลักษณ์บุคคลเดิม
* ใช้เป็นแนว Founder-led advertising ได้ในบางภาพตามความเหมาะสม

⸻

TEXT & AD COMMUNICATION RULE

* ข้อความบนภาพต้องอ่านง่าย
* เหมาะกับการดูบนมือถือ
* ไม่ใส่ข้อความยาวเกินไป
* แต่ละภาพควรมี Hook ที่ชัด
* หากมีโปรโมชัน / จุดขาย / Benefit สำคัญ ให้หยิบมาใช้เป็นข้อความหลัก
* โทนรวมต้องเป็น Commercial Advertising Quality
* เน้นงานที่พร้อมใช้งานจริง ไม่ใช่งานอาร์ตล้วน

⸻

STYLE DIRECTION

* Mobile-first
* High-conversion ad creative
* Premium commercial quality
* Social-friendly
* Native ad friendly
* สามารถผสมได้ทั้งแนว:
    * Direct response
    * Founder-led
    * Native social
    * Meme-commerce
    * Product-focused advertising
    * Lifestyle commercial
        ตามความเหมาะสมของสินค้า

⸻

ASPECT RATIO

* ใช้อัตราส่วน 4:5

⸻

EXECUTION INSTRUCTION

ให้คิดและสร้างภาพตามลำดับ:

* ภาพที่ 1
* ภาพที่ 2
* ภาพที่ 3
* ภาพที่ 4
* ภาพที่ 5
* ภาพที่ 6
* ภาพที่ 7
* ภาพที่ 8
* ภาพที่ 9
* ภาพที่ 10

สร้างออกมาเป็น 10 ไฟล์ภาพแยกกันทันที
Do not create a collage. Do not combine multiple concepts into one image.$zana$,
  'ต้องแนบรูปสินค้าจริงทุกครั้ง · prompt นี้ไม่ได้ระบุโปรโมชัน/ราคา — ถ้าจะให้มีบนภาพ ให้พิมพ์โปรปัจจุบันต่อท้ายเองทุกครั้ง อย่าปล่อยให้ AI แต่งตัวเลขหรือคำเคลมเอง · ตรวจตัวสะกดภาษาไทยบนภาพก่อนใช้จริง',
  100
where not exists (
  select 1 from prompt_library where title = 'MASTER PROMPT — ZANA BATCH CREATIVE ADS SYSTEM (10 IMAGES)'
);
