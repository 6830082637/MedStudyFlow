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
- QuizGen: รวมคลัง Flashcards, ชุดข้อสอบ และแท็บประวัติการสอบไว้ในหน้าเดียว สามารถดูคะแนนย้อนหลัง เวลา โหมดสอบ จำนวนข้อถูก/ผิด/ไม่ตอบ และเปิดตรวจโจทย์ คำตอบที่เลือก เฉลย และคำอธิบายของผลสอบที่บันทึกแบบละเอียด
- คำแนะนำการเรียน: จัดลำดับงานตามกำหนดส่ง พร้อมแนะนำหัวข้อที่ควรทบทวนและข้อสอบที่ยังไม่เคยฝึกจากข้อมูล Quiz
- StudyFlow: เพิ่ม แก้ไข และลบรายวิชา เพิ่มงาน/กำหนดส่ง และติดตามสถานะงาน
- LabMate: คำนวณ C1V1=C2V2, Molarity, CFU/mL, Serial dilution, Hemoglobin, Absolute WBC Differential และ Phagocytic Activity พร้อมแสดงวิธีคำนวณ
- QuizGen: แยก Flashcards ออกจากชุดข้อสอบโดยเด็ดขาด Flashcards ใช้คู่คำถาม–คำตอบสำหรับพลิกบัตร ส่วนข้อสอบสร้างจากรูปแบบโจทย์ที่ผู้ใช้ระบุเอง (MCQ, True/False, Matching, Short Answer) พร้อมตัวเลือก เฉลย และคำตอบที่ยอมรับได้เฉพาะข้อนั้น
- คลังข้อสอบแบบเดิมและ PDF-to-Quiz ยังคงอยู่ในส่วนพับเก็บ เพื่อให้ข้อมูลและแบบทดสอบเดิมใช้งานต่อได้
- PDF-to-Quiz: อ่านข้อความจาก PDF ในเบราว์เซอร์ คัดลอก Prompt ไปยัง AI แล้วตรวจแก้ข้อสอบก่อนบันทึก
- Settings: Export/Import ข้อมูลเป็นไฟล์ JSON และล้างข้อมูลในอุปกรณ์
- Responsive layout สำหรับมือถือและคอมพิวเตอร์

## วิธีสร้างและใช้ QuizGen

### 1. สร้าง Flashcards
1. เปิดเมนู QuizGen ในส่วน **สร้าง Flashcards**
2. ตั้งชื่อชุดและเลือกรายวิชา (ไม่บังคับ)
3. วางข้อมูลคำถาม/คำศัพท์และคำตอบ/คำอธิบาย โดยคั่นด้วย Tab, จุลภาค, `|` หรือขีดกลาง หรือกด **กรอกเอง**
4. ตรวจตัวอย่าง แล้วกดบันทึก
5. เปิดชุด Flashcards เพื่อพลิกบัตรและทบทวน

Flashcards จะไม่ถูกนำไปสร้างตัวเลือกข้อสอบอัตโนมัติอีกต่อไป

### 2. สร้างข้อสอบแบบกำหนดชนิดโจทย์เอง
1. ไปที่ส่วน **สร้างชุดข้อสอบแยกต่างหาก** ตั้งชื่อชุดและเลือกรายวิชา
2. วางโจทย์ในรูปแบบข้อความที่มีแท็กประเภทข้อสอบ โดยหนึ่งบล็อกต่อหนึ่งข้อ
3. กดตรวจรูปแบบ ระบบจะแจ้งข้อผิดพลาดหากข้อมูลไม่ครบ และแสดงตัวอย่างประเภทโจทย์ ตัวเลือก และเฉลย
4. ตรวจสอบ แล้วกด **บันทึกชุดข้อสอบ**
5. กดเริ่มทำข้อสอบ ระบบจะแสดงโจทย์ตามชนิดที่ระบุในแต่ละบล็อก

รูปแบบที่รองรับ:
- `[MCQ]`: ต้องมี `QUESTION`, ตัวเลือก `A:` ถึง `D:` และ `ANSWER: A/B/C/D`
- `[TRUE_FALSE]`: ต้องมี `QUESTION` และ `ANSWER: TRUE/FALSE`
- `[MATCHING]`: ต้องมี `QUESTION`, รายการ `LEFT`, `RIGHT` และเฉลยคู่ เช่น `L1 = R2`
- `[SHORT_ANSWER]`: ต้องมี `QUESTION` และ `ANSWER`; เพิ่ม `ACCEPTED_ANSWERS` ได้โดยคั่นคำตอบด้วย `;` หรือ `|`

ตัวอย่าง MCQ:
```text
[MCQ]
QUESTION: เซลล์ใดผลิต Antibody?
A: Neutrophil
B: Plasma cell
C: Basophil
D: Eosinophil
ANSWER: B
EXPLANATION: Plasma cell ทำหน้าที่ผลิต Antibody
```

ในชุดเดียวกันสามารถมีข้อสอบหลายประเภทได้ แต่ละข้อจะใช้ตัวเลือกและเฉลยที่ระบุไว้เอง ไม่มีการสุ่มคำตอบจาก Flashcards มาเป็นตัวลวง การตรวจ Short Answer จะเทียบกับคำตอบที่ยอมรับหลังปรับตัวพิมพ์และช่องว่าง ยังไม่ตีความคำพ้องหรือความหมายใกล้เคียง

