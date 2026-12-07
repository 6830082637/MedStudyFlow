# MT StudyFlow — Product Requirements (Initial)

> ชื่อผลิตภัณฑ์ปัจจุบันคือ **MT StudyFlow**; คง internal identifiers ที่ใช้ `MedStudyFlow` ไว้เพื่อรองรับ compatibility ของระบบเดิมและไฟล์สำรอง. Logo artwork and the PWA icon files will be replaced after the owner attaches the final logo image.

## 1. Product goal

สร้างพื้นที่ทำงานส่วนตัวสำหรับนักศึกษาเทคนิคการแพทย์ เพื่อเชื่อมการจัดการรายวิชาและงาน การคำนวณสำหรับการเรียนปฏิบัติการ และการทบทวนด้วยคลังข้อสอบเข้าด้วยกัน

## 2. Target user

- เวอร์ชันแรก: ผู้ใช้คนเดียว (เจ้าของโปรแกรม)
- อุปกรณ์: คอมพิวเตอร์และโทรศัพท์มือถือ
- ภาษาเริ่มต้น: ไทย โดยคงศัพท์เทคนิคภาษาอังกฤษที่ใช้ทั่วไป
- รูปแบบ: Responsive Web App / PWA

## 3. Functional scope — implemented in the current prototype

### Dashboard
- สรุปจำนวนรายวิชา งานคงค้าง งานที่เสร็จ และคะแนน Quiz เฉลี่ย
- แสดงรายการงานที่ใกล้ถึงกำหนด
- ทางลัดไปยังโมดูลหลัก

### Smart Study Recommendations
- จัดลำดับงานที่ยังไม่เสร็จตามวันครบกำหนด โดยให้งานเลยกำหนดและงานใกล้ครบกำหนดมีลำดับสูงกว่า
- วิเคราะห์ผลตอบถูก/ผิดรายข้อเพื่อแนะนำหัวข้อที่มีข้อมูลอย่างน้อย 3 ครั้งและความแม่นยำไม่เกิน 70%
- ชี้ข้อสอบที่ยังตอบผิดและข้อสอบในคลังที่ยังไม่เคยฝึก
- ใช้กฎที่ตรวจสอบได้จากข้อมูลในเครื่อง/บัญชี ไม่เรียก AI ภายนอก และไม่เพิ่มตาราง Supabase

### Learning Analytics
- แสดงคะแนนเฉลี่ย คะแนนสูงสุด และจำนวนวันที่มีการทำ Quiz
- แสดงแนวโน้มคะแนนจาก 10 ครั้งล่าสุด
- สรุปความแม่นยำแยกรายวิชา และรายการหัวข้อที่ควรทบทวนจากผลตอบถูก/ผิดรายข้อ
- ใช้ประวัติ attempts ที่มีอยู่แล้ว ไม่ต้องเพิ่มตารางหรือ migration ใน Supabase

### StudyFlow
- เพิ่ม แก้ไข และลบรายวิชา โดยการแก้ชื่อ/รหัส/รายละเอียดไม่กระทบงานและข้อสอบที่ผูกกับวิชา
- เพิ่มงานหรือหัวข้ออ่านหนังสือ กำหนดวันครบกำหนด ประเภท และหมายเหตุ
- เปลี่ยนสถานะงานและกรองรายการ
- ปฏิทินรายเดือนแสดงกำหนดส่งและวันสอบ กดวันที่เพื่อดูรายการของวันนั้น
- Browser Notifications เตือนงานที่ครบกำหนดวันนี้หรือเลยกำหนด หลังผู้ใช้อนุญาต; ทำงานเมื่อแอปเปิดอยู่หรือกลับเข้ามา ยังไม่ใช่ push notification เบื้องหลัง

### LabMate
- Dilution: คำนวณ V1 จาก C1, C2, V2 ด้วย C1V1 = C2V2
- Molarity: คำนวณ M = mol / L
- CFU/mL: คำนวณ colonies × dilution factor / plated volume (mL)
- Serial dilution: คูณ dilution factor ของแต่ละขั้น
- Hemoglobin: คำนวณ Hb = Absorbance × Factor ที่ผู้ใช้กรอกจาก Protocol
- Absolute WBC differential: คำนวณ Total WBC × percentage / 100 โดยเลือกหน่วยผลลัพธ์ให้ตรงกับ Total WBC
- Phagocytic activity: คำนวณจำนวน phagocytic WBC / จำนวน WBC ทั้งหมด × 100
- แสดงสมการ วิธีแทนค่า และหมายเหตุการตรวจสอบ

### QuizGen — Spaced Repetition
- เพิ่มแท็บระบบทบทวนเพื่อสรุปบัตรใหม่ บัตรถึงกำหนด บัตรที่กำหนดรอบในอนาคต และบัตรที่ทบทวนต่อเนื่องแล้ว
- เริ่มทบทวนเฉพาะบัตรใหม่/ถึงกำหนดก่อน; ถ้าไม่มีบัตรถึงกำหนด ผู้ใช้เลือกเรียนทั้งชุดก่อนเวลาได้
- หลังพลิกบัตร ผู้ใช้ให้คะแนน Again, Hard, Good หรือ Easy แล้วระบบคำนวณ dueAt, intervalDays, easeFactor, repetitions, reviewCount และ lapses แยกตามบัตร
- ใช้ช่วงเวลาเริ่มต้นที่ปรับตามระดับความมั่นใจ: Again 10 นาที, Hard เริ่ม 1 วันและเพิ่มช้า, Good 1/3 วันก่อนคูณ ease factor, Easy 4/6 วันและเพิ่มช่วงเร็วขึ้น
- จัดเก็บ metadata ใน questions.options JSONB ของ Flashcard เพื่อให้ซิงก์กับ Cloud ได้โดยไม่เพิ่มตาราง
- เมื่อแก้ไขชุดเดิม ต้องเก็บ schedule metadata ของบัตร ID เดิมไว้; บัตรใหม่เริ่มสถานะ due ทันที

### QuizGen — Flashcards
- สร้างชุด Flashcards จากคู่คำถาม/คำศัพท์และคำตอบ/คำอธิบาย โดยพิมพ์เองหรือวางข้อมูลจาก Word, Excel และ Google Docs
- แสดง Preview ให้ตรวจ เพิ่ม ลบ หรือแก้ไขคู่ข้อมูลก่อนบันทึก
- Flashcards ใช้สำหรับพลิกบัตรและทบทวนเท่านั้น ไม่สร้างตัวเลือกหรือโจทย์แบบทดสอบจากบัตรโดยอัตโนมัติ

