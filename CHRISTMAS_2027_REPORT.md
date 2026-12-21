# ACONNECT · Christmas & New Year 2027 | 16 ธันวาคม 2026

## 1 Executive Summary
**PARTIAL · BLOCKED ที่การเปิดใช้งาน** ติดตั้ง Source ใน /var/www/loykrathong แล้ว ผ่านการทดสอบจาก root ด้วย Chrome และ API จริงบน loopback ที่ใช้ MongoDB ชั่วคราว Public HTTPS ยังเป็น process เดิม การตอบ HTTP 200 จาก /events/ และ /events/admin ยืนยันแค่การเข้าถึง ดู [ผล runtime](evidence/runtime.txt)

## 2 Completion Status
| Task | ขอบเขตที่ตรวจผ่าน | ที่ยังเหลือ |
|---|---|---|
|04|PASS Source integration, ตรวจภาพ, bootstrap ใน replica ทดสอบ|BLOCKED restart และสร้างข้อมูลจริง|
|05|PASS ฉากและ Public UX ใน Chrome|NOT TESTED มือถือจริง|
|06|PASS Creator, privacy, rotation และ quota|BLOCKED Public UAT|
|07|PASS Canvas, success sequence, Realtime สองแท็บ|NOT TESTED การส่งพร้อมกันจากผู้ใช้จริงจำนวนมาก|
|08|PASS Avatar, My Wish, Lookup, Highlight, PNG|NOT TESTED Native Share บนอุปกรณ์จริง|
|09|PASS Admin ใน replica, เตรียม Audio hooks|BLOCKED ไฟล์เสียงและ Admin UAT บนระบบจริง|
|10|PASS ชุดทดสอบแยกตามหัวข้อ 10–13|BLOCKED UAT และ Final Acceptance|

## 3 Features
หน้า Christmas โหลดจาก Event Resolver เดิม ใช้ฉากแยกตาม Event รูปฉากหมู่บ้าน ต้นไม้ ดาว กล่องของขวัญ Snowman และ Canvas หิมะ ไฟ Sparkle เลือกเครื่องประดับจริง 8 แบบ ใช้พิกัดสุ่มภายในต้นไม้ แสดงสูงสุด 24 ตำแหน่งตามค่าผู้ดูแลและขนาดจอ เปลี่ยนทีละกลุ่มผ่าน cursor และ FIFO เมื่อไม่มีข้อมูลจะไม่มีคำอวยพรจำลอง
Creator ตรวจสิทธิ์และรอ Backend ตอบก่อนเริ่มการแขวนและพลุ 6 แบบ จำกัด 3 ลูกพร้อมกันและ 72 อนุภาคต่อลูก ระบบใช้ ORNAMENT ในการแขวน พ่นพลุฉลองโดยไม่สร้าง FIREWORK อีกหนึ่งรายการ คง API และ catalog FIREWORK เดิมไว้
ค้นหาโดย Wish Code ดูรายการของฉันแบบแบ่งหน้า แสดงตำแหน่งชั่วคราว ลบตาม Owner เท่านั้น การ์ด PNG 1080 × 1920 ใช้รูปที่เผยแพร่ได้ ชื่อ ข้อความ และแบรนด์ ไม่ใส่รหัสค้นหา รหัสพนักงาน หรือ Guest ID

## 4 Files Added / Modified
[Manifest และ SHA256](evidence/manifest.txt) รวม 83 ไฟล์ A เพิ่ม 64 และ M แก้ 19 ตรวจเทียบ backup ก่อนเขียน ไม่มีการทับ PNG
- backend/src/server.js เรียก christmasBootstrap เมื่อเริ่ม process จริง และเสิร์ฟ frontend/platform/index.html ที่เรียก platform/main.js ที่ URL เดิม เก็บ frontend/index.html และ src/main.js รุ่นก่อนให้ process เก่าระหว่างรอ restart เพื่อป้องกัน frontend ใหม่ใช้ API รุ่นเก่า
- backend/src/db, models, routes และ services เพิ่ม resolveActiveContext, resolveManagementContext, ensureChristmasIndexes, christmasBootstrap, validateChristmasRelease, christmasStats, wishPage และการตรวจ scope
- frontend/platform/main.js เชื่อม startChristmasScene, apiRequest, handleRealtimeEvent และ pollRealtimeEvents กับ frontend/src/xmas/ ซึ่งมี start, mount, rotation, fireworks, openCreator, winterAudio และ souvenir
- frontend/src/xAdmin.js, xAdmin.css, xSettings.js, xWishes.js และ tests ตาม manifest ไม่มีการเพิ่ม dependency ไม่ต้อง build Vite

