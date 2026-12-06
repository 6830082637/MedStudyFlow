# MT StudyFlow — Personal Edition

ชื่อผลิตภัณฑ์ปัจจุบันคือ **MT StudyFlow** โดยคง internal identifiers ที่มีชื่อ `MedStudyFlow` ไว้เพื่อรองรับ compatibility ของระบบเดิมและไฟล์สำรอง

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
- StudyFlow: เพิ่ม แก้ไข และลบรายวิชา เพิ่มงาน/กำหนดส่ง ดูปฏิทินรายเดือน และรับการแจ้งเตือนงานที่ครบกำหนดหรือเลยกำหนดเมื่อเปิดใช้งาน Notifications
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
- ร่างข้อสอบที่ยังทำไม่เสร็จบันทึก Local Storage เป็น working copy และซิงก์สำเนาผ่านตาราง `exam_drafts` แยกจาก `attempts` เมื่อเปิด Cloud Sync; รองรับการ Resume/Conflict resolution ข้ามอุปกรณ์ และ Draft ที่ยังไม่ส่งจะไม่สร้างประวัติสอบ
- ผลสอบเก่าก่อนเพิ่มระบบนี้ยังดูคะแนนย้อนหลังได้ แต่ไม่มีสำเนาโจทย์และคำตอบที่เลือกสำหรับเปิดดูเฉลยย้อนหลัง

## Unicode, scientific symbols & LaTeX in QuizGen

- Flashcards and typed exams preserve Greek letters (for example α/β/μ), superscripts/subscripts, mathematical operators and scientific symbols such as ≤, ≥, ≠, ×, ÷, → and ±.
- The import parser protects commas, pipes and delimiters inside quoted text, bracketed expressions and LaTeX math blocks; multiline questions, options, answers and explanations are supported.
- MathJax 3 renders inline math with `$...$` or `\\(...\\)`, and display math with `$$...$$` or `\\[...\\]`. AMS and mhchem extensions are enabled.
- The original notation is preserved in saved study content; mathematical rendering requires the MathJax script to load in the browser.

## Study Calendar & Reminders

- เปิด Study Planner แล้วสลับระหว่างมุมมอง **รายการ** และ **ปฏิทิน**
- ปฏิทินแสดงวันครบกำหนดของงานและวันสอบ กดวันที่เพื่อดูรายการของวันนั้น และกดทำเครื่องหมายเสร็จ/ลบรายการได้
- กด **เปิดแจ้งเตือน** เพื่ออนุญาต Browser Notifications ระบบจะเตือนงานที่ครบกำหนดวันนี้หรือเลยกำหนดหนึ่งครั้งต่อวันหลังเวลา 08:00 น. เมื่อเปิดแอปอยู่หรือเปิดกลับเข้ามา
- การแจ้งเตือนในรุ่นนี้ทำงานในเบราว์เซอร์/แอปที่เปิดอยู่เท่านั้น ยังไม่ใช่ Push Notification ที่ส่งได้ขณะปิดแอป

## PDF-to-Quiz: ขั้นตอนใช้งาน

1. ไปที่ QuizGen เลือกไฟล์ PDF (ไม่เกิน 25 MB และอ่านได้สูงสุด 60 หน้า)
2. เลือกรายวิชา บท/หัวข้อ และจำนวนข้อ จากนั้นกดอ่านข้อความ
3. กดคัดลอก Prompt แล้วนำไปวางใน ChatGPT หรือ AI ที่เลือกใช้เอง
4. คัดลอกผลลัพธ์ JSON จาก AI กลับมาวางใน MedStudyFlow แล้วตรวจสอบรูปแบบ
5. ตรวจและแก้โจทย์ ตัวเลือก เฉลย และยกเลิกข้อที่ไม่ต้องการ ก่อนบันทึกเข้าคลัง

ไฟล์ PDF ถูกอ่านในเบราว์เซอร์และไม่ถูกอัปโหลดไป Supabase โดยอัตโนมัติ การคัดลอก Prompt ออกไปยังบริการ AI เป็นการกระทำที่ผู้ใช้เลือกเอง ฟังก์ชันนี้รองรับ PDF ที่มี text layer เท่านั้น ยังไม่รองรับ OCR สำหรับ PDF สแกนภาพ