### QuizGen — Typed Exam Sets
- สร้างชุดข้อสอบแยกจาก Flashcards โดยผู้ใช้กำหนดประเภทของแต่ละข้อผ่านแท็ก [MCQ], [TRUE_FALSE], [MATCHING] และ [SHORT_ANSWER]
- ตรวจโครงสร้างก่อนบันทึก: MCQ มีตัวเลือกและเฉลย, True/False มีค่าความจริง, Matching มีรายการซ้าย/ขวาและคู่คำตอบ, Short Answer มีคำตอบและคำตอบทางเลือกที่ยอมรับ
- ชุดข้อสอบเดียวกันสามารถรวมหลายประเภทได้ แต่แต่ละข้อจะใช้ตัวเลือก/เฉลยที่ผู้ใช้กำหนดเอง ไม่สุ่มตัวเลือกจากบัตรอื่น
- บันทึกผลแบบทดสอบลงประวัติ attempts เพื่อใช้กับ Learning Analytics และ Smart Study Recommendations
- มีสองโหมดทำข้อสอบ: โหมดฝึกแสดงเฉลยทันทีหลังตอบ และโหมดสอบจับเวลาที่ผู้ใช้เลือกเวลาได้ก่อนเริ่ม
- หน้า QuizGen ใช้แท็บภายในเดียวกันระหว่าง **คลังการเรียน** และ **ประวัติการสอบ**; ไม่มีเมนูประวัติแยกใน Sidebar
- Library แสดงชุด Flashcards และชุดข้อสอบเป็นการ์ด พร้อมค้นหาและตัวกรอง; การสร้างเปิดผ่านเมนู + สร้างและ popup แยกชนิด
- การ์ดแต่ละชุดมีปุ่ม Continue หนึ่งปุ่ม และเมนูจุดสามจุดรวมคำสั่งแก้ไข/ลบ; Continue ของข้อสอบเปิด Popup ให้เลือกโหมดฝึกหรือสอบจับเวลาและกำหนดเวลา
- ซ่อนส่วนคลังข้อสอบเก่า/PDF-to-Quiz ออกจากหน้า Library โดยเก็บข้อมูลเดิมไว้ ไม่ลบประวัติหรือรายการที่บันทึกไว้
- หน้าโหมดทำข้อสอบซ่อน Sidebar, topbar และ footer เพื่อให้โฟกัสกับข้อสอบ พร้อมสลับโหมดเต็มหน้าจอผ่าน Fullscreen API
- โหมดสอบจับเวลาแสดงโจทย์ทั้งหมดโดยไม่เปิดเผยเฉลยระหว่างทำ; ส่งผลเมื่อกดส่งหรือหมดเวลา และนับข้อที่ไม่ได้ตอบเป็นข้อไม่ถูกต้อง
- ข้อสอบแสดงทีละข้อ รองรับย้อนกลับ/ข้ามข้อ แถบความคืบหน้า และเก็บคำตอบระหว่างเปลี่ยนข้อ
- หลังส่งข้อสอบ แสดงคะแนน เวลาที่ใช้ จำนวนข้อถูก/ผิด/ไม่ตอบ และซ่อนเฉลยไว้จนกว่าผู้ใช้เลือกเปิดดู
- ประวัติ attempts ของข้อสอบใหม่เก็บสำเนาโจทย์ คำตอบที่เลือก เฉลย คำอธิบาย และ metadata ของ session ไว้ในฟิลด์ details เพื่อเปิดดูย้อนหลังและซิงก์ผ่านตารางเดิมได้โดยไม่ต้อง migration
- บันทึกร่างข้อสอบใน Local Storage เป็น working copy และซิงก์สำเนาผ่านตาราง `exam_drafts` เมื่อเปิด Cloud Sync; รองรับการกู้คืนข้ามอุปกรณ์และ Conflict resolution โดยไม่สร้างประวัติสอบก่อนส่งข้อสอบ
- เก็บข้อมูลในตาราง questions เดิมผ่าน topic marker และ options JSONB array; options รองรับจำนวนตัวเลือกหลายรูปแบบและ metadata object สำหรับ Spaced Repetition โดย schema ต้องใช้ JSONB ไม่ใช่ text[] แบบจำกัด 4 ค่า; คลังข้อสอบและ PDF-to-Quiz เดิมยังคงอยู่ในส่วนพับเก็บ

### Legacy QuizGen (คลังเดิม)
- เก็บข้อสอบปรนัย 4 ตัวเลือกเดิมไว้เพื่อให้ประวัติและข้อสอบเดิมยังใช้งานได้ โดยเปิดจากส่วนพับเก็บในหน้า QuizGen
- คงระบบข้อสอบเก่า ประวัติการทำ และ PDF-to-Quiz เพื่อรองรับข้อมูลที่มีอยู่ก่อนปรับระบบ

### Cloud Sync reliability
- อ่านข้อมูล Supabase แบบ pagination และตรวจจำนวนแถว เพื่อรองรับคลัง Flashcards/ข้อสอบและประวัติสอบที่มีจำนวนมาก
- รองรับการ parse JSON arrays จาก options/details ทั้งรูปแบบ array และ JSON string
- ตอนเริ่มใช้งานบัญชีเดิม ตรวจ fingerprint ของข้อมูลในอุปกรณ์เทียบกับการซิงก์ล่าสุด; ถ้าพบข้อมูล local ที่ยังไม่ได้ซิงก์ จะแจ้งให้รวมข้อมูลแทนการแทนที่เงียบ ๆ
- เปรียบเทียบ baseline, ข้อมูลในเครื่อง และ Cloud แบบ three-way ก่อน upsert; รวมการแก้ไขคนละรายการให้อัตโนมัติ
- แจ้ง conflict รายรายการเมื่อแก้ record เดียวกันจากทั้งสองฝั่ง รวมถึงกรณีลบฝั่งหนึ่งและแก้ไขอีกฝั่ง พร้อมให้เลือกเวอร์ชันที่จะเก็บ
- สร้าง local safety backup ก่อนซิงก์เมื่อข้อมูลในเครื่องเปลี่ยน และเปิดให้กู้คืน/รวมข้อมูลสำรองผ่าน Cloud dialog
- บันทึก fingerprint หลังซิงก์สำเร็จ เพื่อแยกข้อมูลในเครื่องที่เปลี่ยนจริงจากข้อมูล Cloud ที่เปลี่ยนบนอุปกรณ์อื่น
- Conflict detection เป็น optimistic check ก่อนเขียน ไม่ใช่ transaction lock ของฐานข้อมูล; การแก้ record เดียวกันในช่วงเวลาที่ request กำลังทำงานยังควรหลีกเลี่ยง

