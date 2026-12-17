# ตำแหน่งไฟล์ Loy Krathong และการรักษา URL เดิม

อัปเดต 16 ธันวาคม 2026 ใน /var/www/loykrathong

## โครงสร้างก่อนและหลัง

ส่วนที่ใช้เฉพาะ Loy Krathong ย้ายออกจาก frontend/src/assets ตามตำแหน่งของ frontend/src/xmas และ frontend/assets/events/xmas ภายใต้ frontend เดียวกัน

| ก่อนย้าย | ตำแหน่งใช้งาน | หน้าที่ |
|---|---|---|
| src/assets/templates.js | src/loykrathong/templates.js | วาดกระทง โคม และ Avatar ผ่าน window.LKArtwork |
| src/assets/festival_bg.jpg | assets/events/loykrathong/backgrounds/festival_bg.jpg | ฉากหลัง |
| src/assets/mascot_cutout.webp | assets/events/loykrathong/characters/mascot_cutout.webp | มาสคอตและ Hero |
| src/assets/audio/loykrathong-bgm.mp3 | assets/events/loykrathong/audio/loykrathong-bgm.mp3 | เพลงประกอบ |

เติม /events/ ด้านหน้า path ในตารางเมื่อใช้งานผ่าน UAT ไฟล์เก่าทั้งสี่ตำแหน่งเป็น relative symlink ภายใน frontend การคัดลอกแพ็กเกจต้องรักษาลิงก์หรือรวมเนื้อหาปลายทางไว้ที่ URL เดิมด้วย ตรวจ SHA-256 และ MIME ก่อนนำไปใช้

## จุดเข้าและส่วนที่ใช้ร่วมกัน

- backend/src/server.js ให้บริการไฟล์โดยตรงและใช้ frontend/platform/index.html เป็นหน้าเริ่มต้น ไม่มีขั้นตอน build ใน package.json
- frontend/platform/index.html และ frontend/index.html อ้างภาพผ่าน data-festival-src ส่วน frontend/platform/main.js และ frontend/src/main.js อ้างไฟล์เสียงและสคริปต์วาดภาพผ่าน base path เดิม รวมการเปลี่ยน path 10 จุด หน้าเริ่มต้นรุ่นก่อนยังอยู่ที่เดิม
- frontend/platform/main.js รวม resolver, Admin, Guest, Realtime และการทำงานของ Loy ที่ยังอยู่ในไฟล์เดียวกัน คงการโหลดสคริปต์เฉพาะเมื่อใช้ Loy และไม่แยก logic เพิ่ม
- frontend/src/assets/aconnect-logo.png ใช้ทั้งหน้าเว็บและการ์ด Xmas ส่วน styles.css และ tailwind.css ใช้ร่วมกับหน้า Admin และโครงหลัก
- backend/src/routes, services, models, db และ config คงที่เดิมทั้งส่วนกลางและส่วนรายเทศกาลตามแบบปัจจุบันของ Christmas ไม่ย้ายข้อมูลในฐานข้อมูลหรือแก้ .env
- tests/ เก็บ Regression และ fixtures ทั้งสองงาน โครงสร้าง Xmas เองใช้ tests/ ที่รากเช่นกัน โฟลเดอร์ evidence/ และ docs/reference/ เป็นหลักฐานกับเอกสารเดิม ไม่เปลี่ยน path ในรายงานย้อนหลัง
- หลักฐานรอบนี้อยู่ที่ evidence/loy-structure/ และสำรองไว้ใน backups/loy-structure-20261216-230052/ ไม่มีไฟล์ตั้งค่าลับในชุดสำรอง

## ตรวจสอบและย้อนกลับ

ตรวจหน้า /events และ /events/admin บน UAT ซึ่งใช้ Xmas และทดสอบ Loy ผ่าน fixture บน loopback ที่ใช้ MongoDB ชั่วคราวแยกออกมา การจำลอง Chrome ใช้ความกว้าง 360, 390, 768, 1024, 1199, 1200, 1280 และ 1440 px

ชุด tests/homepage_responsive_browser_test.js เดิมตรวจปุ่ม #btn-nav-more หลังเข้า Admin ซึ่งซ่อน #site-header อยู่แล้ว พบข้อเดียวกันกับสำเนาก่อนย้าย เก็บชุดเดิมไว้และทดสอบเสริมด้วยปุ่ม #btn-admin-login-home ในสำเนาทดสอบเฉพาะรอบนี้

หากต้องย้อนกลับ ให้ตรวจการเปลี่ยนแปลงใหม่ก่อน แล้วเรียกจากรากโครงการ

```bash
bash backups/loy-structure-20261216-230052/rollback.sh
```

สคริปต์ตรวจ after.sha256 และลิงก์ทั้งสี่ก่อนคืนไฟล์จาก before.tar ทีละไฟล์ ตรวจ before.sha256 ครบแล้วจึงนำสำเนาใหม่ที่ตรงกันออก หาก checksum ไม่ตรงให้หยุดตรวจ diff เพื่อรักษางานที่แก้ภายหลัง ทดสอบสคริปต์นี้ในสำเนาชั่วคราวเรียบร้อยแล้ว