## Cloud Sync behavior

Cloud Sync keeps the app local-first and reconciles changes through the account's owner-scoped rows. The sync-hardening work adds owner-filtered Realtime notifications for inserts and updates; each notification triggers a fresh Cloud read and the existing three-way merge/conflict safeguards rather than applying event payloads directly to local data. Deletes are detected through a safe 30-second refresh while the app is visible and when the app regains focus, because Supabase does not apply RLS to Realtime DELETE events.

Local edits made while offline are marked in an account-specific pending queue and retained on the device with a local backup. Transient network failures retry with backoff after connectivity returns; non-network errors pause automatic retries for review. Unfinished Practice Exam drafts are stored separately from submitted attempts in the owner-only `exam_drafts` table, with one active draft per account and three-way conflict detection when the same draft is edited on multiple devices. A draft is never counted as a score or attempt.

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
- The app syncs subjects, tasks, questions (including Flashcards and typed exam sets), quiz attempts (including review details), bookmarks, and one unfinished Practice Exam draft per account. Drafts are stored in `exam_drafts`, not `attempts`.
- Cloud reads are paginated in stable order so large libraries and long attempt histories are not limited to one response page.
- On each device, opening a signed-in account loads all Cloud pages. If the device has local records that differ from Cloud and were changed since the last successful sync, the app asks whether to merge the local records instead of silently replacing them.
- During merge, new local Flashcards, exam questions, and attempts are uploaded to the existing `questions` and `attempts` tables. Same-ID local records are selected by the user's explicit merge choice; separate records from both sources are retained.
- The Cloud dialog shows record counts and verifies that submitted data can be read back. A missing row or incomplete paginated response stops sync and keeps local data intact.
- A local safety backup is stored per account in this browser. Use **กู้คืนข้อมูลสำรอง** in the Cloud dialog if you need to restore it.
- The Supabase project must have owner-only SELECT/INSERT/UPDATE/DELETE RLS policies for the signed-in user on `subjects`, `tasks`, `questions`, `attempts`, `bookmarks`, and `exam_drafts`. If a policy or column is missing, sync will show an error instead of silently claiming success.
- Conflict detection is an optimistic pre-write check, not a database transaction lock. Avoid editing the exact same record on two devices at precisely the same moment while a sync request is in flight.
- Never put a Supabase secret key, service-role key, or database password in frontend files or GitHub.
- Before testing sign-up, set Supabase Authentication > URL Configuration: Site URL to `https://medstudyflow.vercel.app` and add Redirect URLs `https://medstudyflow.vercel.app/**` and `http://localhost:8080/**`. Email confirmation may be required after account creation.
- Before testing sign-up, set Supabase Authentication > URL Configuration: Site URL to `https://medstudyflow.vercel.app` and add Redirect URLs `https://medstudyflow.vercel.app/**` and `http://localhost:8080/**`. Email confirmation may be required after account creation.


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


### Cloud Sync: ตรวจสอบและกู้คืนข้อมูลข้ามอุปกรณ์ (v16)

1. บนอุปกรณ์เดิมที่ยังเห็น Flashcards/ข้อสอบ/ประวัติสอบ ให้เข้าสู่ระบบด้วยบัญชีเดียวกับอุปกรณ์ใหม่ เปิด Cloud Sync แล้วกด **ตรวจสอบข้อมูล** เพื่อดูจำนวนในเครื่องเทียบกับบน Cloud
2. หากจำนวนในเครื่องเดิมมากกว่า Cloud ให้กด **รวมข้อมูลเครื่องนี้ขึ้น Cloud** และยืนยัน ระบบจะสำรองข้อมูลในเครื่องก่อน จากนั้นรวมรายการเข้ากับ Cloud และตรวจอ่านข้อมูลกลับ
3. บนอุปกรณ์ใหม่ ให้เข้าสู่ระบบบัญชีเดียวกัน กด **ตรวจสอบข้อมูล** หาก Cloud มีจำนวนมากกว่า 0 ให้กด **โหลดข้อมูลจาก Cloud** เพื่อดึงข้อมูลเข้ามาแสดงในเครื่อง
4. อย่ากดดาวน์โหลดจาก Cloud หาก Cloud แสดง 0 รายการทั้งที่อุปกรณ์เดิมยังมีข้อมูล ให้กลับไปอุปกรณ์เดิมและอัปโหลดก่อน

