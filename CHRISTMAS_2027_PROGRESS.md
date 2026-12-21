# Christmas 2027 · Test Server · 16 ธันวาคม 2026

## Task 04 — Integration
- Completed ตรวจเอกสาร Reference V1, source audit, Phase 1 tests และ patch, Phase 2–3 reports และ Scene Foundation / Optimization ตรวจ diff กับ root และ dry-run Phase 1
- Backup ก่อนแก้ backups/christmas-2027-pre/source.tar ครอบคลุม backend frontend tests package*.json ยกเว้น .env และ storage
- VERIFIED readWrite เฉพาะ loykrathong_db, replica set primary, Loy CLOSED, active xmas-2027, ไม่มี Christmas festival หรือ templates
- Technical Decisions ใช้ christmas-integration/ เป็นพื้นที่ตรวจรวม phase3-isolated กับ scene-optimized ก่อนคัดเฉพาะไฟล์ที่ต่างไปยัง root ระบบเดิมอ่าน template ข้ามงาน จึงสร้างข้อมูลหลัง process เก่าหยุดผ่าน startup ใหม่เท่านั้น
- Rollback คืน source จาก tar และถอนเฉพาะไฟล์ใหม่ตาม manifest เมื่อ service หยุดแล้ว เก็บข้อมูลเก่าและ Audit ไว้ทั้งหมด การย้อน DB ต้องตรวจว่าข้อมูลใหม่ยังไม่ถูกใช้งานและตรงกับ bootstrap ก่อนแยกเก็บเฉพาะ record ที่สร้าง ดู rollback ในรายงานสุดท้าย
- In Progress ตรวจ integration และทดสอบแยกจากระบบจริง
- Pending Task 05–10
- Blocked สิทธิ์ sudo แบบไม่ต้องใช้รหัสยังไม่พบสำหรับ service นี้ ต้องยืนยันเมื่อ activate

## Task 04–09 · staging
- Completed ตรวจเทียบภาพ 14 ชุดกับ scene-optimized, เตรียม Backend bootstrap ที่ไม่ทับข้อมูลเดิม, Admin settings และ public catalog
- Task 05–07 scene.js rotation.js fireworks.js ผ่าน renderer 9 tests รวม Chrome จำลองและ 5,000 รายการ
- Task 06/08 creator.js creator.css souvenir.js ผ่าน xCreatorChrome.js ที่ 360×720 API จำลองและ PNG 1080×1920
- In Progress เชื่อม main.js กับ public app, Realtime และ audio, ปรับ assertion เรื่อง READY ใน christmas_public_test.js หลังพบ regression จาก placeholder
- Pending ทดสอบรวม Task 10 และ activation

## Task 04–10 · 09:15 ICT
- Completed Task 05–09 รวมหน้า Public, Creator, Audio hooks, Admin และ Realtime ผ่าน WebSocket + poll เดิม
- Task 10 isolated Chrome Admin ผ่าน 6 ขนาด, public สร้างจริงใน replica ชั่วคราว ทดสอบสองแท็บ ค้นหา ดาวน์โหลด ลบ และ load ถึง 5,000 ผ่าน การตรวจภาพพบ fillText การ์ดขาดพิกัด X แก้แล้ว รอตรวจภาพซ้ำ
- Regression 128/128 ผ่าน รวม Chrome สลับสองทิศและทดสอบ Creator หลังแก้การ์ด เพิ่ม HTTP rate test รอรันรวม
- Technical Decisions ให้ Backend รุ่นใหม่เสิร์ฟ frontend/platform/index.html และ platform/main.js ผ่าน URL เดิม เก็บไฟล์ entry เดิมให้ process ปัจจุบันจน restart เพื่อไม่ให้ Admin รุ่นใหม่เขียนผ่าน API ที่ยังไม่แยกงาน
- Pending นำ diff ไป root, QA ซ้ำและตรวจสิทธิ์ restart ไม่มีเสียงที่ได้รับอนุญาตใน xmas/audio

