# Christmas 2027 · Acceptance Matrix · Guest Cookie

ใช้แทนเกณฑ์ Phase 2 และ Task 04–10 ที่นับสิทธิ์ด้วย Employee ID ตั้งแต่ 16 ธันวาคม 2026
ยกเว้นแถว HTTPS ผล PASS ด้านล่างมาจาก MongoDB replica ชั่วคราว, HTTP บน loopback และ Chrome จำลอง ใช้ข้อมูลทดสอบและล้างเฉพาะ directory ของ fixture หลังทดสอบ ไม่มีการส่งคำอวยพรจริง

| เกณฑ์ | หลักฐาน | ผล |
|---|---|---|
| Guest เดิมส่ง ORNAMENT ครั้งแรก | HTTP 201 | PASS |
| ORNAMENT ซ้ำ แม้เปลี่ยนรหัส | HTTP 429, ไม่มีสิทธิ์เพิ่ม | PASS |
| FIREWORK ครั้งแรก ส่งก่อนหรือหลัง ORNAMENT | HTTP 201 ทั้งสองลำดับ | PASS |
| FIREWORK ซ้ำ เปลี่ยนรหัสหรือเพิ่มรหัสภายหลัง | HTTP 429 | PASS |
| Guest ต่างกันใช้รหัสเดียวกัน | คนละ cookie ส่ง ORNAMENT ด้วย HR-001 ได้ | PASS |
| ไม่กรอกรหัส | undefined, null, ช่องว่างผ่าน validation และส่งพลุจาก Chrome โดยไม่กรอกรหัส | PASS |
| Concurrent submission | cookie เดียว 6 คำขอพร้อมกัน ได้ 201 หนึ่งครั้งและ 429 ห้าครั้ง การทดสอบ DB 12 คำขอได้ผู้ชนะหนึ่งราย | PASS |
| Idempotent retry | 10 คำขอ key เดียวกันสร้างรายการเดียว ทวน HTTP โดยเปลี่ยนรหัสได้ ID เดิม แยก key ตามกิจกรรม | PASS |
| Owner ลบ | ตรวจ Guest, type และ festival คืนสิทธิ์เฉพาะรายการที่ลบเมื่อ restoreQuotaOnDelete เปิด เก็บการจองเมื่อปิด | PASS |
| Admin moderation | Admin ลบหรือกู้สถานะไม่คืนสิทธิ์ | PASS |
| พลุฉลองและ Replay | หลังแขวนยังยิงได้ หลัง replay และ reload มี FIREWORK หนึ่งรายการ | PASS |
| สิทธิ์บนหน้าจอ | ปุ่มอิง remaining จาก Backend เปิดและปิดแยกกัน ตรวจหลังส่ง ลบและ reload | PASS |
| รักษาสิทธิ์เดิม | ทดสอบ legacy subject กับ index ใหม่พร้อมกัน Guest เดิมถูกปฏิเสธ Guest ใหม่ใช้รหัสเดิมได้ | PASS |
| Privacy และ Rate Limit | Owner, public feed, realtime ไม่ส่ง Employee ID การค้นหามี rate limit ต่อ Guest | PASS |
| สถิติ | 5 รายการ, Guest ไม่ซ้ำ 3, ORNAMENT 3, FIREWORK 2, ทำครบ 2 | PASS |
| ตัวกรองจับรางวัล | Admin Preview และ CSV ใช้ hasEmployeeId=true เก็บแถวรหัสซ้ำและตัดแถวว่างออก เฉพาะตอนเลือกกรอง | PASS |
| Event Isolation และ Loy Regression | รหัสเดียวกันใช้ข้ามเทศกาลได้, quota และ export แยก, ทดสอบสลับผ่าน WS, auth, schedule, avatar และ rotation | PASS |
| Responsive | Public, Creator, Modal และ Admin ที่ 360×800, 390×844, 430×932, 768×1024, 1366×768, 1920×1080 | PASS |
| เปิดใช้กฎใหม่บน HTTPS | service active, guest index พร้อม, /festival, /me/participation และ poll คืน 1+1 สำหรับ Guest ใหม่ หน้า Creator ทั้งสองเปิดได้ ไม่บังคับรหัส | PASS |
| Native Share, เสียงจริง, อุปกรณ์มือถือจริง | เกินขอบเขตการจำลอง ไม่มีไฟล์เสียงที่อนุญาตเพิ่มเติม | NOT TESTED |
| ส่งจริงและ Admin หลัง login บน HTTPS | ใช้ fixture แยกเพื่อรักษาข้อมูลจริง | NOT TESTED |

## เกณฑ์นับและขอบเขต
- Quota และ Ownership ใช้ Guest ID ที่ Server ตรวจลายเซ็น Cookie เท่านั้น ไม่ใช้ Employee ID, IP, fingerprint หรือ localStorage ระบุตัวผู้เข้าร่วม การล้างคุกกี้หรือเปลี่ยนเบราว์เซอร์อาจได้ Guest ใหม่และสูญเสียสิทธิ์จัดการข้อมูลจาก Cookie เดิม
- ตัวเลข Admin นับประวัติรวมรายการที่ลบตาม contract เดิม ใช้ Guest ไม่ซ้ำต่อกิจกรรม และนับทำครบเมื่อ Guest เดียวมีทั้งสอง type ภายในชุดข้อมูลที่กรอง จำนวนสาธารณะยังนับเฉพาะรายการเผยแพร่ได้
- Optional Employee ID แสดงใน Admin และ CSV เท่านั้น ไม่ตัดสิทธิ์หรือสุ่มรางวัล ผู้จัดตรวจรหัสซ้ำเอง

## หลักฐาน
[ชุดหลัก](evidence/regression.txt) · [Admin Chrome และ HTTP](evidence/guest-admin.txt) · [Public Chrome](evidence/guest-public.txt) · [หน้าจอ](evidence/guest-preview.jpg) · [Dashboard](evidence/guest-dashboard.png) · [Export](evidence/guest-export.png)
ชุด Admin และ HTTP มีบางกรณีซ้ำกับชุดหลัก จึงไม่บวกผลรวมข้ามไฟล์

[Runtime หลัง restart](evidence/guest-runtime.txt) · [Chrome HTTPS](evidence/guest-https.txt) · [หน้าจอ HTTPS](evidence/guest-live.png)