ตารางตรวจสอบ: **บัตร/ข้อสอบ** คือ Flashcards และชุดข้อสอบใน questions; **ผลสอบ** คือประวัติการสอบใน attempts. หน้าต่างตรวจสอบจะแสดงจำนวนที่บัญชีปัจจุบันอ่านได้ภายใต้ RLS พร้อม User ID 8 ตัวท้าย เพื่อช่วยยืนยันว่าอุปกรณ์ทั้งสองใช้งานบัญชีเดียวกัน

หากแสดง error ให้ตรวจสอบชื่อตารางและคอลัมน์ รวมถึง SELECT/INSERT/UPDATE/DELETE RLS policies. มีตัวอย่าง schema สำหรับโปรเจกต์ Supabase ใหม่ที่ supabase/schema.sql; รันไฟล์นี้เฉพาะกรณีที่ยังไม่ได้สร้างตาราง และอย่ารันแทน schema เดิมโดยไม่ตรวจสอบก่อน เพราะไฟล์ไม่ได้ย้าย ownership ของข้อมูลเก่าที่มีอยู่แล้ว

### Cloud Sync regression tests

รันชุดทดสอบ pure data mapping / reconciliation ด้วย Node.js โดยใช้คำสั่ง `node --test tests/sync-core.test.js` จากโฟลเดอร์ MedStudyFlow. ชุดทดสอบตรวจ marker ของ Flashcards/ข้อสอบ, JSON details ของประวัติสอบ, fingerprint, การรวมข้อมูลอิสระ และ conflict แบบแก้ไขชนกัน/ลบกับแก้ไข. การทดสอบนี้ไม่แทนการทดสอบ Supabase จริงด้วยบัญชีของผู้ใช้สองอุปกรณ์


## End-to-End Testing

รันทดสอบจากโฟลเดอร์ `MedStudyFlow`:

```bash
npm install
npx playwright install chromium
npm test
```

ชุดทดสอบประกอบด้วย Node regression tests และ Playwright browser E2E สำหรับ Study Calendar, การสร้าง/ทบทวน Flashcards, การสร้างข้อสอบและเปิดประวัติพร้อมเฉลยย้อนหลัง, การอัปโหลดข้อมูลจากเครื่องเดิม และการโหลดข้อมูลบนอุปกรณ์ใหม่ด้วย Supabase mock. E2E database mock ช่วยทดสอบเส้นทางของแอปโดยไม่แตะข้อมูลจริงของ Supabase; ต้องทดสอบบัญชีจริงสองอุปกรณ์แยกต่างหากหลังเชื่อม Supabase.


## Spaced Repetition for Flashcards

- QuizGen now includes a **ระบบทบทวน** tab that counts new cards, cards due for review, future scheduled cards, and mature cards.
- The Flashcards Continue action starts with new/due cards only. If no card is due, the learner can choose to study the full set early.
- After flipping a card, choose **Again, Hard, Good, or Easy**. The scheduler assigns the next due time per card: Again = 10 minutes; Hard starts at 1 day and grows slowly; Good starts at 1 day, then 3 days and multiplies by the ease factor; Easy starts at 4 days, then 6 days and uses a longer ease-adjusted interval.
- Review state includes repetition count, interval, ease factor, next due timestamp, review count and lapses. It is stored in a reserved metadata object inside the Flashcard `questions.options` JSONB field, so it follows the existing Cloud Sync path and does not require a new Supabase table or schema migration.
- Editing a Flashcards set preserves the review metadata for existing card IDs. Creating a new card starts it as new and due immediately.
- The schedule is an adaptive study aid; the intervals are an SM-2-inspired rule set tuned for a simple personal workflow, not a claim that the exact SM-2 standard is implemented.
- Regression coverage: new-card due state, Again, Hard, Good, Easy progression, due ordering, and JSON metadata round-trip.