## 5 Database
VERIFIED ก่อน activation มี fest_loy_krathong_v1 สถานะ CLOSED และ activeEventId=xmas-2027 ไม่มีเอกสาร Christmas, template หรือ index Christmas จริง
PLANNED เมื่อเริ่ม service ใหม่ ใช้ $setOnInsert ใน transaction สำหรับ fest_xmas_2027 ใหม่สถานะ CLOSED และ 16 templates (8 ORNAMENT และ 8 FIREWORK) พร้อม bootstrapVersion=christmas-2027-v1 ไม่ทับ record เดิม เพิ่ม partial indexes release_christmas_quota_unique และ christmas_public_cursor บน releases เก็บ festivalId, type, normalizedEmployeeId, christmasQuotaSubject และ christmasQuotaHeld ตามชนิดรายการ รองรับเอกสาร Loy รุ่นเก่า ไม่เปลี่ยน Active Event

## 6 API
ใช้ /events/api เดิม ตรวจ X-Expected-Event-Id สำหรับ Public และ X-Management-Event-Id สำหรับ Admin ครอบคลุม festival, templates, uploads/avatar, avatars, releases, releases/live, releases/lookup, me/releases, me/participation, realtime/poll และ WebSocket /events/ws ตรวจ type และ event ก่อนใช้ข้อมูล ขยาย admin/settings, templates, releases, dashboard, participation, exports และ audit-logs ไม่มี debug endpoint หรือ realtime server ใหม่

## 7 Admin
คง Overview, Global Event Management และ Festival Management เลือกบริหาร Christmas ได้แยกจากการเผยแพร่ รองรับสถานะ กำหนดเวลา รหัสกิจกรรม ข้อความต้อนรับ ประกาศ เครื่องประดับ รูป คำอวยพร Moderation สถิติ CSV และ Audit ยืนยันการบันทึก Backend สำหรับ snowEnabled, fireworksEnabled, animationEnabled, soundEnabled, maxVisibleDecorations และ rotationInterval ในชุดทดสอบ

## 8 Asset Inventory
[ตาราง 14 คู่](evidence/assets.md) ภาพพื้นหลัง RGB 2 ภาพ อีก 12 ภาพคง RGBA และส่วนโปร่งใส ระดับ alpha สูงสุดหลังย่ออยู่ที่ 253–255 ตามภาพ ไม่มีการขยาย ตรวจ PNG กับ tar และ WebP กับ scene-optimized ตรงทุก byte เพิ่ม avatars/aconnii.webp จาก mascot ที่มีอยู่ แยกจาก 14 ภาพ ใช้ logo เดิมและไอคอนแมว SVG สำรอง

## 9 Performance Before / After
14 ภาพ 22,577,546 → 1,943,156 bytes ลด 91.39% ตัวเลขก่อนจาก scene-optimized/performance-report.md เฉพาะฉากเดิมที่ 1366×768 DPR 1 PNG โหลด 20,716,512 bytes 29.98 FPS และ WebP โหลด 1,705,426 bytes 59.98 FPS ข้อมูลชุดนั้นไม่รวมระบบ Public เต็มหน้า
ผลใหม่จาก [Public](evidence/public.txt) ใช้ Chrome 147 headless ปิด GPU จำลอง viewport DPR 1 ปิด cache บน loopback รวม navigation และ resource transferSize วัดการวาดชั้น weather ประมาณ 2 วินาทีหลังโหลด ตัวเลข heap เป็น snapshot ของ JS เท่านั้น ไม่รวม GPU จำนวน HTTP ไม่รวม frame ใน WS และการวัดนี้ไม่ใช่การทดสอบมือถือจริง