### Cloud Sync Recovery & Regression Tests
- แสดงจำนวนข้อมูลในอุปกรณ์เทียบ Cloud แยกตาม subjects, tasks, questions และ attempts รวมถึงอีเมลบัญชีและส่วนท้ายของ User ID เพื่อช่วยตรวจสอบว่าใช้อุปกรณ์/บัญชีเดียวกัน
- เพิ่มคำสั่งกู้คืนแยกทิศทาง: รวมข้อมูลจากเครื่องที่ยังมีข้อมูลขึ้น Cloud และดาวน์โหลดข้อมูลจาก Cloud มายังอุปกรณ์ใหม่ พร้อมสร้าง safety backup ก่อนแทนที่ข้อมูลในเครื่อง
- จำกัด Cloud read ด้วย user_id ของบัญชีปัจจุบันเพิ่มเติมจาก RLS และแสดง error เมื่ออ่านตารางไม่ได้
- แยก pure data mapping / three-way reconciliation helpers เป็น sync-core.js เพื่อให้ browser ใช้ร่วมกับ regression tests บน Node.js
- เพิ่ม regression tests สำหรับ Flashcard/typed exam payloads, attempts.details, fingerprint, independent merge และ edit/delete conflicts
- เพิ่ม schema ตัวอย่างสำหรับ Supabase project ใหม่ พร้อม owner-only RLS policies ใน supabase/schema.sql; ไม่ใช้เป็น migration สำหรับข้อมูลเดิมโดยไม่ตรวจ schema

### Advanced Learning Analytics
- เพิ่มตัวกรองข้อมูล 30 วัน, 90 วัน, 1 ปี และตลอดเวลา พร้อมเปรียบเทียบค่าเฉลี่ยกับช่วงก่อนหน้า
- เปรียบเทียบ 5 ครั้งล่าสุดกับ 5 ครั้งก่อนหน้าเมื่อเลือกดูทั้งหมด
- เพิ่มกิจกรรมรายสัปดาห์ 8 สัปดาห์ และคะแนนแยกตามรูปแบบข้อสอบ/โหมดฝึกจาก metadata ที่มี
- แยกความแม่นยำจากคำตอบที่ตอบแล้วออกจากข้อที่ไม่ได้ตอบ
- จัดระดับหัวข้อโดยใช้จำนวนคำตอบขั้นต่ำ: ชำนาญ ≥5 ข้อและ ≥85%; ควรทบทวน ≥3 ข้อและ <70%; กำลังพัฒนาในกรณีอื่น
- เชื่อมสถิติ Spaced Repetition: บัตรใหม่/ถึงกำหนด/ภายใน 7 วัน/ทบทวนต่อเนื่อง/จำนวน review และ lapses
- เก็บการวิเคราะห์ใน analytics-core.js เพื่อให้ทดสอบได้โดยไม่เปลี่ยนข้อมูลเดิม และไม่เพิ่มตาราง Supabase

### Data management
- บันทึกข้อมูลใน Local Storage ของเบราว์เซอร์
- Export/Import ข้อมูลทั้งหมดเป็น JSON
- PWA manifest และ service worker สำหรับ cache ไฟล์แอป

## 4. Not included yet

- การเรียก AI API โดยตรง (ปัจจุบันใช้การคัดลอก Prompt ไปยัง AI ที่ผู้ใช้เลือกเอง)
- OCR สำหรับเอกสาร PDF สแกนภาพ
- Reminder notification แบบ push
- ระบบติดตามผลการเรียนระยะยาวเชิงสถิติขั้นสูง

## 5. Data entities

- Subject: id, name, code, description, createdAt
- Task: id, title, subjectId, due, kind, notes, done, createdAt
- Question: id, subjectId, topic, prompt, options[] (JSONB array; supports variable-length values and metadata objects), answer, explanation, createdAt
- Attempt: id, title, subject, score, total, percent, createdAt, details[]

## 6. Non-functional requirements

- รองรับจอมือถือ แท็บเล็ต และคอมพิวเตอร์
- ข้อมูลอยู่ในอุปกรณ์เป็นค่าเริ่มต้น; เมื่อผู้ใช้เข้าสู่ระบบและเปิดใช้ Cloud Sync ข้อมูลหลักจะซิงก์ไปยัง Supabase ของบัญชีส่วนตัวผ่าน HTTPS และควบคุมการเข้าถึงด้วย owner-only RLS; ไม่มีการส่งข้อมูลผู้ป่วยหรือข้อมูลระบุตัวบุคคลเข้าโปรแกรมในเวอร์ชันนี้
- ผู้ใช้สามารถ Export ข้อมูลสำรองได้
- ไม่มีการส่งข้อมูลผู้ป่วยหรือข้อมูลระบุตัวบุคคลเข้าโปรแกรมในเวอร์ชันนี้
- LabMate เป็นเครื่องมือเพื่อการศึกษาเท่านั้น ไม่ใช้แทนการตรวจสอบคุณภาพหรือการรายงานผลทางคลินิก

## 7. Product Roadmap & Status

| ลำดับ | ระบบ | สถานะ |
|---|---|---|
| 1 | Exam History & Recovery | เสร็จแล้ว |
| 2 | Cloud Sync Conflict Management | เสร็จแล้ว |
| 3 | Calendar & Study Reminders | เสร็จแล้ว |
| 4 | End-to-End Testing | เสร็จแล้ว |
| 5 | Spaced Repetition | เสร็จแล้ว |
| 6 | Advanced Learning Analytics | เสร็จแล้ว |
| 7 | Supabase Schema Alignment & Cloud Sync Repair | เสร็จแล้ว |
| 8 | Practice Exam Exit & Draft Resume Reliability | เสร็จแล้ว |
| 9 | Cross-device Sync Hardening & Live Updates | เสร็จแล้ว |
| 10 | Exam Draft Center | เสร็จแล้ว |
| 11 | Exam Bookmark & Mark for Review | เสร็จแล้ว |
| 12 | Advanced Exam Analytics | เสร็จแล้ว |
| 13 | Smart Flashcard Recommendation | เสร็จแล้ว |
| 14 | Intelligent Study Planner | เสร็จแล้ว |
| 15 | Unicode & LaTeX Preservation in QuizGen | เสร็จแล้ว |

E2E ใช้ Supabase mock เพื่อทดสอบ workflow โดยไม่เปลี่ยนข้อมูลจริง; มีการจัด schema `questions.options` เป็น JSONB array พร้อมตรวจ RLS, helper function และ index ที่จำเป็นแล้ว\n\n**การปิด Level D (2 ธันวาคม 2026):** ผู้ใช้ยืนยันว่า Level D Final Verification ผ่านครบทุกเกณฑ์ รวมถึงการซิงก์และกู้คืนข้อมูลจริงระหว่างอุปกรณ์ การทำงานเมื่อ Offline/Online, Realtime refresh, Conflict resolution, Exam Draft, Bookmark/Annotation และ Backup & Recovery


## 8. Level D Roadmap — Adaptive Personal Study Platform

> Level D เป็นเป้าหมายการพัฒนาภายในของ MedStudyFlow ไม่ใช่ระดับการรับรองจากหน่วยงานภายนอก โดยมุ่งให้แพลตฟอร์มเป็นผู้ช่วยการเรียนส่วนตัวที่เชื่อมต่อข้ามอุปกรณ์ วิเคราะห์จุดอ่อน และช่วยวางแผนการเรียนแบบปรับตามผู้ใช้