## Advanced Learning Analytics

The Learning Analytics page now supports 30-day, 90-day, 1-year, and all-time views. It compares the selected period with the immediately preceding period, and also compares the latest five attempts with the five before them when viewing all time.

The dashboard includes:
- Score trend, average, best score, answered-question accuracy, and active study days for the selected period.
- Eight-week activity chart and average score grouped by exam/practice format where metadata is available.
- Topic mastery labels with evidence thresholds: Mastered requires at least 5 answered questions and accuracy of at least 85%; Review recommended requires at least 3 answered questions and accuracy below 70%; other topics remain Developing.
- Spaced Repetition summary from the existing Flashcards schedule metadata: new/due cards, cards due within 7 days, mature cards, saved review count, and Again/lapse count.
- Recent results in the selected period.

Accuracy excludes unanswered questions. Older attempts without per-question detail still contribute to score averages and subject totals where available, but cannot be assigned a reliable topic mastery level. Activity charts only include question-level outcomes where recorded. These distinctions avoid inventing missing history.


## Advanced Exam Analytics

The Learning Analytics page includes an exam-focused breakdown for the selected date range:
- Results grouped by subject, topic, question type (MCQ, True/False, Matching, Short Answer), and exam mode.
- The same 30-day, 90-day, 1-year, and all-time filter is applied consistently to the general and exam-focused analytics.
- Overall and grouped accuracy are computed from answered questions only; incorrect and unanswered counts are displayed separately.
- Average session time is calculated only from submitted attempts with saved elapsed-time metadata.
- Frequently missed questions appear only after the same question has at least two answered observations and at least two incorrect answers; each row shows its sample count.
- Older attempts without per-question details remain in overall score history but are excluded from question-level breakdowns and counted as summary-only records.
- Unfinished Practice Exam drafts are stored separately and are never included as submitted exam results.

This feature analyzes existing attempts and attempts.details records in the browser. It does not require a new Supabase table or schema migration.


## Smart Flashcard Recommendations

The QuizGen **ระบบทบทวน** page now ranks individual Flashcards using existing study data:
- Spaced Repetition due dates: new cards and cards due now rank ahead of cards due later; cards due within 7 days are also surfaced.
- Flashcards with prior **Again** ratings receive additional priority based on their saved lapse count.
- Exam-topic weakness is linked to a Flashcard set only when its decoded set title exactly matches an exam topic with at least 3 answered observations and accuracy below 70%.
- A recurring missed exam question is linked to a Flashcard only when the normalized question text exactly matches the card prompt; at least two incorrect observations are required.
- Each recommendation shows its reasons and sample counts, is deduplicated by Flashcard ID, and can be filtered by due date, exam evidence, or Again history. The panel displays up to 12 highest-ranked items at a time.
- **ทบทวนบัตรนี้** starts a one-card session for the selected recommendation. The normal Again / Hard / Good / Easy scheduler updates that card's existing Spaced Repetition metadata.

Recommendations use submitted attempts only. Unfinished exam drafts are excluded, and no Supabase schema or migration is required. The engine does not generate or rewrite study content.


## Intelligent Study Planner (Level D)

The Study Planner can generate a seven-day schedule from unfinished tasks, exam performance, and Flashcards that are new or due within the next seven days.

- Choose the days you are available and set a daily study-time budget (15-minute increments, 15–360 minutes). The scheduler does not place sessions on unselected days or exceed the selected daily budget.
- Unfinished tasks with the closest deadlines are prioritized. Tasks without a deadline are lower priority; tasks beyond the seven-day horizon are left for a later plan.
- Weak topics are included only when there are at least three answered observations and accuracy is below 70%. Unanswered questions are not counted as incorrect evidence.
- New/due Flashcards are grouped by set. Longer activities can be split into sessions across available days; anything that does not fit is reported as unscheduled.
- Generated sessions are saved as ordinary Tasks with the dedicated kind `แผนอ่านหนังสือ`, so the existing Cloud Sync can transfer them without a new Supabase table or migration. Availability preferences remain device-local and are included in JSON backup.
- You can move a generated session, mark it complete, or delete it. Regenerating a plan replaces only unfinished generated sessions; completed sessions and original task due dates remain unchanged.

