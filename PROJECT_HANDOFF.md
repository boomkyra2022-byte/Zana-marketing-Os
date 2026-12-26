# ZANA Marketing OS V2 — Handoff / Backup Summary

**Backup วันที่:** 2026-09-24 (อัปเดตล่าสุด) — สร้างขึ้นเพื่อให้สั่งงานต่อในแชทใหม่ได้ทันที ถ้าแชทนี้หายหรือโดนลบ

**สำคัญ:** งานจริงทั้งหมด (โค้ด, migration, เอกสาร) ถูกบันทึกลงไฟล์ในโฟลเดอร์
`E:\WEB\ZANA_Marketing_OS_V2_Claude_Cowork` อยู่แล้ว — **ไม่ได้อยู่แค่ในแชท** ต่อให้แชทนี้
หายไป งานไม่หายไปด้วย ไฟล์นี้มีไว้แค่ช่วยให้ Claude แชทใหม่ "อ่านสถานะโปรเจกต์ได้เร็วขึ้น"
โดยไม่ต้องไล่โค้ดทั้งหมดใหม่ตั้งแต่ต้น

## วิธีใช้ไฟล์นี้ในแชทใหม่

เปิดแชทใหม่แล้วพิมพ์ทำนองนี้:

> อ่านไฟล์ `E:\WEB\ZANA_Marketing_OS_V2_Claude_Cowork\PROJECT_HANDOFF.md` และ
> `TODO.md` ในโฟลเดอร์เดียวกัน เพื่อดูสถานะโปรเจกต์ ZANA Marketing OS V2 ก่อน
> แล้วช่วย [งานที่ต้องการ]

---

## 1. ข้อมูลโปรเจกต์

- **ชื่อ:** ZANA Marketing OS V2 — เว็บแอป Marketing/Creative สำหรับแบรนด์ ZANA / ZANA Kid / Kyra / JANGZANA (DTC/social-commerce, ไทย)
- **Stack:** Next.js 14.2.15 (App Router) + TypeScript strict + Supabase (Postgres + Auth + Storage) + Tailwind
- **Repo:** `boomkyra2022-byte/Zana-marketing-Os` บน GitHub
- **Deploy:** Vercel (แผน Hobby — จำกัด 12 Serverless Functions), โดเมนจริง `mktos.zanadynasty.com`
- **โฟลเดอร์โปรเจกต์ในเครื่อง:** `E:\WEB\ZANA_Marketing_OS_V2_Claude_Cowork`
- **บันทึกงานทั้งหมดแบบละเอียด:** `TODO.md` ในโฟลเดอร์เดียวกัน (ไฟล์ยาวมาก ~500+ บรรทัด
  ไล่ตั้งแต่ Phase 1 จนถึงงานล่าสุด — เป็น source of truth ที่แท้จริงของทุกฟีเจอร์/บั๊กที่แก้ไปแล้ว)

## 2. กติกาตายตัวของโปรเจกต์ (ต้องยึดตลอด)

- **Migration เป็นแบบ additive เท่านั้น** — ห้ามลบ/แก้ของเดิมที่มีอยู่ ห้าม overwrite ระบบเดิม
- **ทุก phase ต้องทดสอบจริง** ไม่ใช่แค่เขียนโค้ดแล้วจบ
- **ใช้ design system เดิม** ไม่สร้างสไตล์ใหม่แยกออกไป (สี/ฟอนต์อยู่ใน `app/globals.css`)
- **ห้ามมีปุ่ม/ฟีเจอร์ปลอม (dead/fake)** — ถ้าทำจริงไม่ได้หรือยังไม่ได้ทำ ต้องบอกตรงๆ ในแชทและใน TODO.md ไม่ใช่แกล้งทำเป็นเสร็จ
- **Claude (ในเซสชันนี้) ไม่มี bash/shell access โดยตรงกับเครื่องผู้ใช้** — ผู้ใช้เป็นคนรัน
  `npm install` / `npm run build` / `git add,commit,push` เองผ่าน PowerShell 5.1
  (คำสั่งต้องคั่นด้วย `;` ไม่ใช่ `&&`) และรัน SQL ผ่าน Supabase SQL Editor/Table Editor เอง