### Foundation — Cross-device Sync Hardening & Live Updates

- พัฒนาระบบแจ้งการเปลี่ยนแปลงผ่าน Supabase Realtime เฉพาะ INSERT/UPDATE ของตาราง subjects, tasks, questions, attempts และ bookmarks โดยกรอง event ด้วย user_id ของบัญชีที่เข้าสู่ระบบ; event เป็นเพียงสัญญาณให้แอปอ่าน Cloud อีกครั้งผ่าน three-way merge ไม่ได้เขียนทับ state จาก payload โดยตรง
- ไม่สมัครรับ Realtime DELETE event เพราะ Supabase ระบุว่า RLS ไม่ถูกนำมาใช้กับ DELETE event; ตรวจจับการลบผ่าน safe Cloud refresh ทุก 30 วินาทีขณะเปิดหน้า และเมื่อผู้ใช้กลับมา focus/visible แทน
- เพิ่ม persistent pending-sync marker แยกตามบัญชี เมื่อออฟไลน์หรือ network request ล้มเหลวจะคง local data และ safety backup ไว้ พร้อม retry แบบ exponential backoff เมื่อกลับมาออนไลน์; ข้อผิดพลาดด้าน RLS/validation/conflict ที่ไม่ใช่ network จะหยุด auto retry เพื่อให้ผู้ใช้ตรวจสอบ
- รักษา three-way conflict detection, safety backup, RLS, owner-only filter และ write-then-read verification; เพิ่มสถานะเครือข่าย Realtime การ sync ที่ค้าง และเวลาซิงก์ล่าสุด
- publication migration สำหรับ Supabase Realtime และตาราง `exam_drafts` ถูกนำไปใช้แล้ว; ผู้ใช้ยืนยันการทดสอบข้ามอุปกรณ์จริงอย่างน้อยสองอุปกรณ์และการกู้คืน/Conflict ตามเกณฑ์ Level D แล้ว
- Practice Exam drafts ยังคงมี Local Storage เป็น working copy แต่มี Cloud copy ในตาราง `exam_drafts` แยกจาก `attempts`; รองรับการกู้คืนข้ามอุปกรณ์และ Conflict resolution โดยร่างที่ยังไม่ส่งไม่สร้างประวัติสอบ

### Level D Features

1. **Exam Draft Center**
   - แสดงข้อสอบที่ทำค้างไว้ภายในหน้า QuizGen โดยไม่ต้องกลับไปหน้า Dashboard
   - แสดงชื่อชุดข้อสอบ โหมดทำข้อสอบ จำนวนข้อที่ตอบแล้ว ความคืบหน้า เวลาบันทึกล่าสุด และเวลาที่เหลือสำหรับข้อสอบจับเวลา
   - รองรับ Resume และ Discard พร้อมยืนยันก่อนลบร่าง
   - จัดเก็บร่างไว้ใน Local Storage เพื่อการทำงานต่อเนื่องในเครื่อง และซิงก์สำเนาผ่านตาราง `exam_drafts` แยกจาก `attempts` โดยใช้ owner-only RLS; หนึ่งบัญชีมีร่างที่กำลังทำได้หนึ่งรายการ
   - ใช้ ID ที่ผูกกับเจ้าของบัญชีและ three-way conflict detection เมื่อร่างเดียวกันถูกแก้บนหลายอุปกรณ์; แสดง conflict ให้ผู้ใช้เลือกเก็บฉบับในเครื่องหรือ Cloud แทนการเขียนทับโดยเงียบ
   - เมื่อมีการรับร่างจาก Cloud ระหว่างเปิดหน้าข้อสอบ ให้แทนที่ session เฉพาะเมื่อไม่มีการแก้ไขในเครื่องที่ขัดแย้ง และเริ่มตัวจับเวลาใหม่จาก `deadlineAt` ต้นฉบับสำหรับโหมดจับเวลา
   - การส่งข้อสอบจะสร้างรายการใน `attempts` ตามปกติและลบร่างออกจาก `exam_drafts`; ร่างที่ยังไม่ส่งจะไม่สร้างคะแนนหรือประวัติสอบ

2. **Exam Bookmark & Mark for Review**
   - ให้ Bookmark ข้อสอบหรือ Flashcard ที่ต้องการกลับมาทบทวน และให้ Mark for Review รายข้อระหว่างทำข้อสอบ
   - มีตัวกรอง/หน้ารวมรายการที่บันทึกไว้ และทางลัดกลับไปยังข้อที่ทำเครื่องหมาย
   - เก็บสถานะที่จำเป็นไว้กับข้อมูลของชุดหรือ session ให้คงอยู่หลังออกจากหน้าและ Resume ได้
   - แยกวงจรชีวิตของสถานะ: เมื่อทบทวนรายการที่ทำเครื่องหมายไว้ ให้ถอนเฉพาะ Mark for Review และเก็บ Bookmark ไว้จนกว่าผู้ใช้จะยกเลิกเอง
   - แสดงดาวสีเหลืองบนหมายเลขข้อที่มี Bookmark และตัวบ่งชี้ Mark for Review ในแถบนำทางข้อสอบ
   - ซิงก์สถานะข้ามอุปกรณ์ผ่านตาราง bookmarks แยกจาก questions โดยใช้ ID ของคำถามเป็น Primary Key; RLS จำกัดสิทธิ์ตามเจ้าของคำถาม และไม่ทำให้ Bookmark ปะปนกับผลคะแนนหรือคำตอบที่ส่งแล้ว
   - ในหน้า Practice/Timed Exam รวมโจทย์และตัวเลือกไว้ในการ์ดเดียว พร้อมแถบคั่นบาง ๆ และปุ่มเปิดตัวเลือกข้อสอบด้วยไอคอน Navigation แบบ 4 ช่อง
   - มีเครื่องมือ Transform, Pen, Highlighter, Eraser, เลือกสี และ Add Space สำหรับเขียนบนหน้าข้อสอบหรือกระดาษทดที่ลาก/ปรับขนาด/ขยายเต็มจอได้ โดยเก็บลายเส้นไว้ในร่างข้อสอบ