The planner is deterministic and uses saved data only. It does not invent study content or modify original assignment/exam deadlines. Generated plan tasks use the existing Cloud Sync and Realtime refresh path; the planner does not introduce a separate synchronization channel.

## Level D — Completed (2 December 2026)

**Level D Final Verification is closed.** The user confirmed that all final verification criteria passed, including real cross-device Cloud Sync and recovery, Realtime updates, Offline/Online retry, conflict handling, unfinished exam draft restoration, Bookmark/Annotation persistence and backup recovery.

Completed Level D capabilities include:
- Exam Draft Center with Cloud-synced drafts stored separately from submitted attempts.
- Exam Bookmark and Mark for Review, with annotation tools and a resumable scratchpad.
- Advanced Exam Analytics and Smart Flashcard Recommendations.
- Intelligent Study Planner with seven-day planning.
- Cloud Sync hardening, owner-scoped Realtime refresh, pending-sync recovery and conflict safeguards.

The Unicode/LaTeX import and rendering improvements are included as a QuizGen quality improvement. Level E (MyCourseVille Personal Course Sync) is now implemented on the feature branch and is undergoing final cross-device acceptance testing.

## Level E — MyCourseVille Personal Course Sync

Level E is implemented on the feat/level-e-icalendar-import branch. Final acceptance testing for source-event changes and a second physical device is temporarily paused during the academic break; the connected Auto Sync and five-minute Cron continue running. The local .ics flow supports raw-byte charset detection, preview, event filters, explicit selection, subject mapping, UID-based duplicate protection and non-destructive re-import. Browser E2E covers selected import, cancelled-event selection guard, duplicate update, preserving learner edits and retaining an existing task when a later feed snapshot omits its UID.

OAuth2 is not approved by the MyCourseVille administrator. The automatic path uses the user's private Calendar URL, stored in Supabase Vault and fetched only by the Supabase Edge Function mycourseville-calendar-sync. The required Supabase migrations and service_role task grants are installed; anon receives no new task access and RLS remains enabled. The Edge Function is ACTIVE (version 7), and the mcv-calendar-poll pg_cron job is active on a five-minute schedule. This is periodic polling, not instant push; actual freshness also depends on MyCourseVille's feed refresh schedule.

A real Calendar Feed is connected and has been fetched successfully. The latest verification poll checked one connection and succeeded; two selected events were processed and no sync error was recorded. The imported Thai assignment title was verified in Cloud with the Thai characters intact. The current live feed sends Last-Modified but not ETag; conditional ETag/HTTP 304 behavior is covered by isolated regression tests. The Calendar URL is stored only in Vault, not browser storage, task metadata, logs or API responses. The function restricts URLs to HTTPS on MyCourseVille domains and rejects redirects outside that domain.

Latest CI run #133 passed 77 unit tests and 32 browser E2E tests. The scheduled Cron invocation after Edge Function v7 deployment also succeeded (checked 1 connection, succeeded 1) on its five-minute schedule, with two selected events recorded and no sync error. The Vercel Preview contains the current UI. PR #52 has not been merged to develop, and the Production frontend has not been deployed. The remaining acceptance tests are a real source-event update/cancellation and a refresh check on a second physical device. Do not send a private Calendar URL in chat or commit it to the repository. See PRODUCT_PLAN.md for the current status and acceptance criteria.

## Level F — UI/UX Redesign Across the Entire App (In Progress)

Level F implementation is underway on the feature branch feat/level-f-ui-foundation, stacked on the Level E branch. The branch contains first implementation passes for F0–F4: Lavender Twilight Light/Dark tokens, IBM Plex Sans Thai / Inter typography, the approved logo, Settings theme preference, shared app-shell styling, core workspace pages, LabMate, major QuizGen states, the exam dropdown appearance switch, responsive layouts and accessible mobile navigation. The unused FC Vision Rounded font was removed; MathJax retains its specialist fonts. A Settings / Backup startup freeze was traced to an undeclared reminder timer identifier and fixed. E2E coverage includes Settings open/export/import, theme switching and 360px layout/navigation checks. Rendered visual review and the latest CI run still need to pass before Level F can be accepted as complete.
Level F will redesign every MT StudyFlow screen so the app feels modern, layered, calm and easier to scan, with less visual clutter while retaining all existing functions and data.