- **ทุกครั้งที่ให้คำสั่ง deploy ต้องใส่ `cd E:\WEB\ZANA_Marketing_OS_V2_Claude_Cowork` นำหน้าเสมอ** (ผู้ใช้ขอไว้)
- **Claude ไม่สามารถ login เข้าเว็บแทนผู้ใช้ได้** (นโยบายห้ามกรอกรหัสผ่าน แม้ได้รับอนุญาต) — การตรวจสอบหน้าที่ต้อง login
  ต้องให้ผู้ใช้เช็คเองหรือ Claude ตรวจผ่านการอ่านโค้ดแทน

## 3. สถานะล่าสุด ณ วันที่ backup นี้

**Deploy ล่าสุดที่ผู้ใช้ยืนยันว่าสำเร็จ (2026-09-18):** mobile-responsive fix รอบ 2
(`.app-shell` flex-direction) + unclosed `</div>` fix ใน `flow-prompt-director-client.tsx`
→ ผู้ใช้ยืนยันในแชทถัดมาว่า **"ผ่านหมดแล้ว"** (build/push/deploy สำเร็จ) — ปิดประเด็นนี้แล้ว
ไม่ต้องถามซ้ำ

**งานล่าสุดที่ทำแล้ว (2026-09-24):** เริ่มโมดูลใหม่ **AI Video Prompt Studio** — ผู้ใช้ส่ง
design doc เสนอ "CUSTOM VIDEO PROMPT ENGINE" แบบ dropdown-driven มาให้ ก่อนเขียนโค้ดได้เช็ค
โค้ดจริงก่อนแล้วพบว่าทับซ้อนกับ Flow Prompt Director เดิมมาก จึงถามผู้ใช้ก่อนว่าจะอัปเกรดของเดิม
หรือแยกโมดูลใหม่ — **ผู้ใช้เลือกแยกโมดูลใหม่ทั้งหมด, output เป็น text prompt ให้ copy อย่างเดียว
(ไม่เรียก video-gen API), และให้เขียน spec ก่อนแล้วค่อยลงโค้ด** เขียน spec เป็น Claude Docs
("ZANA AI Video Prompt Studio — Spec & Build Plan") แล้วเริ่ม **P0 (Prompt Compiler + Product
Lock)** ตาม spec นั้นในเซสชันเดียวกัน — ไฟล์ที่เพิ่ม/แก้ทั้งหมดอยู่ใน `TODO.md` หัวข้อ
"AI Video Prompt Studio — P0" (ล่าสุดในไฟล์)

**⚠️ ยังไม่ได้รับการยืนยันว่า P0 build ผ่าน/deploy สำเร็จ** — **นี่คือสิ่งแรกที่ต้องถาม/ทำต่อใน
แชทใหม่ถ้ายังไม่เคยถาม**: ถามผู้ใช้ว่า `npm run build` ผ่านหรือยัง (ไม่ต้อง `npm install` — ไม่มี
dependency ใหม่), รัน migration `0023_video_prompt_studio.sql` ใน Supabase SQL Editor แล้วหรือยัง,
push/deploy สำเร็จหรือยัง แล้วลองเข้าหน้า `/video-prompt-studio` จริงดูว่า wizard ทำงานได้ครบ
8 step หรือไม่

**งานล่าสุด (2026-10-02): Hook Library** — คลัง 300 Hook 15 สาย + AI ปรับตามสินค้า อยู่ 2 ที่: หน้า `/hook-generator`
และ Step 8 "Hook" ใน AI Video Prompt Studio (ประโยคที่เลือกถูกล็อกลง Master Prompt) รายละเอียดไฟล์อยู่ท้าย `TODO.md` หัวข้อ
"Hook Library" — **ยังไม่ยืนยันว่า build ผ่าน/deploy แล้ว ถามก่อนถ้ายังไม่เคยถาม** (ไม่มี migration/dependency ใหม่)

**งานล่าสุด (2026-12-22): Post Maker เฟส 1** — หน้า `/post-maker` ทำภาพโพสต์ 3 ขนาด (1080×1080, 1080×1350, 1080×1920)
จาก Brand Card เดิม (`studio_clients`) บน branch `feat/post-maker`

- **ต้องรัน `supabase/migrations/0038_post_maker.sql` ก่อน merge** (เพิ่มคอลัมน์ชุดแบรนด์ใน `studio_clients`, ตาราง `studio_designs`,
  bucket private `post-maker`) — ผู้ใช้รันบน production แล้ว 2026-12-23