3. **Advanced Exam Analytics**
   - วิเคราะห์ผลแยกตามรายวิชา หัวข้อ ประเภทข้อสอบ และโหมดการทำข้อสอบ
   - แสดงแนวโน้มคะแนน ความแม่นยำ เวลาที่ใช้ และกลุ่มข้อที่มักตอบผิด เมื่อมีข้อมูลเพียงพอ
   - แยกข้อไม่ตอบออกจากข้อที่ตอบผิด และระบุจำนวนตัวอย่างประกอบการตีความ
   - ถือว่าข้อหนึ่งเป็นข้อที่มักตอบผิดเมื่อมีคำตอบอย่างน้อย 2 ครั้งและผิดอย่างน้อย 2 ครั้ง เพื่อไม่ตีความจากความผิดพลาดครั้งเดียว
   - ใช้เฉพาะ attempts ที่ส่งแล้ว; ร่างข้อสอบที่ยังไม่ส่งไม่ถูกนับเป็นผลสอบ
   - ประวัติเก่าที่ไม่มีรายละเอียดรายข้อยังคงอยู่ในภาพรวมคะแนน แต่ไม่ถูกนำไปแจกแจงหัวข้อ/ประเภทโดยคาดเดา

4. **Smart Flashcard Recommendation**
   - แนะนำบัตรทบทวนโดยพิจารณากำหนดทบทวนจาก Spaced Repetition, จำนวนครั้งที่ตอบผิด, lapses และหัวข้อที่ผลสอบชี้ว่าควรทบทวน
   - จัดลำดับรายการที่ควรทบทวนวันนี้/ถัดไป พร้อมเหตุผลและจำนวนตัวอย่างที่ตรวจสอบได้
   - หัวข้อผลสอบจะเชื่อมกับชุด Flashcards เมื่อชื่อหัวข้อตรงกับชื่อชุด และโจทย์ที่ตอบผิดซ้ำจะเชื่อมกับบัตรเมื่อข้อความโจทย์ตรงกับหน้าบัตร เพื่อหลีกเลี่ยงการจับคู่แบบคาดเดา
   - แนะนำข้อสอบจากผลที่ส่งแล้วเท่านั้น; หัวข้อควรทบทวนต้องมีอย่างน้อย 3 คำตอบและความแม่นยำต่ำกว่า 70%; ข้อที่มักตอบผิดต้องมีอย่างน้อย 2 คำตอบที่ผิด
   - แสดงตัวกรองตามกำหนดทบทวน ผลสอบชี้จุดอ่อน และประวัติ Again พร้อมให้เริ่มทบทวนเฉพาะบัตรที่เลือก
   - หลีกเลี่ยงการแนะนำซ้ำซ้อน และให้ผู้ใช้เลือกเริ่มทบทวนหรือปรับรายการได้เอง
   - ใช้ข้อมูลเดิมในบัญชีเป็นหลัก ไม่สร้างคำตอบหรือเนื้อหาทางวิชาการขึ้นเองโดยไม่มีแหล่งข้อมูล

5. **Intelligent Study Planner**
   - สร้างตาราง 7 วันจากงานค้าง/กำหนดส่งเดิม หัวข้อที่มีข้อมูลอย่างน้อย 3 คำตอบและความแม่นยำต่ำกว่า 70% และ Flashcards ใหม่หรือถึงกำหนดภายใน 7 วัน
   - ผู้ใช้กำหนดเวลาสูงสุดต่อวันเป็นช่วง 15 นาที (15–360 นาที) และเลือกวันว่างได้เอง; ระบบไม่ลงตารางในวันที่ไม่ได้เลือก
   - จัดลำดับงานตามความใกล้ถึงกำหนดก่อน แล้วจึงจัดหัวข้ออ่อนและ Flashcards; แบ่งกิจกรรมเป็นหลายช่วงได้เมื่อเวลาต่อวันไม่พอ และแสดงรายการที่ยังจัดเวลาไม่ได้
   - บันทึกแต่ละช่วงเป็น Task ชนิด “แผนอ่านหนังสือ” ในตาราง tasks เดิม จึงใช้ Cloud Sync เดิมได้โดยไม่เพิ่มตารางหรือ migration
   - แก้วันที่ของช่วงแผน ทำเครื่องหมายเสร็จ หรือลบได้; สร้างแผนใหม่แทนเฉพาะช่วงแผนเดิมที่ยังไม่เสร็จ โดยคงรายการที่ทำเสร็จแล้ว
   - ไม่เปลี่ยนวันครบกำหนดของงานต้นฉบับ; การย้ายวันแผนมีผลเฉพาะ Task ที่สร้างจากแผน
   - ค่าความสะดวกและเวลาต่อวันจัดเก็บในอุปกรณ์ปัจจุบันและรวมใน JSON backup; รายการช่วงแผนใช้ Cloud Sync ได้

6. **QuizGen Unicode & LaTeX Preservation**
   - เก็บอักษรกรีก Superscript/Subscript สัญลักษณ์ทางคณิตศาสตร์ เครื่องหมายวรรคตอน และเนื้อหาสูตรโดยไม่ตัดทอนระหว่างนำเข้า
   - ตัวอ่านข้อมูล Flashcards/ข้อสอบรองรับ delimiter ที่อยู่ภายในวงเล็บ เครื่องหมายอัญประกาศ และ math delimiters รวมถึงเนื้อหาหลายบรรทัด
   - แสดง Inline/Display Math ด้วย MathJax 3 พร้อม AMS และ mhchem packages; รองรับ `$...$`, `\\(...\\)`, `$$...$$` และ `\\[...\\]`
   - เพิ่ม Unit และ Browser E2E regression tests สำหรับการนำเข้า การบันทึก และการแสดงผล

### Level D Definition of Done — COMPLETED (2026-12-02)

- ข้อมูลรายวิชา งาน Flashcards ชุดข้อสอบ ประวัติสอบ Bookmark และร่างข้อสอบที่ยังไม่ส่งใน `exam_drafts` สามารถกู้คืนและใช้งานต่อบนอุปกรณ์อีกเครื่องได้ด้วยบัญชีเดียวกัน
- เมื่ออุปกรณ์ออนไลน์ การเปลี่ยนแปลงจากอีกเครื่องปรากฏตามกลไก sync ที่กำหนด พร้อมสถานะที่ตรวจสอบได้
- การแก้ไขชนกันและการกลับมาออนไลน์ไม่ทำให้ข้อมูลสูญหายหรือถูกแทนที่โดยไม่มีการแจ้ง
- ฟีเจอร์ทั้ง 5 ทำงานร่วมกับระบบ QuizGen, Spaced Repetition, Learning Analytics และ Study Planner เดิม โดยไม่สร้างประวัติสอบปลอมจากร่างที่ยังไม่ส่ง
- ผ่าน Unit Tests, Browser E2E และการทดสอบ Cloud Integration จริงบนอุปกรณ์อย่างน้อย 2 เครื่อง
- ยังคงใช้ RLS จำกัดข้อมูลตามบัญชี ไม่ใส่ service_role/secret key ในโค้ดฝั่ง Browser และไม่ส่งข้อมูลผู้ป่วยหรือข้อมูลระบุตัวบุคคลเข้าสู่ระบบ


**สถานะ:** ปิด Level D อย่างเป็นทางการเมื่อ 2 ธันวาคม 2026 หลังผู้ใช้ยืนยันว่า Final Verification ผ่านครบทุกข้อ