| Wishes | Width | FPS | JS heap bytes | Cold bytes | HTTP | Background |
|---:|---:|---:|---:|---:|---:|---:|
| 0 | 360 | 59.9 | 2042623 | 2485531 | 38 | 1 |
| 0 | 1366 | 60.3 | 1752974 | 2569277 | 38 | 1 |
| 10 | 1366 | 59.9 | 2002705 | 2575194 | 38 | 1 |
| 100 | 1366 | 59.9 | 2362877 | 2583200 | 38 | 1 |
| 1000 | 1366 | 60.3 | 2111745 | 2583212 | 38 | 1 |
| 5000 | 1366 | 59.9 | 2795541 | 2583212 | 38 | 1 |
| 5000 | 390 | 59.9 | 3347910 | 2499466 | 38 | 1 |

PASS โหลดต่ำกว่า 3 MB ในกรณีที่วัด ทดสอบ Chrome throttling ที่ 390×844 มี 5,000 รายการ 10 Mbps latency 80 ms ถึงหลังเริ่มวาดฉากประมาณ 2774.100000023842 ms ค่า FPS ใกล้ 60 มีความคลาดเคลื่อนตามช่วงเก็บตัวอย่าง จำกัด DPR ฉาก 2 และ effects 1.5 พร้อมเพดานพิกเซล
โหลด 5,000 รายการเป็นจำนวนเอกสารใน replica แยก ไม่ได้วัด concurrent users หรือ throughput ของ UAT จริง

## 10 Functional Tests
- PASS [Public Chrome](evidence/public.txt) เปิดและปิดรับ, 8 ตัวเลือก, ส่ง, สองแท็บเชื่อม WS และเห็นตัวเลขเปลี่ยน, Wish Code, Highlight, รายการของฉัน, ลบ, PNG ตรวจขนาดและดูภาพหลังแก้พิกัดข้อความ
- PASS [Lifecycle](evidence/lifecycle.txt) ตั้งค่า fixture ผิดเพื่อให้เกิด 503 ตามคาด ทดสอบ Neutral Error และ Retry, บังคับ consent ก่อนส่ง binary avatar, สลับ reduced motion และเปลี่ยนกลับ Loy ขณะเปิด Creator ยืนยัน Canvas หยุดและ Dialog ปิด
- PASS [Admin Chrome](evidence/admin.txt) login ด้วยบัญชีชั่วคราว, จัดการ catalog, moderation รูป/คำอวยพร, การเลือกเทศกาลโดยไม่เปลี่ยน Active Event, navigation และ responsive
- PASS [Regression](evidence/regression.txt) 129/129 ไม่มี skip รวม bootstrap ซ้ำ, duplicate/race, schedule, validation, settings, ownership, placement, rotation, API และ CSV 5,000 รายการ แยกจาก 3 ชุด Chrome ข้างต้น ใช้ Test Run ID ตาม log และ teardown replica พร้อม directory ชั่วคราว ไม่เขียน fixture ลงระบบจริง

## 11 Regression
PASS Chrome Christmas → Loy → Christmas, reload, WS และการปิด subscription, isolation, Guest privacy, audit, report, scheduling และ Loy rotation ตามรายการใน log ฉากใช้ AbortController หยุด fetch, timers, animation และตัดทรัพยากรเมื่อเปลี่ยน Event
NOT TESTED ชุดเก่าที่ต้องใช้ pre-launch database หรือ public browser ซึ่งจะกระทบระบบเดิม ไม่รับรองทุก workflow ของ Loy บน HTTPS

## 12 Security Regression
PASS auth และสิทธิ์ผ่าน fixture, scope ข้ามเทศกาล, ปฏิเสธข้อมูล HTML ในข้อความที่ทดสอบ, ตรวจชนิดและขนาดภาพ, privacy ทั้ง URL ตรงและ API, moderation, cache, lookup rate 30 ครั้งต่อ guest ต่อ 60 วินาทีและ 429 เมื่อเกิน, quota และการทำซ้ำ ปฏิเสธคำขอคนละ Event ไม่มีการลด authentication ไม่ได้ทำ penetration test หรือยืนยัน Admin session จริงบน HTTPS