- ไฟล์หลัก: `components/post-maker-client.tsx`, `components/brand-kit-form.tsx` (ใช้ในแท็บ Brand Card ของ Content Studio ด้วย),
  `app/api/post-maker/route.ts`, `lib/post-maker/` (types, risk, render, browser), `prompts/post-maker.ts`, ฟอนต์ใน `public/fonts/post-maker/`
- ภาพวาดด้วย Canvas ขนาดจริงในเบราว์เซอร์ Preview กับ PNG คือ canvas เดียวกัน; ข้อความ/โลโก้วาดด้วยโค้ด AI เสนอเฉพาะพาดหัว
- กฎเนื้อหาอยู่ใน `lib/post-maker/risk.ts` ตรวจทั้งหน้าเว็บและฝั่ง server ตอนอนุมัติ; ดาวน์โหลดได้หลังอนุมัติ; แก้เนื้อหาแล้ว trigger ในฐานข้อมูลดึงกลับเป็น draft;
  ผู้อนุมัติ = ทุก role ที่ไม่ใช่ viewer; ช่องโปรใน Brand Card ไม่ถูกส่งให้ AI; ทำสำเนาแล้วราคา/โปรว่าง
- ทดสอบ: `node --test tests/post-maker.test.cjs` + ทดสอบทั้งหน้าใน Chrome กับ Supabase จำลองในเครื่อง — **ยังไม่ได้ทดสอบกับ Supabase จริง, OpenAI จริง และมือถือจริง**
- ข้อจำกัด: ลบงานแล้วไฟล์รูปยังอยู่ใน Storage (งานสำเนาอาจใช้รูปเดียวกัน)
- **อัปเดต 2026-12-23** (branch `feat/post-maker-design`, ไม่มี migration ใหม่): ดีไซน์ "เต็มภาพ" / "กรอบโค้ง" (`doc.look`; งานเก่าไม่มีค่า = แบบเดิม),
  ฟอนต์ Sarabun, หน้ารวมลูกค้า (`components/client-board.tsx`: เพิ่ม ค้นหา นับงานรออนุมัติ), Export/Import Brand Card เป็น JSON
  (`lib/post-maker/brand-json.ts`; โลโก้ฝังในไฟล์, ค่าเริ่มต้นไม่เขียนทับลูกค้าเดิม), รายการงานโหลดเฉพาะหัวข้อ เนื้อหาโหลดตอนเปิด
- พนักงานทุกคนที่ล็อกอินเห็นลูกค้าทุกเจ้า ยังไม่มีการแยกสิทธิ์รายลูกค้า
- เฟส 2 (ยังไม่ทำ): Carousel 8 หน้า, Infographic, ตรวจ/รีเมกโพสต์เก่า, Export PPTX

## 4. รายการที่ต้องเช็ค/ทำต่อ (pending)

0. **[ใหม่] ยืนยัน AI Video Prompt Studio P0** ว่า build/migration 0023/deploy สำเร็จ และเข้าหน้า
   `/video-prompt-studio` ใช้งานได้จริงครบ 8 step (ดูรายละเอียดในหัวข้อ 3 ด้านบน) — ถามก่อนถ้ายังไม่เคยถาม
1. **ยืนยัน mobile-responsive fixes** ว่า push/deploy สำเร็จ และเช็คบนมือถือจริงแล้ว
   โดยเฉพาะหน้า Team Management, Products, Dashboard (Recent Creative panel) — build/deploy ยืนยันผ่านแล้ว
   (2026-09-18) เหลือแค่เช็คบนมือถือจริงถ้ายังไม่เคยเช็ค
2. **ยืนยัน checklist ที่เคยให้ไว้** (อาจยังไม่ได้เช็คทุกข้อแม้ deploy จะสำเร็จ):
   - Visual Hook Banner สร้างไอเดียได้ไม่ขึ้น "Invalid request" อีก
   - Banner Generator ติ๊ก "ซ้อนข้อความจริง" แล้วภาพออกมาตัวหนังสือคมชัด
   - สมัครสมาชิกใหม่ไม่ใส่รหัสเจ้าของต้อง fail, ใส่ถูกต้องรออนุมัติก่อนเข้าระบบได้
   - Model Library แก้ preset "คุณชิดชนก" บันทึกได้ปกติ (ด้วยบัญชี owner)