### Level E — MyCourseVille Personal Course Sync (Acceptance Paused)

**เป้าหมาย:** นำงานและกำหนดส่งจากบัญชี MyCourseVille ของผู้ใช้เองมาแสดงร่วมกับ Dashboard และ Study Planner โดยไม่ต้องใช้ OAuth2, รหัสผ่าน MyCourseVille, source code หรือสิทธิ์ผู้ดูแลระบบ

**แนวทางและข้อจำกัด**
- ใช้เฉพาะ Calendar URL / iCalendar Feed ที่ผู้ใช้มีสิทธิ์เปิดจาก Account → My Calendar
- ผู้ดูแล MyCourseVille ไม่อนุญาต OAuth2 ในขณะนี้ จึงยกเลิกเส้นทาง OAuth2 และไม่พยายามเลียนแบบการล็อกอินหรือ scrape หน้าเว็บ
- Calendar URL เป็น bearer-like secret ที่ให้สิทธิ์อ่านข้อมูลปฏิทิน ต้องไม่ใส่ใน Git, source code, client storage, task metadata, log หรือ response
- Near-real-time หมายถึงการตรวจ Feed อัตโนมัติเป็นรอบเวลา ไม่ใช่ Push แบบทันที และความเร็วที่เห็นจริงยังขึ้นกับเวลาที่ MyCourseVille อัปเดต Feed
- ใช้เฉพาะ HTTPS บนโดเมน MyCourseVille และไม่ติดตาม redirect ไปโดเมนอื่น

**สถานะ ณ 6 ธันวาคม 2026 — อัปเดตหลังทดสอบ Feed จริง**
- PR #52 บน branch feat/level-e-icalendar-import ประกอบด้วยการนำเข้าไฟล์ .ics แบบ local-first และ Auto Sync ผ่าน Calendar URL พร้อม Preview, กรอง/ค้นหา, เลือกรายการ, จับคู่รายวิชา และป้องกันรายการซ้ำด้วย UID
- Supabase migrations รวมทั้งการให้สิทธิ์ SELECT/INSERT/UPDATE เฉพาะ service_role บน public.tasks ถูก Apply แล้ว; anon ไม่ได้รับสิทธิ์เพิ่มและ RLS ยังคงเปิด
- Supabase Edge Function mycourseville-calendar-sync เป็น ACTIVE เวอร์ชัน 7; URL ส่วนตัวอยู่ใน Vault เท่านั้น ส่วน Cron mcv-calendar-poll active ทุก 5 นาที
- ทดสอบ Feed ของบัญชีจริงสำเร็จ: poll ตรวจ 1 connection และ succeeded 1 รายการ โดยมี 2 Event ที่ผู้ใช้เลือก, last_error เป็น null; ข้อมูล Assignment ภาษาไทยถูกเก็บครบและชื่อที่ใช้ใน Task ตรงกับชื่อเต็มใน metadata
- Feed จริงปัจจุบันส่ง Last-Modified แต่ไม่มี ETag; การส่ง If-None-Match / If-Modified-Since และ HTTP 304 ถูกทดสอบแยกด้วย mock HTTP regression tests
- Browser E2E สำหรับการนำเข้าไฟล์ .ics ผ่าน: เลือกเฉพาะรายการ, ปิดการเลือก Event ที่ถูกยกเลิก, ป้องกันรายการซ้ำ, รักษาชื่อ/กำหนดส่ง/หมายเหตุ/สถานะที่ผู้ใช้แก้เอง และไม่ลบ Task เมื่อ Snapshot ถัดไปไม่มี UID เดิม
- CI ล่าสุด run #133 ผ่าน 77/77 Unit tests และ 32/32 Browser E2E tests
- Cron invocation ตามตารางจริงหลัง Deploy Edge Function v7 สำเร็จเมื่อ 6 ธันวาคม 2026 เวลา 11:55 UTC: checked 1, succeeded 1 และ last_success_at ตรงกับรอบดังกล่าว
- Vercel Preview ของ commit ล่าสุด READY; PR #52 ยังเปิดและ target develop, ยังไม่ได้ merge หรือ deploy Frontend Production

**ลำดับการพัฒนา**

- **F0 — UI Audit & Design Direction (source audit เสร็จ; rendered baseline รอตรวจ):** สำรวจ source architecture, หน้าหลัก 8 ส่วน, workflow ย่อย, stylesheet และ responsive rules; กำหนดทิศทาง Lavender Twilight – Modern Minimal Blue Gray; ใส่โลโก้จริงใน Sidebar/favicon/PWA แล้ว; ยังต้องตรวจ screenshots ที่ 1440×900, 820×1180, 390×844 และ 360px
- **F1 — Foundation Design System (implemented; visual acceptance pending):** เพิ่ม Light/Dark semantic tokens ตาม Master Prompt, IBM Plex Sans Thai + Inter, app shell, surfaces, shared cards/buttons/forms, Topbar toggle และ Settings → Appearance: Light / Dark / System Preference; ค่า preference เก็บ local ในอุปกรณ์ ไม่ซิงก์เข้า Cloud
- **F2 — Core Workspace Redesign (first implementation pass complete; visual QA pending):** ปรับ Dashboard hero/stat cards/quick links, Learning Analytics metrics/charts/topic mastery/exam analytics, Study Recommendations cards/priorities, Subjects list/forms, Study Planner task/reminder/calendar/Intelligent Planner และ LabMate calculator/formula/result surfaces ให้ใช้ Lavender Twilight tokens และมี tablet/mobile layouts
- **F3 — Lab & QuizGen Redesign (first visual implementation pass complete; workflow review pending):** เพิ่ม shared visual layer สำหรับ LabMate และ QuizGen Library, Flashcards/spaced review, typed exam builder/preview/launch, exam focus workspace/navigation/bookmark/review/annotation/scratchpad, results/history, saved questions และ Exam Draft Center; เพิ่ม Dark Mode ในเมนูลูกศรหน้าสอบ; ไม่แก้สูตร คะแนน หรือ algorithm
- **F4 — Responsive & Interaction Polish (implemented first pass; acceptance pending):** ปรับ responsive rules สำหรับ desktop/tablet/mobile, touch targets, modal sizing, focus/disabled states และ mobile Sidebar ที่ปิดได้ด้วย Escape/แตะนอกเมนู พร้อม ARIA state; เพิ่ม E2E coverage สำหรับ viewport 360px และ navigation
- **F5 — Visual QA & Regression (remaining):** ตรวจ screenshots ที่ 1440×900, 820×1180, 390×844 และ 360px, ตรวจ overflow/clipping, contrast/keyboard/touch, Thai/Unicode/MathJax rendering และรัน Unit + Browser E2E ล่าสุดให้ผ่านก่อนรับรอง Level F