### Coverage
- App Shell: sidebar, mobile navigation, topbar, footer, page headings, global dialogs, toasts, menus and Cloud/account dialogs.
- Dashboard, Learning Analytics, Study Recommendations and Subjects.
- Study Planner list/calendar, task forms/cards, reminders, Intelligent Study Planner and MyCourseVille connection/import/preview panels.
- LabMate calculators, input/result panels, equations, units and validation states.
- All QuizGen flows: Library, Flashcards, spaced review, exam builder, exam session, question navigator, bookmarks, annotations, scratchpad, results, answer review, history, draft center and required legacy views.
- Settings, account, sync status, backup/export/import, confirmations and all loading/error/empty/disabled states.
- Desktop, tablet and mobile layouts, including dialogs, dropdowns and secondary screens.

### Design principles
- Clear hierarchy: page purpose and primary action first; secondary metadata is quieter and repeated information is removed.
- Calm depth: layered surfaces, restrained shadows, borders, radii and limited gradients; avoid heavy shadows and excessive bright colors.
- Consistent, comfortable Thai typography, spacing, buttons, forms, tabs, cards, charts, status indicators and dialogs.
- Progressive disclosure for dense or advanced details without deleting important information or hiding frequently used actions.
- Responsive layouts designed for each device size, not simply scaled-down desktop pages.
- Visible focus states, keyboard access, readable contrast, comfortable touch targets and reduced-motion support.
- Visual changes must not alter auth, database schema/RLS, Cloud Sync, task/calendar logic, QuizGen scoring or existing user data.

### Delivery phases
- F0 — Source audit and Lavender Twilight design direction implemented; rendered baseline screenshots pending.
- F1 — Shared Light/Dark tokens, app-shell foundation, typography and Appearance preference implemented; visual acceptance pending.
- F2 — First visual implementation pass complete for Dashboard, Analytics, Recommendations, Subjects, Study Planner and LabMate; rendered QA pending.
- F3 — First visual implementation pass complete for QuizGen Library, Flashcards, builders, exam workflow, review/history and Draft Center; workflow review pending.
- F4 — First responsive/accessibility interaction pass implemented, including mobile drawer behavior and 360px regression checks; acceptance pending.
- F5 — Still to complete: rendered screenshot review, accessibility audit and fully passing Unit/Browser E2E regression.

### Acceptance criteria
- All eight main navigation sections and their related secondary workflows share one design system.
- Important content and capabilities remain available; secondary information is organized or collapsed instead of indiscriminately removed.
- Layouts work from 360 px mobile widths through tablet and desktop with no horizontal overflow, clipping or overlapping controls.
- Thai text, symbols and equations remain readable; controls have clear focus/active/disabled states and can be keyboard-operated.
- Reduced-motion preferences are respected and visual changes do not regress Login, Cloud Sync, Calendar import, QuizGen, exam results/history or backup.
- Work proceeds in feature branches and Preview batches, beginning with F0/F1; no direct Production changes.

Level F runs in parallel while Level E's real-source-change and second-device acceptance checks are paused. The pause does not stop the existing MyCourseVille polling service. See PRODUCT_PLAN.md for the detailed roadmap.


## MT StudyFlow visual identity update

The application uses the Lavender Twilight — Modern Minimal Blue Gray tokens from the approved Master Prompt: neutral Blue Gray surfaces, Lavender Purple primary (#8E44AD), Steel Blue secondary (#6483C8), Teal success accent (#42A99B), and the prescribed dark palette. A persistent Light/Dark topbar toggle and Light/Dark/System preference in Settings are supported. The supplied MT logo appears in the sidebar/PWA icon. Standard UI typography uses IBM Plex Sans Thai and Inter. Existing page logic, IDs, Cloud Sync, calendar import, LabMate calculations, QuizGen and exam flows are retained. MathJax continues to use its specialist math fonts.