3. **รูปอ้างอิงของคุณชิดชนก (ZANA Founder)** ยังไม่เคยอัปโหลดเข้า Model Library จริง —
   ตอนนี้ identity lock ยังพึ่งคำบรรยายข้อความอย่างเดียว ยังไม่มีรูปจริงอ้างอิง
4. **ช่องโหว่ที่ทราบแล้วแต่ยังไม่ปิด (ตั้งใจเลื่อนไว้ก่อน):** user ที่สมัครแล้วสถานะยัง
   `pending` มี valid Supabase Auth session และในทางทฤษฎีเรียก Supabase REST API ตรงได้
   ถ้าตารางไหน SELECT policy เช็คแค่ `auth.role() = 'authenticated'` ไม่ได้เช็ค
   `profiles.status` — ต้อง audit ~20 migration files ถ้าจะปิดจริง (ยังไม่ได้ทำ)
5. **ระบบซ้อนข้อความ v1 ยังไม่ครอบคลุม** ไอคอน badge / price pill / brand tag ใน
   GRAPHIC LAYOUT PATTERN — ยังเป็น AI วาดเองอยู่ (ยังไม่ composite จริง)
6. **SILENCE_CUT engine ใหม่** (เขียนเองแทน Tamsub) ยังไม่เคยทดสอบกับวิดีโอจริง
7. **Direct-from-device upload** (migration 0008) ยังไม่เคย run/ทดสอบยืนยัน
8. **Thai word-segmentation fix ล่าสุด** ยังไม่เคยทดสอบกับวิดีโอจริงหลัง deploy
9. Phase 2-4 เดิมบางรายการยังมีสถานะ `[~]` (เขียนโค้ดแล้วแต่ยังไม่ verify) หรือ `[ ]`
   (ยังไม่เริ่ม) ใน TODO.md — ส่วนใหญ่เป็นของเก่าที่เว็บใช้งานจริงอยู่แล้วเฉยๆ ยังไม่ได้ติ๊ก
   ให้ครบ ไม่ใช่ตัวบ่งชี้ว่าเว็บพัง — ดูรายละเอียดที่ TODO.md ถ้าต้องสงสัยจุดไหนเฉพาะเจาะจง

## 5. Housekeeping เล็กน้อยที่สังเกตเห็น (ไม่กระทบการทำงาน)

มีไฟล์ migration เลขซ้ำกัน 2 คู่: `0014_voiceover_multi_provider.sql` กับ
`0014_ads_automation_phase1.sql`, และ `0015_ads_cron_schedule.sql` กับ
`0015_banner_generator_jobs.sql` — ไม่กระทบการทำงาน (รันเองทีละไฟล์ผ่าน SQL Editor
ไม่ได้อิงเลขลำดับอัตโนมัติ) แต่ถ้าจะจัดระเบียบสักวันก็ทำได้ ไม่เร่งด่วน

## 6. Migration ล่าสุดที่มีอยู่

ล่าสุดคือ `0038_post_maker.sql` (Post Maker — รันบน production แล้ว 2026-12-23) เลขก่อนหน้าคือ `0037_style_library_j.sql`

บันทึกเดิม: `0001` ถึง `0023` (`0023_video_prompt_studio.sql` เป็นล่าสุด — ยังไม่ยืนยันว่ารันใน Supabase
SQL Editor แล้วหรือยัง) — ทุกไฟล์อยู่ใน `supabase/migrations/` รันผ่าน Supabase SQL Editor
ด้วยตัวเองทั้งหมดตามลำดับเลข

## Post Maker: Carousel (2026-12-24, branch feat/post-maker-carousel)
- No migration. A carousel is a `studio_designs` row with template `knowledge` and `content.carousel = { size, numbered, slides[3..10] }`; the list reads `kind:content->carousel->>size`.
- `slideDoc(doc, i)` turns one page into an ordinary PostDoc. Cover and CTA page use the normal look; content pages of the "poster" look use `drawSlide` in `lib/post-maker/render.ts`. Single posts must stay pixel-identical when this file changes (approved posts are redrawn on download).
- Price, promo and CTA live on the doc and are drawn on the last page only. Risk rules run on every page, in the browser and again on approve.
- AI draft: `POST /api/post-maker` action `carousel`; lines with untyped numbers, offers or risky claims are emptied after at most two AI calls.