**บันทึกการแก้ไขปัญหาและงานรอบล่าสุด — 6 ธันวาคม 2026**
- แก้ปัญหาหน้า Settings / Backup ค้าง: สาเหตุคือ startup script กำหนดค่าให้ตัวแปร dueReminderInterval ที่ไม่มี declaration ทำให้เกิด ReferenceError ระหว่างเริ่มแอป; เปลี่ยนเป็น timer handle ที่ไม่อ้างตัวแปรที่ไม่ได้ประกาศ
- เพิ่ม E2E สำหรับเปิด Settings, Export ไฟล์ JSON, Import ไฟล์ JSON และตรวจ browser page errors
- เพิ่มตัวเลือก Light/Dark ในเมนูลูกศรหน้าสอบ; ปรับ Personal Study Space/Create menu ใน QuizGen ให้ใช้สีตามธีม
- ลบ embedded FC Vision Rounded ที่ไม่ใช้ และคง MathJax specialist fonts ไว้; ปรับฟอนต์ UI เป็น IBM Plex Sans Thai + Inter
- เพิ่ม responsive/interaction pass สำหรับ mobile navigation, Escape/outside click, touch target, modal sizing และ 360px overflow checks
- Service Worker cache ของ batch ปัจจุบันเป็น mt-studyflow-v45
- F2–F4 เป็น implementation pass ยังไม่ใช่การรับรองภาพจริง; F5 และ CI regression ยังต้องผ่านก่อนปิด Level F

**เกณฑ์ตรวจรับ Level F**
- หน้าหลักทั้ง 8 ส่วนและ workflow/หน้ารองที่เกี่ยวข้องใช้ Design System เดียวกัน
- เนื้อหาสำคัญไม่ถูกตัดทิ้ง แต่ข้อมูลรองถูกจัดลำดับหรือพับเก็บอย่างเหมาะสม ทำให้หน้าไม่แน่นเกินไป
- ทุกหน้าทำงานได้ที่ความกว้างมือถือ 360 px ขึ้นไป, Tablet และ Desktop โดยไม่มี horizontal overflow หรือ control ซ้อนทับ
- ตัวอักษรภาษาไทย อ่านง่าย ไม่มี clipping, overlap หรือความต่างของขนาด/น้ำหนักที่ไม่สม่ำเสมอ
- ปุ่มและ input มีสถานะ hover/focus/active/disabled ชัดเจน และใช้งานด้วย keyboard ได้
- Animation ไม่รบกวนการอ่าน และเคารพ prefers-reduced-motion
- Unit tests และ Browser E2E ผ่าน; เส้นทาง Login, Cloud Sync, Calendar import, QuizGen, exam scoring/history และ backup ยังทำงานเหมือนเดิม
- ไม่มีการ migration schema หรือเปลี่ยนข้อมูล Cloud เพียงเพื่อปรับหน้าตา

**ขอบเขตการปล่อยงาน**
- แยกงาน UI Redesign เป็น feature branch และ Preview batches; เริ่มจาก F0/F1 ก่อน ไม่เปลี่ยน Production โดยตรง
- ใช้ screenshot review และผู้ใช้ยืนยันภาพรวม Design Direction ก่อนขยายรูปแบบไปยังทุกหน้า
- ทยอยปรับเป็นกลุ่มหน้าและตรวจ regression ทุก batch เพื่อไม่ให้การเปลี่ยน CSS ครั้งใหญ่ทำให้หน้ารองหรือ Exam UI เสีย
- Level F เป็นงานพัฒนาคู่ขนานระหว่างรอ E4; การพัก E4 ไม่ได้หมายถึงปิดหรือหยุดระบบ MyCourseVille

## 9. Acceptance checklist for the first prototype

- [ ] เพิ่มและแก้ไขรายวิชาได้โดยข้อมูลที่ผูกอยู่ไม่สูญหาย
- [ ] เพิ่มงาน กำหนดวันครบกำหนด และเปลี่ยนสถานะงานได้
- [ ] LabMate แสดงผลการคำนวณพร้อมวิธีแทนค่า
- [ ] สร้างข้อสอบและเริ่มทำแบบทดสอบได้
- [ ] ตรวจคำตอบและบันทึกประวัติได้
- [ ] Export และ Import ไฟล์ JSON ได้
- [ ] แสดงผลได้ทั้งหน้าจอคอมพิวเตอร์และมือถือ


## 10. Development & Release Workflow

- `main` เป็น Production branch เท่านั้น; หลีกเลี่ยงการพัฒนา feature โดยตรงบน branch นี้
- `develop` เป็น integration branch สำหรับสะสมการเปลี่ยนแปลงที่ผ่านการทดสอบ
- แต่ละงานใช้ feature/fix branch แยก และเปิด Pull Request เข้า `develop`
- Vercel Preview เปิดเฉพาะ branch ที่มี Pull Request; branch ที่ยังไม่มี PR จะถูกข้ามด้วย Ignored Build Step
- Release เมื่อมีชุดการเปลี่ยนแปลงที่ผ่านการทดสอบ โดยสร้าง Release Branch จาก `main` แล้ว port เฉพาะไฟล์/การเปลี่ยนแปลงที่ผ่านการตรวจจาก `develop`; ห้าม merge `develop` ทั้ง branch เข้า `main` โดยตรงเมื่อประวัติ commit แยกสายกัน
- Release PR ต้องผ่าน Unit Tests และ Browser E2E; หาก Vercel Ignored Build Step ข้าม Preview ให้ใช้ Preview ที่ยืนยันได้หรือ Deploy Preview แบบเจาะจงก่อน Merge และตรวจ Production หลัง Deploy
- อนุญาต Hotfix ไป `main` ได้ทันทีสำหรับเหตุขัดข้องร้ายแรง ความปลอดภัย หรือความเสี่ยงข้อมูลสูญหาย โดยไม่ต้องรอครบ 5 รายการ
- ให้ลบ feature branch หลัง Merge เมื่อยืนยันว่า Merge สำเร็จและไม่มีงานค้าง; ห้ามลบ branch ที่ยังมี PR เปิดหรือยังมี commit ที่ไม่ถูกรวม
- Draft ของ Practice Exam ใช้ Local Storage เป็น working copy และซิงก์สำเนาผ่าน `exam_drafts` เมื่อเปิด Cloud Sync; สถานะการกู้คืนข้ามอุปกรณ์และ Conflict resolution ผ่าน Level D Final Verification แล้ว


## Emergency app recovery and brand identity — 6 December 2026

- Identified the app-startup blocker in the Level F preview: the navigation setup called `forEach()` on the single element returned by `$()`, aborting initialization before the first page render and event binding.
- Corrected navigation setup to use the all-elements helper `$$()` and added a render fallback so an individual screen error does not leave the main workspace empty.
- Updated the app logo assets for the sidebar and PWA and replaced the former tagline with **FLOW EVERY CLASS, PASS EVERY TEST**.
- Bumped the service-worker cache to v46 to ensure clients refresh the fixed scripts and branding.
- Added a browser smoke test for first render, all primary navigation destinations, the Settings backup control, and uncaught page errors.
- Status: implementation committed to the Level F preview branch; CI and visual acceptance remain pending. Production has not been changed.