### 3. เลือกโหมดทำข้อสอบ
- **โหมดฝึก · เฉลยทันที**: ทำทีละข้อ ย้อนกลับหรือข้ามข้อได้ และตรวจคำตอบพร้อมดูเฉลยหลังตอบแต่ละข้อ
- **โหมดสอบจับเวลา**: เลือกเวลาแบบสำเร็จรูปหรือกำหนดเอง 1–180 นาที ทำทีละข้อ ย้อนกลับไปแก้คำตอบได้ และระบบจะไม่เปิดเผยคะแนนหรือเฉลยระหว่างทำ
- แถบความคืบหน้าและปุ่มหมายเลขข้อช่วยให้เห็นว่าตอบข้อใดแล้ว และกระโดดไปยังข้อที่ต้องการได้
- เมื่อส่งข้อสอบหรือหมดเวลา ระบบสรุปเวลาที่ใช้ จำนวนข้อถูก/ผิด/ไม่ตอบ และคะแนน โดยซ่อนเฉลยไว้ก่อน ผู้ใช้กดเปิดหรือซ่อนเฉลยและคำตอบได้
- ผลสอบใหม่จะเก็บสำเนาโจทย์ คำตอบที่เลือก เฉลย คำอธิบาย และข้อมูลเวลา เพื่อเปิดตรวจสอบย้อนหลังได้จากแท็บ **ประวัติการสอบ** ภายใน QuizGen
- หากปิดหน้าเว็บหรือออกจากข้อสอบที่ยังไม่เสร็จ ระบบบันทึกความคืบหน้าอัตโนมัติใน Local Storage และสามารถกลับมาทำต่อบนเบราว์เซอร์/อุปกรณ์เดิมได้ สำหรับข้อสอบจับเวลา เวลายังคงเดินตามกำหนดเวลาจริง
- ร่างข้อสอบที่ยังทำไม่เสร็จเก็บอยู่ในอุปกรณ์นี้ ยังไม่ซิงก์ขึ้น Cloud; เมื่อส่งข้อสอบแล้ว ผลสอบและรายละเอียดจะซิงก์ผ่าน attempts ได้ตามการตั้งค่า Cloud Sync
- ผลสอบเก่าก่อนเพิ่มระบบนี้ยังดูคะแนนย้อนหลังได้ แต่ไม่มีสำเนาโจทย์และคำตอบที่เลือกสำหรับเปิดดูเฉลยย้อนหลัง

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
- Before writing, Cloud Sync compares the last common snapshot, this device, and Cloud. Changes to different records are merged automatically; when the same record was changed on both sides, the app pauses and asks which version to keep for each conflict. Deletion-versus-edit conflicts are also surfaced.
- A local safety backup is saved before sync when the local snapshot changes. Use **กู้คืนข้อมูลสำรอง** in the Cloud dialog to merge the latest backup back into the workspace; the conflict check still runs before data is uploaded.
- Conflict handling is best-effort optimistic detection; avoid editing the exact same record on both devices at precisely the same instant while a sync request is already in flight.
- Before testing sign-up, set Supabase Authentication > URL Configuration: Site URL to `https://medstudyflow.vercel.app` and add Redirect URLs `https://medstudyflow.vercel.app/**` and `http://localhost:8080/**`. The sign-up flow redirects back to the current site origin.
- Email confirmation may be required after account creation, depending on Supabase Auth settings.


## QuizGen: คลังการเรียนและประวัติการสอบ
- หน้า QuizGen มีแท็บ **คลังการเรียน** และ **ประวัติการสอบ**; ประวัติถูกย้ายเข้ามาอยู่ใน QuizGen ไม่ใช่เมนู Sidebar แยก
- หน้า Library แสดงชุด Flashcards และชุดข้อสอบที่สร้างไว้เป็นการ์ดแยกประเภท
- ใช้ช่องค้นหาเพื่อค้นหาชื่อชุด รายวิชา หรือข้อความในเนื้อหา และใช้ตัวกรองทั้งหมด / Flashcards / ข้อสอบ
- กดปุ่ม + สร้าง เพื่อเลือกสร้าง Flashcards หรือชุดข้อสอบ หน้าต่างสร้างจะเปิดเป็น popup โดยเก็บตัวนำเข้าและตัวตรวจสอบตัวอย่างเดิมไว้
- การ์ด Flashcards เปิดทบทวนหรือแก้ไขได้ ส่วนการ์ดข้อสอบเริ่มโหมดฝึกหรือเลือกเวลาสำหรับโหมดสอบจับเวลาได้
- ขณะทำข้อสอบ Sidebar, topbar และ footer จะถูกซ่อนเพื่อให้มีพื้นที่ทำข้อสอบมากขึ้น มีปุ่มเต็มหน้าจอในหน้าโจทย์และหน้าผลสอบ


## QuizGen: Card actions and exam launch
- หน้า Library แสดงเฉพาะ Flashcards และชุดข้อสอบที่สร้างไว้; ซ่อนส่วนคลังข้อสอบแบบเดิมและ PDF-to-Quiz จากหน้า QuizGen โดยไม่ลบข้อมูลเดิมที่จัดเก็บไว้
- แต่ละการ์ดมีปุ่ม Continue เพียงปุ่มเดียว และเมนูจุดสามจุดสำหรับแก้ไขหรือลบ
- Continue ของ Flashcards เริ่มทบทวนทันที
- Continue ของชุดข้อสอบเปิดหน้าต่างเลือกโหมดฝึก (ดูเฉลยทันที) หรือสอบจับเวลา โดยเลือกเวลาสอบได้ในหน้าต่างเดียวกัน
- การแก้ไขชุดข้อสอบจะนำข้อมูลชุดเดิมกลับมาแสดงในฟอร์ม เพื่อให้แก้ไขแล้วบันทึกทับชุดเดิม