## Task 10 · root QA
- Completed ติดตั้งเฉพาะ 83 ไฟล์ new/modified ตาม backups/christmas-2027-pre/manifest.txt ตรวจ SHA256 แล้ว 83/83
- PASS จาก root 129 tests, xBrowser.js และ winterBrowser.cjs แยกอีก 2 ชุด ดู evidence/*.txt และ phase3-screenshots/
- In Progress ทดสอบเพิ่มเติมกรณีคืนจาก Neutral Error, upload consent จาก Chrome และ reduced motion
- BLOCKED sudo -n ต้องใช้รหัสผ่าน และ systemctl --no-ask-password ต้องใช้ interactive authentication. Backend เดิม PID 1811 ยังตอบ PLACEHOLDER ที่ loopback และ HTTPS ไม่ได้เขียนฐานจริง
- Pending เมื่อผู้ดูแล restart loykrathong-uat.service ให้ตรวจ /events/api/events/active, /events/api/festival, catalog, indexes, สถานะและ authenticated UAT ตรวจสิทธิ์ก่อนเปลี่ยนสถานะจริง

## สรุป Task 04–10
- PASS ตรวจซ้ำหลังเพิ่ม guard ใน tick() เมื่อเปลี่ยน reduced motion และเมื่อ Abort, consent upload, retry หลัง 503 ตามคาด, ปิด modal และหยุด animation เมื่อเปลี่ยนเทศกาล
- PASS ตรวจ SHA256 manifest ครบ 83 ไฟล์ และ regression 129/129 พร้อม Chrome อีก 3 ชุดที่ใช้ replica ชั่วคราว
- BLOCKED service activation, public UAT, อุปกรณ์จริงและไฟล์เสียง รายละเอียด CHRISTMAS_2027_REPORT.md และ Christmas-2027-UAT.zip
- ขั้นต่อไปเฉพาะเมื่อ service ได้รับ restart ตรวจ runtime จริงตามหัวข้อ 14 โดยรักษา Active Event และสถานะเดิม

## 16 ธันวาคม 2026 · Guest-based Participation · กฎล่าสุด
ส่วนนี้แทนข้อความเดิมเรื่อง Employee Quota และสถานะ runtime รอบก่อน ดู CHRISTMAS_2027_ACCEPTANCE_MATRIX.md
- VERIFIED ก่อนปรับรอบนี้ service ทำงานรุ่น Christmas แล้ว Active xmas-2027 OPEN, Loy CLOSED พบ ORNAMENT เดิม 1 รายการที่จองสิทธิ์ มี guestId และไม่พบกลุ่มที่จองซ้ำ
- Completed Task 04–08 ใช้ signed guest cookie เดิมทั้งสองกิจกรรม ปรับ createRelease, christmasKey, christmasQuota, participation, publicChristmasConfig, validateChristmasRelease, openCreator, participation UI และ replay แยกจากการส่งจริง อ่าน remaining จาก festival, me/participation และ realtime/poll
- Completed Task 09 ปรับ christmasStats, xAdmin, xSettings และ xWishes ใช้ guestId แยกประเภทและทำครบทั้งสอง ตัวกรอง hasEmployeeId ที่ Preview และ Export ผ่าน participationReportService ใช้รหัสซ้ำได้ ไม่สร้างระบบจับรางวัล
- Completed Task 10 ตรวจ 24 ไฟล์ตาม backups/guest-2027/manifest.txt รวม tests ทดสอบแยกจากระบบจริง ดู Acceptance Matrix สำหรับผลและข้อจำกัด
- Technical decision เพิ่ม release_christmas_guest_quota_unique บน festivalId,guestId,type เฉพาะ fest_xmas_2027 และ christmasQuotaHeld=true ตอนเริ่ม process ใหม่ คง release_christmas_quota_unique เดิมเพื่อรองรับข้อมูลก่อนเปลี่ยนรุ่น รายการใหม่เขียน subject ตาม Guest เท่านั้น ไม่แก้ index Loy กฎใหม่ไม่อ่าน requireEmployeeId จาก config เก่าเพื่อบังคับกรอก
- Backup backups/guest-2027/pre.tar ก่อนแก้ ไม่รวม .env หากย้อน Source ให้ตรวจ checksum และคืนเฉพาะ manifest จาก tar หลังหยุด service โดยผู้ดูแล ห้ามลบ release หรือ index อัตโนมัติ หลังมีข้อมูลตามกฎใหม่ต้องประเมินความเข้ากันได้ก่อนย้อนกลับ
- DONE ผู้ดูแล restart เวลา 11:07:24 ICT ตรวจ PID 1271618 active, xmas-2027 OPEN, Loy CLOSED และ index ใหม่แล้ว พบ Christmas 3 records ตอนตรวจหลัง restart ไม่มีการจองซ้ำ ห้ามลบรายการเหล่านี้เป็น fixture
- VERIFIED HTTPS และ loopback ให้ Guest ใหม่ ORNAMENT 1 FIREWORK 1 ตรงกันทั้งสาม API ไม่มี Employee ID ใน response ที่ตรวจ Admin dashboard ปฏิเสธผู้ไม่ login ด้วย 401 Chrome บน HTTPS แสดง 8 ตัวเลือกทั้งสองฟอร์มและไม่บังคับรหัส
- NOT TESTED การบันทึกจริงและ Admin login ผ่าน HTTPS ใช้การทดสอบเขียนใน replica แยกเท่านั้น รอตรวจรับ UAT