## Settings freeze hotfix — 7 December 2026

- Root cause: the appearance module observed all child-list mutations in `#pageContent`. When Settings was rendered, the observer called `updateThemeControl()`, which rewrote the appearance description with `textContent`. That mutation triggered the same observer again indefinitely, locking the browser main thread and causing Chrome's “Page Unresponsive” dialog.
- Fixed the observer to update only when a new `#appearancePreference` selector is mounted, and made the description update idempotent.
- Added E2E coverage for opening Settings, changing appearance, navigating away, reopening Settings, and exporting a JSON backup.
- Bumped the Service Worker cache to v47 so existing clients fetch the fixed appearance module.
- Status: hotfix implementation committed to Preview; CI and live-browser verification pending. Production remains unchanged.


- Follow-up mobile QA: fixed QuizGen's four section tabs at widths ≤600px. The previous nowrap row let the last tab extend past a 360px viewport; tabs now use four equal minmax columns and compact stacked labels/counts. Browser regression added geometry diagnostics for mobile overflow.


## Blue Hour Lavender Edition — Dark Mode refinement (7 December 2026)

- Source audit was performed against the remote Level F head commit `4bfbc9900ec699c9e9823b4b7014db847ecc8a78` on `feat/level-f-ui-foundation`; a separate work branch `feat/blue-hour-lavender-dark-mode` was created from that exact commit.
- The canonical Dark Mode tokens now use Deep Midnight Navy surfaces, Lavender identity, Steel Blue secondary accents, Teal success/progress and the requested semantic status tints. A duplicate first-pass theme token block was removed; component selectors and legacy aliases continue to use the central tokens.
- Dark-only component refinements cover App Shell, navigation, cards and nested cards, forms/focus states, dialogs/popovers/toasts, Dashboard/Analytics, Calendar, LabMate and QuizGen/exam states. Light Mode selectors and app/business logic are unchanged.
- The early theme bootstrap now resolves Light/Dark/System (including the legacy preference key) before the main stylesheets are painted. The browser/PWA theme-color follows the resolved mode; no storage schema or Cloud Sync data is changed.
- The Service Worker cache version is v48. Automated E2E coverage checks core palette tokens, selected WCAG text/status/control color pairs, Settings theme persistence, refresh and System mode.
- Implementation is on a feature branch and is not a Production release. Rendered screenshot review across all pages/viewports and full CI are required before acceptance. No Pomodoro/Focus Timer was found in the audited app; the existing timed-exam countdown receives the theme refinement instead.


## QuizGen width and Dark Mode contrast follow-up (7 December 2026)

- Removed the narrower 1180px width cap from the shared `.quizgen-library` wrapper so QuizGen, history, review and saved-item views use the available `.page-content` width like other pages.
- Restored a 20px top margin on the Dashboard `.exam-resume-panel` so `YOUR STUDY JOURNEY` and `EXAM IN PROGRESS` remain distinct blocks.
- Added Blue Hour Lavender states for the QuizGen section navigation tabs (surface, inactive, selected and count badge).
- Corrected the high-specificity Light Mode `!important` foreground on `.study-answer-option`; Dark Mode now applies the light foreground to the option label and text span, including checked/hover/selected states.
- Added a Playwright E2E test that checks the actual QuizGen width, tab colors, rendered MCQ choice colors, and Dashboard resume-panel spacing.
- Bumped the Service Worker cache to v50 so clients refetch the updated styles.

- Final interaction pass: MCQ options now use the nested surface and control border in Default, raised surface on Hover, and Lavender-tinted surface/border when Selected or checked. E2E covers all three states.


## Level F — Lavender Twilight reference-led visual redesign update (7 December 2026)

The owner supplied a Dashboard reference screenshot and a detailed Master Prompt for **LAVENDER TWILIGHT — PREMIUM ACADEMIC WORKSPACE**. Implementation is continuing on the dedicated branch `feat/lavender-twilight-platform-redesign`, based on the latest Blue Hour Lavender branch. This is a presentation-only refinement layered on the existing Level F app foundation.

- Light Mode is being aligned to the reference: navy-to-purple gradient sidebar, translucent Personal Workspace card, active Lavender navigation, soft blue topbar, pale Blue/Lavender workspace, orbital Dashboard hero, conditional exam-resume banner, four real statistics cards and two lower dashboard panels.
- Dark Mode keeps the established Blue Hour Lavender palette and receives matching shell geometry / navy-violet gradient treatment.
- Existing page renderers and controls remain the source of content and behavior. No new synthetic recommendations, exams, statistics or sync statuses are introduced.
- Shared page components (cards, buttons, inputs, tabs, focus states and responsive layout) are normalized through the existing `design-system.css` layer. The original logo asset and tagline are retained.
- The mobile drawer continues to use the existing JavaScript open/close, outside-click and Escape handlers. The visual layer adds only a backdrop and responsive shell spacing.
- Browser theme-color is aligned with the new Light Mode canvas and Service Worker cache advances to v51.

No business logic, Supabase schema/RLS, Cloud Sync, local storage structure, task/calendar logic, LabMate formulas, analytics calculations, QuizGen parsing/scoring, Spaced Repetition, Exam History, Draft Recovery, MathJax or PDF.js behavior is changed. The branch remains Preview-only; production rollout and Level F acceptance wait for passing CI plus rendered visual QA at desktop/tablet/mobile sizes.


### Verification update — 7 December 2026
- The latest GitHub Actions run (47687290365) is successful: **39 unit/E2E checks passed, 0 failed**.
- New browser coverage confirms reference Light Mode tokens, navy-purple Sidebar gradient, pale Topbar, active navigation treatment, Dashboard hero gradient, paired Blue Hour Lavender Dark Mode, responsive Dark Mode geometry and no horizontal overflow at 390px.
- The latest Vercel Preview deployment is READY: https://medstudyflow-ncgi5mwxq-supernova-73af.vercel.app
- PR #55 remains Draft and Preview-only pending visual review on the owner's devices. Do not merge to Production until that review is complete.


### Fixed app typeface — FC Vision Rounded (7 December 2026)
The optional Template Font selector is removed. MT StudyFlow now uses the user's supplied **FC Vision Rounded** face as one fixed platform-wide typeface in Light and Dark Mode. The supplied non-commercial archive contained only a Bold face, so the rendered weights are constrained by that supplied face. The font is bundled locally (WOFF2), cached by the PWA, and does not require an external Google Fonts request. MathJax and code rendering preserve their dedicated font handling. The old local font-picker preference key is retired and cleaned up on startup.
