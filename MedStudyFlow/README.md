# MedStudyFlow — Personal Edition

ชื่อผลิตภัณฑ์นี้เป็นชื่อชั่วคราวของต้นแบบ สามารถปรับเปลี่ยนได้

เว็บแอปจัดการการเรียนสำหรับนักศึกษาเทคนิคการแพทย์ รวม StudyFlow, LabMate และ QuizGen ไว้ในที่เดียว

## วิธีเปิดใช้งานบน Windows

1. แตกไฟล์ ZIP ไปยังโฟลเดอร์ที่ต้องการ
2. ดับเบิลคลิก `start.bat`
3. เบราว์เซอร์จะเปิด `http://localhost:8080`
4. เปิดใช้งานครั้งแรกขณะออนไลน์หรือ localhost จากนั้นสามารถติดตั้งเป็นแอปผ่านเมนู Install ในเบราว์เซอร์ที่รองรับได้

หากเครื่องไม่มีคำสั่ง `py` หรือ `python` ให้เปิด Terminal ในโฟลเดอร์นี้แล้วใช้ `npx serve .` (ต้องมี Node.js)

เมื่อเปิดด้วย `start.bat` จะมีหน้าต่างเซิร์ฟเวอร์เปิดค้างไว้ขณะใช้งาน หากต้องการปิดแอปให้ปิดหน้าต่างเซิร์ฟเวอร์นั้น

## ฟังก์ชันในเวอร์ชันนี้

- Dashboard: ภาพรวมรายวิชา งานที่ยังไม่เสร็จ และผลการทำ Quiz
- Learning Analytics: ดูแนวโน้มคะแนน คะแนนเฉลี่ย/สูงสุด ความแม่นยำรายวิชา และหัวข้อที่ควรทบทวนจากประวัติการทำ Quiz
- คำแนะนำการเรียน: จัดลำดับงานตามกำหนดส่ง พร้อมแนะนำหัวข้อที่ควรทบทวนและข้อสอบที่ยังไม่เคยฝึกจากข้อมูล Quiz
- StudyFlow: เพิ่ม แก้ไข และลบรายวิชา เพิ่มงาน/กำหนดส่ง และติดตามสถานะงาน
- LabMate: คำนวณ C1V1=C2V2, Molarity, CFU/mL, Serial dilution, Hemoglobin, Absolute WBC Differential และ Phagocytic Activity พร้อมแสดงวิธีคำนวณ
- QuizGen: สร้าง Study Set จากคู่คำถาม–คำตอบด้วยการวางข้อมูลจาก Word/Excel/Google Docs หรือเพิ่ม/แก้ไขบัตรด้วยตนเอง จากนั้นเลือกฝึกแบบ Flashcards, Multiple Choice, ถูก–ผิด, จับคู่ หรือเติมคำสั้น ๆ พร้อมบันทึกคะแนนแบบทดสอบ
- คลังข้อสอบแบบเดิมและ PDF-to-Quiz ยังคงอยู่ในส่วนพับเก็บ เพื่อให้ข้อมูลและแบบทดสอบเดิมใช้งานต่อได้
- PDF-to-Quiz: อ่านข้อความจาก PDF ในเบราว์เซอร์ คัดลอก Prompt ไปยัง AI แล้วตรวจแก้ข้อสอบก่อนบันทึก
- Settings: Export/Import ข้อมูลเป็นไฟล์ JSON และล้างข้อมูลในอุปกรณ์
- Responsive layout สำหรับมือถือและคอมพิวเตอร์

## วิธีสร้างและใช้ QuizGen Study Set

1. เปิดเมนู QuizGen แล้วตั้งชื่อชุดการเรียน เลือกรายวิชาได้ตามต้องการ
2. วางข้อมูลทีละบรรทัด โดยคั่นคำถาม/คำศัพท์กับคำตอบ/คำอธิบายด้วย Tab (แนะนำเมื่อคัดลอกจาก Excel), จุลภาค, `|` หรือขีดกลาง หรือกด **กรอกเอง** เพื่อเพิ่มบัตรเปล่า
3. กดแปลงข้อมูลเป็นบัตร แล้วตรวจแก้ เพิ่ม หรือลบบัตรในตัวอย่างก่อนกดบันทึก
4. ในชุดการเรียนที่บันทึกแล้ว เลือก **เปิด Flashcards** หรือเลือกรูปแบบแบบฝึก ได้แก่ Multiple Choice, ถูก–ผิด, จับคู่ และเติมคำสั้น ๆ
5. คะแนนจากโหมดแบบทดสอบจะบันทึกลงประวัติ Quiz และนำไปใช้กับ Learning Analytics และคำแนะนำการเรียน