## 13 Screenshots
[ภาพรวมหน้าจอ](evidence/review.jpg) ZIP มี Public, Creator, Detail ใน evidence และ Admin dashboard/settings ใน phase3-screenshots ที่ 360×800, 390×844, 430×932, 768×1024, 1366×768, 1920×1080 ตั้งชื่อลงท้ายด้วยความกว้าง ภาพ Admin เต็มหน้าอาจสูงกว่า viewport ภาพรวมใช้ส่วนที่เห็นเมื่อเปิดหน้า มี [การ์ด](evidence/card.png) และ [ฉาก 5,000 รายการ](evidence/loaded-mobile.png) ทั้งหมดใช้ข้อมูลทดสอบ

## 14 Outstanding Issues
BLOCKED sudo -n ต้องใช้รหัสผ่าน และ systemctl --no-ask-password ต้องยืนยันตัวตน ต้องให้ผู้ดูแลรัน sudo systemctl restart loykrathong-uat.service จาก Terminal แล้วตรวจว่า service active, /events/api/events/active แสดง READY, festival เป็น xmas-2027 และสถานะถูกต้อง, templates และ indexes ครบก่อนตรวจ UAT จริง ห้ามเปิดรับหรือเปลี่ยน Active Event เพื่อทดสอบโดยไม่มีอนุมัติ
FAIL ที่แก้แล้วระหว่าง QA ได้แก่ assertion เก่าสำหรับ placeholder, ทดสอบแท็บก่อนเชื่อมต่อ, พิกัดข้อความบนการ์ด และการหยุดเมื่อปรับ reduced motion ตรวจซ้ำแล้วผ่าน

## 15 Missing Assets
ยังไม่มี Background Music, Christmas Bell, Decoration Hanging, Fireworks และ Success ที่อนุญาตให้ใช้ใน xmas/audio จึงตั้ง path ว่างใน audio.js ไม่ส่ง request มี hooks หลัง interaction, จำค่า, pause เมื่อซ่อนแท็บและ cleanup เสียงจริง NOT TESTED

## 16 Backup
backups/christmas-2027-pre/source.tar ใน /var/www/loykrathong เก็บ backend, frontend, tests และ package*.json ไม่รวม .env และ storage
SHA256 d3a10b5db754adbe546b33e6d5b276a429cda8b6a68fabd89d2bbce182ac6cdf

## 17 Rollback Procedure
1. ตรวจ runtime และ checksum เทียบ manifest หยุดหากมีการแก้ต่อจากงานนี้ แยกสำรองข้อมูลล่าสุด ห้ามคืนทับไฟล์อื่น
2. ก่อน activation และเมื่อยืนยันว่า DB ยังไม่ถูก bootstrap สามารถคืนเฉพาะ M จาก tar และย้าย A ไปที่เก็บนอก frontend ตาม manifest ตรวจ SHA และสิทธิ์เดิม
3. หลัง activation ต้องหยุด service ในช่วงที่ได้รับอนุมัติ สำรอง DB และ storage ก่อน รุ่นเก่าอ่าน templates รวมทุกงาน ห้ามเปิดรุ่นเก่ากับฐานที่มีข้อมูล Christmas โดยตรง ใช้รุ่นที่ยังแยก Event ได้หากเริ่มมีผู้ใช้งาน
4. หากยังไม่มีการใช้งาน ให้ตรวจ ID และ bootstrapVersion รวมถึงการแก้ไขและ references ของ festival และ templates ก่อนเสนอแยกเก็บเฉพาะชุดที่เพิ่ม ต้องได้รับอนุมัติก่อนดำเนินการที่อาจกระทบข้อมูล คง Audit และข้อมูลเดิมทั้งหมด ทั้งสอง index เป็น partial ไม่จำเป็นต้องถอนเพื่อคืน Source
5. เริ่ม service หลังตรวจความเข้ากันได้เท่านั้น ตรวจ resolver, สถานะ, Admin และขอบเขตข้อมูลซ้ำ ไม่เปลี่ยนค่า Global เพื่อ rollback

## 18 UAT
[Public](https://aams.asia/events/) และ [Admin](https://aams.asia/events/admin) รอเปิดใช้ Source ใหม่และตรวจรับ ไม่มีการ commit, push, ปรับ Nginx หรือแก้ AAMS