ข้อจำกัดของโหมดฝึก: Multiple Choice และถูก–ผิดต้องมีคำตอบที่แตกต่างกันอย่างน้อย 2 แบบ ส่วนการจับคู่ต้องมีอย่างน้อย 2 บัตรและคำตอบไม่ซ้ำกัน การเติมคำสั้น ๆ ตรวจข้อความหลังปรับตัวพิมพ์และช่องว่างแล้ว แต่ยังไม่ตีความคำพ้องหรือคำตอบที่มีความหมายใกล้เคียง

## PDF-to-Quiz: ขั้นตอนใช้งาน

1. ไปที่ QuizGen เลือกไฟล์ PDF (ไม่เกิน 25 MB และอ่านได้สูงสุด 60 หน้า)
2. เลือกรายวิชา บท/หัวข้อ และจำนวนข้อ จากนั้นกดอ่านข้อความ
3. กดคัดลอก Prompt แล้วนำไปวางใน ChatGPT หรือ AI ที่เลือกใช้เอง
4. คัดลอกผลลัพธ์ JSON จาก AI กลับมาวางใน MedStudyFlow แล้วตรวจสอบรูปแบบ
5. ตรวจและแก้โจทย์ ตัวเลือก เฉลย และยกเลิกข้อที่ไม่ต้องการ ก่อนบันทึกเข้าคลัง

ไฟล์ PDF ถูกอ่านในเบราว์เซอร์และไม่ถูกอัปโหลดไป Supabase โดยอัตโนมัติ การคัดลอก Prompt ออกไปยังบริการ AI เป็นการกระทำที่ผู้ใช้เลือกเอง ฟังก์ชันนี้รองรับ PDF ที่มี text layer เท่านั้น ยังไม่รองรับ OCR สำหรับ PDF สแกนภาพ

## ขอบเขตและข้อจำกัดที่ตั้งใจไว้

- ข้อมูลบันทึกใน Local Storage ของเบราว์เซอร์ และซิงก์กับ Supabase Cloud เมื่อเข้าสู่ระบบ
- Study Set ใหม่สร้างจากคู่คำถาม–คำตอบที่ผู้ใช้ใส่เอง ส่วนคลังข้อสอบแบบเดิมและ PDF-to-Quiz ยังคงใช้งานได้ในส่วนพับเก็บ
- ตัวคำนวณเป็นเครื่องมือเพื่อการศึกษา ต้องตรวจสอบสูตร หน่วย และเงื่อนไขของโจทย์ทุกครั้ง ไม่ใช้คำนวณเพื่อรายงานผลผู้ป่วยจริง
- ควร Export สำรองข้อมูลเป็นระยะ โดยเฉพาะก่อนล้างข้อมูลเบราว์เซอร์

## เอกสารประกอบ

ดู `PRODUCT_PLAN.md` สำหรับขอบเขตผลิตภัณฑ์ ข้อมูลที่จัดเก็บ และแผนพัฒนารุ่นถัดไป

## ไฟล์หลัก

- `index.html` — โครงหน้าเว็บ
- `styles.css` — รูปแบบหน้าจอและ responsive design
- `app.js` — ฟังก์ชันและการจัดเก็บข้อมูล
- `manifest.json`, `sw.js` — ข้อมูล PWA และ offline cache


## Cloud Sync (Supabase)

- `supabase-config.js` contains the Supabase Project URL and a publishable browser key. Publishable keys are intended for frontend use and must be protected by the configured Row Level Security (RLS) policies.
- Never put a Supabase secret key, service-role key, or database password in frontend files or GitHub.
- Use the Cloud button to create an account or sign in. The signed-in user can sync subjects, tasks, questions, and quiz attempts.
- Before first cloud loading, the app saves a copy of local data in browser storage. The first sign-in asks whether to merge local records into the cloud.
- Local edits are synced automatically after a short delay. Open the Cloud dialog and press Sync to fetch the latest data from another device.
- This initial version uses last-write-wins if the same record is edited on two devices at almost the same time. Avoid editing the same item simultaneously on multiple devices.
- Before testing sign-up, set Supabase Authentication > URL Configuration: Site URL to `https://medstudyflow.vercel.app` and add Redirect URLs `https://medstudyflow.vercel.app/**` and `http://localhost:8080/**`. The sign-up flow redirects back to the current site origin.
- Email confirmation may be required after account creation, depending on Supabase Auth settings.
