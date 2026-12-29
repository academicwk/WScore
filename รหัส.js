/**
 * W-Score : Backend API (Google Apps Script)
 * ผูกกับ Google Sheets ฐานข้อมูลโดยตรง (Container-bound Script)
 * เรียกใช้ SpreadsheetApp.getActiveSpreadsheet() จึงไม่ต้องระบุ Sheet ID
 */

const SS = SpreadsheetApp.getActiveSpreadsheet();
const SESSION_DURATION_MS = 8 * 60 * 60 * 1000; // อายุเซสชัน 8 ชั่วโมง นับจากเข้าสู่ระบบ

// ===== ตั้งค่าสำหรับระบบรายงาน "ปถ.05" =====
// PT05_TEMPLATE_FILE_ID = File ID ของไฟล์ Google Sheets ต้นแบบ (แปลงจากไฟล์ .xlsx เทมเพลตที่ได้รับมา)
//   วิธีหา: เปิดไฟล์ต้นแบบใน Google Drive แล้วดู ID จาก URL
//   https://docs.google.com/spreadsheets/d/{ตรงนี้คือ File ID}/edit
// PT05_REPORTS_FOLDER_ID = Folder ID ใน Google Drive สำหรับเก็บไฟล์ PDF รายงานที่สร้างขึ้น
//   วิธีหา: เปิดโฟลเดอร์ใน Google Drive แล้วดู ID จาก URL
//   https://drive.google.com/drive/folders/{ตรงนี้คือ Folder ID}
const PT05_TEMPLATE_FILE_ID = "1E6VTB0bkSGVrP7lSSQqEY3a15tIaMyHEjNoNIMUaXjs";
const PT05_REPORTS_FOLDER_ID = "1e_IJMSCT0y5d2iTzH9YyMXfkOXnNpL07";

// ===== ตั้งค่าสำหรับระบบรายงาน "ปถ.06" =====
// PT06_TEMPLATE_FILE_ID = File ID ของไฟล์ Google Sheets ต้นแบบ (เวอร์ชันแก้ไขล่าสุดที่ผู้ใช้ส่งมาเมื่อ 25 ก.ย. 2569 มีชีตเดียวชื่อ "ปพ.6"
//   โครงสร้างมีคอลัมน์แยกภาคเรียนที่ 1/ภาคเรียนที่ 2/สรุปผลปลายปีในตารางเดียวกัน — ดูรายละเอียดคอมเมนต์ในฟังก์ชัน fillPt06Sheet())
// โฟลเดอร์เก็บ PDF ที่สร้างขึ้น แยกจากโฟลเดอร์ ปถ.05 ตามที่ผู้ใช้ต้องการ — ไม่ได้ hardcode ID ไว้ที่นี่
// เพราะระบบจะสร้างโฟลเดอร์ให้เองอัตโนมัติในการใช้งานครั้งแรก (ดูฟังก์ชัน getPt06ReportsFolderId() ด้านล่าง)
const PT06_TEMPLATE_FILE_ID = "1Txwjtf81EzQVlt5Wx5DWU7e4A4mGBGsx8G6o-K1AxsM";

// ===== ตั้งค่าสำหรับระบบรายงาน "ปถ.12" (อนุบาล) — 6 ต.ค. 2569 =====
// PT12_TEMPLATE_FILE_ID = File ID ของไฟล์ Google Sheets ต้นแบบ ปถ.12 (แปลงจากไฟล์ .xlsx เทมเพลตที่ผู้ใช้ส่งมา มีชีตเดียวชื่อ "ปพ.6")
// *** ต้องอัปโหลดไฟล์เทมเพลตขึ้น Google Drive แล้วเปิดด้วย Google Sheets (ไฟล์ > บันทึกเป็น Google ชีต) จากนั้นนำ File ID มาใส่แทนข้อความด้านล่าง ***
// โฟลเดอร์เก็บ PDF ระบบสร้างให้เองครั้งแรก (ดู getPt12ReportsFolderId())
const PT12_TEMPLATE_FILE_ID = "19uJFtFkphSSJoZ5rD6LREOx1liEzK8dKmCGB5UkLJVM";

/**
 * Action ที่จำกัดให้ใช้ได้เฉพาะบางบทบาทเท่านั้น (นอกเหนือจากนี้ = ใช้ได้ทุกคนที่ login แล้ว)
 * อ้างอิงจาก MENU_CONFIG ฝั่งหน้าเว็บ: เมนูที่เห็นเฉพาะ REGISTRAR/ASSISTANT_REGISTRAR
 * 20 ธ.ค. 2569: ผู้ช่วยนายทะเบียน (ASSISTANT_REGISTRAR) ใช้ได้เฉพาะกลุ่มเมนู "เอกสารทางการศึกษา" (ปถ.01, ปถ.06 + ข้อมูลห้อง/ปีที่หน้านั้นอ่าน)
 * action อื่นของนายทะเบียนทั้งหมดเป็น REGISTRAR เท่านั้น — เพิ่มเมนูเอกสารใหม่ต้องเติม ASSISTANT_REGISTRAR ที่ action ของหน้านั้นด้วย
 */
const ACTION_ROLES = {
  getAcademicYears: ["REGISTRAR"],
  setCurrentAcademicYear: ["REGISTRAR"],
  addAcademicYear: ["REGISTRAR"],
  updateAcademicYear: ["REGISTRAR"],
  deleteAcademicYear: ["REGISTRAR"],
  getSubjects: ["REGISTRAR"],
  addSubject: ["REGISTRAR"],
  addSubjectsBulk: ["REGISTRAR"],
  updateSubject: ["REGISTRAR"],
  deleteSubject: ["REGISTRAR"],
  getCurriculumPageData: ["REGISTRAR"],
  saveCurriculumSubject: ["REGISTRAR"],
  removeCurriculumSubject: ["REGISTRAR"],
  copyCurriculum: ["REGISTRAR"],
  addCurriculumSubjectsBulk: ["REGISTRAR"],
  removeCurriculumSubjectsBulk: ["REGISTRAR"],
  clearCurriculumYear: ["REGISTRAR"],
  getHistoricalEntryPageData: ["REGISTRAR"],
  saveHistoricalResults: ["REGISTRAR"],
  // คุณลักษณะอันพึงประสงค์ + อ่าน คิดวิเคราะห์ เขียน (รายปี): นายทะเบียนบันทึก ครูประจำชั้นดูเฉพาะห้องตนเอง — 25 ธ.ค. 2569
  getYearEvaluationPageData: ["REGISTRAR"],
  saveYearEvaluations: ["REGISTRAR"],
  getHomeroomEvaluationData: ["HOMEROOM_TEACHER"],
  // ตรวจสอบข้อมูลนักเรียน: ครูประจำชั้นตรวจ/ขอแก้เฉพาะห้องตนเอง นายทะเบียนอนุมัติ — 28 ธ.ค. 2569
  getStudentCheckPageData: ["HOMEROOM_TEACHER"],
  saveStudentCheck: ["HOMEROOM_TEACHER"],
  getStudentDataRequests: ["REGISTRAR"],
  reviewStudentDataRequests: ["REGISTRAR"],
  getHistoricalStudentPageData: ["REGISTRAR"],
  getPt01PageData: ["REGISTRAR", "ASSISTANT_REGISTRAR"],
  generatePt01Report: ["REGISTRAR", "ASSISTANT_REGISTRAR"],
  // ปพ.1 (29 ธ.ค. 2569)
  getPp1PageData: ["REGISTRAR", "ASSISTANT_REGISTRAR"],
  getPp1Register: ["REGISTRAR", "ASSISTANT_REGISTRAR"],
  generatePp1Report: ["REGISTRAR", "ASSISTANT_REGISTRAR"],
  cancelPp1Issue: ["REGISTRAR", "ASSISTANT_REGISTRAR"],
  saveHistoricalStudentResults: ["REGISTRAR"],
  getStudents: ["REGISTRAR"],
  addStudent: ["REGISTRAR"],
  addStudentsBulk: ["REGISTRAR"],
  getStudentBulkFieldsData: ["REGISTRAR"], // กำหนดข้อมูลทั้งห้อง/ทั้งชั้น (28 ธ.ค. 2569)
  updateStudentsBulkFields: ["REGISTRAR"],
  updateStudent: ["REGISTRAR"],
  deleteStudent: ["REGISTRAR"],
  getUsers: ["REGISTRAR"],
  getUsersManagePage: ["REGISTRAR"],
  addUserManaged: ["REGISTRAR"],
  updateUserManaged: ["REGISTRAR"],
  setUserPassword: ["REGISTRAR"],
  getHomeroomTeachers: ["REGISTRAR"],
  getClasses: ["REGISTRAR"],
  addClass: ["REGISTRAR"],
  updateClass: ["REGISTRAR"],
  getClassesPageData: ["REGISTRAR"],
  deleteClass: ["REGISTRAR"],
  getEnrollmentsByClass: ["REGISTRAR", "ASSISTANT_REGISTRAR"],
  getEnrollmentsPageData: ["REGISTRAR", "ASSISTANT_REGISTRAR"],
  getEnrollmentStats: ["REGISTRAR", "ASSISTANT_REGISTRAR"],
  getAvailableStudents: ["REGISTRAR"],
  addEnrollment: ["REGISTRAR"],
  addEnrollmentsBulk: ["REGISTRAR"],
  updateEnrollmentNumber: ["REGISTRAR"],
  deleteEnrollment: ["REGISTRAR"],
  getTeachingAssignmentsPageData: ["REGISTRAR"],
  addTeachingAssignment: ["REGISTRAR"],
  addTeachingAssignmentsBulk: ["REGISTRAR"],
  updateTeachingAssignment: ["REGISTRAR"],
  deleteTeachingAssignment: ["REGISTRAR"],
  getGradingPeriods: ["REGISTRAR"],
  setGradingPeriod: ["REGISTRAR"],
  setGradingPeriodManualStatus: ["REGISTRAR"],
  // getGradingPeriodStatus ไม่จำกัดสิทธิ์ไว้โดยตั้งใจ (ทุกบทบาทที่ login แล้วต้องเห็นตัวนับถอยหลังที่ Header ได้)
  // ด้านล่างนี้มี isAssignedToTeach()/เช็คสิทธิ์เจ้าของข้อมูลอยู่ในตัว handler ทุกตัวอยู่แล้ว (ไม่ใช่ช่องโหว่)
  // แต่เพิ่มไว้ใน ACTION_ROLES ด้วยเพื่อ defense-in-depth ให้สอดคล้องกับฝั่งครูประจำชั้น/นายทะเบียนด้านล่าง (27 ก.ย. 2569)
  getGradeSetup: ["SUBJECT_TEACHER"],
  addGradeSubComponent: ["SUBJECT_TEACHER"],
  deleteGradeSubComponent: ["SUBJECT_TEACHER"],
  updateGradeSubComponent: ["SUBJECT_TEACHER"],
  getGradeEntryPageData: ["SUBJECT_TEACHER"],
  saveStudentScores: ["SUBJECT_TEACHER"],
  getFinalizePageData: ["SUBJECT_TEACHER"],
  submitFinalResults: ["SUBJECT_TEACHER"],
  withdrawFinalResults: ["SUBJECT_TEACHER"],
  generateSubjectReport: ["SUBJECT_TEACHER"],
  getHomeroomSummaryPageData: ["HOMEROOM_TEACHER"],
  // ปถ.06 มีอยู่ 2 จุดในระบบ: ฝั่งครูประจำชั้น (เฉพาะห้องตนเอง, ไม่มีโหมดพรีวิวแล้ว) และฝั่งนายทะเบียน (ทุกห้อง/ทุกคนในโรงเรียน)
  getHomeroomStudentReportData: ["HOMEROOM_TEACHER"],
  generateHomeroomStudentReport: ["HOMEROOM_TEACHER"],
  generateHomeroomClassReport: ["HOMEROOM_TEACHER"],
  // ปถ.12 (ครูประจำชั้นอนุบาล อ.1-อ.3): บันทึกคะแนน 4 ด้าน + ความคิดเห็นครูประจำชั้น — 5 ต.ค. 2569
  getPt12PageData: ["HOMEROOM_TEACHER"],
  savePt12Results: ["HOMEROOM_TEACHER"],
  generatePt12StudentReport: ["HOMEROOM_TEACHER"],
  getPt06StudentReportData: ["REGISTRAR", "ASSISTANT_REGISTRAR"],
  generatePt06StudentReport: ["REGISTRAR", "ASSISTANT_REGISTRAR"],
  generatePt06ClassReport: ["REGISTRAR", "ASSISTANT_REGISTRAR"],
  // กิจกรรมพัฒนาผู้เรียนไม่มีครูประจำวิชาโดยตรง นายทะเบียน/ผู้ช่วยนายทะเบียนเป็นผู้บันทึกผลแทนทั้งระดับชั้น (26 ก.ย. 2569)
  getActivityResultsPageData: ["REGISTRAR"],
  getActivityResultMatrix: ["REGISTRAR"],
  saveActivityResultsBulk: ["REGISTRAR"],
  // "รายงานสรุปผู้บริหาร" อ่านอย่างเดียว ยังไม่มีปุ่มอนุมัติผลการเรียนระดับสถานศึกษา (จะทำในอนาคต) — 27 ก.ย. 2569
  getDirectorReportData: ["DIRECTOR"],
  // หน้าแรกนายทะเบียน: กำกับติดตามความคืบหน้าการบันทึกคะแนนของครูประจำวิชาทุกคน (อ่านอย่างเดียว) — 5 ต.ค. 2569
  getRegistrarTeacherProgressOverview: ["REGISTRAR"],
  getTeacherProgressDetail: ["REGISTRAR"],
  // โหลดข้อมูลหลายห้อง/วิชาของครูล่วงหน้าในคำขอเดียว (อ่านอย่างเดียว) — สิทธิ์ของแต่ละรายการตรวจแยกใน handleBatch — 8 ต.ค. 2569
  batch: ["SUBJECT_TEACHER", "HOMEROOM_TEACHER"],
};

/**
 * ===== โหลดข้อมูลล่วงหน้าแบบชุด (8 ต.ค. 2569) =====
 * ให้หน้าเว็บของครูขอข้อมูลหน้าจอหลายชุด (เช่น ทุกวิชา x ห้องที่ตนสอน) ในคำขอเดียว เพื่อเก็บไว้ในเบราว์เซอร์ให้เลือกแล้วขึ้นทันที
 * - อนุญาตเฉพาะ action แบบ "อ่านอย่างเดียว" ที่อยู่ในรายการด้านล่างเท่านั้น (ห้ามบันทึก/ลบ/ซ้อน batch)
 * - แต่ละรายการตรวจสิทธิ์ Role ของ action นั้นตาม ACTION_ROLES และให้ handler เดิมตรวจสิทธิ์เจ้าของข้อมูลเองเหมือนเรียกปกติ
 *   (userId ถูกเขียนทับด้วยผู้ใช้จริงจาก session เสมอ ครูจึงขอข้อมูลของวิชา/ห้องที่ไม่ได้สอนไม่ได้)
 * body.calls = [{ key, action, payload }] สูงสุด 25 รายการ ถ้าใช้เวลานานเกินกำหนดจะข้ามรายการที่เหลือ (ฝั่งเว็บค่อยขอใหม่ทีหลังได้)
 */
const BATCH_ALLOWED_ACTIONS = {
  getTeacherSubjectsPageData: (b) => handleGetTeacherSubjectsPageData(b.userId),
  getGradeSetup: (b) => handleGetGradeSetup(b),
  getGradeEntryPageData: (b) => handleGetGradeEntryPageData(b),
  getFinalizePageData: (b) => handleGetFinalizePageData(b),
  getHomeroomSummaryPageData: (b) => handleGetHomeroomSummaryPageData(b),
  getPt12PageData: (b) => handleGetPt12PageData(b),
};
const BATCH_MAX_CALLS = 25;
const BATCH_MAX_MS = 25000;

function handleBatch(body) {
  const calls = Array.isArray(body.calls) ? body.calls : [];
  if (calls.length === 0) return { status: "error", message: "ไม่มีรายการที่ต้องการโหลด" };
  if (calls.length > BATCH_MAX_CALLS) {
    return { status: "error", message: "โหลดพร้อมกันได้ไม่เกิน " + BATCH_MAX_CALLS + " รายการต่อครั้ง" };
  }

  const startedAt = Date.now();
  const perfItems = []; // เวลาของแต่ละรายการในชุด (ใช้ใน log [perf] ของ doPost)
  const results = calls.map((call) => {
    const itemStart = Date.now();
    const key = call && call.key !== undefined ? call.key : null;
    const action = call ? call.action : "";
    const fn = BATCH_ALLOWED_ACTIONS[action];
    if (!fn) return { key: key, result: { status: "error", message: "action นี้ไม่อนุญาตให้โหลดแบบชุด: " + action } };

    if (Date.now() - startedAt > BATCH_MAX_MS) {
      return { key: key, result: { status: "error", skipped: true, message: "ข้ามเนื่องจากใช้เวลานาน" } };
    }

    const requiredRoles = ACTION_ROLES[action];
    if (requiredRoles && !hasAnyRole(body.userId, requiredRoles)) {
      return { key: key, result: { status: "error", message: "คุณไม่มีสิทธิ์ใช้งานฟังก์ชันนี้" } };
    }

    try {
      const subBody = Object.assign({}, call.payload || {}, { action: action, userId: body.userId, token: body.token });
      const itemResult = fn(subBody);
      perfItems.push(action + ":" + (Date.now() - itemStart));
      return { key: key, result: itemResult };
    } catch (err) {
      perfItems.push(action + ":" + (Date.now() - itemStart) + "(error)");
      return { key: key, result: { status: "error", message: "เกิดข้อผิดพลาดในระบบ: " + err.message } };
    }
  });

  return { status: "success", data: { results: results }, perfDetail: calls.length + " รายการ " + perfItems.join(", ") };
}

/**
 * ตรวจว่าข้อมูลที่ส่งมา (ทุกชั้นของ object/array) มีข้อความที่หน้าตาเป็นแท็ก HTML หรือไม่ เช่น <script>, </div>, <img ...>
 * ข้อความทั่วไปที่มี < หรือ > เช่น "ก < ข" ไม่ถูกบล็อก (ต้องมี < ตามด้วยตัวอักษร / ! ทันที)
 */
function containsHtmlTag(value, depth) {
  if (depth > 6 || value === null || value === undefined) return false;
  if (typeof value === "string") return /<[a-zA-Z\/!?]/.test(value);
  if (Array.isArray(value)) return value.some((v) => containsHtmlTag(v, depth + 1));
  if (typeof value === "object") {
    return Object.keys(value).some((k) => containsHtmlTag(value[k], depth + 1));
  }
  return false;
}

/**
 * จุดรับคำขอทั้งหมดจากฝั่งเว็บ (POST)
 * body ที่ส่งมาจะมี field "action" เป็นตัวกำหนดว่าจะให้ทำอะไร
 *
 * ทุก action ยกเว้น "login" ต้องแนบ "token" (ได้จากตอน login สำเร็จ) มาด้วยเสมอ
 * ถ้า token ไม่ถูกต้อง/หมดอายุ จะถูกปฏิเสธก่อนเข้าสู่ handler ใดๆ ทั้งสิ้น
 * และ body.userId จะถูกเขียนทับด้วยรหัสผู้ใช้งานจริงจาก session เสมอ
 * เพื่อป้องกันการปลอมค่า userId มาจากฝั่ง client
 *
 * action ที่อยู่ใน ACTION_ROLES ต้องมีบทบาทตรงตามที่กำหนดเท่านั้นจึงจะเรียกได้
 * (เช่น getStudents/addStudent ต้องเป็น REGISTRAR หรือ ASSISTANT_REGISTRAR เท่านั้น)
 */
// ไฟล์บันทึกคำขอที่ช้า (แยกจากฐานข้อมูลหลัก) — 12 ธ.ค. 2569 ปิดได้โดยตั้ง PERF_LOG_MIN_MS เป็น Infinity
const PERF_LOG_SPREADSHEET_ID = "1o4HnJ9NDMvGvm1awyTTOoIK-3vhA5VKoFg_wWvR8QJQ";
const PERF_LOG_MIN_MS = 5000;

// เวลาที่ใช้อ่านชีตแต่ละส่วนภายในคำขอเดียว (รวมตามชื่อ) ใช้ประกอบ log [perf] — 12 ธ.ค. 2569
let PERF_MARKS = null;
function perfMark(label, startedAt) {
  try {
    if (!PERF_MARKS) return;
    const m = PERF_MARKS[label] || (PERF_MARKS[label] = { n: 0, ms: 0 });
    m.n++;
    m.ms += Date.now() - startedAt;
  } catch (e) {
    // ห้ามทำให้คำขอล้ม
  }
}
function perfMarksText() {
  if (!PERF_MARKS) return "";
  return Object.keys(PERF_MARKS)
    .map((k) => k + (PERF_MARKS[k].n > 1 ? "x" + PERF_MARKS[k].n : "") + ":" + PERF_MARKS[k].ms)
    .join(", ");
}

function doPost(e) {
  let result;
  // จับเวลาทุกคำขอ แสดงใน Apps Script > การเรียกใช้ (Executions) เพื่อหาว่าคำขอไหนช้า — 12 ธ.ค. 2569
  const perfStart = Date.now();
  PERF_MARKS = {};
  REQUEST_JSON_MEMO = {}; // เริ่มว่างทุกคำขอ ไม่ค้างข้ามคำขอ
  SCORE_STORE_MEMO = {}; // ชีตคะแนนที่เปิดแล้วในคำขอนี้
  SCORE_INDEX_ALLOWED = false; // เปิดเฉพาะ action อ่านอย่างเดียวที่อนุญาต (ตั้งด้านล่างหลังรู้ชื่อ action)
  let perfAction = "";
  let perfUser = "";

  try {
    const body = JSON.parse(e.postData.contents);
    const action = body.action;
    perfAction = String(action || "");
    SCORE_INDEX_ALLOWED = SCORE_INDEX_ACTIONS[action] === true;

    // กันการฝังแท็ก HTML/สคริปต์ในข้อมูลที่บันทึก (เช่น ชื่อ, ความเห็น) เพราะหน้าเว็บแสดงข้อมูลผ่าน innerHTML — 8 ต.ค. 2569
    if (action !== "login" && containsHtmlTag(body, 0)) {
      return ContentService
        .createTextOutput(JSON.stringify({
          status: "error",
          message: "ข้อมูลมีอักขระที่ไม่อนุญาต (แท็ก HTML เช่น <script>) กรุณาตรวจสอบและลบออกก่อนบันทึก",
        }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action !== "login") {
      const session = verifySession(body.token);
      if (!session.valid) {
        return ContentService
          .createTextOutput(JSON.stringify({
            status: "error",
            message: "เซสชันหมดอายุ หรือยังไม่ได้เข้าสู่ระบบ กรุณาเข้าสู่ระบบใหม่",
            sessionExpired: true,
          }))
          .setMimeType(ContentService.MimeType.JSON);
      }
      body.userId = session.userId;
      perfUser = String(session.userId || "");

      const requiredRoles = ACTION_ROLES[action];
      if (requiredRoles && !hasAnyRole(body.userId, requiredRoles)) {
        return ContentService
          .createTextOutput(JSON.stringify({
            status: "error",
            message: "คุณไม่มีสิทธิ์ใช้งานฟังก์ชันนี้",
          }))
          .setMimeType(ContentService.MimeType.JSON);
      }
    }

    switch (action) {
      case "login":
        result = handleLogin(body.username, body.password);
        break;
      case "logout":
        result = handleLogout(body);
        break;
      case "getAcademicYears":
        result = handleGetAcademicYears();
        break;
      case "setCurrentAcademicYear":
        result = handleSetCurrentAcademicYear(body.academicYearId);
        break;
      case "addAcademicYear":
        result = handleAddAcademicYear(body);
        break;
      case "updateAcademicYear":
        result = handleUpdateAcademicYear(body);
        break;
      case "deleteAcademicYear":
        result = handleDeleteAcademicYear(body);
        break;
      case "getSubjects":
        result = handleGetSubjects();
        break;
      case "addSubject":
        result = handleAddSubject(body);
        break;
      case "addSubjectsBulk":
        result = handleAddSubjectsBulk(body);
        break;
      case "updateSubject":
        result = handleUpdateSubject(body);
        break;
      case "deleteSubject":
        result = handleDeleteSubject(body);
        break;
      case "getCurriculumPageData":
        result = handleGetCurriculumPageData(body);
        break;
      case "saveCurriculumSubject":
        result = handleSaveCurriculumSubject(body);
        break;
      case "removeCurriculumSubject":
        result = handleRemoveCurriculumSubject(body);
        break;
      case "copyCurriculum":
        result = handleCopyCurriculum(body);
        break;
      case "addCurriculumSubjectsBulk":
        result = handleAddCurriculumSubjectsBulk(body);
        break;
      case "removeCurriculumSubjectsBulk":
        result = handleRemoveCurriculumSubjectsBulk(body);
        break;
      case "clearCurriculumYear":
        result = handleClearCurriculumYear(body);
        break;
      case "getHistoricalEntryPageData":
        result = handleGetHistoricalEntryPageData(body);
        break;
      case "saveHistoricalResults":
        result = handleSaveHistoricalResults(body);
        break;
      case "getYearEvaluationPageData":
        result = handleGetYearEvaluationPageData(body);
        break;
      case "saveYearEvaluations":
        result = handleSaveYearEvaluations(body);
        break;
      case "getHomeroomEvaluationData":
        result = handleGetHomeroomEvaluationData(body);
        break;
      case "getStudentCheckPageData":
        result = handleGetStudentCheckPageData(body);
        break;
      case "saveStudentCheck":
        result = handleSaveStudentCheck(body);
        break;
      case "getStudentDataRequests":
        result = handleGetStudentDataRequests();
        break;
      case "reviewStudentDataRequests":
        result = handleReviewStudentDataRequests(body);
        break;
      case "getHistoricalStudentPageData":
        result = handleGetHistoricalStudentPageData(body);
        break;
      case "getPt01PageData":
        result = handleGetPt01PageData(body);
        break;
      case "generatePt01Report":
        result = handleGeneratePt01Report(body);
        break;
      case "getPp1PageData":
        result = handleGetPp1PageData();
        break;
      case "getPp1Register":
        result = handleGetPp1Register();
        break;
      case "generatePp1Report":
        result = handleGeneratePp1Report(body);
        break;
      case "cancelPp1Issue":
        result = handleCancelPp1Issue(body);
        break;
      case "saveHistoricalStudentResults":
        result = handleSaveHistoricalStudentResults(body);
        break;
      case "getStudents":
        result = handleGetStudents();
        break;
      case "addStudent":
        result = handleAddStudent(body);
        break;
      case "addStudentsBulk":
        result = handleAddStudentsBulk(body);
        break;
      case "getStudentBulkFieldsData":
        result = handleGetStudentBulkFieldsData();
        break;
      case "updateStudentsBulkFields":
        result = handleUpdateStudentsBulkFields(body);
        break;
      case "updateStudent":
        result = handleUpdateStudent(body);
        break;
      case "deleteStudent":
        result = handleDeleteStudent(body);
        break;
      case "getUsers":
        result = handleGetUsers();
        break;
      case "getUsersManagePage":
        result = handleGetUsersManagePage();
        break;
      case "addUserManaged":
        result = handleAddUserManaged(body);
        break;
      case "updateUserManaged":
        result = handleUpdateUserManaged(body);
        break;
      case "setUserPassword":
        result = handleSetUserPassword(body);
        break;
      case "getHomeroomTeachers":
        result = handleGetHomeroomTeachers();
        break;
      case "getDashboardData":
        result = handleGetDashboardData(body);
        break;
      case "getClasses":
        result = handleGetClasses();
        break;
      case "addClass":
        result = handleAddClass(body);
        break;
      case "updateClass":
        result = handleUpdateClass(body);
        break;
      case "getClassesPageData":
        result = handleGetClassesPageData();
        break;
      case "deleteClass":
        result = handleDeleteClass(body);
        break;
      case "getEnrollmentsByClass":
        result = handleGetEnrollmentsByClass(body.classId);
        break;
      case "getEnrollmentsPageData":
        result = handleGetEnrollmentsPageData();
        break;
      case "getEnrollmentStats":
        result = handleGetEnrollmentStats();
        break;
      case "getAvailableStudents":
        result = handleGetAvailableStudents(body.academicYearId);
        break;
      case "addEnrollment":
        result = handleAddEnrollment(body);
        break;
      case "addEnrollmentsBulk":
        result = handleAddEnrollmentsBulk(body);
        break;
      case "updateEnrollmentNumber":
        result = handleUpdateEnrollmentNumber(body);
        break;
      case "deleteEnrollment":
        result = handleDeleteEnrollment(body.enrollmentId);
        break;
      case "getTeachingAssignmentsPageData":
        result = handleGetTeachingAssignmentsPageData();
        break;
      case "addTeachingAssignment":
        result = handleAddTeachingAssignment(body);
        break;
      case "addTeachingAssignmentsBulk":
        result = handleAddTeachingAssignmentsBulk(body);
        break;
      case "updateTeachingAssignment":
        result = handleUpdateTeachingAssignment(body);
        break;
      case "deleteTeachingAssignment":
        result = handleDeleteTeachingAssignment(body);
        break;
      case "getTeacherSubjectsPageData":
        result = handleGetTeacherSubjectsPageData(body.userId);
        break;
      case "getGradeSetup":
        result = handleGetGradeSetup(body);
        break;
      case "addGradeSubComponent":
        result = handleAddGradeSubComponent(body);
        break;
      case "deleteGradeSubComponent":
        result = handleDeleteGradeSubComponent(body);
        break;
      case "updateGradeSubComponent":
        result = handleUpdateGradeSubComponent(body);
        break;
      case "getGradeEntryPageData":
        result = handleGetGradeEntryPageData(body);
        break;
      case "saveStudentScores":
        result = handleSaveStudentScores(body);
        break;
      case "getFinalizePageData":
        result = handleGetFinalizePageData(body);
        break;
      case "submitFinalResults":
        result = handleSubmitFinalResults(body);
        break;
      case "withdrawFinalResults":
        result = handleWithdrawFinalResults(body);
        break;
      case "generateSubjectReport":
        result = handleGenerateSubjectReport(body);
        break;
      case "getGradingPeriods":
        result = handleGetGradingPeriods();
        break;
      case "setGradingPeriod":
        result = handleSetGradingPeriod(body);
        break;
      case "setGradingPeriodManualStatus":
        result = handleSetGradingPeriodManualStatus(body);
        break;
      case "getGradingPeriodStatus":
        result = handleGetGradingPeriodStatus();
        break;
      case "getHomeroomSummaryPageData":
        result = handleGetHomeroomSummaryPageData(body);
        break;
      case "getHomeroomStudentReportData":
        result = handleGetHomeroomStudentReportData(body);
        break;
      case "generateHomeroomStudentReport":
        result = handleGenerateHomeroomStudentReport(body);
        break;
      case "generateHomeroomClassReport":
        result = handleGenerateHomeroomClassReport(body);
        break;
      case "getPt12PageData":
        result = handleGetPt12PageData(body);
        break;
      case "savePt12Results":
        result = handleSavePt12Results(body);
        break;
      case "generatePt12StudentReport":
        result = handleGeneratePt12StudentReport(body);
        break;
      case "getPt06StudentReportData":
        result = handleGetPt06StudentReportData(body);
        break;
      case "generatePt06StudentReport":
        result = handleGeneratePt06StudentReport(body);
        break;
      case "generatePt06ClassReport":
        result = handleGeneratePt06ClassReport(body);
        break;
      case "getActivityResultsPageData":
        result = handleGetActivityResultsPageData();
        break;
      case "getActivityResultMatrix":
        result = handleGetActivityResultMatrix(body);
        break;
      case "saveActivityResultsBulk":
        result = handleSaveActivityResultsBulk(body);
        break;
      case "getDirectorReportData":
        result = handleGetDirectorReportData(body);
        break;
      case "getRegistrarTeacherProgressOverview":
        result = handleGetRegistrarTeacherProgressOverview(body);
        break;
      case "getTeacherProgressDetail":
        result = handleGetTeacherProgressDetail(body);
        break;
      case "batch":
        result = handleBatch(body);
        break;

      default:
        result = { status: "error", message: "ไม่รู้จัก action นี้: " + action };
    }
  } catch (err) {
    result = { status: "error", message: "เกิดข้อผิดพลาดในระบบ: " + err.message };
  }

  // ส่งตารางที่ถูกแก้ในคำขอนี้ไปสำเนา Supabase ทันที (ระยะ 2.4 — 18 ธ.ค. 2569) ไม่โยน error
  if (typeof SB_flushDirtyTables === "function") SB_flushDirtyTables(perfAction, result);
  // ส่งไปสำเนาไม่สำเร็จ -> บอกหน้าเว็บให้พักทางด่วนชั่วคราว (ฟิลด์เสริม หน้าเว็บเดิมไม่ได้ใช้ ไม่กระทบ)
  if (typeof SB_wasStale === "function" && SB_wasStale() && result && typeof result === "object") result._sbStale = true;

  // เอา perfDetail ออกจากผลลัพธ์ก่อนเสมอ (ข้อมูลภายใน ไม่ส่งกลับหน้าเว็บ)
  let batchDetail = "";
  if (result && result.perfDetail !== undefined) {
    batchDetail = String(result.perfDetail);
    delete result.perfDetail;
  }
  try {
    const perfMs = Date.now() - perfStart;
    const marks = perfMarksText();
    const perfDetail = batchDetail + (marks ? " || " + marks : "");
    Logger.log(
      "[perf] " + perfAction + " " + perfMs + " ms" +
        (perfUser ? " user=" + perfUser : "") +
        (result && result.status !== "success" ? " status=" + result.status : "") +
        (perfDetail ? " | " + perfDetail : "")
    );
    // คำขอที่ช้าเกิน PERF_LOG_MIN_MS -> บันทึกลงไฟล์แยก WScore_PerfLog (ไม่ใช่ฐานข้อมูลหลัก) ใช้วิเคราะห์ความเร็ว
    if (perfMs >= PERF_LOG_MIN_MS) {
      SpreadsheetApp.openById(PERF_LOG_SPREADSHEET_ID)
        .getSheets()[0]
        .appendRow([new Date(), perfAction, perfMs, perfUser, result ? String(result.status || "") : "", perfDetail.slice(0, 2000)]);
    }
  } catch (logErr) {
    // การจับเวลา/บันทึก log ต้องไม่ทำให้คำขอล้มเหลวเด็ดขาด
  }

  return ContentService
    .createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * แปลงข้อมูลจาก Sheet ให้เป็น Array of Object โดยใช้แถวที่ 1 เป็นหัวคอลัมน์
 * (ข้ามแถวคำอธิบาย/ตัวอย่างข้อมูลของไฟล์ต้นแบบ ถ้ามีให้ลบออกจาก Sheet จริงก่อนใช้งาน)
 */
function getSheetData(sheetName) {
  const perfT = Date.now();
  const sheet = SS.getSheetByName(sheetName);
  if (!sheet) throw new Error("ไม่พบ Sheet ชื่อ: " + sheetName);

  const values = sheet.getDataRange().getValues();
  perfMark("read:" + sheetName, perfT);
  const headers = values[0];
  const rows = values.slice(1);

  return rows
    .filter((row) => row.some((cell) => cell !== "" && cell !== null))
    .map((row) => {
      const obj = {};
      headers.forEach((header, i) => {
        obj[header] = row[i];
      });
      return obj;
    });
}

// ===== ตัวกลางเลือกชีตคะแนน (Score Store Router) — 17 ธ.ค. 2569 =====
// แผน: แยกคะแนนเป็นไฟล์ต่อปีการศึกษา + ชีตต่อระดับชั้น (ดู claude/scores-partition-plan.md)
// สวิตช์ปิด (false) = ใช้ชีต StudentScores เดิมในไฟล์หลักเหมือนเดิมทุกประการ
// สวิตช์เปิด (true) = อ่าน/เขียนตามตารางตั้งค่าใน Script Properties "SCORE_STORES" (JSON array ของ
//   { StoreKey, AcademicYearID, GradeLevel, SpreadsheetID, SheetName }) — สร้างโดย ScoresMigration.js ไม่แตะไฟล์หลัก
//   ห้อง -> (ปี, ระดับชั้น) จากชีต Classes -> ชีตคะแนนของห้องนั้น
//   เลข ScoreID ใหม่มาจากตัวนับกลาง SCORE_ID_SEQ (Script Properties) ภายใต้ script lock ของการบันทึก
const SCORES_PARTITION_ENABLED = true;
let SCORE_STORE_MEMO = null;

function getLegacyScoreStore() {
  return { key: "", sfx: "", label: "StudentScores", sheet: SS.getSheetByName("StudentScores") };
}

function getScoreStoreConfigs() {
  if (SCORE_STORE_MEMO && SCORE_STORE_MEMO.__configs) return SCORE_STORE_MEMO.__configs;
  const raw = PropertiesService.getScriptProperties().getProperty("SCORE_STORES");
  const list = raw ? JSON.parse(raw) : [];
  const configs = list.filter((r) => r && String(r.StoreKey || "").trim() !== "");
  if (SCORE_STORE_MEMO) SCORE_STORE_MEMO.__configs = configs;
  return configs;
}

function openScoreStore(cfg) {
  const key = String(cfg.StoreKey).trim();
  if (SCORE_STORE_MEMO && SCORE_STORE_MEMO[key]) return SCORE_STORE_MEMO[key];
  const perfTo = Date.now();
  const sheet = SpreadsheetApp.openById(String(cfg.SpreadsheetID).trim()).getSheetByName(String(cfg.SheetName).trim());
  if (!sheet) throw new Error("ไม่พบชีตคะแนน " + cfg.SheetName + " (" + key + ")");
  perfMark("openStore", perfTo);
  const store = { key: key, sfx: "@" + key, label: String(cfg.SheetName).trim() + " [" + key + "]", sheet: sheet };
  if (SCORE_STORE_MEMO) SCORE_STORE_MEMO[key] = store;
  return store;
}

function getAllScoreStores() {
  return getScoreStoreConfigs().map(openScoreStore);
}

// ชีตคะแนนของห้อง (คืน null ถ้าไม่พบห้องหรือยังไม่ได้ตั้งค่าชีตสำหรับปี/ระดับชั้นนั้น)
function getScoreStoreForClass(classId) {
  if (!SCORES_PARTITION_ENABLED) return getLegacyScoreStore();
  const cls = getCachedSheetData("Classes", 1800).find((c) => String(c.ClassID) === String(classId));
  if (!cls) return null;
  const cfg = getScoreStoreConfigs().find(
    (r) =>
      String(r.AcademicYearID).trim() === String(cls.AcademicYearID).trim() &&
      String(r.GradeLevel).trim() === String(cls.GradeLevel).trim()
  );
  return cfg ? openScoreStore(cfg) : null;
}

// ชีตที่ต้องค้นตามเงื่อนไข: มีห้อง -> ชีตของห้องนั้น (ถ้าหาห้องไม่เจอ ค้นทุกชีตเพื่อไม่ให้ข้อมูลตกหล่น); ไม่มีห้อง -> ทุกชีต
function getScoreStoresForCriteria(criteria) {
  if (criteria && criteria.ClassID !== undefined) {
    const st = getScoreStoreForClass(criteria.ClassID);
    if (st) return [st];
  }
  return getAllScoreStores();
}

// จองเลข ScoreID สำหรับแถวใหม่ count แถว (เรียกภายใน script lock ของการบันทึกเท่านั้น)
// สวิตช์ปิด = ต่อจากเลขสูงสุดในชีตเดิม (เหมือนเดิม)
function allocateScoreIdStart(count, localMax) {
  if (!SCORES_PARTITION_ENABLED) return localMax + 1;
  const props = PropertiesService.getScriptProperties();
  const cur = Number(props.getProperty("SCORE_ID_SEQ"));
  if (!(cur > 0)) throw new Error("ยังไม่ได้ตั้งค่าเลขรหัสคะแนน (SCORE_ID_SEQ) กรุณาติดต่อผู้ดูแลระบบ");
  const start = Math.max(cur, localMax) + 1;
  props.setProperty("SCORE_ID_SEQ", String(start + count - 1));
  return start;
}

/**
 * ค้นหาแถวของ StudentScores ตามเงื่อนไข (เทียบแบบข้อความ) โดยอ่านเฉพาะคอลัมน์ที่ใช้กรองก่อน แล้วค่อยอ่านเฉพาะแถวที่ตรงเงื่อนไข
 * แทนการอ่านทั้งชีตทุกครั้ง (ชีตคะแนนโตตามจำนวนนักเรียน x วิชา x ช่องคะแนน จึงเป็นตัวถ่วงความเร็วหลัก) — 8 ต.ค. 2569
 * criteria เช่น { ClassID: "C1", SubjectID: "SB1", AcademicYearID: "AY2569", Semester: 1 }
 * countOnly = true จะคืนเฉพาะจำนวนแถว (ไม่อ่านแถวจริง) คืนค่ารูปแบบเดียวกับ getSheetData() คือ array ของ object ตามหัวคอลัมน์
 */
function getStudentScoresWhere(criteria, countOnly) {
  // 17 ธ.ค. 2569: ตัวกลางเลือกชีตคะแนน — สวิตช์ปิด = ชีต StudentScores เดิม (ทำงานเหมือนเดิมทุกประการ)
  if (!SCORES_PARTITION_ENABLED) return getStudentScoresWhereInStore(getLegacyScoreStore(), criteria, countOnly);
  const stores = getScoreStoresForCriteria(criteria);
  if (countOnly) {
    let total = 0;
    stores.forEach((st) => (total += getStudentScoresWhereInStore(st, criteria, true)));
    return total;
  }
  let all = [];
  stores.forEach((st) => (all = all.concat(getStudentScoresWhereInStore(st, criteria, false))));
  return all;
}

function getStudentScoresWhereInStore(store, criteria, countOnly) {
  const perfT = Date.now();
  const sheet = store.sheet;
  if (!sheet) throw new Error("ไม่พบ Sheet ชื่อ: " + store.label);
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return countOnly ? 0 : [];

  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const keys = Object.keys(criteria);
  const keyIdx = keys.map((k) => {
    const idx = headers.indexOf(k);
    if (idx === -1) throw new Error("ไม่พบคอลัมน์ " + k + " ในชีต " + store.label);
    return idx;
  });

  // 12 ธ.ค. 2569: ใช้ "สารบัญแถวคะแนน" เฉพาะคำขออ่านอย่างเดียวที่อนุญาต (SCORE_INDEX_ACTIONS) และไม่ใช่การนับ
  // คำขอที่มีการเขียน/ตัดสินผล/นับเพื่อกันการลบ จะไม่ผ่านทางนี้เลย (ใช้วิธีอ่านสดด้านล่างเหมือนเดิม)
  if (!countOnly && SCORE_INDEX_ALLOWED) {
    const viaIndex = tryScoresWhereViaIndex(sheet, headers, lastRow, lastCol, criteria, keys, store.sfx);
    if (viaIndex) return viaIndex;
  }

  // 12 ธ.ค. 2569: อ่านคอลัมน์ที่ใช้กรองเป็น "ช่วงเดียว" ครั้งเดียว (เดิมอ่านแยกทีละคอลัมน์ วัดจริงใช้ ~10 วินาที/คอลัมน์
  // เพราะชีตใหญ่ ต้นทุนอยู่ที่จำนวนแถว ไม่ใช่จำนวนคอลัมน์)
  const kMin = Math.min.apply(null, keyIdx);
  const kMax = Math.max.apply(null, keyIdx);
  const keyBlock = sheet.getRange(2, kMin + 1, lastRow - 1, kMax - kMin + 1).getValues();
  const keyOffsets = keyIdx.map((idx) => idx - kMin);
  perfMark("scoresWhere.cols(" + keys.join("+") + ")", perfT);
  const perfT2 = Date.now();

  const wanted = keys.map((k) => String(criteria[k]));
  const matchedRows = []; // เลขแถวจริงในชีต
  for (let r = 0; r < lastRow - 1; r++) {
    let ok = true;
    const blockRow = keyBlock[r];
    for (let c = 0; c < keys.length; c++) {
      if (String(blockRow[keyOffsets[c]]) !== wanted[c]) {
        ok = false;
        break;
      }
    }
    if (ok) matchedRows.push(r + 2);
  }
  perfMark("scoresWhere.scan", perfT2);
  if (countOnly) return matchedRows.length;
  if (matchedRows.length === 0) return [];
  const perfT3 = Date.now();

  // รวมแถวที่ติดกันเป็นช่วง อ่านครั้งละช่วง (ถ้ากระจัดกระจายมากเกินไปจะอ่านทั้งก้อนครั้งเดียวแทน เพื่อไม่ให้เรียก API มากเกิน)
  const runs = [];
  let start = matchedRows[0];
  let prev = start;
  for (let i = 1; i < matchedRows.length; i++) {
    if (matchedRows[i] === prev + 1) {
      prev = matchedRows[i];
    } else {
      runs.push([start, prev]);
      start = matchedRows[i];
      prev = start;
    }
  }
  runs.push([start, prev]);

  const toObj = (row) => {
    const obj = {};
    headers.forEach((h, i) => (obj[h] = row[i]));
    return obj;
  };

  if (runs.length > 60) {
    const first = matchedRows[0];
    const last = matchedRows[matchedRows.length - 1];
    const block = sheet.getRange(first, 1, last - first + 1, lastCol).getValues();
    const matchedSet = {};
    matchedRows.forEach((n) => (matchedSet[n] = true));
    const out = [];
    block.forEach((row, i) => {
      if (matchedSet[first + i] === true) out.push(toObj(row));
    });
    perfMark("scoresWhere.rows(block)", perfT3);
    return out;
  }

  const out = [];
  runs.forEach((run) => {
    sheet
      .getRange(run[0], 1, run[1] - run[0] + 1, lastCol)
      .getValues()
      .forEach((row) => out.push(toObj(row)));
  });
  perfMark("scoresWhere.rows(" + runs.length + "runs)", perfT3);
  return out;
}

// ===== สารบัญแถวคะแนน (Score Row Index) — 12 ธ.ค. 2569 =====
// จดว่าแถวคะแนนของแต่ละ ห้อง|วิชา|ปี|ภาค อยู่แถวไหนของชีต StudentScores เก็บในแคชแบบบีบอัด
// ความปลอดภัย:
//  1) ใช้เฉพาะคำขออ่านอย่างเดียวใน SCORE_INDEX_ACTIONS (บันทึก/ส่งผล/ถอนผล/นับก่อนลบ ไม่ใช้สารบัญ)
//  2) สารบัญผูกกับ "รหัสรุ่นคะแนน" (ss_ver) ที่เปลี่ยนทุกครั้งที่ระบบเพิ่ม/ลบแถวคะแนน และผูกกับจำนวนแถวของชีต
//  3) ทุกแถวที่อ่านผ่านสารบัญถูกตรวจซ้ำว่า ห้อง/วิชา/ปี/ภาค ตรงจริง ถ้าไม่ตรงแม้แถวเดียว ทิ้งสารบัญแล้วอ่านแบบเดิม
//  4) สารบัญหมดอายุใน SCORE_INDEX_TTL วินาที (กันกรณีมีคนแก้รหัสในชีตด้วยมือ)
let SCORE_INDEX_ALLOWED = false;
const SCORE_INDEX_ACTIONS = {
  getGradeEntryPageData: true,
  getFinalizePageData: true,
  getTeacherProgressDetail: true,
  generateSubjectReport: true,
  batch: true,
  // เพิ่ม 12 ธ.ค. 2569 (ทุกตัวอ่านอย่างเดียว ตรวจแล้วไม่มีการเขียน StudentScores/FinalResults/SemesterSubmissions)
  getDashboardData: true,
  getRegistrarTeacherProgressOverview: true,
  getHomeroomStudentReportData: true,
  getPt06StudentReportData: true,
  generateHomeroomStudentReport: true,
  generateHomeroomClassReport: true,
  generatePt06StudentReport: true,
  generatePt06ClassReport: true,
};
const SCORE_INDEX_STU_CACHE_KEY = "ss_index_stu"; // สารบัญย่อย: ห้อง|รหัสนักเรียน -> ช่วงแถว
const SCORE_INDEX_TTL = 10800; // 17 ธ.ค. 2569: 10 นาที -> 3 ชม. (ชีตคะแนนแยกไฟล์แล้ว ไม่มีใครแก้มือ; ยังตรวจรุ่น/จำนวนแถว/ScoreID แถวสุดท้ายทุกครั้ง)
const SCORE_INDEX_MERGE_GAP = 1500; // อ่านแถวเกินมาได้ไม่เกินเท่านี้ต่อช่องว่าง (อ่านแถวถูกกว่าการเรียกอ่านเพิ่มอีกครั้งมาก)
const SCORE_INDEX_CACHE_KEY = "ss_index";
const SCORE_INDEX_KEY_COLS = ["ClassID", "SubjectID", "AcademicYearID", "Semester"];

// sfx = ส่วนต่อท้ายชื่อแคชของแต่ละชีตคะแนน ("" = ชีต StudentScores เดิม, "@<StoreKey>" = ชีตคะแนนที่แยกแล้ว)
function getScoresVersion(cache, sfx) {
  const verKey = "ss_ver" + (sfx || "");
  let v = cache.get(verKey);
  if (!v) {
    v = Utilities.getUuid();
    cache.put(verKey, v, 21600);
  }
  return v;
}

// เรียกทุกครั้งหลังมีการ "เพิ่มหรือลบแถว" ในชีต StudentScores (ทำให้สารบัญเดิมใช้ไม่ได้ทันที)
function bumpScoresVersion(sfx) {
  try {
    CacheService.getScriptCache().put("ss_ver" + (sfx || ""), Utilities.getUuid(), 21600);
  } catch (err) {
    // ถ้าล้มเหลว สารบัญยังถูกตรวจด้วยจำนวนแถว + ตรวจซ้ำทุกแถว + หมดอายุเอง
  }
}

// หลังบันทึกคะแนนที่ "เพิ่มแถวต่อท้ายอย่างเดียว" (ไม่มีการลบ) ภายใต้ script lock:
// ต่อท้ายสารบัญเดิมด้วยแถวใหม่แทนการทิ้งทั้งชุด (ตำแหน่งแถวเดิมไม่เลื่อน) แล้วจึงเปลี่ยนรหัสรุ่น
// ถ้าสารบัญเดิมไม่ตรงกับสภาพชีตก่อนเพิ่ม (รุ่น/จำนวนแถว/ScoreID แถวสุดท้าย) จะไม่ต่อท้าย -> ครั้งหน้าสร้างใหม่ทั้งชุดตามปกติ
// prevLastRow = แถวสุดท้ายก่อนเพิ่ม, prevLastScoreId = ScoreID ของแถวนั้น, newRows = แถวที่เพิ่ม (ลำดับคอลัมน์ตามหัวชีต)
function appendRowsToScoreIndexes(headers, prevLastRow, prevLastScoreId, newRows, sfx) {
  sfx = sfx || "";
  const cache = CacheService.getScriptCache();
  const oldVer = cache.get("ss_ver" + sfx);
  const newVer = Utilities.getUuid();
  const newLastRow = prevLastRow + newRows.length;
  const newFp = String(newRows[newRows.length - 1][headers.indexOf("ScoreID")]);
  const ci = headers.indexOf("ClassID");
  const si = headers.indexOf("SubjectID");
  const yi = headers.indexOf("AcademicYearID");
  const smi = headers.indexOf("Semester");
  const sti = headers.indexOf("StudentID");
  let updated = 0;
  if (oldVer && ci !== -1 && si !== -1 && yi !== -1 && smi !== -1 && sti !== -1) {
    [
      { key: SCORE_INDEX_CACHE_KEY + sfx, cols: [ci, si, yi, smi] },
      { key: SCORE_INDEX_STU_CACHE_KEY + sfx, cols: [ci, sti] },
    ].forEach((spec) => {
      try {
        const text = readBigSheetCache(cache, spec.key);
        if (!text) return;
        const idx = JSON.parse(text);
        if (!idx || idx.ver !== oldVer || idx.lastRow !== prevLastRow || idx.fp !== String(prevLastScoreId) || !idx.map) return;
        newRows.forEach((row, i) => {
          const rowNum = prevLastRow + 1 + i;
          let k = String(row[spec.cols[0]]);
          for (let o = 1; o < spec.cols.length; o++) k += "|" + String(row[spec.cols[o]]);
          const list = idx.map[k] || (idx.map[k] = []);
          const lastRun = list[list.length - 1];
          if (lastRun && lastRun[1] === rowNum - 1) lastRun[1] = rowNum;
          else list.push([rowNum, rowNum]);
        });
        idx.ver = newVer;
        idx.lastRow = newLastRow;
        idx.fp = newFp;
        writeBigSheetCache(cache, spec.key, JSON.stringify(idx), SCORE_INDEX_TTL);
        updated++;
      } catch (err) {
        // ต่อท้ายไม่สำเร็จ -> สารบัญนี้จะถูกสร้างใหม่เองครั้งหน้า
      }
    });
  }
  // เปลี่ยนรหัสรุ่นหลังสุดเสมอ (สารบัญที่ไม่ได้ต่อท้าย/สำเนาคอลัมน์ จะถูกมองว่าเก่าทันที)
  cache.put("ss_ver" + sfx, newVer, 21600);
  return updated;
}

function buildScoreIndexMap(keyBlock, offsets) {
  const map = {};
  const last = {}; // key -> run ล่าสุด
  for (let r = 0; r < keyBlock.length; r++) {
    const row = keyBlock[r];
    let key = String(row[offsets[0]]);
    for (let o = 1; o < offsets.length; o++) key += "|" + String(row[offsets[o]]);
    const rowNum = r + 2;
    const run = last[key];
    if (run && run[1] === rowNum - 1) {
      run[1] = rowNum;
    } else {
      const newRun = [rowNum, rowNum];
      (map[key] || (map[key] = [])).push(newRun);
      last[key] = newRun;
    }
  }
  return map;
}

function getScoreIndex(sheet, headers, lastRow, which, sfx) {
  // which: "main" = ห้อง|วิชา|ปี|ภาค, "stu" = ห้อง|รหัสนักเรียน
  sfx = sfx || "";
  const cache = CacheService.getScriptCache();
  const ver = getScoresVersion(cache, sfx); // อ่านรุ่นก่อนอ่านข้อมูลเสมอ (ถ้ามีการเขียนระหว่างสร้าง สารบัญนี้จะถูกมองว่าเก่า)
  const cacheKey = (which === "stu" ? SCORE_INDEX_STU_CACHE_KEY : SCORE_INDEX_CACHE_KEY) + sfx;
  // ScoreID ของแถวสุดท้าย: กันกรณีมีคนลบ/เพิ่มแถวด้วยมือจนจำนวนแถวเท่าเดิม
  const fp = String(sheet.getRange(lastRow, 1).getValue());
  const text = readBigSheetCache(cache, cacheKey);
  if (text) {
    try {
      const idx = JSON.parse(text);
      if (idx && idx.ver === ver && idx.lastRow === lastRow && idx.fp === fp && idx.map) return { idx: idx, built: false };
    } catch (err) {
      // สารบัญเสีย สร้างใหม่
    }
  }
  // สร้างทั้งสองสารบัญจากการอ่านครั้งเดียว (คอลัมน์ StudentID..Semester)
  const names = SCORE_INDEX_KEY_COLS.concat(["StudentID"]);
  const colIdx = names.map((name) => headers.indexOf(name));
  if (colIdx.some((i) => i === -1)) return null;
  const cMin = Math.min.apply(null, colIdx);
  const cMax = Math.max.apply(null, colIdx);
  const keyBlock = sheet.getRange(2, cMin + 1, lastRow - 1, cMax - cMin + 1).getValues();
  const off = colIdx.map((i) => i - cMin);
  const mainIdx = { ver: ver, lastRow: lastRow, fp: fp, map: buildScoreIndexMap(keyBlock, [off[0], off[1], off[2], off[3]]) };
  const stuIdx = { ver: ver, lastRow: lastRow, fp: fp, map: buildScoreIndexMap(keyBlock, [off[0], off[4]]) };
  try {
    writeBigSheetCache(cache, SCORE_INDEX_CACHE_KEY + sfx, JSON.stringify(mainIdx), SCORE_INDEX_TTL);
    writeBigSheetCache(cache, SCORE_INDEX_STU_CACHE_KEY + sfx, JSON.stringify(stuIdx), SCORE_INDEX_TTL);
  } catch (err) {
    // เก็บแคชไม่ได้ ใช้สารบัญนี้เฉพาะคำขอนี้
  }
  return { idx: which === "stu" ? stuIdx : mainIdx, built: true };
}

function tryScoresWhereViaIndex(sheet, headers, lastRow, lastCol, criteria, keys, sfx) {
  sfx = sfx || "";
  try {
    // รูปแบบเงื่อนไขที่รองรับ: (ก) ห้อง+วิชา+ปี(+ภาค) ใช้สารบัญหลัก (ข) ห้อง+รหัสนักเรียน หรือ ห้องอย่างเดียว ใช้สารบัญย่อย
    const hasSem = keys.indexOf("Semester") !== -1;
    const isMain =
      keys.length === (hasSem ? 4 : 3) && keys.every((k) => SCORE_INDEX_KEY_COLS.indexOf(k) !== -1);
    const isStu =
      (keys.length === 2 && keys.indexOf("ClassID") !== -1 && keys.indexOf("StudentID") !== -1) ||
      (keys.length === 1 && keys[0] === "ClassID");
    if (!isMain && !isStu) return null;

    const perfT = Date.now();
    const got = getScoreIndex(sheet, headers, lastRow, isMain ? "main" : "stu", sfx);
    if (!got) return null;
    perfMark((isMain ? "scoresIndex." : "scoresIndexStu.") + (got.built ? "build" : "hit"), perfT);

    let runs = [];
    if (isMain) {
      const prefix = String(criteria.ClassID) + "|" + String(criteria.SubjectID) + "|" + String(criteria.AcademicYearID) + "|";
      if (hasSem) {
        runs = (got.idx.map[prefix + String(criteria.Semester)] || []).slice();
      } else {
        Object.keys(got.idx.map).forEach((k) => {
          if (k.indexOf(prefix) === 0 && k.slice(prefix.length).indexOf("|") === -1) runs = runs.concat(got.idx.map[k]);
        });
      }
    } else if (keys.length === 2) {
      runs = (got.idx.map[String(criteria.ClassID) + "|" + String(criteria.StudentID)] || []).slice();
    } else {
      const prefixC = String(criteria.ClassID) + "|";
      Object.keys(got.idx.map).forEach((k) => {
        if (k.indexOf(prefixC) === 0 && k.slice(prefixC.length).indexOf("|") === -1) runs = runs.concat(got.idx.map[k]);
      });
    }
    if (runs.length === 0) return [];
    runs.sort((a, b) => a[0] - b[0]);

    const perfT2 = Date.now();
    // รวมช่วงแถวที่ห่างกันไม่เกิน SCORE_INDEX_MERGE_GAP แถวให้อ่านครั้งเดียว แล้วคัดเฉพาะแถวที่ต้องการ (ลดจำนวนครั้งที่อ่านชีต)
    const blocks = [];
    runs.forEach((run) => {
      const lastBlock = blocks[blocks.length - 1];
      if (lastBlock && run[0] - lastBlock.end - 1 <= SCORE_INDEX_MERGE_GAP) {
        if (run[1] > lastBlock.end) lastBlock.end = run[1];
        lastBlock.runs.push(run);
      } else {
        blocks.push({ start: run[0], end: run[1], runs: [run] });
      }
    });
    const rows = [];
    blocks.forEach((b) => {
      const values = sheet.getRange(b.start, 1, b.end - b.start + 1, lastCol).getValues();
      b.runs.forEach((run) => {
        for (let r = run[0]; r <= run[1]; r++) rows.push(values[r - b.start]);
      });
    });

    // ตรวจซ้ำทุกแถว: ต้องตรงเงื่อนไขทุกคอลัมน์ ไม่เช่นนั้นถือว่าสารบัญเก่า -> ทิ้ง แล้วให้ผู้เรียกอ่านแบบเดิม
    const checkIdx = keys.map((k) => headers.indexOf(k));
    const wanted = keys.map((k) => String(criteria[k]));
    for (let i = 0; i < rows.length; i++) {
      for (let c = 0; c < checkIdx.length; c++) {
        if (String(rows[i][checkIdx[c]]) !== wanted[c]) {
          try {
            CacheService.getScriptCache().removeAll([SCORE_INDEX_CACHE_KEY + sfx + "_big", SCORE_INDEX_STU_CACHE_KEY + sfx + "_big"]);
          } catch (e) {
            // ไม่เป็นไร
          }
          perfMark("scoresIndex.mismatch", perfT2);
          return null;
        }
      }
    }

    const out = rows.map((row) => {
      const obj = {};
      headers.forEach((h, i) => (obj[h] = row[i]));
      return obj;
    });
    perfMark("scoresIndex.rows(" + runs.length + "runs/" + blocks.length + "reads)", perfT2);
    return out;
  } catch (err) {
    return null; // มีอะไรผิดปกติ ใช้วิธีเดิม
  }
}

/**
 * อ่านเฉพาะ "คอลัมน์ที่ระบุ" ของชีต (เร็วกว่า getSheetData มากกับชีตใหญ่ เช่น StudentScores ที่ไม่ต้องใช้คอลัมน์ Score/วันที่)
 * คืนค่าเป็น array ของ object ที่มีเฉพาะคอลัมน์ที่ขอ (8 ต.ค. 2569)
 */
function getSheetColumnsData(sheetName, columnNames) {
  // 17 ธ.ค. 2569: คะแนนที่แยกชีตแล้ว -> รวมจากทุกชีตคะแนน (สวิตช์ปิด = ชีตเดิม ทำงานเหมือนเดิม)
  if (sheetName === "StudentScores" && SCORES_PARTITION_ENABLED) {
    let all = [];
    getAllScoreStores().forEach((st) => {
      all = all.concat(getSheetColumnsDataFromSheet(st.sheet, st.label, columnNames, true, st.sfx));
    });
    return all;
  }
  return getSheetColumnsDataFromSheet(SS.getSheetByName(sheetName), sheetName, columnNames, sheetName === "StudentScores", "");
}

// อ่านคอลัมน์คะแนนเฉพาะชีตคะแนนของห้องที่ระบุ (ใช้เมื่อผู้เรียกกรองตามห้องอยู่แล้ว) — 17 ธ.ค. 2569
// สวิตช์ปิด หรือหาชีตของห้องใดไม่เจอ -> อ่านทุกชีตเหมือนเดิม (ไม่ให้ข้อมูลตกหล่น)
function getScoresColumnsForClasses(classIds, columnNames) {
  if (!SCORES_PARTITION_ENABLED) return getSheetColumnsData("StudentScores", columnNames);
  const stores = {};
  for (let i = 0; i < classIds.length; i++) {
    const st = getScoreStoreForClass(classIds[i]);
    if (!st) return getSheetColumnsData("StudentScores", columnNames);
    stores[st.key] = st;
  }
  let all = [];
  Object.keys(stores).forEach((k) => {
    const st = stores[k];
    all = all.concat(getSheetColumnsDataFromSheet(st.sheet, st.label, columnNames, true, st.sfx));
  });
  return all;
}

function getSheetColumnsDataFromSheet(sheet, sheetName, columnNames, isScoresSheet, sfx) {
  const perfT = Date.now();
  if (!sheet) throw new Error("ไม่พบ Sheet ชื่อ: " + sheetName);
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return [];

  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const colIdx = columnNames.map((name) => {
    const idx = headers.indexOf(name);
    if (idx === -1) throw new Error("ไม่พบคอลัมน์ " + name + " ในชีต " + sheetName);
    return idx;
  });

  // 12 ธ.ค. 2569: StudentScores ในคำขออ่านอย่างเดียวที่อนุญาต -> ใช้สำเนาคอลัมน์ที่แคชไว้ (ผูกรุ่นคะแนน + จำนวนแถว)
  const useScoresColsCache = isScoresSheet && SCORE_INDEX_ALLOWED;
  let colsCacheVer = null;
  if (useScoresColsCache) {
    try {
      const cacheC = CacheService.getScriptCache();
      // รุ่น = รหัสรุ่นคะแนน + ScoreID ของแถวสุดท้าย (กันกรณีมีคนลบ/เพิ่มแถวด้วยมือจนจำนวนแถวเท่าเดิม)
      colsCacheVer = getScoresVersion(cacheC, sfx) + "#" + String(sheet.getRange(lastRow, 1).getValue()); // อ่านรุ่นก่อนอ่านข้อมูลเสมอ
      const cachedCols = readBigSheetCache(cacheC, "ss_cols_" + columnNames.join(",") + sfx);
      if (cachedCols) {
        const decoded = decodeScoresColumns(cachedCols, colsCacheVer, lastRow, columnNames);
        if (decoded) {
          perfMark("colsCache.hit:" + sheetName + "(" + columnNames.length + ")", perfT);
          return decoded;
        }
      }
    } catch (err) {
      colsCacheVer = null; // มีปัญหา อ่านจากชีตตามปกติ
    }
  }

  // 12 ธ.ค. 2569: อ่านเป็นช่วงเดียวครั้งเดียว (ครอบคอลัมน์ที่ขอ) แทนการอ่านแยกทีละคอลัมน์
  const cMin = Math.min.apply(null, colIdx);
  const cMax = Math.max.apply(null, colIdx);
  const block = sheet.getRange(2, cMin + 1, lastRow - 1, cMax - cMin + 1).getValues();
  const offsets = colIdx.map((idx) => idx - cMin);
  perfMark("cols:" + sheetName + "(" + columnNames.length + ")", perfT);

  const out = [];
  for (let r = 0; r < lastRow - 1; r++) {
    const obj = {};
    let hasValue = false;
    const blockRow = block[r];
    for (let c = 0; c < columnNames.length; c++) {
      const v = blockRow[offsets[c]];
      obj[columnNames[c]] = v;
      if (v !== "" && v !== null) hasValue = true;
    }
    if (hasValue) out.push(obj);
  }
  if (useScoresColsCache && colsCacheVer) {
    try {
      const encoded = encodeScoresColumns(block, offsets, colsCacheVer, lastRow);
      if (encoded) writeBigSheetCache(CacheService.getScriptCache(), "ss_cols_" + columnNames.join(",") + sfx, encoded, SCORE_INDEX_TTL);
    } catch (err) {
      // เก็บแคชไม่ได้ ไม่กระทบผลลัพธ์
    }
  }
  return out;
}

// เข้ารหัสคอลัมน์แบบพจนานุกรม + นับซ้ำต่อเนื่อง (run-length) เพื่อให้เล็กพอเก็บในแคช — 12 ธ.ค. 2569
// คืน null ถ้ามีค่าชนิดวันที่ (ไม่เก็บ เพื่อไม่ให้ชนิดข้อมูลเพี้ยน)
function encodeScoresColumns(block, offsets, ver, lastRow) {
  const cols = [];
  for (let c = 0; c < offsets.length; c++) {
    const dict = [];
    const lookup = {};
    const rle = [];
    let prevCode = -1;
    for (let r = 0; r < block.length; r++) {
      const v = block[r][offsets[c]];
      if (v instanceof Date) return null;
      const lk = typeof v + ":" + String(v);
      let code = lookup[lk];
      if (code === undefined) {
        code = dict.length;
        dict.push(v);
        lookup[lk] = code;
      }
      if (code === prevCode) {
        rle[rle.length - 1]++;
      } else {
        rle.push(code, 1);
        prevCode = code;
      }
    }
    cols.push({ dict: dict, rle: rle });
  }
  return JSON.stringify({ ver: ver, lastRow: lastRow, rows: block.length, cols: cols });
}

function decodeScoresColumns(text, ver, lastRow, columnNames) {
  const data = JSON.parse(text);
  if (!data || data.ver !== ver || data.lastRow !== lastRow || !data.cols || data.cols.length !== columnNames.length) return null;
  const n = data.rows;
  const colVals = data.cols.map((col) => {
    const vals = new Array(n);
    let p = 0;
    for (let i = 0; i < col.rle.length; i += 2) {
      const v = col.dict[col.rle[i]];
      const cnt = col.rle[i + 1];
      for (let k = 0; k < cnt; k++) vals[p++] = v;
    }
    return p === n ? vals : null;
  });
  if (colVals.some((v) => v === null)) return null;
  const out = [];
  for (let r = 0; r < n; r++) {
    const obj = {};
    let hasValue = false;
    for (let c = 0; c < columnNames.length; c++) {
      const v = colVals[c][r];
      obj[columnNames[c]] = v;
      if (v !== "" && v !== null) hasValue = true;
    }
    if (hasValue) out.push(obj);
  }
  return out;
}

/**
 * เหมือน getSheetData() แต่แคชผลลัพธ์ไว้ใน CacheService ตามเวลาที่กำหนด (วินาที)
 * ใช้กับตารางที่ถูกอ่านซ้ำบ่อยมากในทุก request (เช่น TeachingAssignments, Students, GradeComponents)
 * แต่เปลี่ยนแปลงไม่บ่อย เพื่อลดจำนวนครั้งที่ต้องอ่านทั้งชีตจริง (ตามข้อ 5 ของกฎการเขียนโค้ด เน้นความเร็ว)
 * ฟังก์ชันที่เขียนข้อมูลลงตารางเหล่านี้ต้องเรียก invalidateSheetCache(sheetName) ทันทีหลังเขียนเสมอ
 * ไม่เช่นนั้นข้อมูลที่อ่านได้อาจไม่ใช่ข้อมูลล่าสุดจนกว่าแคชจะหมดอายุ
 */
// ที่จำชั่วคราว "ภายในคำขอเดียว" (เปิดเฉพาะงานที่วนอ่านชีตเดิมซ้ำๆ เช่น ออกรายงานทั้งห้อง) — 28 ต.ค. 2569
// ทุกคำขอ (doPost) เริ่มด้วยตัวแปรว่างใหม่เสมอ จึงไม่ค้างข้ามคำขอ ผู้เรียกต้องไม่แก้ไขอาร์เรย์ที่ได้รับกลับไป (ใช้ filter/find เท่านั้น)
// เหตุผล: ข้อมูลชีตที่ใหญ่เกิน 100KB ใส่แคชไม่ได้ ทำให้ getCachedSheetData อ่านชีตจริงซ้ำทุกครั้งที่เรียก และแม้อยู่ในแคชก็ต้อง parse JSON ซ้ำทุกครั้ง
let SHEET_MEMO = null;

function beginSheetMemo() {
  SHEET_MEMO = {};
}

function endSheetMemo() {
  SHEET_MEMO = null;
}

function getCachedSheetData(sheetName, ttlSeconds) {
  if (SHEET_MEMO && SHEET_MEMO[sheetName]) return SHEET_MEMO[sheetName];

  // 12 ธ.ค. 2569: จำข้อความ JSON ไว้ภายในคำขอเดียว (คืนค่าเป็นสำเนาใหม่ทุกครั้งด้วย JSON.parse ผู้เรียกแก้ไขได้ไม่กระทบกัน)
  // ลดการดึงแคช/อ่านชีตซ้ำเมื่อฟังก์ชันเดิมถูกเรียกหลายรอบในคำขอเดียว (เช่น ข้อมูลรายบุคคลเรียก GradeSubComponents 64 รอบ)
  const perfTc = Date.now();
  if (REQUEST_JSON_MEMO && REQUEST_JSON_MEMO[sheetName]) {
    const memo = REQUEST_JSON_MEMO[sheetName];
    const fromMemo = memo.big ? parseBigSheetJson(memo.text) : JSON.parse(memo.text);
    if (SHEET_MEMO) SHEET_MEMO[sheetName] = fromMemo;
    return fromMemo;
  }

  const cache = CacheService.getScriptCache();
  // 17 ธ.ค. 2569: กุญแจแคชผูกกับ "เลขรุ่นของชีต" (sheetver_<ชีต>) ที่เปลี่ยนทุกครั้งที่ invalidateSheetCache
  // อ่านเลขรุ่นก่อนอ่านชีตเสมอ -> ถ้ามีการเขียนแทรกระหว่างอ่าน ข้อมูลที่อ่านได้จะถูกเก็บไว้ใต้เลขรุ่นเก่าและไม่ถูกใช้อีก
  const verKey = "sheetver_" + sheetName;
  let sheetVer = cache.get(verKey);
  if (!sheetVer) {
    sheetVer = Utilities.getUuid().slice(0, 8);
    cache.put(verKey, sheetVer, 21600);
  }
  const key = "sheetcache_" + sheetName + "@" + sheetVer;
  const cached = cache.get(key);
  if (cached) {
    try {
      const parsed = JSON.parse(cached);
      perfMark("cache:" + sheetName, perfTc);
      if (REQUEST_JSON_MEMO) REQUEST_JSON_MEMO[sheetName] = { text: cached, big: false };
      if (SHEET_MEMO) SHEET_MEMO[sheetName] = parsed;
      return parsed;
    } catch (err) {
      // แคชเสีย ข้ามไปอ่านจากชีตจริงแทน
    }
  }

  // ชีตที่ใหญ่เกิน 100KB: เก็บแบบบีบอัด (gzip) แบ่งเป็นหลายก้อน — 12 ธ.ค. 2569
  const bigText = readBigSheetCache(cache, key);
  if (bigText) {
    try {
      const parsedBig = parseBigSheetJson(bigText);
      perfMark("cacheBig:" + sheetName, perfTc);
      if (REQUEST_JSON_MEMO) REQUEST_JSON_MEMO[sheetName] = { text: bigText, big: true };
      if (SHEET_MEMO) SHEET_MEMO[sheetName] = parsedBig;
      return parsedBig;
    } catch (err) {
      // แคชเสีย ข้ามไปอ่านจากชีตจริงแทน
    }
  }

  const data = getSheetData(sheetName);
  const json = JSON.stringify(data);
  let stored = false;
  if (json.length < 95000) {
    try {
      cache.put(key, json, ttlSeconds);
      stored = true;
      if (REQUEST_JSON_MEMO) REQUEST_JSON_MEMO[sheetName] = { text: json, big: false };
    } catch (err) {
      // ข้อมูลอาจใหญ่เกิน 100KB ต่อ cache key ข้ามไปเก็บแบบบีบอัดด้านล่าง
    }
  }
  if (!stored) {
    try {
      const bigJson = stringifyBigSheetJson(data);
      writeBigSheetCache(cache, key, bigJson, ttlSeconds);
      if (REQUEST_JSON_MEMO) REQUEST_JSON_MEMO[sheetName] = { text: bigJson, big: true };
    } catch (err) {
      // เก็บแคชไม่ได้ ไม่กระทบการทำงานหลัก (ครั้งหน้าอ่านจากชีตจริงเหมือนเดิม)
    }
  }
  if (SHEET_MEMO) SHEET_MEMO[sheetName] = data;
  return data;
}

// ===== แคชชีตขนาดใหญ่แบบบีบอัด (12 ธ.ค. 2569) =====
// เก็บ JSON ที่คงชนิดวันที่ (Date) ไว้ครบ เพื่อให้ได้ค่าแบบเดียวกับการอ่านชีตจริงทุกประการ
// โครงสร้าง: key + "_big" = "<รหัสชุด>|<จำนวนก้อน>", key + "_big_<รหัสชุด>_<ลำดับ>" = ข้อความ base64 ของ gzip
let REQUEST_JSON_MEMO = null;
const BIG_CACHE_CHUNK_CHARS = 90000;

function stringifyBigSheetJson(data) {
  return JSON.stringify(data, function (k, v) {
    const raw = this[k];
    if (raw instanceof Date) return { __wsd: raw.getTime() };
    return v;
  });
}

function parseBigSheetJson(text) {
  return JSON.parse(text, function (k, v) {
    if (v && typeof v === "object" && !Array.isArray(v) && typeof v.__wsd === "number" && Object.keys(v).length === 1) {
      return new Date(v.__wsd);
    }
    return v;
  });
}

function writeBigSheetCache(cache, key, text, ttlSeconds) {
  const gz = Utilities.gzip(Utilities.newBlob(text, "application/json"));
  const b64 = Utilities.base64Encode(gz.getBytes());
  const setId = Utilities.getUuid().slice(0, 8);
  const entries = {};
  let n = 0;
  for (let i = 0; i < b64.length; i += BIG_CACHE_CHUNK_CHARS) {
    entries[key + "_big_" + setId + "_" + n] = b64.slice(i, i + BIG_CACHE_CHUNK_CHARS);
    n++;
  }
  cache.putAll(entries, ttlSeconds);
  cache.put(key + "_big", setId + "|" + n, ttlSeconds); // เขียนหัวชุดทีหลังสุด ผู้อ่านจึงไม่เจอชุดที่ยังเขียนไม่ครบ
}

function readBigSheetCache(cache, key) {
  try {
    const head = cache.get(key + "_big");
    if (!head) return null;
    const parts = head.split("|");
    const setId = parts[0];
    const n = Number(parts[1]);
    if (!setId || !(n > 0)) return null;
    const keys = [];
    for (let i = 0; i < n; i++) keys.push(key + "_big_" + setId + "_" + i);
    const got = cache.getAll(keys);
    let b64 = "";
    for (let i = 0; i < n; i++) {
      const piece = got[keys[i]];
      if (!piece) return null; // ก้อนใดหาย/หมดอายุ -> ถือว่าไม่มีแคช
      b64 += piece;
    }
    const bytes = Utilities.base64Decode(b64);
    return Utilities.ungzip(Utilities.newBlob(bytes, "application/x-gzip")).getDataAsString();
  } catch (err) {
    return null;
  }
}

function invalidateSheetCache(sheetName) {
  const cache = CacheService.getScriptCache();
  // เปลี่ยนเลขรุ่น -> แคชเดิมทุกชุดของชีตนี้ใช้ไม่ได้ทันที (รวมชุดที่คำขออื่นกำลังเขียนลงแคชพร้อมกัน) — 17 ธ.ค. 2569
  cache.put("sheetver_" + sheetName, Utilities.getUuid().slice(0, 8), 21600);
  cache.removeAll(["sheetcache_" + sheetName, "sheetcache_" + sheetName + "_big"]); // กุญแจรูปแบบเดิม (ก่อน 17 ธ.ค.)
  if (SHEET_MEMO) delete SHEET_MEMO[sheetName];
  if (REQUEST_JSON_MEMO) delete REQUEST_JSON_MEMO[sheetName];
  // จดว่าชีตนี้ถูกแก้ -> ท้าย doPost ส่งไปสำเนา Supabase ทันที (ระยะ 2.4 — 18 ธ.ค. 2569)
  if (typeof SB_markDirty === "function") SB_markDirty(sheetName);
}

/**
 * ===== สถานะนักเรียน (6 ต.ค. 2569) =====
 * นักเรียนที่ Students.Status ไม่ใช่ "กำลังศึกษา" (เช่น ย้าย, จบการศึกษา, ลาออก) จะ:
 *  1) ถูกล็อกการบันทึกผลทุกชนิด (คะแนนรายวิชา, ผลกิจกรรมพัฒนาผู้เรียน, ปถ.12) — ไม่แสดงในหน้ากรอกและฝั่ง Server ปฏิเสธถ้ายิง request ตรงเข้ามา
 *  2) ไม่ถูกนับเป็นจำนวนนักเรียน (การ์ดสรุป, สถิติ, ความคืบหน้า, จำนวนนักเรียนในห้อง ฯลฯ)
 * ข้อมูลที่เคยบันทึกไว้แล้วไม่ถูกลบ และเอกสารทางการศึกษา (ปถ.06 ฯลฯ) ยังออกให้นักเรียนเหล่านี้ได้ตามเดิม
 * หน้าจัดนักเรียนเข้าห้อง (นายทะเบียน) ยังเห็นนักเรียนทุกสถานะ เพื่อให้จัดการได้
 */
const STUDENT_ACTIVE_STATUS = "กำลังศึกษา";
// สถานะที่ "นับเหมือนกำลังศึกษา" (20 ธ.ค. 2569): ขาดเรียนนาน ยังนับเป็นนักเรียนปกติ บันทึกผล/นับจำนวนได้ตามเดิม
const STUDENT_ACTIVE_STATUSES = [STUDENT_ACTIVE_STATUS, "ขาดเรียนนาน"];

function isActiveStudentRow(student) {
  if (!student) return false;
  const st = String(student.Status === undefined || student.Status === null ? "" : student.Status).trim();
  return STUDENT_ACTIVE_STATUSES.indexOf(st) !== -1;
}

// ชุดรหัสนักเรียนที่ "กำลังศึกษา" (อ่านจาก Students ที่แคชไว้ 120 วินาที — handleUpdateStudent ล้างแคชทันทีเมื่อเปลี่ยนสถานะ)
function getActiveStudentIdSet() {
  const set = {};
  getCachedSheetData("Students", 1800).forEach((st) => {
    if (isActiveStudentRow(st)) set[String(st.StudentID)] = true;
  });
  return set;
}

/**
 * ชุด "ช่องเก็บคะแนนที่ยังมีอยู่จริง" ในรูป key "ComponentID|SubComponentID" (หน่วย) และ "ComponentID|" (ปลายภาค)
 * ใช้นับความครบของคะแนนโดยไม่นับคะแนนที่ค้างอยู่ของช่องที่ถูกลบไปแล้ว (7 ต.ค. 2569)
 */
function getValidScoreCellSet() {
  const valid = {};
  getCachedSheetData("GradeComponents", 1800).forEach((c) => {
    if (c.ComponentType === "ปลายภาค") valid[String(c.ComponentID) + "|"] = true;
  });
  getCachedSheetData("GradeSubComponents", 1800).forEach((sc) => {
    valid[String(sc.ComponentID) + "|" + String(sc.SubComponentID)] = true;
  });
  return valid;
}

// รายการจัดเข้าห้อง เฉพาะนักเรียนที่ "กำลังศึกษา" (ใช้กับการนับ/การบันทึกผลทุกจุด)
function getActiveEnrollments() {
  const active = getActiveStudentIdSet();
  return getCachedSheetData("StudentEnrollments", 1800).filter((e) => active[String(e.StudentID)] === true);
}

/**
 * ===== Session / Authentication =====
 * ตรวจสอบ token ที่ส่งมากับทุก request (ยกเว้น login) เทียบกับ Sheet "Sessions"
 * แคชผลไว้ใน CacheService 5 นาที เพื่อลดการอ่านชีตซ้ำในทุกคำขอ (เน้นความเร็วตามข้อ 5 ของกฎการเขียนโค้ด)
 */
function verifySession(token) {
  if (!token) return { valid: false };

  const cache = CacheService.getScriptCache();
  const cacheKey = "session_" + token;
  const cachedUserId = cache.get(cacheKey);
  if (cachedUserId) {
    return { valid: true, userId: cachedUserId };
  }

  const sessions = getSheetData("Sessions");
  const session = sessions.find((s) => String(s.SessionToken) === String(token));

  if (!session) return { valid: false };

  const expiresAt = new Date(session.ExpiresAt).getTime();
  if (isNaN(expiresAt) || Date.now() > expiresAt) {
    const rowIndex = findRowIndexByColumnValue("Sessions", "SessionToken", token);
    if (rowIndex !== -1) SS.getSheetByName("Sessions").deleteRow(rowIndex);
    return { valid: false };
  }

  cache.put(cacheKey, String(session.UserID), 300);
  return { valid: true, userId: session.UserID };
}

/**
 * สร้าง session ใหม่หลัง login สำเร็จ (token แบบสุ่มไม่ซ้ำ, อายุ SESSION_DURATION_MS)
 */
function createSession(userId) {
  const token = Utilities.getUuid();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_DURATION_MS);

  SS.getSheetByName("Sessions").appendRow([token, userId, now.toISOString(), expiresAt.toISOString()]);
  // ส่ง session ไป Supabase ทันที (ระยะ 2.2 — 18 ธ.ค. 2569) ไม่โยน error; ส่งไม่สำเร็จ ซิงก์ทุก 5 นาทีเก็บตกให้
  if (typeof SB_pushSessionCreated === "function") SB_pushSessionCreated(token, userId, now.toISOString(), expiresAt.toISOString());

  return token;
}

/**
 * ออกจากระบบ: ลบ session ทิ้งทั้งจาก Cache และ Sheet ทันที (ป้องกัน token เดิมถูกใช้ซ้ำ)
 */
function handleLogout(body) {
  const token = body.token;
  if (token) {
    CacheService.getScriptCache().remove("session_" + token);
    const rowIndex = findRowIndexByColumnValue("Sessions", "SessionToken", token);
    if (rowIndex !== -1) SS.getSheetByName("Sessions").deleteRow(rowIndex);
    // ลบ session ใน Supabase ทันทีด้วย (ระยะ 2.2 — 18 ธ.ค. 2569) ไม่โยน error
    if (typeof SB_pushSessionDeleted === "function") SB_pushSessionDeleted(token);
  }
  return { status: "success" };
}

/**
 * ตรวจสอบว่าผู้ใช้งาน (userId) มีบทบาทใดบทบาทหนึ่งในรายการ roleTypes หรือไม่
 * แคชรายการบทบาทของผู้ใช้แต่ละคนไว้ 5 นาที ลดการอ่านชีต UserRoles ซ้ำในทุกคำขอ
 */
function hasAnyRole(userId, roleTypes) {
  if (!userId) return false;

  const cache = CacheService.getScriptCache();
  const cacheKey = "roles_" + userId;
  let roles;

  const cached = cache.get(cacheKey);
  if (cached) {
    roles = JSON.parse(cached);
  } else {
    roles = getSheetData("UserRoles")
      .filter((r) => String(r.UserID) === String(userId))
      .map((r) => r.RoleType);
    cache.put(cacheKey, JSON.stringify(roles), 300);
  }

  return roleTypes.some((rt) => roles.indexOf(rt) !== -1);
}

/**
 * ตรวจสอบว่าผู้ใช้งาน (userId) ได้รับมอบหมายให้สอนวิชา (subjectId) ในปีการศึกษา (academicYearId) นี้จริงหรือไม่
 * ถ้าระบุ classId มาด้วย จะเช็คเฉพาะห้องนั้นด้วย (ใช้ป้องกันการเข้าถึง/แก้ไขคะแนนข้ามวิชา-ข้ามห้องที่ไม่ได้สอน)
 */
function isAssignedToTeach(userId, subjectId, academicYearId, classId) {
  if (!userId || !subjectId || !academicYearId) return false;

  // แคชไว้ 2 นาที เพราะฟังก์ชันนี้ถูกเรียกแทบทุก request ของครูประจำวิชา (บางหน้าเรียกซ้ำหลายครั้งในคำขอเดียว)
  const assignments = getCachedSheetData("TeachingAssignments", 1800);
  return assignments.some(
    (a) =>
      String(a.TeacherUserID) === String(userId) &&
      String(a.SubjectID) === String(subjectId) &&
      String(a.AcademicYearID) === String(academicYearId) &&
      (classId === undefined || classId === null || classId === "" || String(a.ClassID) === String(classId))
  );
}

/**
 * ตรวจสอบ Username / Password จาก Sheet "Users"
 * และดึงบทบาททั้งหมดของผู้ใช้จาก Sheet "UserRoles"
 * เมื่อสำเร็จจะสร้าง session token ใหม่คืนไปให้ฝั่งเว็บเก็บไว้แนบมากับทุก request ถัดไป
 */
function handleLogin(username, password) {
  if (!username || !password) {
    return { status: "error", message: "กรุณากรอกชื่อผู้ใช้งานและรหัสผ่าน" };
  }

  const users = getSheetData("Users");
  const user = users.find((u) => String(u.Username).trim() === String(username).trim());

  if (!user) {
    return { status: "error", message: "ไม่พบชื่อผู้ใช้งานนี้ในระบบ" };
  }

  // TODO: ปัจจุบันเทียบรหัสผ่านแบบข้อความธรรมดา (Plain Text) ตามข้อมูลตัวอย่างในฐานข้อมูล
  // ควรเปลี่ยนไปเทียบค่า Hash แทนก่อนใช้งานจริง เพื่อความปลอดภัย
  if (String(user.Password).trim() !== String(password).trim()) {
    return { status: "error", message: "รหัสผ่านไม่ถูกต้อง" };
  }

  if (String(user.Status).trim() !== "Active") {
    return { status: "error", message: "บัญชีนี้ถูกระงับการใช้งาน กรุณาติดต่อผู้ดูแลระบบ" };
  }

  const allRoles = getSheetData("UserRoles");
  const userRoles = allRoles
    .filter((r) => String(r.UserID).trim() === String(user.UserID).trim())
    .map((r) => ({
      roleType: r.RoleType,
      isDefaultLanding: r.IsDefaultLanding === true || String(r.IsDefaultLanding).toUpperCase() === "TRUE",
    }));

  if (userRoles.length === 0) {
    return { status: "error", message: "บัญชีนี้ยังไม่ได้กำหนดสิทธิ์การใช้งาน กรุณาติดต่อผู้ดูแลระบบ" };
  }

  const token = createSession(user.UserID);

  // ระดับชั้นที่ครูประจำชั้นดูแล (KINDERGARTEN / PRIMARY / MIXED / "" = ไม่ได้ดูแลห้องใด) ใช้ให้ฝั่งหน้าเว็บเลือกชุดเมนูด้านข้างของครูประจำชั้น
  let homeroomLevel = "";
  if (userRoles.some((r) => r.roleType === "HOMEROOM_TEACHER")) {
    try {
      homeroomLevel = getHomeroomLevelForUser(user.UserID);
    } catch (err) {
      homeroomLevel = "";
    }
  }

  return {
    status: "success",
    data: {
      token: token,
      userId: user.UserID,
      username: user.Username,
      fullName: user.FullName,
      position: user.Position,
      profileImageUrl: user.ProfileImageURL,
      roles: userRoles,
      homeroomLevel: homeroomLevel,
    },
  };
}

/**
 * ดึงรายการปีการศึกษาทั้งหมด เรียงปีล่าสุดขึ้นก่อน
 */
function handleGetAcademicYears() {
  const cache = CacheService.getScriptCache();
  const cached = cache.get("academicYears");
  if (cached) {
    return { status: "success", data: JSON.parse(cached) };
  }

  const years = getSheetData("AcademicYears");
  years.sort((a, b) => String(b.Year).localeCompare(String(a.Year)));

  cache.put("academicYears", JSON.stringify(years), 300); // แคชไว้ 5 นาที
  return { status: "success", data: years };
}

/**
 * ตั้งค่าปีการศึกษาที่ระบุให้เป็นปีปัจจุบัน (IsCurrent = TRUE)
 * และปรับปีอื่นทั้งหมดเป็น FALSE โดยอัตโนมัติ
 */
function handleSetCurrentAcademicYear(academicYearId) {
  if (!academicYearId) {
    return { status: "error", message: "ไม่พบปีการศึกษาที่ระบุ" };
  }

  const sheet = SS.getSheetByName("AcademicYears");
  const values = sheet.getDataRange().getValues();
  const headers = values[0];
  const idCol = headers.indexOf("AcademicYearID");
  const currentCol = headers.indexOf("IsCurrent");

  if (idCol === -1 || currentCol === -1) {
    return { status: "error", message: "โครงสร้าง Sheet AcademicYears ไม่ถูกต้อง" };
  }

  let found = false;
  const updated = values.slice(1).map((row) => {
    const isMatch = String(row[idCol]).trim() === String(academicYearId).trim();
    if (isMatch) found = true;
    row[currentCol] = isMatch;
    return row;
  });

  if (!found) {
    return { status: "error", message: "ไม่พบปีการศึกษานี้ในระบบ" };
  }

  sheet.getRange(2, 1, updated.length, headers.length).setValues(updated);

  CacheService.getScriptCache().remove("academicYears");
  invalidateSheetCache("AcademicYears"); // 17 ธ.ค. 2569: แคชชีตที่ใช้ในรายงานรายบุคคล

  return { status: "success", message: "ตั้งค่าปีการศึกษาปัจจุบันเรียบร้อยแล้ว" };
}

/**
 * เพิ่มปีการศึกษาใหม่เข้าสู่ระบบ
 */
function handleAddAcademicYear(body) {
  const year = body.year;
  const startDate = body.startDate;
  const endDate = body.endDate;

  if (!year || !startDate || !endDate) {
    return { status: "error", message: "กรุณากรอกข้อมูลให้ครบถ้วน" };
  }

  const sheet = SS.getSheetByName("AcademicYears");
  const existing = getSheetData("AcademicYears");

  if (existing.some((y) => String(y.Year).trim() === String(year).trim())) {
    return { status: "error", message: "มีปีการศึกษานี้อยู่ในระบบแล้ว" };
  }

  sheet.appendRow([String(year), Number(year), false, startDate, endDate]);

  CacheService.getScriptCache().remove("academicYears");
  invalidateSheetCache("AcademicYears"); // 17 ธ.ค. 2569: แคชชีตที่ใช้ในรายงานรายบุคคล

  return { status: "success", message: "เพิ่มปีการศึกษาเรียบร้อยแล้ว" };
}

/**
 * แก้วันเริ่มต้น/วันสิ้นสุดของปีการศึกษา (19 ธ.ค. 2569) — แก้เฉพาะ 2 ช่องนี้ ไม่แตะปี/สถานะปีปัจจุบัน
 */
function handleUpdateAcademicYear(body) {
  const academicYearId = String((body && body.academicYearId) || "").trim();
  const startDate = String((body && body.startDate) || "").trim();
  const endDate = String((body && body.endDate) || "").trim();
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

  if (!academicYearId || !startDate || !endDate) {
    return { status: "error", message: "กรุณากรอกข้อมูลให้ครบถ้วน" };
  }
  if (!DATE_RE.test(startDate) || !DATE_RE.test(endDate)) {
    return { status: "error", message: "รูปแบบวันที่ไม่ถูกต้อง" };
  }
  if (startDate >= endDate) {
    return { status: "error", message: "วันสิ้นสุดต้องอยู่หลังวันเริ่มต้น" };
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  }
  try {
    const sheet = SS.getSheetByName("AcademicYears");
    const values = sheet.getDataRange().getValues();
    const headers = values[0];
    const idCol = headers.indexOf("AcademicYearID");
    const startCol = headers.indexOf("StartDate");
    const endCol = headers.indexOf("EndDate");
    if (idCol === -1 || startCol === -1 || endCol === -1) {
      return { status: "error", message: "โครงสร้าง Sheet AcademicYears ไม่ถูกต้อง" };
    }
    let rowIndex = -1;
    for (let i = 1; i < values.length; i++) {
      if (String(values[i][idCol]).trim() === academicYearId) { rowIndex = i + 1; break; }
    }
    if (rowIndex === -1) {
      return { status: "error", message: "ไม่พบปีการศึกษานี้ในระบบ" };
    }

    sheet.getRange(rowIndex, startCol + 1).setValue(startDate);
    sheet.getRange(rowIndex, endCol + 1).setValue(endDate);

    CacheService.getScriptCache().remove("academicYears");
    invalidateSheetCache("AcademicYears");
    return { status: "success", message: "แก้ไขวันที่ของปีการศึกษาเรียบร้อยแล้ว" };
  } finally {
    lock.releaseLock();
  }
}

/**
 * ลบปีการศึกษา (19 ธ.ค. 2569) — ลบได้เฉพาะปีที่ "ไม่ใช่ปีปัจจุบัน" และ "ไม่มีข้อมูลใดผูกอยู่" เท่านั้น
 * ตรวจทุกชีตในไฟล์หลักที่มีคอลัมน์ AcademicYearID (ห้อง, ลงทะเบียน, มอบหมายสอน, ช่องคะแนน, ผลการเรียน, กิจกรรม,
 * ช่วงเวลาบันทึก, หลักสูตรรายปี, ปถ.12, คะแนนชีตเดิม ฯลฯ) + ไฟล์คะแนนแยกที่ตั้งค่าไว้สำหรับปีนั้น
 */
function handleDeleteAcademicYear(body) {
  const academicYearId = String((body && body.academicYearId) || "").trim();
  if (!academicYearId) {
    return { status: "error", message: "ไม่พบปีการศึกษาที่ต้องการลบ" };
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  }
  try {
    const ySheet = SS.getSheetByName("AcademicYears");
    const yValues = ySheet.getDataRange().getValues();
    const yHeaders = yValues[0];
    const idCol = yHeaders.indexOf("AcademicYearID");
    const currentCol = yHeaders.indexOf("IsCurrent");
    let rowIndex = -1;
    let isCurrent = false;
    for (let i = 1; i < yValues.length; i++) {
      if (String(yValues[i][idCol]).trim() === academicYearId) {
        rowIndex = i + 1;
        const v = currentCol === -1 ? "" : yValues[i][currentCol];
        isCurrent = v === true || String(v).toUpperCase() === "TRUE";
        break;
      }
    }
    if (rowIndex === -1) {
      return { status: "error", message: "ไม่พบปีการศึกษานี้ในระบบ" };
    }
    if (isCurrent) {
      return { status: "error", message: "ลบปีปัจจุบันไม่ได้ กรุณาตั้งปีอื่นเป็นปีปัจจุบันก่อน" };
    }

    // ตรวจข้อมูลที่ผูกกับปีนี้ (อ่านเฉพาะคอลัมน์ AcademicYearID ของแต่ละชีต)
    const used = [];
    SS.getSheets().forEach((sh) => {
      const name = sh.getName();
      if (name === "AcademicYears") return;
      const lastRow = sh.getLastRow();
      const lastCol = sh.getLastColumn();
      if (lastRow < 2 || lastCol < 1) return;
      const headers = sh.getRange(1, 1, 1, lastCol).getValues()[0].map((h) => String(h).trim());
      const col = headers.indexOf("AcademicYearID");
      if (col === -1) return;
      const ids = sh.getRange(2, col + 1, lastRow - 1, 1).getValues();
      let n = 0;
      for (let i = 0; i < ids.length; i++) {
        if (String(ids[i][0]).trim() === academicYearId) n++;
      }
      if (n > 0) used.push(name + " " + n + " แถว");
    });
    getScoreStoreConfigs().forEach((cfg) => {
      if (String(cfg.AcademicYearID).trim() === academicYearId) used.push("ไฟล์คะแนน " + cfg.StoreKey);
    });
    if (used.length > 0) {
      return {
        status: "error",
        message: "ลบไม่ได้ เพราะมีข้อมูลผูกกับปีการศึกษานี้อยู่: " + used.join(", "),
      };
    }

    ySheet.deleteRow(rowIndex);
    CacheService.getScriptCache().remove("academicYears");
    invalidateSheetCache("AcademicYears");
    return { status: "success", message: "ลบปีการศึกษาเรียบร้อยแล้ว" };
  } finally {
    lock.releaseLock();
  }
}


/**
 * หา Row Index (นับรวม Header, เริ่มที่ 1) ของแถวที่ตรงกับค่าที่ระบุในคอลัมน์ที่กำหนด
 * คืนค่า -1 ถ้าไม่พบ
 */
function findRowIndexByColumnValue(sheetName, columnName, value) {
  const sheet = SS.getSheetByName(sheetName);
  const values = sheet.getDataRange().getValues();
  const headers = values[0];
  const col = headers.indexOf(columnName);
  if (col === -1) return -1;

  for (let i = 1; i < values.length; i++) {
    if (String(values[i][col]).trim() === String(value).trim()) {
      return i + 1; // +1 เพราะ Sheet Row เริ่มที่ 1 และ values[0] คือ Header
    }
  }
  return -1;
}

/**
 * ดึงรายการรายวิชาทั้งหมด
 */
function handleGetSubjects() {
  if (SHEET_MEMO && SHEET_MEMO["__subjects"]) return { status: "success", data: SHEET_MEMO["__subjects"] };

  const cache = CacheService.getScriptCache();
  const cached = cache.get("subjects");
  if (cached) {
    const parsed = JSON.parse(cached);
    if (SHEET_MEMO) SHEET_MEMO["__subjects"] = parsed;
    return { status: "success", data: parsed };
  }

  const subjects = getSheetData("Subjects");
  cache.put("subjects", JSON.stringify(subjects), 300);
  if (SHEET_MEMO) SHEET_MEMO["__subjects"] = subjects;
  return { status: "success", data: subjects };
}

/**
 * เพิ่มรายวิชาใหม่
 */
function handleAddSubject(body) {
  const required = ["subjectId", "subjectName", "subjectType", "evaluationType", "gradeLevel"];
  for (const field of required) {
    if (!body[field]) {
      return { status: "error", message: "กรุณากรอกข้อมูลให้ครบถ้วน" };
    }
  }

  if (findRowIndexByColumnValue("Subjects", "SubjectID", body.subjectId) !== -1) {
    return { status: "error", message: "มีรหัสวิชานี้อยู่ในระบบแล้ว" };
  }

  const sheet = SS.getSheetByName("Subjects");
  sheet.appendRow([
    body.subjectId,
    body.subjectName,
    body.subjectType,
    body.evaluationType,
    body.subjectGroup || "",
    body.subjectSubGroup || "",
    Number(body.credit) || 0,
    Number(body.hours) || 0,
    body.gradeLevel,
  ]);

  CacheService.getScriptCache().remove("subjects");
  return { status: "success", message: "เพิ่มรายวิชาเรียบร้อยแล้ว" };
  }

/**
 * เพิ่มรายวิชาหลายรายการพร้อมกัน (นำเข้าจากไฟล์เทมเพลต)
 * body.subjects = array ของ { subjectId, subjectName, subjectType, subjectGroup, subjectSubGroup, credit, gradeLevel }
 * - evaluationType คำนวณอัตโนมัติจาก subjectType (เหมือนฝั่งฟอร์มเพิ่มทีละรายการ)
 * - hours คำนวณอัตโนมัติจาก credit x 40
 * - แถวที่ข้อมูลไม่ครบ/ไม่ถูกต้อง/ซ้ำ จะถูกข้ามไปและแจ้งเหตุผลกลับไป โดยไม่ทำให้แถวอื่นที่ถูกต้องล้มเหลวไปด้วย
 */
function handleAddSubjectsBulk(body) {
  const inputRows = body.subjects;
  if (!Array.isArray(inputRows) || inputRows.length === 0) {
    return { status: "error", message: "ไม่พบข้อมูลรายวิชาที่จะนำเข้า" };
  }

  const VALID_SUBJECT_TYPES = ["พื้นฐาน", "เพิ่มเติม", "กิจกรรมพัฒนาผู้เรียน"];
  const VALID_GRADE_LEVELS = ["อนุบาล 1", "อนุบาล 2", "อนุบาล 3", "ป.1", "ป.2", "ป.3", "ป.4", "ป.5", "ป.6"];

  const lock = LockService.getScriptLock();
  const gotLock = lock.tryLock(20000);
  if (!gotLock) {
    return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  }

  try {
    const existingSubjects = getSheetData("Subjects");
    const existingIds = {};
    existingSubjects.forEach((s) => (existingIds[String(s.SubjectID).trim()] = true));

    const newRows = [];
    const skipped = [];
    const seenInFile = {};

    inputRows.forEach((row, i) => {
      const rowNum = i + 2; // อ้างอิงเลขแถวในไฟล์ (แถว 1 คือหัวตาราง)
      const subjectId = String(row.subjectId || "").trim();
      const subjectName = String(row.subjectName || "").trim();
      const subjectType = String(row.subjectType || "").trim();
      const subjectGroup = String(row.subjectGroup || "").trim();
      const subjectSubGroup = String(row.subjectSubGroup || "").trim();
      const gradeLevel = String(row.gradeLevel || "").trim();
      const credit = Number(row.credit) || 0;

      if (!subjectId || !subjectName || !subjectType || !gradeLevel) {
        skipped.push(`แถว ${rowNum} (${subjectId || "ไม่ระบุรหัส"}): ข้อมูลไม่ครบถ้วน`);
        return;
      }
      if (VALID_SUBJECT_TYPES.indexOf(subjectType) === -1) {
        skipped.push(`แถว ${rowNum} (${subjectId}): ประเภทวิชาไม่ถูกต้อง`);
        return;
      }
      if (VALID_GRADE_LEVELS.indexOf(gradeLevel) === -1) {
        skipped.push(`แถว ${rowNum} (${subjectId}): ระดับชั้นไม่ถูกต้อง`);
        return;
      }
      if (existingIds[subjectId]) {
        skipped.push(`แถว ${rowNum} (${subjectId}): มีรหัสวิชานี้อยู่ในระบบแล้ว`);
        return;
      }
      if (seenInFile[subjectId]) {
        skipped.push(`แถว ${rowNum} (${subjectId}): รหัสวิชาซ้ำกันในไฟล์`);
        return;
      }

      const evaluationType = subjectType === "กิจกรรมพัฒนาผู้เรียน" ? "ผ่าน-ไม่ผ่าน (ผ/มผ)" : "ระดับคะแนน (0-4)";
      const hours = credit * 40;

      newRows.push([subjectId, subjectName, subjectType, evaluationType, subjectGroup, subjectSubGroup, credit, hours, gradeLevel]);
      seenInFile[subjectId] = true;
    });

    if (newRows.length > 0) {
      const sheet = SS.getSheetByName("Subjects");
      const lastRow = sheet.getLastRow();
      sheet.getRange(lastRow + 1, 1, newRows.length, 9).setValues(newRows);
      CacheService.getScriptCache().remove("subjects");
    }

    const message =
      newRows.length > 0
        ? `นำเข้าสำเร็จ ${newRows.length} รายวิชา` + (skipped.length > 0 ? ` (ข้าม ${skipped.length} รายการ: ${skipped.join(", ")})` : "")
        : `ไม่สามารถนำเข้ารายวิชาใดได้เลย: ${skipped.join(", ")}`;

    return {
      status: newRows.length > 0 ? "success" : "error",
      message: message,
      data: { addedCount: newRows.length, skipped: skipped },
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * แก้ไขข้อมูลรายวิชา (ยึด SubjectID เดิม ไม่ให้แก้ไข)
 */
function handleUpdateSubject(body) {
  if (!body.subjectId) {
    return { status: "error", message: "ไม่พบรหัสวิชาที่ต้องการแก้ไข" };
  }

  const rowIndex = findRowIndexByColumnValue("Subjects", "SubjectID", body.subjectId);
  if (rowIndex === -1) {
    return { status: "error", message: "ไม่พบรายวิชานี้ในระบบ" };
  }

  const sheet = SS.getSheetByName("Subjects");
  sheet.getRange(rowIndex, 1, 1, 9).setValues([[
    body.subjectId,
    body.subjectName,
    body.subjectType,
    body.evaluationType,
    body.subjectGroup || "",
    body.subjectSubGroup || "",
    Number(body.credit) || 0,
    Number(body.hours) || 0,
    body.gradeLevel,
  ]]);

  CacheService.getScriptCache().remove("subjects");
  return { status: "success", message: "แก้ไขรายวิชาเรียบร้อยแล้ว" };
  }

/**
 * ลบรายวิชา
 */
function handleDeleteSubject(body) {
  const subjectId = typeof body === "object" ? body.subjectId : body;
  const force = typeof body === "object" && !!body.force;

  if (!subjectId) {
    return { status: "error", message: "ไม่พบรหัสวิชาที่ต้องการลบ" };
  }

  const rowIndex = findRowIndexByColumnValue("Subjects", "SubjectID", subjectId);
  if (rowIndex === -1) {
    return { status: "error", message: "ไม่พบรายวิชานี้ในระบบ" };
  }

  if (!force) {
    const assignmentCount = getSheetData("TeachingAssignments").filter((a) => String(a.SubjectID) === String(subjectId)).length;
    const componentCount = getSheetData("GradeComponents").filter((c) => String(c.SubjectID) === String(subjectId)).length;
    const scoreCount = getStudentScoresWhere({ SubjectID: subjectId }, true);
    const finalResultCount = getSheetData("FinalResults").filter((r) => String(r.SubjectID) === String(subjectId)).length;

    if (assignmentCount > 0 || componentCount > 0 || scoreCount > 0 || finalResultCount > 0) {
      const parts = [];
      if (assignmentCount > 0) parts.push(`การมอบหมายการสอน ${assignmentCount} รายการ`);
      if (componentCount > 0) parts.push(`โครงสร้างคะแนน ${componentCount} รายการ`);
      if (scoreCount > 0) parts.push(`คะแนนที่กรอกไว้แล้ว ${scoreCount} รายการ`);
      if (finalResultCount > 0) parts.push(`ผลการเรียนที่ตัดสินแล้ว ${finalResultCount} รายการ`);

      return {
        status: "confirm_required",
        message: `รายวิชานี้มี${parts.join(", ")} ผูกอยู่ หากลบวิชานี้ ข้อมูลดังกล่าวจะไม่ถูกลบไปด้วย แต่จะกลายเป็นข้อมูลที่ไม่มีรายวิชาอ้างอิงอยู่ ต้องการดำเนินการลบต่อหรือไม่`,
      };
    }
  }

  SS.getSheetByName("Subjects").deleteRow(rowIndex);

  CacheService.getScriptCache().remove("subjects");
  return { status: "success", message: "ลบรายวิชาเรียบร้อยแล้ว" };
  }

// =====================================================================
// หลักสูตรรายปี (CurriculumYears) — ขั้น 2.2 (19 ธ.ค. 2569) ดู claude/curriculum-years-plan.md
// - แต่ละปีเก็บค่าของตัวเองครบทุกช่อง (แถวที่ SubjectName ว่าง = ใช้ค่าจาก Subjects แทน กันพลาด)
// - ปีปัจจุบัน: เพิ่ม/แก้/ลบ ผ่านฟังก์ชันรายวิชาเดิม (ชีต Subjects) แล้วแก้หลักสูตรปีนั้นให้ตรงกัน
// - ปีอื่น: แก้เฉพาะชีต CurriculumYears (ไม่แตะ Subjects -> วิชาเก่าไม่ไปโผล่ในหน้าของครูปีปัจจุบัน)
// =====================================================================
const CURRICULUM_FIELDS = ["SubjectName", "SubjectType", "EvaluationType", "SubjectGroup", "SubjectSubGroup", "Credit", "Hours", "GradeLevel"];
const CURRICULUM_SUBJECT_TYPES = ["พื้นฐาน", "เพิ่มเติม", "กิจกรรมพัฒนาผู้เรียน"];
const CURRICULUM_GRADE_LEVELS = ["อนุบาล 1", "อนุบาล 2", "อนุบาล 3", "ป.1", "ป.2", "ป.3", "ป.4", "ป.5", "ป.6"];

function curriculumYearInfo_(academicYearId) {
  const years = getSheetData("AcademicYears");
  const id = String(academicYearId || "").trim();
  const year = years.find((y) => String(y.AcademicYearID).trim() === id);
  const current =
    years.find((y) => y.IsCurrent === true || String(y.IsCurrent).toUpperCase() === "TRUE") ||
    years.slice().sort((a, b) => String(b.Year).localeCompare(String(a.Year)))[0] ||
    null;
  return {
    years: years,
    year: year || null,
    currentYearId: current ? String(current.AcademicYearID) : "",
    isCurrent: !!(year && current && String(current.AcademicYearID) === id),
  };
}

// แถวหลักสูตรของปีหนึ่ง (เรียงตามลำดับในชีต) — ค่าที่ว่าง (แถวรุ่นแรก) ใช้ค่าจาก Subjects
function getCurriculumRowsForYear_(academicYearId) {
  const id = String(academicYearId).trim();
  const subjectById = {};
  getSheetData("Subjects").forEach((s) => (subjectById[String(s.SubjectID).trim()] = s));
  return getSheetData("CurriculumYears")
    .filter((r) => String(r.AcademicYearID).trim() === id)
    .map((r) => {
      const sid = String(r.SubjectID).trim();
      const useOwn = String(r.SubjectName === undefined || r.SubjectName === null ? "" : r.SubjectName).trim() !== "";
      const src = useOwn ? r : subjectById[sid] || r;
      const out = { CurriculumID: r.CurriculumID, SubjectID: r.SubjectID, OrderIndex: r.OrderIndex };
      CURRICULUM_FIELDS.forEach((f) => (out[f] = src[f] === undefined || src[f] === null ? "" : src[f]));
      return out;
    });
}

function handleGetCurriculumPageData(body) {
  const info = curriculumYearInfo_((body && body.academicYearId) || "");
  const academicYearId = info.year ? String(info.year.AcademicYearID) : info.currentYearId;
  const yearInfo = info.year ? info : curriculumYearInfo_(academicYearId);
  const academicYears = info.years
    .map((y) => ({ AcademicYearID: y.AcademicYearID, Year: y.Year, IsCurrent: y.IsCurrent }))
    .sort((a, b) => String(b.Year).localeCompare(String(a.Year)));

  const rows = academicYearId ? getCurriculumRowsForYear_(academicYearId) : [];
  const countByYear = {};
  getSheetData("CurriculumYears").forEach((r) => {
    const k = String(r.AcademicYearID).trim();
    countByYear[k] = (countByYear[k] || 0) + 1;
  });

  return {
    status: "success",
    data: {
      academicYears: academicYears,
      currentYearId: info.currentYearId,
      academicYearId: academicYearId,
      isCurrent: yearInfo.isCurrent,
      subjects: rows,
      countByYear: countByYear,
    },
  };
}

// แปลงข้อมูลฟอร์ม -> ค่าของช่องหลักสูตร (ตรวจความถูกต้อง)
function curriculumValuesFromBody_(body) {
  const subjectType = String(body.subjectType || "").trim();
  const gradeLevel = String(body.gradeLevel || "").trim();
  const credit = Number(body.credit);
  const v = {
    SubjectName: String(body.subjectName || "").trim(),
    SubjectType: subjectType,
    EvaluationType: subjectType === "กิจกรรมพัฒนาผู้เรียน" ? "ผ่าน-ไม่ผ่าน (ผ/มผ)" : "ระดับคะแนน (0-4)",
    SubjectGroup: String(body.subjectGroup || "").trim(),
    SubjectSubGroup: String(body.subjectSubGroup || "").trim(),
    Credit: isNaN(credit) ? 0 : credit,
    Hours: body.hours !== undefined && body.hours !== "" && !isNaN(Number(body.hours)) ? Number(body.hours) : (isNaN(credit) ? 0 : credit * 40),
    GradeLevel: gradeLevel,
  };
  if (!String(body.subjectId || "").trim() || !v.SubjectName || !subjectType || !gradeLevel) return { error: "กรุณากรอกข้อมูลให้ครบถ้วน" };
  if (CURRICULUM_SUBJECT_TYPES.indexOf(subjectType) === -1) return { error: "ประเภทวิชาไม่ถูกต้อง" };
  if (CURRICULUM_GRADE_LEVELS.indexOf(gradeLevel) === -1) return { error: "ระดับชั้นไม่ถูกต้อง" };
  if (isNaN(credit) || credit < 0) return { error: "หน่วยกิตไม่ถูกต้อง" };
  return { values: v };
}

// เขียนแถวหลักสูตร (เพิ่มใหม่ หรือแทนที่แถวเดิมของปี+วิชาเดียวกัน) — เรียกภายใน lock เท่านั้น
function curriculumWriteRows_(academicYearIdRaw, items, userId) {
  const sheet = SS.getSheetByName("CurriculumYears");
  if (!sheet) throw new Error("ไม่พบ Sheet ชื่อ: CurriculumYears");
  const values = sheet.getDataRange().getValues();
  const headers = values[0].map((h) => String(h).trim());
  const col = (n) => headers.indexOf(n);
  ["CurriculumID", "AcademicYearID", "SubjectID", "OrderIndex", "UpdatedBy", "UpdatedAt"].concat(CURRICULUM_FIELDS).forEach((n) => {
    if (col(n) === -1) throw new Error("ชีต CurriculumYears ไม่มีคอลัมน์ " + n);
  });
  const yearKey = String(academicYearIdRaw).trim();
  const rowById = {};
  let maxOrderByLevel = {};
  for (let i = 1; i < values.length; i++) {
    const cid = String(values[i][col("CurriculumID")]).trim();
    if (cid) rowById[cid] = i + 1;
    if (String(values[i][col("AcademicYearID")]).trim() === yearKey) {
      const lv = String(values[i][col("GradeLevel")]).trim();
      const o = Number(values[i][col("OrderIndex")]) || 0;
      if (!maxOrderByLevel[lv] || o > maxOrderByLevel[lv]) maxOrderByLevel[lv] = o;
    }
  }
  const now = Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd HH:mm:ss");
  const appendRows = [];
  const seen = {};
  items.forEach((it) => {
    const sid = String(it.subjectId).trim();
    const cid = yearKey + "-" + sid;
    if (seen[cid]) return; // กันซ้ำภายในชุดเดียวกัน
    seen[cid] = true;
    const existingRow = rowById[cid];
    const row = existingRow ? values[existingRow - 1].slice() : new Array(headers.length).fill("");
    row[col("CurriculumID")] = cid;
    row[col("AcademicYearID")] = it.yearValue !== undefined ? it.yearValue : academicYearIdRaw;
    row[col("SubjectID")] = sid;
    CURRICULUM_FIELDS.forEach((f) => (row[col(f)] = it.values[f]));
    if (!existingRow || it.orderIndex !== undefined) {
      if (it.orderIndex !== undefined) {
        row[col("OrderIndex")] = it.orderIndex;
      } else {
        const lv = String(it.values.GradeLevel);
        maxOrderByLevel[lv] = (maxOrderByLevel[lv] || 0) + 1;
        row[col("OrderIndex")] = maxOrderByLevel[lv];
      }
    }
    row[col("UpdatedBy")] = userId || "";
    row[col("UpdatedAt")] = now;
    if (existingRow) {
      sheet.getRange(existingRow, 1, 1, headers.length).setValues([row]);
    } else {
      appendRows.push(row);
    }
  });
  if (appendRows.length) {
    sheet.getRange(sheet.getLastRow() + 1, 1, appendRows.length, headers.length).setValues(appendRows);
  }
  invalidateSheetCache("CurriculumYears");
}

function curriculumDeleteRow_(academicYearId, subjectId) {
  const sheet = SS.getSheetByName("CurriculumYears");
  const values = sheet.getDataRange().getValues();
  const headers = values[0].map((h) => String(h).trim());
  const cid = String(academicYearId).trim() + "-" + String(subjectId).trim();
  const c = headers.indexOf("CurriculumID");
  for (let i = values.length - 1; i >= 1; i--) {
    if (String(values[i][c]).trim() === cid) {
      sheet.deleteRow(i + 1);
      invalidateSheetCache("CurriculumYears");
      return true;
    }
  }
  return false;
}

function curriculumLock_() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return null;
  return lock;
}

/**
 * เพิ่ม/แก้ไขรายวิชาในหลักสูตรของปีหนึ่ง (body.isEdit = true -> แก้ไข)
 */
function handleSaveCurriculumSubject(body) {
  const info = curriculumYearInfo_(body.academicYearId);
  if (!info.year) return { status: "error", message: "ไม่พบปีการศึกษาที่เลือก" };
  const parsed = curriculumValuesFromBody_(body);
  if (parsed.error) return { status: "error", message: parsed.error };
  const subjectId = String(body.subjectId).trim();
  const isEdit = body.isEdit === true || body.isEdit === "1" || body.isEdit === 1;

  if (info.isCurrent) {
    // ปีปัจจุบัน: ทำผ่านฟังก์ชันเดิมก่อน (ชีต Subjects) — ไม่สำเร็จ = ไม่แตะหลักสูตร
    const payload = {
      subjectId: subjectId,
      subjectName: parsed.values.SubjectName,
      subjectType: parsed.values.SubjectType,
      evaluationType: parsed.values.EvaluationType,
      subjectGroup: parsed.values.SubjectGroup,
      subjectSubGroup: parsed.values.SubjectSubGroup,
      credit: parsed.values.Credit,
      hours: parsed.values.Hours,
      gradeLevel: parsed.values.GradeLevel,
    };
    const r = isEdit ? handleUpdateSubject(payload) : handleAddSubject(payload);
    if (r.status !== "success") return r;
    invalidateSheetCache("Subjects");
  }

  const lock = curriculumLock_();
  if (!lock) return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  try {
    const exists = getCurriculumRowsForYear_(info.year.AcademicYearID).some((r) => String(r.SubjectID).trim() === subjectId);
    if (!info.isCurrent) {
      if (!isEdit && exists) return { status: "error", message: "มีรหัสวิชานี้ในหลักสูตรปีนี้อยู่แล้ว" };
      if (isEdit && !exists) return { status: "error", message: "ไม่พบรายวิชานี้ในหลักสูตรปีนี้" };
    }
    curriculumWriteRows_(info.year.AcademicYearID, [{ subjectId: subjectId, values: parsed.values }], body.userId);
  } finally {
    lock.releaseLock();
  }
  return { status: "success", message: isEdit ? "แก้ไขรายวิชาเรียบร้อยแล้ว" : "เพิ่มรายวิชาเรียบร้อยแล้ว" };
}

/**
 * เอารายวิชาออกจากหลักสูตรของปีหนึ่ง
 * - ปีปัจจุบัน: ลบผ่าน handleDeleteSubject เดิม (มีขั้นยืนยันเมื่อมีข้อมูลผูก) แล้วลบแถวหลักสูตร
 * - ปีอื่น: เอาออกได้เฉพาะเมื่อปีนั้นยังไม่มีข้อมูลของวิชานี้
 */
function handleRemoveCurriculumSubject(body) {
  const info = curriculumYearInfo_(body.academicYearId);
  if (!info.year) return { status: "error", message: "ไม่พบปีการศึกษาที่เลือก" };
  const subjectId = String(body.subjectId || "").trim();
  if (!subjectId) return { status: "error", message: "ไม่พบรหัสวิชาที่ต้องการเอาออก" };
  const yearId = String(info.year.AcademicYearID).trim();

  if (info.isCurrent) {
    const r = handleDeleteSubject({ subjectId: subjectId, force: !!body.force });
    if (r.status !== "success") return r;
    invalidateSheetCache("Subjects");
  } else {
    const used = curriculumUsageInYear_(yearId)[subjectId] || []; // รวมผลการเรียนย้อนหลัง (19 ธ.ค. 2569)
    if (used.length) {
      return { status: "error", message: "เอาออกไม่ได้ เพราะปีนี้มีข้อมูลของวิชานี้อยู่: " + used.join(", ") };
    }
  }

  const lock = curriculumLock_();
  if (!lock) return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  try {
    curriculumDeleteRow_(yearId, subjectId);
  } finally {
    lock.releaseLock();
  }
  return { status: "success", message: info.isCurrent ? "ลบรายวิชาเรียบร้อยแล้ว" : "เอารายวิชาออกจากหลักสูตรปีนี้แล้ว" };
}

// ===== เอาออกหลายวิชาพร้อมกัน / ล้างหลักสูตรทั้งปี (19 ธ.ค. 2569) =====
// ข้อมูลของปีหนึ่งที่ผูกกับรายวิชา (อ่านแต่ละชีตครั้งเดียว) -> { subjectId: ["ผลการเรียน 3 รายการ", ...] }
function curriculumUsageInYear_(yearId) {
  const usage = {};
  const add = (sid, label) => {
    if (!usage[sid]) usage[sid] = {};
    usage[sid][label] = (usage[sid][label] || 0) + 1;
  };
  [
    ["TeachingAssignments", "การมอบหมายการสอน"],
    ["GradeComponents", "โครงสร้างคะแนน"],
    ["FinalResults", "ผลการเรียน"],
    ["ActivityResults", "ผลกิจกรรมพัฒนาผู้เรียน"],
    ["SemesterSubmissions", "การส่งผลการเรียน"],
  ].forEach(([sheetName, label]) => {
    getSheetData(sheetName).forEach((r) => {
      if (String(r.AcademicYearID).trim() === yearId) add(String(r.SubjectID).trim(), label);
    });
  });
  // ผลการเรียนย้อนหลังที่ใช้ชื่อ/หน่วยกิตจากหลักสูตร (แถวรายคนตามโรงเรียนเดิมไม่นับ เพราะเก็บชื่อวิชาของตัวเอง)
  if (SS.getSheetByName(HIST_SHEET)) {
    getSheetData(HIST_SHEET).forEach((r) => {
      const own = String(r.SubjectName === undefined || r.SubjectName === null ? "" : r.SubjectName).trim();
      if (String(r.AcademicYearID).trim() === yearId && own === "") add(String(r.SubjectID).trim(), "ผลการเรียนย้อนหลัง");
    });
  }
  const out = {};
  Object.keys(usage).forEach((sid) => {
    out[sid] = Object.keys(usage[sid]).map((l) => l + " " + usage[sid][l] + " รายการ");
  });
  return out;
}

// ลบแถวหลักสูตรของปีหนึ่งตามชุดรหัสวิชา (null = ทุกวิชาของปีนั้น) — เรียกภายใน lock เท่านั้น
function curriculumDeleteRowsBulk_(yearId, subjectIdSet) {
  const sheet = SS.getSheetByName("CurriculumYears");
  const values = sheet.getDataRange().getValues();
  const headers = values[0].map((h) => String(h).trim());
  const cY = headers.indexOf("AcademicYearID");
  const cS = headers.indexOf("SubjectID");
  const idx = [];
  for (let i = 1; i < values.length; i++) {
    if (String(values[i][cY]).trim() !== yearId) continue;
    if (subjectIdSet && !subjectIdSet[String(values[i][cS]).trim()]) continue;
    idx.push(i + 1);
  }
  idx.sort((a, b) => b - a);
  let i = 0;
  while (i < idx.length) {
    let start = idx[i];
    let count = 1;
    while (i + count < idx.length && idx[i + count] === start - 1) {
      start = idx[i + count];
      count++;
    }
    sheet.deleteRows(start, count);
    i += count;
  }
  if (idx.length) invalidateSheetCache("CurriculumYears");
  return idx.length;
}

/**
 * เอาออก/ลบหลายวิชาพร้อมกัน — body = { academicYearId, subjectIds: [...] }
 * วิชาที่มีข้อมูลผูกอยู่จะถูกข้าม (ไม่ถามยืนยันแบบลบทีละวิชา) และแจ้งรายการกลับ
 */
function handleRemoveCurriculumSubjectsBulk(body) {
  const info = curriculumYearInfo_(body.academicYearId);
  if (!info.year) return { status: "error", message: "ไม่พบปีการศึกษาที่เลือก" };
  const yearId = String(info.year.AcademicYearID).trim();
  const ids = Array.from(new Set((Array.isArray(body.subjectIds) ? body.subjectIds : []).map((x) => String(x).trim()).filter(Boolean)));
  if (ids.length === 0) return { status: "error", message: "ไม่ได้เลือกรายวิชา" };

  const removed = [];
  const skipped = [];
  if (info.isCurrent) {
    // ปีปัจจุบัน: ลบผ่านฟังก์ชันเดิมทีละวิชา โดยไม่บังคับ (มีข้อมูลผูก = ข้าม)
    ids.forEach((sid) => {
      const r = handleDeleteSubject({ subjectId: sid, force: false });
      if (r.status === "success") removed.push(sid);
      else skipped.push(sid + " (" + (r.status === "confirm_required" ? "มีข้อมูลผูกอยู่ — ลบทีละวิชาเพื่อยืนยัน" : r.message) + ")");
    });
    if (removed.length) invalidateSheetCache("Subjects");
  } else {
    const usage = curriculumUsageInYear_(yearId);
    const inYear = {};
    getCurriculumRowsForYear_(yearId).forEach((x) => (inYear[String(x.SubjectID).trim()] = true));
    ids.forEach((sid) => {
      if (!inYear[sid]) skipped.push(sid + " (ไม่พบในหลักสูตรปีนี้)");
      else if (usage[sid]) skipped.push(sid + " (" + usage[sid].join(", ") + ")");
      else removed.push(sid);
    });
  }

  if (removed.length) {
    const lock = curriculumLock_();
    if (!lock) return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
    try {
      const set = {};
      removed.forEach((sid) => (set[sid] = true));
      curriculumDeleteRowsBulk_(yearId, set);
    } finally {
      lock.releaseLock();
    }
  }
  const verb = info.isCurrent ? "ลบ" : "เอาออก";
  return {
    status: removed.length ? "success" : "error",
    message:
      (removed.length ? verb + "แล้ว " + removed.length + " วิชา" : "ไม่มีวิชาที่" + verb + "ได้") +
      (skipped.length ? " — ข้าม " + skipped.length + " วิชา: " + skipped.join(", ") : ""),
    data: { removed: removed, skipped: skipped },
  };
}

/**
 * ล้างหลักสูตรทั้งปี (เฉพาะปีที่ไม่ใช่ปีปัจจุบัน และปีนั้นยังไม่มีข้อมูลใดผูกกับรายวิชาเลย)
 */
function handleClearCurriculumYear(body) {
  const info = curriculumYearInfo_(body.academicYearId);
  if (!info.year) return { status: "error", message: "ไม่พบปีการศึกษาที่เลือก" };
  if (info.isCurrent) return { status: "error", message: "ล้างหลักสูตรของปีปัจจุบันไม่ได้" };
  const yearId = String(info.year.AcademicYearID).trim();
  const usage = curriculumUsageInYear_(yearId);
  const usedIds = Object.keys(usage);
  if (usedIds.length) {
    return {
      status: "error",
      message: "ล้างไม่ได้ เพราะปีนี้มีข้อมูลผูกกับรายวิชาอยู่ " + usedIds.length + " วิชา เช่น " +
        usedIds.slice(0, 3).map((sid) => sid + " (" + usage[sid].join(", ") + ")").join(", "),
    };
  }
  const lock = curriculumLock_();
  if (!lock) return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  try {
    const n = curriculumDeleteRowsBulk_(yearId, null);
    return { status: "success", message: "ล้างหลักสูตรปี " + info.year.Year + " แล้ว " + n + " วิชา", data: { removed: n } };
  } finally {
    lock.releaseLock();
  }
}

/**
 * คัดลอกหลักสูตรจากปีหนึ่งไปอีกปี (ปีปลายทางต้องยังไม่มีหลักสูตรเลย — ไม่เขียนทับของเดิม)
 */
function handleCopyCurriculum(body) {
  const from = curriculumYearInfo_(body.fromYearId);
  const to = curriculumYearInfo_(body.toYearId);
  if (!from.year || !to.year) return { status: "error", message: "ไม่พบปีการศึกษาที่เลือก" };
  if (String(from.year.AcademicYearID) === String(to.year.AcademicYearID)) {
    return { status: "error", message: "ปีต้นทางและปีปลายทางต้องเป็นคนละปี" };
  }
  const lock = curriculumLock_();
  if (!lock) return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  try {
    if (getCurriculumRowsForYear_(to.year.AcademicYearID).length > 0) {
      return { status: "error", message: "ปีปลายทางมีหลักสูตรอยู่แล้ว (คัดลอกได้เฉพาะปีที่ยังไม่มีหลักสูตร)" };
    }
    const src = getCurriculumRowsForYear_(from.year.AcademicYearID);
    if (src.length === 0) return { status: "error", message: "ปีต้นทางยังไม่มีหลักสูตร" };
    const items = src.map((r) => {
      const values = {};
      CURRICULUM_FIELDS.forEach((f) => (values[f] = r[f]));
      return { subjectId: r.SubjectID, values: values, orderIndex: r.OrderIndex, yearValue: to.year.AcademicYearID };
    });
    curriculumWriteRows_(to.year.AcademicYearID, items, body.userId);
    return { status: "success", message: "คัดลอกหลักสูตร " + items.length + " รายวิชา จากปี " + from.year.Year + " ไปปี " + to.year.Year + " แล้ว" };
  } finally {
    lock.releaseLock();
  }
}

/**
 * นำเข้ารายวิชาจากไฟล์เข้าหลักสูตรของปีหนึ่ง
 * - ปีปัจจุบัน: ใช้ handleAddSubjectsBulk เดิม แล้วเพิ่มรายวิชาที่นำเข้าสำเร็จลงหลักสูตรปีนี้
 * - ปีอื่น: เพิ่มลงหลักสูตรของปีนั้นอย่างเดียว (ข้ามรหัสที่มีในหลักสูตรปีนี้แล้ว/ซ้ำในไฟล์/ข้อมูลไม่ถูกต้อง)
 */
function handleAddCurriculumSubjectsBulk(body) {
  const info = curriculumYearInfo_(body.academicYearId);
  if (!info.year) return { status: "error", message: "ไม่พบปีการศึกษาที่เลือก" };
  const inputRows = body.subjects;
  if (!Array.isArray(inputRows) || inputRows.length === 0) {
    return { status: "error", message: "ไม่พบข้อมูลรายวิชาที่จะนำเข้า" };
  }
  const yearId = info.year.AcademicYearID;

  if (info.isCurrent) {
    const r = handleAddSubjectsBulk({ subjects: inputRows });
    if (r.status !== "success") return r;
    invalidateSheetCache("Subjects");
    const lock = curriculumLock_();
    if (!lock) return { status: "error", message: "นำเข้ารายวิชาแล้ว แต่ยังเพิ่มลงหลักสูตรปีนี้ไม่ได้ (ระบบไม่ว่าง) กรุณาแจ้งผู้ดูแลระบบ" };
    try {
      const inYear = {};
      getCurriculumRowsForYear_(yearId).forEach((x) => (inYear[String(x.SubjectID).trim()] = true));
      const subjectById = {};
      getSheetData("Subjects").forEach((s) => (subjectById[String(s.SubjectID).trim()] = s));
      const items = [];
      inputRows.forEach((row) => {
        const sid = String(row.subjectId || "").trim();
        const s = subjectById[sid];
        if (!sid || !s || inYear[sid]) return;
        const values = {};
        CURRICULUM_FIELDS.forEach((f) => (values[f] = s[f] === undefined ? "" : s[f]));
        items.push({ subjectId: sid, values: values });
        inYear[sid] = true;
      });
      if (items.length) curriculumWriteRows_(yearId, items, body.userId);
    } finally {
      lock.releaseLock();
    }
    return r;
  }

  const lock = curriculumLock_();
  if (!lock) return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  try {
    const inYear = {};
    getCurriculumRowsForYear_(yearId).forEach((x) => (inYear[String(x.SubjectID).trim()] = true));
    const items = [];
    const skipped = [];
    inputRows.forEach((row, i) => {
      const rowNum = i + 2;
      const sid = String(row.subjectId || "").trim();
      const parsed = curriculumValuesFromBody_(Object.assign({}, row, { hours: undefined }));
      if (parsed.error) {
        skipped.push(`แถว ${rowNum} (${sid || "ไม่ระบุรหัส"}): ${parsed.error === "กรุณากรอกข้อมูลให้ครบถ้วน" ? "ข้อมูลไม่ครบถ้วน" : parsed.error}`);
        return;
      }
      if (inYear[sid]) {
        skipped.push(`แถว ${rowNum} (${sid}): มีรหัสวิชานี้ในหลักสูตรปีนี้แล้ว`);
        return;
      }
      inYear[sid] = true;
      items.push({ subjectId: sid, values: parsed.values });
    });
    if (items.length) curriculumWriteRows_(yearId, items, body.userId);
    const message =
      items.length > 0
        ? `นำเข้าสำเร็จ ${items.length} รายวิชา` + (skipped.length > 0 ? ` (ข้าม ${skipped.length} รายการ: ${skipped.join(", ")})` : "")
        : `ไม่สามารถนำเข้ารายวิชาใดได้เลย: ${skipped.join(", ")}`;
    return { status: items.length > 0 ? "success" : "error", message: message, data: { addedCount: items.length, skipped: skipped } };
  } finally {
    lock.releaseLock();
  }
}

// =====================================================================
// ตรวจสอบข้อมูลนักเรียน (28 ธ.ค. 2569)
// - ครูประจำชั้นตรวจ 7 หัวข้อของนักเรียนห้องตนเอง (ทุกระดับชั้น) ตรวจใหม่ทุกปีการศึกษา
// - "ถูกต้อง" = บันทึกสถานะ; "แก้ไข" = สร้างคำขอ ข้อมูลจริงในชีต Students เปลี่ยนเมื่อนายทะเบียนอนุมัติเท่านั้น
// - ชีต StudentDataChecks = สถานะล่าสุด 1 แถว/นักเรียน/ปี, ชีต StudentDataRequests = คำขอทุกครั้งพร้อมค่าเดิม/ค่าใหม่/ผู้ทำ
// =====================================================================
const SDC_CHECK_SHEET = "StudentDataChecks";
const SDC_REQUEST_SHEET = "StudentDataRequests";
const SDC_FIELDS = {
  firstName: { col: "FirstName", label: "ชื่อตัว" },
  lastName: { col: "LastName", label: "ชื่อสกุล" },
  birthDate: { col: "BirthDate", label: "วันเดือนปีเกิด" },
  citizenId: { col: "CitizenID", label: "เลขประจำตัวประชาชน" },
  fatherName: { col: "FatherName", label: "ชื่อสกุลบิดา" },
  motherName: { col: "MotherName", label: "ชื่อสกุลมารดา" },
  religion: { col: "Religion", label: "ศาสนา" },
};
const SDC_OK = "ถูกต้อง";
const SDC_PENDING = "รออนุมัติ";
const SDC_APPROVED = "อนุมัติ";
const SDC_REJECTED = "ไม่อนุมัติ";
const SDC_CANCELLED = "ยกเลิก";
const SDC_NOT_READY = "ยังไม่ได้สร้างชีตของระบบตรวจสอบข้อมูลนักเรียน กรุณาแจ้งผู้ดูแลระบบ";

// ค่าในชีต -> ข้อความ (วันที่เป็น yyyy-MM-dd)
function sdcText_(v) {
  if (v === undefined || v === null) return "";
  if (v instanceof Date) return isNaN(v.getTime()) ? "" : Utilities.formatDate(v, "Asia/Bangkok", "yyyy-MM-dd");
  return String(v).trim();
}

function sdcStudentValues_(student) {
  const out = {};
  Object.keys(SDC_FIELDS).forEach((f) => (out[f] = sdcText_(student[SDC_FIELDS[f].col])));
  return out;
}

// ตรวจ/จัดรูปค่าที่ขอแก้ คืน { value } หรือ { error }
function sdcNormalize_(field, raw) {
  const label = SDC_FIELDS[field].label;
  let v = String(raw === undefined || raw === null ? "" : raw).replace(/\s+/g, " ").trim();
  if (!v) return { error: "กรุณากรอก" + label };
  if (/[<>]/.test(v) || /^[=+@]/.test(v)) return { error: label + "มีอักขระที่ไม่อนุญาต" };
  if (v.length > 120) return { error: label + "ยาวเกินไป" };
  if (field === "birthDate") {
    const m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const d = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
    if (!d || d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return { error: "วันเดือนปีเกิดไม่ถูกต้อง" };
    const nowYear = new Date().getFullYear();
    if (+m[1] < nowYear - 25 || +m[1] > nowYear) return { error: "ปีเกิดไม่อยู่ในช่วงของนักเรียน" };
  }
  if (field === "citizenId") {
    v = v.replace(/[\s-]/g, "").toUpperCase();
    // เลข 13 หลัก หรือรหัส G ตามด้วยเลข 12 หลัก (นักเรียนไม่มีเลขประจำตัวประชาชน)
    if (!/^(\d{13}|G\d{12})$/.test(v)) return { error: "เลขประจำตัวประชาชนต้องมี 13 หลัก" };
  }
  if ((field === "firstName" || field === "lastName") && /^(เด็กชาย|เด็กหญิง|ด\.ช\.|ด\.ญ\.|นางสาว|น\.ส\.)/.test(v)) {
    return { error: label + "ไม่ต้องใส่คำนำหน้า" };
  }
  return { value: v };
}

// ห้องของปีปัจจุบันที่ครูคนนี้เป็นครูประจำชั้น { ClassID: แถวห้อง }
function sdcHomeroomClasses_(userId, yearId) {
  const out = {};
  getCachedSheetData("Classes", 60).forEach((c) => {
    if (String(c.AcademicYearID) !== yearId) return;
    if (String(c.HomeroomTeacherUserID) === userId || String(c.HomeroomTeacherUserID2) === userId) out[String(c.ClassID)] = c;
  });
  return out;
}

// ข้อมูล 1 คนสำหรับหน้าครู: ค่าปัจจุบัน + สถานะรายหัวข้อ + คำขอล่าสุดของหัวข้อที่รออนุมัติ/ไม่อนุมัติ
function sdcRecord_(student, checkRow, requestByField) {
  const status = {};
  const requests = {};
  Object.keys(SDC_FIELDS).forEach((f) => {
    status[f] = checkRow ? sdcText_(checkRow[SDC_FIELDS[f].col]) : "";
    const r = requestByField ? requestByField[f] : null;
    if (r && (status[f] === SDC_PENDING || status[f] === SDC_REJECTED)) {
      requests[f] = { newValue: sdcText_(r.NewValue), note: sdcText_(r.Note) };
    }
  });
  return { values: sdcStudentValues_(student), status: status, requests: requests };
}

/** หน้าครูประจำชั้น (อ่านอย่างเดียว) */
function handleGetStudentCheckPageData(body) {
  const info = curriculumYearInfo_("");
  const yearId = String(info.currentYearId);
  const year = info.years.find((y) => String(y.AcademicYearID) === yearId);
  const classById = sdcHomeroomClasses_(String(body.userId), yearId);
  if (!SS.getSheetByName(SDC_CHECK_SHEET) || !SS.getSheetByName(SDC_REQUEST_SHEET)) return { status: "error", message: SDC_NOT_READY };

  const studentById = {};
  getSheetData("Students").forEach((s) => (studentById[String(s.StudentID).trim()] = s));
  const checkById = {};
  getSheetData(SDC_CHECK_SHEET).forEach((r) => {
    if (String(r.AcademicYearID) === yearId) checkById[String(r.StudentID)] = r;
  });
  const requestById = {};
  getSheetData(SDC_REQUEST_SHEET).forEach((r) => {
    if (String(r.AcademicYearID) !== yearId) return;
    const sid = String(r.StudentID);
    if (!requestById[sid]) requestById[sid] = {};
    requestById[sid][r.Field] = r; // แถวหลังสุด = ล่าสุด
  });

  const students = [];
  getActiveEnrollments().forEach((e) => {
    const c = classById[String(e.ClassID)];
    const sid = String(e.StudentID).trim();
    const s = studentById[sid];
    if (!c || !s) return;
    const rec = sdcRecord_(s, checkById[sid], requestById[sid]);
    students.push({
      studentId: sid,
      classId: String(c.ClassID),
      classLabel: String(c.GradeLevel).trim() + "/" + String(c.RoomNumber),
      studentNumber: String(e.StudentNumber),
      prefixName: String(s.PrefixName || ""),
      values: rec.values,
      status: rec.status,
      requests: rec.requests,
    });
  });
  students.sort(
    (a, b) =>
      a.classLabel.localeCompare(b.classLabel, "th", { numeric: true }) ||
      (Number(a.studentNumber) || 0) - (Number(b.studentNumber) || 0)
  );
  return { status: "success", data: { academicYearId: yearId, year: year ? String(year.Year) : "", students: students } };
}

// อ่านชีตทั้งแผ่นพร้อมตำแหน่งคอลัมน์ (โยน error ถ้าหัวคอลัมน์ไม่ครบ)
function sdcOpen_(name, required) {
  const sheet = SS.getSheetByName(name);
  if (!sheet) throw new Error("ไม่พบชีต " + name);
  const values = sheet.getDataRange().getValues();
  const headers = values[0].map((h) => String(h).trim());
  const col = {};
  required.forEach((h) => {
    col[h] = headers.indexOf(h);
    if (col[h] === -1) throw new Error("ชีต " + name + " ไม่มีคอลัมน์ " + h);
  });
  return { sheet: sheet, values: values, headers: headers, col: col };
}
const SDC_CHECK_COLS = ["CheckID", "StudentID", "AcademicYearID", "FirstName", "LastName", "BirthDate", "CitizenID", "FatherName", "MotherName", "Religion", "CheckedBy", "CheckedAt"];
const SDC_REQUEST_COLS = ["RequestID", "StudentID", "AcademicYearID", "Field", "OldValue", "NewValue", "Status", "RequestedBy", "RequestedAt", "ReviewedBy", "ReviewedAt", "Note"];

// เขียนแถว (index ใน values; >= จำนวนแถวเดิม = ต่อท้าย) เป็นข้อความล้วน กันชีตแปลงวันที่/เลข 13 หลัก
function sdcWriteRows_(t, indexes) {
  const sorted = Array.from(new Set(indexes)).sort((a, b) => a - b);
  if (!sorted.length) return;
  const need = sorted[sorted.length - 1] + 1;
  if (need > t.sheet.getMaxRows()) t.sheet.insertRowsAfter(t.sheet.getMaxRows(), need - t.sheet.getMaxRows() + 200);
  let i = 0;
  while (i < sorted.length) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
    const rows = t.values.slice(sorted[i], sorted[j] + 1).map((r) => r.map(sdcText_));
    t.sheet.getRange(sorted[i] + 1, 1, rows.length, t.headers.length).setNumberFormat("@").setValues(rows);
    i = j + 1;
  }
}

/** ครูประจำชั้นบันทึกผลตรวจ 1 คน: body = { studentId, items: [{ field, action: "ok"|"edit", seen, value? }] } */
function handleSaveStudentCheck(body) {
  const sid = String(body.studentId || "").trim();
  const items = Array.isArray(body.items) ? body.items : [];
  if (!sid || !items.length) return { status: "error", message: "ไม่มีรายการที่ต้องบันทึก" };

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  }
  try {
    if (!SS.getSheetByName(SDC_CHECK_SHEET) || !SS.getSheetByName(SDC_REQUEST_SHEET)) return { status: "error", message: SDC_NOT_READY };
    const yearId = String(curriculumYearInfo_("").currentYearId);
    const classById = sdcHomeroomClasses_(String(body.userId), yearId);
    if (!getActiveEnrollments().some((e) => String(e.StudentID).trim() === sid && classById[String(e.ClassID)])) {
      return { status: "error", message: "นักเรียนคนนี้ไม่ได้อยู่ในห้องที่ท่านเป็นครูประจำชั้น" };
    }
    const student = getSheetData("Students").find((s) => String(s.StudentID).trim() === sid);
    if (!student) return { status: "error", message: "ไม่พบนักเรียนคนนี้ในระบบ" };
    const current = sdcStudentValues_(student);

    // ตรวจทุกหัวข้อก่อน (ผิดแม้ข้อเดียว = ไม่บันทึกอะไรเลย)
    const errors = [];
    const plan = {};
    items.forEach((it) => {
      const f = String((it && it.field) || "");
      if (!Object.prototype.hasOwnProperty.call(SDC_FIELDS, f)) return errors.push("ไม่รู้จักหัวข้อ " + f);
      if (sdcText_(it.seen) !== current[f]) return errors.push(SDC_FIELDS[f].label + "มีการเปลี่ยนแปลงแล้ว กรุณาโหลดหน้าใหม่");
      if (it.action === "ok") {
        if (!current[f]) return errors.push(SDC_FIELDS[f].label + "ยังไม่มีข้อมูล กรุณากดแก้ไข");
        plan[f] = { ok: true };
      } else if (it.action === "edit") {
        const n = sdcNormalize_(f, it.value);
        if (n.error) return errors.push(n.error);
        if (n.value === current[f]) return errors.push(SDC_FIELDS[f].label + "เหมือนข้อมูลเดิม ให้กดถูกต้อง");
        plan[f] = { value: n.value };
      } else errors.push("คำสั่งไม่ถูกต้อง");
    });
    if (errors.length) return { status: "error", message: errors.join(", ") };

    const checks = sdcOpen_(SDC_CHECK_SHEET, SDC_CHECK_COLS);
    const reqs = sdcOpen_(SDC_REQUEST_SHEET, SDC_REQUEST_COLS);
    const now = Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd HH:mm:ss");
    const by = String(body.userId || "");
    const rc = reqs.col;
    const touched = [];
    Object.keys(plan).forEach((f) => {
      // คำขอเดิมที่ยังรออนุมัติของหัวข้อนี้ถูกแทนที่ (เก็บแถวไว้เป็นประวัติ)
      for (let i = 1; i < reqs.values.length; i++) {
        const r = reqs.values[i];
        if (String(r[rc.StudentID]) === sid && String(r[rc.AcademicYearID]) === yearId && r[rc.Field] === f && r[rc.Status] === SDC_PENDING) {
          r[rc.Status] = SDC_CANCELLED;
          r[rc.ReviewedBy] = by;
          r[rc.ReviewedAt] = now;
          touched.push(i);
        }
      }
      if (plan[f].ok) return;
      const row = new Array(reqs.headers.length).fill("");
      row[rc.RequestID] = "SDR-" + Utilities.getUuid();
      row[rc.StudentID] = sid;
      row[rc.AcademicYearID] = yearId;
      row[rc.Field] = f;
      row[rc.OldValue] = current[f];
      row[rc.NewValue] = plan[f].value;
      row[rc.Status] = SDC_PENDING;
      row[rc.RequestedBy] = by;
      row[rc.RequestedAt] = now;
      reqs.values.push(row);
      touched.push(reqs.values.length - 1);
    });

    const cc = checks.col;
    const checkId = yearId + "-" + sid;
    let idx = checks.values.findIndex((r, i) => i > 0 && String(r[cc.CheckID]) === checkId);
    if (idx === -1) {
      const row = new Array(checks.headers.length).fill("");
      row[cc.CheckID] = checkId;
      row[cc.StudentID] = sid;
      row[cc.AcademicYearID] = yearId;
      checks.values.push(row);
      idx = checks.values.length - 1;
    }
    const checkRow = checks.values[idx];
    Object.keys(plan).forEach((f) => (checkRow[cc[SDC_FIELDS[f].col]] = plan[f].ok ? SDC_OK : SDC_PENDING));
    checkRow[cc.CheckedBy] = by;
    checkRow[cc.CheckedAt] = now;

    // เขียนคำขอก่อนสถานะ: ถ้าล้มกลางทาง กดบันทึกซ้ำได้ (คำขอเดิมถูกแทนที่)
    if (touched.length) {
      sdcWriteRows_(reqs, touched);
      invalidateSheetCache(SDC_REQUEST_SHEET);
    }
    sdcWriteRows_(checks, [idx]);
    invalidateSheetCache(SDC_CHECK_SHEET);

    const toObj = (t, r) => {
      const o = {};
      t.headers.forEach((h, i) => (o[h] = r[i]));
      return o;
    };
    const latest = {};
    reqs.values.slice(1).forEach((r) => {
      if (String(r[rc.StudentID]) === sid && String(r[rc.AcademicYearID]) === yearId) latest[r[rc.Field]] = toObj(reqs, r);
    });
    const nEdit = Object.keys(plan).filter((f) => !plan[f].ok).length;
    return {
      status: "success",
      message: nEdit ? "บันทึกแล้ว ส่งคำขอแก้ไข " + nEdit + " หัวข้อให้นายทะเบียนอนุมัติ" : "บันทึกผลการตรวจสอบแล้ว",
      data: sdcRecord_(student, toObj(checks, checkRow), latest),
    };
  } finally {
    lock.releaseLock();
  }
}

/** หน้านายทะเบียน: คำขอที่รออนุมัติ (ทุกปี) + ที่พิจารณาแล้วของปีปัจจุบัน (อ่านอย่างเดียว) */
function handleGetStudentDataRequests() {
  if (!SS.getSheetByName(SDC_REQUEST_SHEET)) return { status: "error", message: SDC_NOT_READY };
  const yearId = String(curriculumYearInfo_("").currentYearId);
  const rows = getSheetData(SDC_REQUEST_SHEET).filter(
    (r) => r.Status === SDC_PENDING || (String(r.AcademicYearID) === yearId && (r.Status === SDC_APPROVED || r.Status === SDC_REJECTED))
  );
  const studentById = {};
  const nameById = {};
  const classOf = {};
  if (rows.length) {
    getSheetData("Students").forEach((s) => (studentById[String(s.StudentID).trim()] = s));
    getSheetData("Users").forEach((u) => (nameById[String(u.UserID)] = String(u.FullName || "")));
    const classById = {};
    getCachedSheetData("Classes", 60).forEach((c) => (classById[String(c.ClassID)] = c));
    getCachedSheetData("StudentEnrollments", 1800).forEach((e) => {
      const c = classById[String(e.ClassID)];
      if (c) classOf[String(c.AcademicYearID) + "|" + String(e.StudentID).trim()] = String(c.GradeLevel).trim() + "/" + String(c.RoomNumber);
    });
  }
  const list = [];
  rows.forEach((r) => {
    const sid = String(r.StudentID);
    const s = studentById[sid];
    const spec = SDC_FIELDS[r.Field];
    if (!s || !spec) return;
    list.push({
      requestId: String(r.RequestID),
      studentId: sid,
      fullName: String(s.PrefixName || "") + String(s.FirstName || "") + " " + String(s.LastName || ""),
      classLabel: classOf[String(r.AcademicYearID) + "|" + sid] || "",
      field: String(r.Field),
      label: spec.label,
      currentValue: sdcText_(s[spec.col]),
      oldValue: sdcText_(r.OldValue),
      newValue: sdcText_(r.NewValue),
      status: String(r.Status),
      requestedBy: nameById[String(r.RequestedBy)] || String(r.RequestedBy),
      requestedAt: sdcText_(r.RequestedAt),
      reviewedBy: nameById[String(r.ReviewedBy)] || String(r.ReviewedBy || ""),
      reviewedAt: sdcText_(r.ReviewedAt),
      note: sdcText_(r.Note),
    });
  });
  return { status: "success", data: { requests: list } };
}

/** นายทะเบียนพิจารณา: body = { decision: "approve"|"reject", note?, items: [{ requestId, seen }] } (seen = ค่าปัจจุบันที่เห็นบนหน้าจอ) */
function handleReviewStudentDataRequests(body) {
  const approve = body.decision === "approve";
  if (!approve && body.decision !== "reject") return { status: "error", message: "คำสั่งไม่ถูกต้อง" };
  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length) return { status: "error", message: "กรุณาเลือกคำขอ" };
  if (items.length > 200) return { status: "error", message: "พิจารณาได้ครั้งละไม่เกิน 200 รายการ" };
  const note = String(body.note || "").replace(/\s+/g, " ").trim().slice(0, 300);
  if (!approve && !note) return { status: "error", message: "กรุณาระบุเหตุผลที่ไม่อนุมัติ" };

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  }
  try {
    const reqs = sdcOpen_(SDC_REQUEST_SHEET, SDC_REQUEST_COLS);
    const checks = sdcOpen_(SDC_CHECK_SHEET, SDC_CHECK_COLS);
    const studs = sdcOpen_("Students", ["StudentID"].concat(Object.keys(SDC_FIELDS).map((f) => SDC_FIELDS[f].col)));
    const rc = reqs.col;
    const cc = checks.col;
    const reqIdx = {};
    reqs.values.forEach((r, i) => { if (i) reqIdx[String(r[rc.RequestID])] = i; });
    const checkIdx = {};
    checks.values.forEach((r, i) => { if (i) checkIdx[String(r[cc.CheckID])] = i; });
    const studIdx = {};
    studs.values.forEach((r, i) => { if (i) studIdx[String(r[studs.col.StudentID]).trim()] = i; });

    const now = Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd HH:mm:ss");
    const by = String(body.userId || "");
    const skipped = [];
    const reqTouched = [];
    const checkTouched = [];
    let studentsWritten = 0;
    items.forEach((it) => {
      const i = reqIdx[String((it && it.requestId) || "")];
      const r = i === undefined ? null : reqs.values[i];
      if (!r || r[rc.Status] !== SDC_PENDING) return skipped.push("คำขอถูกพิจารณาหรือแก้ไขไปแล้ว");
      const f = String(r[rc.Field]);
      const sid = String(r[rc.StudentID]).trim();
      const si = studIdx[sid];
      if (si === undefined || !Object.prototype.hasOwnProperty.call(SDC_FIELDS, f)) return skipped.push(sid + ": ไม่พบนักเรียน");
      if (approve) {
        const c = studs.col[SDC_FIELDS[f].col];
        const cur = sdcText_(studs.values[si][c]);
        if (cur !== sdcText_(it.seen)) return skipped.push(sid + ": " + SDC_FIELDS[f].label + "ในระบบเปลี่ยนไปแล้ว กรุณาโหลดใหม่");
        const n = sdcNormalize_(f, sdcText_(r[rc.NewValue]));
        if (n.error) return skipped.push(sid + ": " + n.error);
        if (cur !== n.value) {
          // แก้เฉพาะช่องเดียวของนักเรียนคนนี้ ไม่เขียนทับทั้งแถว
          const cell = studs.sheet.getRange(si + 1, c + 1);
          if (f === "citizenId") cell.setNumberFormat("@"); // กันเลข 0 นำหน้าหาย
          cell.setValue(n.value);
          studs.values[si][c] = n.value;
          studentsWritten++;
        }
        r[rc.OldValue] = cur;
      }
      r[rc.Status] = approve ? SDC_APPROVED : SDC_REJECTED;
      r[rc.ReviewedBy] = by;
      r[rc.ReviewedAt] = now;
      r[rc.Note] = note;
      reqTouched.push(i);
      const ci = checkIdx[String(r[rc.AcademicYearID]) + "-" + sid];
      if (ci !== undefined) {
        checks.values[ci][cc[SDC_FIELDS[f].col]] = approve ? SDC_OK : SDC_REJECTED;
        checkTouched.push(ci);
      }
    });

    if (studentsWritten) {
      invalidateSheetCache("Students");
      CacheService.getScriptCache().remove("classesPageData");
    }
    if (reqTouched.length) {
      sdcWriteRows_(checks, checkTouched);
      sdcWriteRows_(reqs, reqTouched);
      invalidateSheetCache(SDC_CHECK_SHEET);
      invalidateSheetCache(SDC_REQUEST_SHEET);
    }
    const tail = skipped.length ? " (ข้าม " + skipped.length + " รายการ: " + skipped.slice(0, 5).join(", ") + ")" : "";
    if (!reqTouched.length) return { status: "error", message: "ไม่ได้ดำเนินการ" + tail };
    return {
      status: "success",
      message: (approve ? "อนุมัติและแก้ข้อมูลแล้ว " : "บันทึกไม่อนุมัติแล้ว ") + reqTouched.length + " รายการ" + tail,
      data: { done: reqTouched.length, skipped: skipped },
    };
  } finally {
    lock.releaseLock();
  }
}

// =====================================================================
// คุณลักษณะอันพึงประสงค์ + การอ่าน คิดวิเคราะห์ และเขียน (ชีต YearEvaluations) — 25 ธ.ค. 2569
// - ผลสรุปรายปี 1 แถว/นักเรียน/ปี ค่า 3 ดีเยี่ยม, 2 ดี, 1 ผ่าน, 0 ไม่ผ่าน
// - บันทึกเฉพาะปีการศึกษาปัจจุบัน; หน้าเว็บส่งมาเฉพาะช่องที่เปลี่ยน (ไม่ส่ง = ไม่แตะ, ส่งค่าว่าง = ลบค่านั้น)
// - ชั้น ป.1-ป.6 เท่านั้น ไม่แตะชีตคะแนน/ผลการเรียนใดๆ
// =====================================================================
const YEVAL_SHEET = "YearEvaluations";
const YEVAL_HEADERS = ["EvaluationID", "StudentID", "AcademicYearID", "GradeLevel", "Characteristics", "ReadThinkWrite", "RecordedBy", "RecordedAt", "Activity"];
const YEVAL_FIELDS = { characteristics: "Characteristics", readThink: "ReadThinkWrite", activity: "Activity" };
const YEVAL_VALUES = ["0", "1", "2", "3"];
const YEVAL_ACTIVITY_VALUES = ["ผ", "มผ"]; // กิจกรรมพัฒนาผู้เรียนภาพรวม

// นักเรียนที่กำลังศึกษาในห้อง ป.1-ป.6 ของปีปัจจุบัน พร้อมผลของปีนั้น (classFilter = เลือกเฉพาะห้องที่ต้องการ)
function yevalPageData_(classFilter) {
  const info = curriculumYearInfo_("");
  const yearId = String(info.currentYearId);
  const year = info.years.find((y) => String(y.AcademicYearID) === yearId);
  const classById = {};
  getCachedSheetData("Classes", 60).forEach((c) => {
    if (String(c.AcademicYearID) !== yearId || isNaN(histGradeNumber_(c.GradeLevel))) return;
    if (classFilter && !classFilter(c)) return;
    classById[String(c.ClassID)] = c;
  });
  const studentById = {};
  getSheetData("Students").forEach((s) => (studentById[String(s.StudentID)] = s));
  const results = {};
  getSheetData(YEVAL_SHEET).forEach((r) => {
    if (String(r.AcademicYearID) !== yearId) return;
    results[String(r.StudentID)] = r;
  });
  const students = [];
  getActiveEnrollments().forEach((e) => {
    const c = classById[String(e.ClassID)];
    if (!c) return;
    const s = studentById[String(e.StudentID)] || {};
    const r = results[String(e.StudentID)] || {};
    const text = (v) => (v === undefined || v === null ? "" : String(v));
    students.push({
      studentId: String(e.StudentID),
      gradeLevel: String(c.GradeLevel).trim(),
      classLabel: String(c.GradeLevel).trim() + "/" + String(c.RoomNumber),
      roomNumber: String(c.RoomNumber),
      studentNumber: String(e.StudentNumber),
      fullName: String(s.PrefixName || "") + String(s.FirstName || "") + " " + String(s.LastName || ""),
      characteristics: text(r.Characteristics),
      readThink: text(r.ReadThinkWrite),
      activity: text(r.Activity),
    });
  });
  students.sort(
    (a, b) =>
      histGradeNumber_(a.gradeLevel) - histGradeNumber_(b.gradeLevel) ||
      a.roomNumber.localeCompare(b.roomNumber, "th", { numeric: true }) ||
      (Number(a.studentNumber) || 0) - (Number(b.studentNumber) || 0)
  );
  return { academicYearId: yearId, year: year ? String(year.Year) : "", students: students };
}

function handleGetYearEvaluationPageData() {
  return { status: "success", data: yevalPageData_(null) };
}

function handleGetHomeroomEvaluationData(body) {
  const userId = String(body.userId);
  return {
    status: "success",
    data: yevalPageData_((c) => String(c.HomeroomTeacherUserID) === userId || String(c.HomeroomTeacherUserID2) === userId),
  };
}

// ผลภาพรวม "ผ" -> เติม "ผ" ในรายกิจกรรม (ActivityResults) ของระดับชั้นนั้นเฉพาะที่ยังไม่มีแถว
// ไม่แก้/ไม่ลบแถวเดิม (ที่ครูหรือนายทะเบียนบันทึก "มผ" ไว้ยังอยู่) — ผู้เรียกต้องถือ script lock อยู่แล้ว (25 ธ.ค. 2569)
function yevalFillActivityResults_(studentIds, academicYearId, rawStudentId, userId) {
  const sheet = SS.getSheetByName("ActivityResults");
  if (!sheet) throw new Error("ไม่พบชีต ActivityResults");
  const data = sheet.getDataRange().getValues();
  const headers = data[0].map((h) => String(h).trim());
  const col = {};
  ["ActivityResultID", "AcademicYearID", "ClassID", "SubjectID", "StudentID", "Result", "RecordedBy", "RecordedAt"].forEach((h) => {
    col[h] = headers.indexOf(h);
    if (col[h] === -1) throw new Error("ชีต ActivityResults ไม่มีคอลัมน์ " + h);
  });
  const existing = {};
  let maxNum = 0;
  for (let i = 1; i < data.length; i++) {
    existing[data[i][col.ClassID] + "|" + data[i][col.SubjectID] + "|" + data[i][col.StudentID]] = true;
    const n = parseInt(String(data[i][col.ActivityResultID]).replace(/[^0-9]/g, ""), 10);
    if (!isNaN(n) && n > maxNum) maxNum = n;
  }
  const classById = {};
  getCachedSheetData("Classes", 60).forEach((c) => {
    if (String(c.AcademicYearID) === String(academicYearId)) classById[String(c.ClassID)] = c;
  });
  const classOfStudent = {};
  getActiveEnrollments().forEach((e) => {
    const c = classById[String(e.ClassID)];
    if (c && !isNaN(histGradeNumber_(c.GradeLevel))) classOfStudent[String(e.StudentID)] = c;
  });
  const activities = getSheetData("Subjects").filter((s) => s.SubjectType === "กิจกรรมพัฒนาผู้เรียน");
  const now = new Date();
  const rows = [];
  studentIds.forEach((sid) => {
    const cls = classOfStudent[sid];
    if (!cls) return;
    activities.forEach((a) => {
      if (String(a.GradeLevel) !== String(cls.GradeLevel)) return;
      const key = cls.ClassID + "|" + a.SubjectID + "|" + rawStudentId[sid];
      if (existing[key]) return;
      existing[key] = true;
      maxNum += 1;
      const row = new Array(headers.length).fill("");
      row[col.ActivityResultID] = "AR" + String(maxNum).padStart(6, "0");
      row[col.AcademicYearID] = academicYearId;
      row[col.ClassID] = cls.ClassID;
      row[col.SubjectID] = a.SubjectID;
      row[col.StudentID] = rawStudentId[sid];
      row[col.Result] = "ผ";
      row[col.RecordedBy] = "YearEval:" + (userId || "");
      row[col.RecordedAt] = now;
      rows.push(row);
    });
  });
  if (rows.length) {
    sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, headers.length).setValues(rows);
    invalidateSheetCache("ActivityResults");
  }
  return rows.length;
}

/** body = { academicYearId, entries: [{ studentId, characteristics?, readThink?, activity? }] } */
function handleSaveYearEvaluations(body) {
  const info = curriculumYearInfo_(body.academicYearId);
  if (!info.year || !info.isCurrent) {
    return { status: "error", message: "บันทึกได้เฉพาะปีการศึกษาปัจจุบัน กรุณาโหลดหน้าใหม่" };
  }
  const entries = Array.isArray(body.entries) ? body.entries : [];
  if (entries.length === 0) return { status: "error", message: "ไม่มีข้อมูลที่เปลี่ยนแปลง" };

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  }
  try {
    const yearKey = String(info.year.AcademicYearID).trim();
    const gradeByClass = {};
    getCachedSheetData("Classes", 60).forEach((c) => {
      if (String(c.AcademicYearID) === yearKey && !isNaN(histGradeNumber_(c.GradeLevel))) gradeByClass[String(c.ClassID)] = String(c.GradeLevel).trim();
    });
    const gradeByStudent = {};
    getActiveEnrollments().forEach((e) => {
      const g = gradeByClass[String(e.ClassID)];
      if (g) gradeByStudent[String(e.StudentID)] = g;
    });
    const rawId = {};
    getSheetData("Students").forEach((s) => (rawId[String(s.StudentID)] = s.StudentID));

    // ตรวจทุกค่าก่อน (ผิดแม้ช่องเดียว = ไม่บันทึกอะไรเลย)
    const errors = [];
    const plan = {};
    entries.forEach((en) => {
      const sid = String(en.studentId || "").trim();
      if (!gradeByStudent[sid]) {
        errors.push(sid + ": ไม่ใช่นักเรียน ป.1-ป.6 ที่กำลังศึกษาในปีนี้");
        return;
      }
      Object.keys(YEVAL_FIELDS).forEach((f) => {
        if (en[f] === undefined || en[f] === null) return;
        const v = String(en[f]).trim();
        const allowed = f === "activity" ? YEVAL_ACTIVITY_VALUES : YEVAL_VALUES;
        if (v !== "" && allowed.indexOf(v) === -1) {
          errors.push(sid + (f === "activity" ? ": กิจกรรมต้องเป็น ผ หรือ มผ" : ": ค่าต้องเป็น 0-3"));
          return;
        }
        if (!plan[sid]) plan[sid] = {};
        plan[sid][YEVAL_FIELDS[f]] = v === "" || f === "activity" ? v : Number(v);
      });
    });
    if (errors.length) {
      return { status: "error", message: "พบข้อมูลไม่ถูกต้อง " + errors.length + " รายการ (ยังไม่ได้บันทึก): " + errors.slice(0, 5).join(", ") };
    }

    const sheet = SS.getSheetByName(YEVAL_SHEET);
    if (!sheet) return { status: "error", message: "ยังไม่ได้สร้างชีต " + YEVAL_SHEET + " กรุณาแจ้งผู้ดูแลระบบ" };
    const values = sheet.getDataRange().getValues();
    const headers = values[0].map((h) => String(h).trim());
    const col = {};
    YEVAL_HEADERS.forEach((h) => {
      col[h] = headers.indexOf(h);
      // Activity เพิ่มภายหลัง: บังคับต้องมีเฉพาะเมื่อมีการบันทึกกิจกรรม
      const needed = h !== "Activity" || Object.keys(plan).some((sid) => plan[sid].Activity !== undefined);
      if (col[h] === -1 && needed) throw new Error("ชีต " + YEVAL_SHEET + " ไม่มีคอลัมน์ " + h + " กรุณาแจ้งผู้ดูแลระบบ");
    });
    const width = headers.length;
    const rowById = {};
    for (let i = 1; i < values.length; i++) {
      const id = String(values[i][col.EvaluationID]).trim();
      if (id) rowById[id] = i;
    }

    const now = Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd HH:mm:ss");
    const updatedIdx = [];
    const appendRows = [];
    Object.keys(plan).forEach((sid) => {
      const id = yearKey + "-" + sid;
      const changes = plan[sid];
      const idx = rowById[id];
      if (idx !== undefined) {
        const row = values[idx];
        const diff = Object.keys(changes).filter((h) => String(row[col[h]]) !== String(changes[h]));
        if (!diff.length) return;
        diff.forEach((h) => (row[col[h]] = changes[h]));
        row[col.GradeLevel] = gradeByStudent[sid];
        row[col.RecordedBy] = body.userId || "";
        row[col.RecordedAt] = now;
        updatedIdx.push(idx);
        return;
      }
      if (Object.keys(changes).every((h) => changes[h] === "")) return;
      const row = new Array(width).fill("");
      row[col.EvaluationID] = id;
      row[col.StudentID] = rawId[sid];
      row[col.AcademicYearID] = info.year.AcademicYearID;
      row[col.GradeLevel] = gradeByStudent[sid];
      Object.keys(changes).forEach((h) => (row[col[h]] = changes[h]));
      row[col.RecordedBy] = body.userId || "";
      row[col.RecordedAt] = now;
      appendRows.push(row);
    });

    // เขียนรายกิจกรรมก่อน: ถ้าล้มกลางทาง กดบันทึกซ้ำได้ (เติมเฉพาะที่ยังว่าง)
    const passed = Object.keys(plan).filter((sid) => plan[sid].Activity === "ผ");
    const activityAdded = passed.length ? yevalFillActivityResults_(passed, info.year.AcademicYearID, rawId, body.userId) : 0;

    if (updatedIdx.length) {
      const lo = Math.min.apply(null, updatedIdx);
      const hi = Math.max.apply(null, updatedIdx);
      sheet.getRange(lo + 1, 1, hi - lo + 1, width).setValues(values.slice(lo, hi + 1));
    }
    if (appendRows.length) {
      sheet.getRange(sheet.getLastRow() + 1, 1, appendRows.length, width).setValues(appendRows);
    }
    if (updatedIdx.length || appendRows.length) invalidateSheetCache(YEVAL_SHEET);
    const total = updatedIdx.length + appendRows.length;
    return {
      status: "success",
      message: "บันทึกผลการประเมินแล้ว " + total + " คน" + (activityAdded ? " (เติม ผ รายกิจกรรม " + activityAdded + " รายการ)" : ""),
      data: { saved: total, activityAdded: activityAdded },
    };
  } finally {
    lock.releaseLock();
  }
}

// =====================================================================
// ผลการเรียนย้อนหลัง (HistoricalResults) — ขั้น 3.1 (19 ธ.ค. 2569) ดู claude/curriculum-years-plan.md
// - ไม่สร้างห้องเรียนย้อนหลัง: ยึดนักเรียนตามชั้นปัจจุบัน แล้วบันทึกผลของปีที่ผ่านมาทีละระดับชั้น
// - รายวิชาจากหลักสูตรรายปี (CurriculumYears) ของปีนั้น + ชั้นในปีนั้น
// - แยกชีต ไม่แตะ FinalResults/ห้องเรียน/ผลปีปัจจุบัน
// - คนที่ไม่ได้ส่งมา (ไม่ติ๊ก) = ไม่แตะข้อมูลเลย; คนที่ส่งมา: ช่องว่าง = ลบผลเดิมของวิชานั้น
// - SubjectName/Credit ว่าง = ใช้ค่าจากหลักสูตร (ใส่เฉพาะวิชาจากโรงเรียนเดิม — ขั้น 3.3)
// =====================================================================
const HIST_SHEET = "HistoricalResults";
const HIST_HEADERS = ["HistoricalResultID", "StudentID", "AcademicYearID", "GradeLevel", "SubjectID", "Grade", "SubjectName", "Credit", "Source", "RecordedBy", "RecordedAt"];
const HIST_NUMERIC_GRADES = ["0", "1", "1.5", "2", "2.5", "3", "3.5", "4"];

function histGradeNumber_(gradeLevel) {
  const m = /^ป\.(\d)$/.exec(String(gradeLevel || "").trim());
  return m ? Number(m[1]) : NaN;
}

// แปลงค่าที่กรอก -> { value } หรือ { error } (ค่าว่าง = value "")
function histNormalizeGrade_(raw, isPassFail) {
  let s = String(raw === null || raw === undefined ? "" : raw).trim();
  if (s === "" || s === "-") return { value: "" };
  if (isPassFail) {
    if (s === "ผ" || s === "ผ่าน") return { value: "ผ" };
    if (s === "มผ" || s === "ไม่ผ่าน") return { value: "มผ" };
    return { error: "ต้องเป็น ผ หรือ มผ" };
  }
  const n = Number(s);
  if (!isNaN(n) && HIST_NUMERIC_GRADES.indexOf(String(n)) !== -1) return { value: n };
  return { error: "ต้องเป็น 0, 1, 1.5, 2, 2.5, 3, 3.5 หรือ 4" };
}

function histYearOptions_(info, currentGradeLevel) {
  const cur = info.years.find((y) => String(y.AcademicYearID) === String(info.currentYearId));
  const curYear = cur ? Number(cur.Year) : NaN;
  const g = histGradeNumber_(currentGradeLevel);
  const out = [];
  info.years.forEach((y) => {
    const diff = curYear - Number(y.Year);
    if (!(diff >= 1) || isNaN(g)) return;
    const target = g - diff;
    if (target < 1) return;
    out.push({ academicYearId: String(y.AcademicYearID), year: String(y.Year), gradeLevel: "ป." + target });
  });
  out.sort((a, b) => Number(b.year) - Number(a.year));
  return out;
}

// ลำดับรายวิชาแบบ ปพ.1 (20 ธ.ค. 2569): พื้นฐาน → เพิ่มเติม → กิจกรรมพัฒนาผู้เรียน
// ในแต่ละประเภทเรียงกลุ่มสาระ: ไทย คณิต วิทย์ สังคม สุขศึกษา/พลศึกษา ศิลปะ การงาน ภาษาต่างประเทศ (ดูจากอักษรนำหน้ารหัสวิชา) แล้วตามรหัสวิชา
// กิจกรรม: แนะแนว → ลูกเสือ/เนตรนารี/ยุวกาชาด → ชุมนุม → เพื่อสังคมและสาธารณประโยชน์
const PP1_TYPE_ORDER = { "พื้นฐาน": 0, "เพิ่มเติม": 1, "กิจกรรมพัฒนาผู้เรียน": 2 };
const PP1_GROUP_ORDER = { "ท": 1, "ค": 2, "ว": 3, "ส": 4, "พ": 5, "ศ": 6, "ง": 7, "อ": 8, "จ": 8, "ญ": 8, "ฝ": 8, "ซ": 8, "ร": 8, "ม": 8 };
function pp1ActivityRank_(name) {
  const n = String(name || "");
  if (n.indexOf("แนะแนว") !== -1) return 1;
  if (/ลูกเสือ|เนตรนารี|ยุวกาชาด|ผู้บำเพ็ญ/.test(n)) return 2;
  if (n.indexOf("ชุมนุม") !== -1) return 3;
  if (/สังคม|สาธารณประโยชน์/.test(n)) return 4;
  return 5;
}
function pp1SubjectCompare_(a, b) {
  const ta = PP1_TYPE_ORDER[String(a.SubjectType).trim()];
  const tb = PP1_TYPE_ORDER[String(b.SubjectType).trim()];
  const t = (ta === undefined ? 9 : ta) - (tb === undefined ? 9 : tb);
  if (t) return t;
  if (String(a.SubjectType).trim() === "กิจกรรมพัฒนาผู้เรียน") {
    const r = pp1ActivityRank_(a.SubjectName) - pp1ActivityRank_(b.SubjectName);
    if (r) return r;
  } else {
    const ga = PP1_GROUP_ORDER[String(a.SubjectID).trim().charAt(0)] || 9;
    const gb = PP1_GROUP_ORDER[String(b.SubjectID).trim().charAt(0)] || 9;
    if (ga !== gb) return ga - gb;
  }
  const c = String(a.SubjectID).localeCompare(String(b.SubjectID), "th", { numeric: true });
  return c || (Number(a.OrderIndex) || 0) - (Number(b.OrderIndex) || 0);
}

function histCurriculumSubjects_(academicYearId, gradeLevel) {
  return getCurriculumRowsForYear_(academicYearId)
    .filter((r) => String(r.GradeLevel).trim() === String(gradeLevel).trim())
    .sort(pp1SubjectCompare_)
    .map((r) => ({
      subjectId: String(r.SubjectID),
      subjectName: String(r.SubjectName),
      subjectType: String(r.SubjectType),
      isPassFail: String(r.EvaluationType).indexOf("ผ/มผ") !== -1 || String(r.SubjectType) === "กิจกรรมพัฒนาผู้เรียน",
      credit: String(r.Credit),
    }));
}

// "-" = ไม่มีข้อมูล (หน้าแก้ไขทั้งห้อง/ชั้นเติม "-" ในช่องว่าง) — 29 ธ.ค. 2569
function histDashBlank_(v) {
  const t = String(v === undefined || v === null ? "" : v).trim();
  return t === "-" ? "" : t;
}

// ปีการศึกษา (พ.ศ.) ที่เข้าเรียน จาก AdmissionDate — เข้าตั้งแต่ เม.ย. นับเป็นปีการศึกษาใหม่; อ่านไม่ได้/ว่าง = NaN
function histAdmissionYear_(v) {
  const text = v instanceof Date ? Utilities.formatDate(v, "Asia/Bangkok", "yyyy-MM-dd") : String(v === undefined || v === null ? "" : v).trim();
  const m = /^(\d{4})-(\d{1,2})-\d{1,2}/.exec(text);
  if (!m) return NaN;
  const y = Number(m[1]) + (Number(m[1]) < 2400 ? 543 : 0);
  return Number(m[2]) >= 4 ? y : y - 1;
}

// ตัวตรวจสอบรายปี (28 ธ.ค. 2569): นักเรียนที่ยังไม่มีผลการเรียนเลยในแต่ละปีย้อนหลัง
// "มีผล" = มีเกรดตัวเลขอย่างน้อย 1 วิชา (รวมวิชาโรงเรียนเดิม) — มีแค่ ผ/มผ ถือว่ายังไม่มีผล (เกณฑ์เดียวกับแถบแดงในตาราง)
function histMissingByYear_(yearOptions, students, admissionYearById, rows) {
  const graded = {};
  const passOnly = {};
  rows.forEach((r) => {
    const grade = String(r.Grade === undefined || r.Grade === null ? "" : r.Grade).trim();
    if (grade === "") return;
    const key = String(r.AcademicYearID) + "|" + String(r.StudentID);
    if (isNaN(Number(grade))) passOnly[key] = true;
    else graded[key] = true;
  });
  return yearOptions.map((o) => ({
    academicYearId: o.academicYearId,
    missing: students
      .filter((s) => !graded[o.academicYearId + "|" + s.studentId])
      .map((s) => ({
        studentId: s.studentId,
        activityOnly: !!passOnly[o.academicYearId + "|" + s.studentId],
        admittedLater: admissionYearById[s.studentId] > Number(o.year) ? String(admissionYearById[s.studentId]) : "",
      })),
  }));
}

function handleGetHistoricalEntryPageData(body) {
  const info = curriculumYearInfo_("");
  const currentYearId = info.currentYearId;
  const currentYear = info.years.find((y) => String(y.AcademicYearID) === String(currentYearId));

  const currentClasses = getCachedSheetData("Classes", 60).filter(
    (c) => String(c.AcademicYearID) === String(currentYearId) && !isNaN(histGradeNumber_(c.GradeLevel))
  );
  const gradeLevels = Array.from(new Set(currentClasses.map((c) => String(c.GradeLevel).trim()))).sort(
    (a, b) => histGradeNumber_(a) - histGradeNumber_(b)
  );
  let currentGradeLevel = String((body && body.currentGradeLevel) || "").trim();
  if (gradeLevels.indexOf(currentGradeLevel) === -1) {
    currentGradeLevel = gradeLevels.indexOf("ป.6") !== -1 ? "ป.6" : gradeLevels[gradeLevels.length - 1] || "";
  }

  const yearOptions = histYearOptions_(info, currentGradeLevel);
  let selected = yearOptions.find((o) => o.academicYearId === String((body && body.academicYearId) || "")) || yearOptions[0] || null;

  const base = {
    currentYear: currentYear ? String(currentYear.Year) : "",
    gradeLevels: gradeLevels,
    currentGradeLevel: currentGradeLevel,
    yearOptions: yearOptions,
    academicYearId: selected ? selected.academicYearId : "",
    gradeLevel: selected ? selected.gradeLevel : "",
    subjects: [],
    students: [],
    results: {},
    customCount: {},
    missingByYear: [],
  };
  if (!selected) return { status: "success", data: base };

  base.subjects = histCurriculumSubjects_(selected.academicYearId, selected.gradeLevel);

  // นักเรียนชั้นปัจจุบัน (เฉพาะที่กำลังศึกษา) เรียงห้อง/เลขที่
  const classById = {};
  currentClasses.filter((c) => String(c.GradeLevel).trim() === currentGradeLevel).forEach((c) => (classById[String(c.ClassID)] = c));
  const studentById = {};
  getSheetData("Students").forEach((s) => (studentById[String(s.StudentID)] = s));
  const students = [];
  getActiveEnrollments().forEach((e) => {
    const c = classById[String(e.ClassID)];
    if (!c) return;
    const s = studentById[String(e.StudentID)] || {};
    students.push({
      studentId: String(e.StudentID),
      classLabel: String(c.GradeLevel) + "/" + String(c.RoomNumber),
      roomNumber: String(c.RoomNumber),
      studentNumber: String(e.StudentNumber),
      fullName: String(s.PrefixName || "") + String(s.FirstName || "") + " " + String(s.LastName || ""),
      previousSchool: histDashBlank_(s.PreviousSchool),
    });
  });
  students.sort(
    (a, b) =>
      String(a.roomNumber).localeCompare(String(b.roomNumber), "th", { numeric: true }) ||
      (Number(a.studentNumber) || 0) - (Number(b.studentNumber) || 0)
  );
  base.students = students;

  const idSet = {};
  students.forEach((s) => (idSet[s.studentId] = true));
  const yearKey = String(selected.academicYearId);
  const histRows = getSheetData(HIST_SHEET);
  const admissionYearById = {};
  students.forEach((s) => (admissionYearById[s.studentId] = histAdmissionYear_((studentById[s.studentId] || {}).AdmissionDate)));
  base.missingByYear = histMissingByYear_(yearOptions, students, admissionYearById, histRows);
  histRows.forEach((r) => {
    const sid = String(r.StudentID);
    if (String(r.AcademicYearID) !== yearKey || !idSet[sid]) return;
    if (String(r.SubjectName === undefined || r.SubjectName === null ? "" : r.SubjectName).trim() !== "") {
      base.customCount[sid] = (base.customCount[sid] || 0) + 1;
      return;
    }
    if (!base.results[sid]) base.results[sid] = {};
    base.results[sid][String(r.SubjectID)] = String(r.Grade);
  });
  return { status: "success", data: base };
}

/**
 * บันทึกผลย้อนหลังทั้งระดับชั้น
 * body = { academicYearId, gradeLevel, entries: [{ studentId, grades: { subjectId: ค่า } }], source }
 */
function handleSaveHistoricalResults(body) {
  const info = curriculumYearInfo_(body.academicYearId);
  if (!info.year) return { status: "error", message: "ไม่พบปีการศึกษาที่เลือก" };
  const cur = info.years.find((y) => String(y.AcademicYearID) === String(info.currentYearId));
  if (!cur || !(Number(info.year.Year) < Number(cur.Year))) {
    return { status: "error", message: "บันทึกผลย้อนหลังได้เฉพาะปีที่ผ่านมาแล้วเท่านั้น" };
  }
  const gradeLevel = String(body.gradeLevel || "").trim();
  if (isNaN(histGradeNumber_(gradeLevel))) return { status: "error", message: "ระดับชั้นไม่ถูกต้อง" };
  const entries = Array.isArray(body.entries) ? body.entries : [];
  if (entries.length === 0) return { status: "error", message: "ไม่ได้เลือกนักเรียนที่จะบันทึก" };

  const subjects = histCurriculumSubjects_(info.year.AcademicYearID, gradeLevel);
  if (subjects.length === 0) {
    return { status: "error", message: "ปี " + info.year.Year + " ยังไม่มีหลักสูตรของชั้น " + gradeLevel + " กรุณาตั้งหลักสูตรก่อน" };
  }

  const studentById = {};
  getSheetData("Students").forEach((s) => (studentById[String(s.StudentID)] = s));

  // ตรวจทุกค่าก่อน (ผิดแม้ช่องเดียว = ไม่บันทึกอะไรเลย)
  const errors = [];
  const plan = []; // { studentRaw, sid, subjectId, value }
  const seenStudent = {};
  entries.forEach((en) => {
    const stId = String(en.studentId || "").trim();
    if (!studentById[stId]) {
      errors.push("ไม่พบนักเรียน " + stId);
      return;
    }
    if (seenStudent[stId]) return;
    seenStudent[stId] = true;
    const grades = en.grades || {};
    subjects.forEach((sub) => {
      const r = histNormalizeGrade_(grades[sub.subjectId], sub.isPassFail);
      if (r.error) {
        errors.push(stId + " วิชา " + sub.subjectId + ": " + r.error);
        return;
      }
      plan.push({ studentRaw: studentById[stId].StudentID, stId: stId, subjectId: sub.subjectId, value: r.value });
    });
  });
  if (errors.length) {
    return { status: "error", message: "พบค่าที่ไม่ถูกต้อง " + errors.length + " ช่อง (ยังไม่ได้บันทึก): " + errors.slice(0, 5).join(", ") + (errors.length > 5 ? " ..." : "") };
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  }
  try {
    const sheet = SS.getSheetByName(HIST_SHEET);
    if (!sheet) return { status: "error", message: "ยังไม่ได้สร้างชีต " + HIST_SHEET + " กรุณาแจ้งผู้ดูแลระบบ" };
    const values = sheet.getDataRange().getValues();
    const headers = values[0].map((h) => String(h).trim());
    const col = {};
    HIST_HEADERS.forEach((h) => {
      col[h] = headers.indexOf(h);
      if (col[h] === -1) throw new Error("ชีต " + HIST_SHEET + " ไม่มีคอลัมน์ " + h);
    });
    const width = headers.length;
    const rowById = {};
    for (let i = 1; i < values.length; i++) {
      const id = String(values[i][col.HistoricalResultID]).trim();
      if (id) rowById[id] = i; // index ใน values
    }

    const yearKey = String(info.year.AcademicYearID).trim();
    const now = Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd HH:mm:ss");
    const source = String(body.source || "วาง/พิมพ์");
    const updatedIdx = [];
    const deleteIdx = [];
    const appendRows = [];
    let unchanged = 0;

    plan.forEach((p) => {
      const id = yearKey + "-" + p.stId + "-" + p.subjectId;
      const idx = rowById[id];
      if (p.value === "") {
        // ไม่ลบแถวที่บันทึกแบบรายคนตามโรงเรียนเดิม (มีชื่อวิชาของตัวเอง) — ตารางทั้งระดับชั้นไม่ได้แสดงแถวเหล่านี้
        if (idx !== undefined && String(values[idx][col.SubjectName] === null ? "" : values[idx][col.SubjectName]).trim() === "") deleteIdx.push(idx);
        return;
      }
      if (idx !== undefined) {
        const row = values[idx];
        if (String(row[col.Grade]) === String(p.value) && String(row[col.GradeLevel]).trim() === gradeLevel) {
          unchanged++;
          return;
        }
        row[col.Grade] = p.value;
        row[col.GradeLevel] = gradeLevel;
        row[col.Source] = source;
        row[col.RecordedBy] = body.userId || "";
        row[col.RecordedAt] = now;
        updatedIdx.push(idx);
        return;
      }
      const row = new Array(width).fill("");
      row[col.HistoricalResultID] = id;
      row[col.StudentID] = p.studentRaw;
      row[col.AcademicYearID] = info.year.AcademicYearID;
      row[col.GradeLevel] = gradeLevel;
      row[col.SubjectID] = p.subjectId;
      row[col.Grade] = p.value;
      row[col.Source] = source;
      row[col.RecordedBy] = body.userId || "";
      row[col.RecordedAt] = now;
      appendRows.push(row);
    });

    // 1) แก้แถวเดิม: เขียนครั้งเดียวเป็นช่วง (แถวแรกที่แก้ ถึงแถวสุดท้ายที่แก้)
    if (updatedIdx.length) {
      const lo = Math.min.apply(null, updatedIdx);
      const hi = Math.max.apply(null, updatedIdx);
      sheet.getRange(lo + 1, 1, hi - lo + 1, width).setValues(values.slice(lo, hi + 1));
    }
    // 2) ลบแถว: จากล่างขึ้นบน รวบเป็นช่วงติดกัน
    if (deleteIdx.length) {
      const sorted = Array.from(new Set(deleteIdx)).sort((a, b) => b - a);
      let i = 0;
      while (i < sorted.length) {
        let start = sorted[i];
        let count = 1;
        while (i + count < sorted.length && sorted[i + count] === start - 1) {
          start = sorted[i + count];
          count++;
        }
        sheet.deleteRows(start + 1, count);
        i += count;
      }
    }
    // 3) เพิ่มแถวใหม่ต่อท้าย
    if (appendRows.length) {
      sheet.getRange(sheet.getLastRow() + 1, 1, appendRows.length, width).setValues(appendRows);
    }
    if (updatedIdx.length || deleteIdx.length || appendRows.length) invalidateSheetCache(HIST_SHEET);

    return {
      status: "success",
      message:
        "บันทึกผลย้อนหลังปี " + info.year.Year + " ชั้น " + gradeLevel + " แล้ว (" + Object.keys(seenStudent).length + " คน): " +
        "เพิ่ม " + appendRows.length + ", แก้ไข " + updatedIdx.length + ", ลบ " + deleteIdx.length + ", ไม่เปลี่ยน " + unchanged + " ช่อง",
      data: { added: appendRows.length, updated: updatedIdx.length, deleted: deleteIdx.length, unchanged: unchanged },
    };
  } finally {
    lock.releaseLock();
  }
}

// =====================================================================
// ผลการเรียนย้อนหลัง "รายคน" — ขั้น 3.3 (19 ธ.ค. 2569)
// สำหรับนักเรียนย้ายมาที่โรงเรียนเดิมใช้รายวิชาต่างจากหลักสูตรของเรา
// - บันทึกแทนที่ผลทั้งหมดของนักเรียน 1 คน ใน 1 ปี (ปีอื่น/คนอื่นไม่ถูกแตะ)
// - วิชาที่ชื่อ/ประเภท/หน่วยกิตตรงกับหลักสูตรของเราปีนั้น = เก็บช่องชื่อ/หน่วยกิตว่าง (ใช้ค่าหลักสูตร)
//   วิชาที่ต่าง = เก็บชื่อ/ประเภท/หน่วยกิตของโรงเรียนเดิมไว้ในแถวนั้น (คอลัมน์ SubjectName/SubjectType/Credit)
// =====================================================================
function handleGetHistoricalStudentPageData(body) {
  const info = curriculumYearInfo_("");
  const currentYearId = String(info.currentYearId);
  const cur = info.years.find((y) => String(y.AcademicYearID) === currentYearId);

  const classById = {};
  getCachedSheetData("Classes", 60)
    .filter((c) => String(c.AcademicYearID) === currentYearId && !isNaN(histGradeNumber_(c.GradeLevel)))
    .forEach((c) => (classById[String(c.ClassID)] = c));
  const studentById = {};
  getSheetData("Students").forEach((s) => (studentById[String(s.StudentID)] = s));

  const students = [];
  getActiveEnrollments().forEach((e) => {
    const c = classById[String(e.ClassID)];
    if (!c) return;
    const s = studentById[String(e.StudentID)] || {};
    students.push({
      studentId: String(e.StudentID),
      gradeLevel: String(c.GradeLevel).trim(),
      classLabel: String(c.GradeLevel) + "/" + String(c.RoomNumber),
      roomNumber: String(c.RoomNumber),
      studentNumber: String(e.StudentNumber),
      fullName: String(s.PrefixName || "") + String(s.FirstName || "") + " " + String(s.LastName || ""),
      previousSchool: histDashBlank_(s.PreviousSchool),
      previousSchoolProvince: histDashBlank_(s.PreviousSchoolProvince),
    });
  });
  students.sort(
    (a, b) =>
      histGradeNumber_(a.gradeLevel) - histGradeNumber_(b.gradeLevel) ||
      String(a.roomNumber).localeCompare(String(b.roomNumber), "th", { numeric: true }) ||
      (Number(a.studentNumber) || 0) - (Number(b.studentNumber) || 0)
  );

  const data = { currentYear: cur ? String(cur.Year) : "", students: students, student: null, yearOptions: [], results: [], curriculum: {} };
  const sid = String((body && body.studentId) || "").trim();
  const st = students.find((x) => x.studentId === sid);
  if (!st) return { status: "success", data: data };
  data.student = st;
  data.yearOptions = histYearOptions_(info, st.gradeLevel);

  // หลักสูตรของเราในแต่ละปี/ชั้น (สำหรับปุ่ม "คัดลอกรายวิชาจากหลักสูตรของเรา" และแสดงชื่อแถวที่ไม่ได้เก็บชื่อเอง)
  const gradeLevels = ["ป.1", "ป.2", "ป.3", "ป.4", "ป.5", "ป.6"];
  data.yearOptions.forEach((o) => {
    data.curriculum[o.academicYearId] = {};
    gradeLevels.forEach((g) => {
      const list = histCurriculumSubjects_(o.academicYearId, g);
      if (list.length) data.curriculum[o.academicYearId][g] = list;
    });
  });

  getSheetData(HIST_SHEET).forEach((r) => {
    if (String(r.StudentID) !== sid) return;
    const own = (v) => String(v === undefined || v === null ? "" : v).trim();
    data.results.push({
      academicYearId: String(r.AcademicYearID),
      gradeLevel: String(r.GradeLevel),
      subjectId: String(r.SubjectID),
      grade: String(r.Grade),
      subjectName: own(r.SubjectName),
      subjectType: own(r.SubjectType),
      credit: own(r.Credit),
      source: own(r.Source),
    });
  });
  return { status: "success", data: data };
}

// ตรวจผลของนักเรียน 1 คน 1 ปี (ยังไม่เขียน) -> { error } หรือ { year, yearKey, gradeLevel, plan }
// body = { academicYearId, gradeLevel, rows: [{ subjectId, subjectName, subjectType, credit, grade }] }
function histStudentYearPlan_(body) {
  const info = curriculumYearInfo_(body.academicYearId);
  if (!info.year) return { error: "ไม่พบปีการศึกษาที่เลือก" };
  const cur = info.years.find((y) => String(y.AcademicYearID) === String(info.currentYearId));
  if (!cur || !(Number(info.year.Year) < Number(cur.Year))) {
    return { error: "บันทึกผลย้อนหลังได้เฉพาะปีที่ผ่านมาแล้วเท่านั้น" };
  }
  const gradeLevel = String(body.gradeLevel || "").trim();
  if (isNaN(histGradeNumber_(gradeLevel))) return { error: "ระดับชั้นไม่ถูกต้อง" };
  const rows = Array.isArray(body.rows) ? body.rows : [];

  const ours = {};
  histCurriculumSubjects_(info.year.AcademicYearID, gradeLevel).forEach((s) => (ours[s.subjectId] = s));

  const errors = [];
  const seen = {};
  const plan = [];
  rows.forEach((r, i) => {
    const n = i + 1;
    const subjectId = String(r.subjectId || "").trim();
    const subjectName = String(r.subjectName || "").trim();
    const subjectType = String(r.subjectType || "").trim();
    if (!subjectId || !subjectName || !subjectType) {
      errors.push("แถว " + n + ": กรอกรหัส ชื่อ และประเภทวิชาให้ครบ");
      return;
    }
    if (CURRICULUM_SUBJECT_TYPES.indexOf(subjectType) === -1) {
      errors.push("แถว " + n + ": ประเภทวิชาไม่ถูกต้อง");
      return;
    }
    if (seen[subjectId]) {
      errors.push("แถว " + n + ": รหัสวิชา " + subjectId + " ซ้ำ");
      return;
    }
    seen[subjectId] = true;
    const isPassFail = subjectType === "กิจกรรมพัฒนาผู้เรียน";
    const creditRaw = String(r.credit === undefined || r.credit === null ? "" : r.credit).trim();
    const credit = creditRaw === "" ? 0 : Number(creditRaw);
    if (isNaN(credit) || credit < 0) {
      errors.push("แถว " + n + ": หน่วยกิตไม่ถูกต้อง");
      return;
    }
    const g = histNormalizeGrade_(r.grade, isPassFail);
    if (g.error) {
      errors.push("แถว " + n + " (" + subjectId + "): " + g.error);
      return;
    }
    if (g.value === "") {
      errors.push("แถว " + n + " (" + subjectId + "): ยังไม่ได้กรอกผลการเรียน");
      return;
    }
    const o = ours[subjectId];
    const sameAsOurs =
      o && o.subjectName === subjectName && String(o.subjectType) === subjectType && Number(o.credit) === credit;
    plan.push({ subjectId: subjectId, grade: g.value, custom: !sameAsOurs, subjectName: subjectName, subjectType: subjectType, credit: credit });
  });
  if (errors.length) {
    return { error: "ปี " + info.year.Year + " ยังบันทึกไม่ได้ (" + errors.length + " จุด): " + errors.slice(0, 6).join(", ") + (errors.length > 6 ? " ..." : "") };
  }
  return { year: info.year, yearKey: String(info.year.AcademicYearID).trim(), gradeLevel: gradeLevel, plan: plan };
}

/**
 * บันทึกผลย้อนหลังรายคน หลายปีพร้อมกัน (28 ธ.ค. 2569)
 * body = { studentId, years: [{ academicYearId, gradeLevel, rows }] } — รูปแบบเดิมปีเดียว { studentId, academicYearId, gradeLevel, rows } ยังใช้ได้
 * แทนที่ผลทั้งหมดของนักเรียนคนนี้เฉพาะปีที่ส่งมา (rows ว่าง = ลบผลของปีนั้นทั้งหมด) ปีที่ไม่ได้ส่งมาไม่ถูกแตะ
 * ตรวจครบทุกปีก่อน ถ้ามีปีใดผิด = ไม่เขียนเลย; เขียนแถวใหม่ก่อนแล้วค่อยลบแถวเดิม (ถ้าสะดุดกลางทาง ข้อมูลเดิมไม่หาย)
 */
function handleSaveHistoricalStudentResults(body) {
  const stId = String(body.studentId || "").trim();
  const student = getSheetData("Students").find((s) => String(s.StudentID) === stId);
  if (!student) return { status: "error", message: "ไม่พบนักเรียน " + stId };
  const requested = Array.isArray(body.years) ? body.years : [body];
  if (requested.length === 0) return { status: "error", message: "ไม่มีข้อมูลให้บันทึก" };
  const plans = [];
  const yearSeen = {};
  for (let k = 0; k < requested.length; k++) {
    const p = histStudentYearPlan_(requested[k] || {});
    if (p.error) return { status: "error", message: p.error };
    if (yearSeen[p.yearKey]) return { status: "error", message: "ส่งปี " + p.year.Year + " มาซ้ำ" };
    yearSeen[p.yearKey] = true;
    plans.push(p);
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  }
  try {
    const sheet = SS.getSheetByName(HIST_SHEET);
    if (!sheet) return { status: "error", message: "ยังไม่ได้สร้างชีต " + HIST_SHEET + " กรุณาแจ้งผู้ดูแลระบบ" };
    const values = sheet.getDataRange().getValues();
    const headers = values[0].map((h) => String(h).trim());
    const col = {};
    HIST_HEADERS.concat(["SubjectType"]).forEach((h) => (col[h] = headers.indexOf(h)));
    const missing = Object.keys(col).filter((h) => col[h] === -1);
    if (missing.length) {
      return { status: "error", message: "ชีต " + HIST_SHEET + " ยังไม่มีคอลัมน์ " + missing.join(", ") + " กรุณาแจ้งผู้ดูแลระบบ (รัน Historical_2_AddSubjectType)" };
    }
    const width = headers.length;

    const deleteIdx = [];
    for (let i = 1; i < values.length; i++) {
      if (String(values[i][col.StudentID]).trim() === stId && yearSeen[String(values[i][col.AcademicYearID]).trim()]) deleteIdx.push(i);
    }
    const now = Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd HH:mm:ss");
    const appendRows = [];
    plans.forEach((y) => y.plan.forEach((p) => {
      const row = new Array(width).fill("");
      row[col.HistoricalResultID] = y.yearKey + "-" + stId + "-" + p.subjectId;
      row[col.StudentID] = student.StudentID;
      row[col.AcademicYearID] = y.year.AcademicYearID;
      row[col.GradeLevel] = y.gradeLevel;
      row[col.SubjectID] = p.subjectId;
      row[col.Grade] = p.grade;
      if (p.custom) {
        row[col.SubjectName] = p.subjectName;
        row[col.SubjectType] = p.subjectType;
        row[col.Credit] = p.credit;
      }
      row[col.Source] = "รายคน";
      row[col.RecordedBy] = body.userId || "";
      row[col.RecordedAt] = now;
      appendRows.push(row);
    }));

    // เขียนแถวใหม่ต่อท้ายก่อน แล้วค่อยลบแถวเดิม (แถวเดิมอยู่เหนือแถวใหม่เสมอ เลขแถวจึงไม่เลื่อน)
    if (appendRows.length) {
      sheet.getRange(sheet.getLastRow() + 1, 1, appendRows.length, width).setValues(appendRows);
      SpreadsheetApp.flush();
    }
    if (deleteIdx.length) {
      const sorted = deleteIdx.sort((a, b) => b - a);
      let i = 0;
      while (i < sorted.length) {
        let start = sorted[i];
        let count = 1;
        while (i + count < sorted.length && sorted[i + count] === start - 1) {
          start = sorted[i + count];
          count++;
        }
        sheet.deleteRows(start + 1, count);
        i += count;
      }
    }
    if (deleteIdx.length || appendRows.length) invalidateSheetCache(HIST_SHEET);

    let customCount = 0;
    plans.forEach((y) => (customCount += y.plan.filter((p) => p.custom).length));
    return {
      status: "success",
      message:
        "บันทึกผลของ " + stId + " แล้ว: " + plans.map((y) => "ปี " + y.year.Year + " (" + y.gradeLevel + ") " + y.plan.length + " วิชา").join(", ") +
        (customCount ? " — วิชาตามโรงเรียนเดิม " + customCount + " วิชา" : "") +
        (deleteIdx.length ? " — แทนที่ผลเดิม " + deleteIdx.length + " แถว" : ""),
      data: { saved: appendRows.length, custom: customCount, replaced: deleteIdx.length },
    };
  } finally {
    lock.releaseLock();
  }
}





/**
 * ดึงรายชื่อนักเรียนทั้งหมด
 */
function handleGetStudents() {
  const students = getSheetData("Students");
  return { status: "success", data: students };
}

// ===== สัญชาติ (29 ธ.ค. 2569) — คอลัมน์ Nationality ต่อท้ายชีต Students สร้างด้วย Students_2_AddNationality (CurriculumSetup.js) =====
// คืนเลขคอลัมน์ (1-based) หรือ 0 ถ้าชีตยังไม่มีคอลัมน์นี้ (ระบบทำงานเหมือนเดิมทุกอย่าง)
function studentNationalityCol_(sheet) {
  return sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map((h) => String(h).trim()).indexOf("Nationality") + 1;
}

// ค่าเริ่มต้นจากเลขบัตร 13 หลัก: ขึ้นต้น 1-5 = "ไทย" นอกนั้น (0, 6, 7, 8, G, ไม่มีเลข) เว้นว่างให้นายทะเบียนตรวจเอง
function studentDefaultNationality_(citizenId) {
  return /^[1-5]\d{12}$/.test(String(citizenId === undefined || citizenId === null ? "" : citizenId).replace(/[\s-]/g, "")) ? "ไทย" : "";
}

// คืน { value } หรือ { error }
function studentNationalityValue_(raw) {
  const v = String(raw === undefined || raw === null ? "" : raw).replace(/\s+/g, " ").trim();
  if (/[<>]/.test(v) || /^[=+@]/.test(v)) return { error: "สัญชาติมีอักขระที่ไม่อนุญาต" };
  if (v.length > 50) return { error: "สัญชาติยาวเกินไป" };
  return { value: v };
}

/**
 * เพิ่มนักเรียนใหม่
 */
function handleAddStudent(body) {
  const required = ["studentId", "prefixName", "firstName", "lastName", "gender", "status"];
  for (const field of required) {
    if (!body[field]) {
      return { status: "error", message: "กรุณากรอกข้อมูลที่จำเป็นให้ครบถ้วน" };
    }
  }

  if (findRowIndexByColumnValue("Students", "StudentID", body.studentId) !== -1) {
    return { status: "error", message: "มีเลขประจำตัวนักเรียนนี้อยู่ในระบบแล้ว" };
  }

  const nat = studentNationalityValue_(body.nationality === undefined ? studentDefaultNationality_(body.citizenId) : body.nationality);
  if (nat.error) return { status: "error", message: nat.error };

  const sheet = SS.getSheetByName("Students");
  const natCol = studentNationalityCol_(sheet);
  const newRow = [
    body.studentId,
    body.citizenId || "",
    body.prefixName,
    body.firstName,
    body.lastName,
    body.gender,
    body.birthDate || "",
    body.religion || "",
    body.fatherName || "",
    body.motherName || "",
    body.previousSchool || "",
    body.previousSchoolProvince || "",
    body.lastGradeLevel || "",
    body.photoUrl || "",
    body.status,
    body.admissionDate || "",
  ];
  if (natCol) {
    while (newRow.length < natCol) newRow.push("");
    newRow[natCol - 1] = nat.value;
  }
  sheet.appendRow(newRow);

  invalidateSheetCache("Students");
  return { status: "success", message: "เพิ่มนักเรียนเรียบร้อยแล้ว" };
}

/**
 * เพิ่มนักเรียนหลายคนพร้อมกัน (วางจาก Excel) — 20 ธ.ค. 2569
 * body.students = array ของ { studentId, citizenId, prefixName, firstName, lastName, birthDate(yyyy-mm-dd),
 *   religion, fatherName, motherName, previousSchool, previousSchoolProvince, lastGradeLevel, admissionDate, status }
 * ตรวจซ้ำฝั่งเซิร์ฟเวอร์ทุกแถว แถวที่ไม่ผ่าน/ซ้ำจะถูกข้าม ไม่ทำให้แถวอื่นล้มเหลว เขียนครั้งเดียวต่อท้ายชีต (ไม่แก้/ไม่ลบข้อมูลเดิม)
 */
function handleAddStudentsBulk(body) {
  const input = body.students;
  if (!Array.isArray(input) || input.length === 0) {
    return { status: "error", message: "ไม่พบข้อมูลนักเรียนที่จะนำเข้า" };
  }
  if (input.length > 1000) {
    return { status: "error", message: "นำเข้าได้ครั้งละไม่เกิน 1,000 คน" };
  }

  const GENDER_BY_PREFIX = { "เด็กชาย": "ชาย", "เด็กหญิง": "หญิง", "นาย": "ชาย", "นางสาว": "หญิง" };
  const VALID_STATUS = ["กำลังศึกษา", "ขาดเรียนนาน", "จบการศึกษา", "ย้าย", "พ้นสภาพ"];
  const isoDate = (v) => {
    const t = String(v || "").trim();
    if (!t) return "";
    const m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    const y = +m[1], mo = +m[2], d = +m[3];
    if (y < 1900 || y > 2100) return null;
    const dt = new Date(Date.UTC(y, mo - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d ? t : null;
  };

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  }

  try {
    const existing = {};
    getSheetData("Students").forEach((s) => (existing[String(s.StudentID).trim()] = true));

    const newRows = [];
    const skipped = [];
    const seen = {};

    input.forEach((r, i) => {
      const studentId = String(r.studentId || "").trim();
      const prefixName = String(r.prefixName || "").trim();
      const firstName = String(r.firstName || "").trim();
      const lastName = String(r.lastName || "").trim();
      const citizenId = String(r.citizenId || "").replace(/[\s-]/g, "");
      const status = String(r.status || "กำลังศึกษา").trim();
      const birthDate = isoDate(r.birthDate);
      const admissionDate = isoDate(r.admissionDate);
      const tag = "แถว " + (i + 1) + " (" + (studentId || "ไม่ระบุเลข") + ")";

      if (!studentId || !firstName || !lastName || !GENDER_BY_PREFIX[prefixName]) {
        skipped.push(tag + ": ข้อมูลไม่ครบหรือคำนำหน้าไม่ถูกต้อง");
        return;
      }
      if (VALID_STATUS.indexOf(status) === -1) {
        skipped.push(tag + ": สถานะไม่ถูกต้อง");
        return;
      }
      if (citizenId && !/^\d{13}$/.test(citizenId)) {
        skipped.push(tag + ": เลขบัตรประชาชนไม่ครบ 13 หลัก");
        return;
      }
      if (birthDate === null || admissionDate === null) {
        skipped.push(tag + ": รูปแบบวันที่ไม่ถูกต้อง");
        return;
      }
      if (existing[studentId]) {
        skipped.push(tag + ": มีเลขประจำตัวนี้ในระบบแล้ว");
        return;
      }
      if (seen[studentId]) {
        skipped.push(tag + ": เลขประจำตัวซ้ำกันในข้อมูลที่ส่งมา");
        return;
      }
      seen[studentId] = true;
      newRows.push([
        studentId,
        citizenId,
        prefixName,
        firstName,
        lastName,
        GENDER_BY_PREFIX[prefixName],
        birthDate,
        String(r.religion || "").trim(),
        String(r.fatherName || "").trim(),
        String(r.motherName || "").trim(),
        String(r.previousSchool || "").trim(),
        String(r.previousSchoolProvince || "").trim(),
        String(r.lastGradeLevel || "").trim(),
        "",
        status,
        admissionDate,
      ]);
    });

    if (newRows.length > 0) {
      const sheet = SS.getSheetByName("Students");
      const startRow = sheet.getLastRow() + 1;
      const needMax = startRow + newRows.length - 1;
      if (needMax > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), needMax - sheet.getMaxRows());
      sheet.getRange(startRow, 1, newRows.length, 16).setValues(newRows);
      const natCol = studentNationalityCol_(sheet);
      if (natCol) sheet.getRange(startRow, natCol, newRows.length, 1).setValues(newRows.map((r) => [studentDefaultNationality_(r[1])]));
      invalidateSheetCache("Students");
      CacheService.getScriptCache().remove("classesPageData");
    }

    const message =
      newRows.length > 0
        ? "นำเข้าสำเร็จ " + newRows.length + " คน" + (skipped.length ? " (ข้าม " + skipped.length + " รายการ: " + skipped.join(", ") + ")" : "")
        : "ไม่สามารถนำเข้านักเรียนได้เลย: " + skipped.join(", ");
    return { status: newRows.length > 0 ? "success" : "error", message: message, added: newRows.length, skipped: skipped };
  } finally {
    lock.releaseLock();
  }
}

/**
 * ===== แก้ไขข้อมูลนักเรียนรายคนพร้อมกันทั้งห้อง/ทั้งชั้น (28-29 ธ.ค. 2569) =====
 * แก้ได้เฉพาะ 4 คอลัมน์นี้ของชีต Students คอลัมน์อื่นไม่ถูกแตะ
 */
const STUDENT_BULK_FIELDS = {
  admissionDate: { col: "AdmissionDate", label: "วันที่เข้าศึกษา" },
  previousSchool: { col: "PreviousSchool", label: "โรงเรียนเดิม" },
  previousSchoolProvince: { col: "PreviousSchoolProvince", label: "จังหวัด" },
  lastGradeLevel: { col: "LastGradeLevel", label: "ชั้นเรียนสุดท้าย" },
};

// นักเรียนที่กำลังศึกษา/ขาดเรียนนาน ในห้องของปีปัจจุบัน (อนุบาล + ประถม) พร้อมค่าเดิมของ 4 ช่อง (อ่านอย่างเดียว)
function handleGetStudentBulkFieldsData() {
  const info = curriculumYearInfo_("");
  const yearId = String(info.currentYearId);
  const year = info.years.find((y) => String(y.AcademicYearID) === yearId);
  const rank = (g) => {
    const i = CURRICULUM_GRADE_LEVELS.indexOf(g);
    return i === -1 ? 99 : i;
  };
  const classes = getCachedSheetData("Classes", 60)
    .filter((c) => String(c.AcademicYearID) === yearId)
    .map((c) => ({ classId: String(c.ClassID), gradeLevel: String(c.GradeLevel).trim(), roomNumber: String(c.RoomNumber) }))
    .sort(
      (a, b) =>
        rank(a.gradeLevel) - rank(b.gradeLevel) ||
        a.gradeLevel.localeCompare(b.gradeLevel, "th") ||
        a.roomNumber.localeCompare(b.roomNumber, "th", { numeric: true })
    );
  const classOrder = {};
  classes.forEach((c, i) => (classOrder[c.classId] = i));
  const studentById = {};
  getSheetData("Students").forEach((s) => (studentById[String(s.StudentID).trim()] = s));
  const students = [];
  getActiveEnrollments().forEach((e) => {
    const order = classOrder[String(e.ClassID)];
    const s = studentById[String(e.StudentID).trim()];
    if (order === undefined || !s) return;
    const c = classes[order];
    const row = {
      studentId: String(s.StudentID).trim(),
      classId: c.classId,
      gradeLevel: c.gradeLevel,
      classLabel: c.gradeLevel + "/" + c.roomNumber,
      studentNumber: String(e.StudentNumber),
      fullName: String(s.PrefixName || "") + String(s.FirstName || "") + " " + String(s.LastName || ""),
    };
    Object.keys(STUDENT_BULK_FIELDS).forEach((f) => (row[f] = sdcText_(s[STUDENT_BULK_FIELDS[f].col])));
    students.push(row);
  });
  students.sort(
    (a, b) => classOrder[a.classId] - classOrder[b.classId] || (Number(a.studentNumber) || 0) - (Number(b.studentNumber) || 0)
  );
  return { status: "success", data: { year: year ? String(year.Year) : "", classes: classes, students: students } };
}

// ตรวจ/จัดรูปค่าใหม่ (ว่างหรือ "-" = ไม่มีข้อมูล เก็บเป็น "-") คืน { value } หรือ { error }
function studentBulkNormalize_(field, raw) {
  const label = STUDENT_BULK_FIELDS[field].label;
  const v = String(raw === undefined || raw === null ? "" : raw).replace(/\s+/g, " ").trim();
  if (!v || v === "-") return { value: "-" };
  if (/[<>]/.test(v) || /^[=+@]/.test(v)) return { error: label + "มีอักขระที่ไม่อนุญาต" };
  if (v.length > 120) return { error: label + "ยาวเกินไป" };
  if (field === "admissionDate") {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
    const d = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
    if (!d || d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return { error: label + "ไม่ถูกต้อง" };
    if (+m[1] < 2005 || +m[1] > new Date().getFullYear() + 1) return { error: "ปีของ" + label + "ไม่ถูกต้อง" };
  }
  return { value: v };
}

/**
 * body = { changes: [{ studentId, fields: { ช่อง: { from: ค่าเดิมที่เห็นบนจอ, to: ค่าใหม่ } } }] } แต่ละคนมีค่าต่างกันได้
 * ตรวจครบทุกช่องก่อน ถ้ามีช่องใดผิด = ไม่เขียนเลย; ค่าในระบบไม่ตรงกับที่เห็นบนจอ (มีคนแก้ไปก่อน) = ข้ามช่องนั้น
 */
function handleUpdateStudentsBulkFields(body) {
  if (!Array.isArray(body.changes)) return { status: "error", message: "หน้าเว็บเป็นรุ่นเก่า กรุณากด Ctrl+F5 แล้วลองใหม่" };
  if (!body.changes.length) return { status: "error", message: "ยังไม่มีข้อมูลที่แก้ไข" };
  if (body.changes.length > 500) return { status: "error", message: "แก้ไขได้ครั้งละไม่เกิน 500 คน" };
  const plan = [];
  const errors = [];
  body.changes.forEach((it) => {
    const sid = String((it && it.studentId) || "").trim();
    const fields = (it && it.fields) || {};
    Object.keys(STUDENT_BULK_FIELDS).forEach((f) => {
      if (!Object.prototype.hasOwnProperty.call(fields, f) || !fields[f]) return;
      const n = studentBulkNormalize_(f, fields[f].to);
      if (n.error) errors.push(sid + ": " + n.error);
      else plan.push({ sid: sid, field: f, from: sdcText_(fields[f].from), to: n.value });
    });
  });
  if (errors.length) return { status: "error", message: "ยังบันทึกไม่ได้ (" + errors.length + " จุด): " + errors.slice(0, 5).join(", ") + (errors.length > 5 ? " ..." : "") };
  if (!plan.length) return { status: "error", message: "ยังไม่มีข้อมูลที่แก้ไข" };

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  }
  try {
    const t = sdcOpen_("Students", ["StudentID"].concat(Object.keys(STUDENT_BULK_FIELDS).map((f) => STUDENT_BULK_FIELDS[f].col)));
    const rowOf = {};
    t.values.forEach((r, i) => { if (i) rowOf[String(r[t.col.StudentID]).trim()] = i; });
    const cells = {}; // ช่อง -> ค่าใหม่ -> [ตำแหน่งเซลล์]
    const touched = {};
    const skipped = [];
    plan.forEach((p) => {
      const i = rowOf[p.sid];
      if (i === undefined) return skipped.push(p.sid + ": ไม่พบนักเรียน");
      const c = t.col[STUDENT_BULK_FIELDS[p.field].col];
      const cur = sdcText_(t.values[i][c]);
      if (cur === p.to) return;
      if (cur !== p.from) return skipped.push(p.sid + ": " + STUDENT_BULK_FIELDS[p.field].label + "ในระบบเปลี่ยนไปแล้ว");
      const group = (cells[p.field] = cells[p.field] || new Map());
      if (!group.has(p.to)) group.set(p.to, []);
      group.get(p.to).push(t.sheet.getRange(i + 1, c + 1).getA1Notation());
      touched[p.sid] = true;
    });
    const done = [];
    Object.keys(cells).forEach((f) => {
      let n = 0;
      // เซลล์ที่ได้ค่าเดียวกันเขียนพร้อมกัน (เร็ว) เก็บเป็นข้อความเหมือนข้อมูลเดิมของคอลัมน์
      cells[f].forEach((a1, value) => {
        t.sheet.getRangeList(a1).setNumberFormat("@").setValue(value);
        n += a1.length;
      });
      done.push(STUDENT_BULK_FIELDS[f].label + " " + n + " คน");
    });
    const tail = skipped.length ? " (ข้าม " + skipped.length + " รายการ: " + skipped.slice(0, 5).join(", ") + (skipped.length > 5 ? " ..." : "") + ")" : "";
    if (!done.length) return { status: "error", message: "ไม่มีข้อมูลที่ถูกแก้ไข" + tail };
    invalidateSheetCache("Students");
    return {
      status: "success",
      message: "แก้ไขแล้ว " + Object.keys(touched).length + " คน: " + done.join(", ") + tail,
      data: { students: Object.keys(touched).length, skipped: skipped },
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * แก้ไขข้อมูลนักเรียน (ยึด StudentID เดิม ไม่ให้แก้ไข)
 */
function handleUpdateStudent(body) {
  if (!body.studentId) {
    return { status: "error", message: "ไม่พบเลขประจำตัวนักเรียนที่ต้องการแก้ไข" };
  }

  const rowIndex = findRowIndexByColumnValue("Students", "StudentID", body.studentId);
  if (rowIndex === -1) {
    return { status: "error", message: "ไม่พบนักเรียนคนนี้ในระบบ" };
  }

  const nat = studentNationalityValue_(body.nationality);
  if (nat.error) return { status: "error", message: nat.error };

  const sheet = SS.getSheetByName("Students");
  // หน้าเว็บรุ่นเก่าไม่ส่ง nationality มา -> ไม่แตะค่าเดิม
  const natCol = body.nationality === undefined ? 0 : studentNationalityCol_(sheet);
  sheet.getRange(rowIndex, 1, 1, 16).setValues([[
    body.studentId,
    body.citizenId || "",
    body.prefixName,
    body.firstName,
    body.lastName,
    body.gender,
    body.birthDate || "",
    body.religion || "",
    body.fatherName || "",
    body.motherName || "",
    body.previousSchool || "",
    body.previousSchoolProvince || "",
    body.lastGradeLevel || "",
    body.photoUrl || "",
    body.status,
    body.admissionDate || "",
  ]]);
  if (natCol) sheet.getRange(rowIndex, natCol).setValue(nat.value);

  invalidateSheetCache("Students");
  // สถานะนักเรียนมีผลต่อจำนวนนักเรียนในห้องที่หน้าจัดการห้องเรียนแสดง (แคช classesPageData) ต้องล้างด้วยทันที
  CacheService.getScriptCache().remove("classesPageData");
  return { status: "success", message: "แก้ไขข้อมูลนักเรียนเรียบร้อยแล้ว" };
}

/**
 * ลบนักเรียน
 */
function handleDeleteStudent(body) {
  const studentId = typeof body === "object" ? body.studentId : body;
  const force = typeof body === "object" && !!body.force;

  if (!studentId) {
    return { status: "error", message: "ไม่พบเลขประจำตัวนักเรียนที่ต้องการลบ" };
  }

  const rowIndex = findRowIndexByColumnValue("Students", "StudentID", studentId);
  if (rowIndex === -1) {
    return { status: "error", message: "ไม่พบนักเรียนคนนี้ในระบบ" };
  }

  if (!force) {
    const enrollmentCount = getSheetData("StudentEnrollments").filter((e) => String(e.StudentID) === String(studentId)).length;
    const scoreCount = getStudentScoresWhere({ StudentID: studentId }, true);
    const finalResultCount = getSheetData("FinalResults").filter((r) => String(r.StudentID) === String(studentId)).length;

    if (enrollmentCount > 0 || scoreCount > 0 || finalResultCount > 0) {
      const parts = [];
      if (enrollmentCount > 0) parts.push(`ประวัติการลงทะเบียนเรียน ${enrollmentCount} รายการ`);
      if (scoreCount > 0) parts.push(`คะแนนที่กรอกไว้แล้ว ${scoreCount} รายการ`);
      if (finalResultCount > 0) parts.push(`ผลการเรียนที่ตัดสินแล้ว ${finalResultCount} รายการ`);

      return {
        status: "confirm_required",
        message: `นักเรียนคนนี้มี${parts.join(", ")} ผูกอยู่ในระบบ หากลบนักเรียนคนนี้ ข้อมูลดังกล่าวจะไม่ถูกลบไปด้วย แต่จะกลายเป็นข้อมูลที่ไม่มีนักเรียนอ้างอิงอยู่ ต้องการดำเนินการลบต่อหรือไม่`,
      };
    }
  }

  SS.getSheetByName("Students").deleteRow(rowIndex);

  invalidateSheetCache("Students");
  return { status: "success", message: "ลบนักเรียนเรียบร้อยแล้ว" };
}





/**
 * ดึงรายชื่อผู้ใช้งานทั้งหมด (ไม่ส่ง Password ออกมา) สำหรับใช้เลือกในฟอร์มต่าง ๆ
 */
function handleGetUsers() {
  const users = getSheetData("Users");
  const sanitized = users.map((u) => ({
    userId: u.UserID,
    fullName: u.FullName,
    position: u.Position,
  }));
  return { status: "success", data: sanitized };
}


function handleGetHomeroomTeachers() {
  const users = getSheetData("Users");
  const userRoles = getSheetData("UserRoles");

  const homeroomUserIds = userRoles
    .filter((r) => r.RoleType === "HOMEROOM_TEACHER")
    .map((r) => r.UserID);

  const homeroomTeachers = users
    .filter((u) => homeroomUserIds.indexOf(u.UserID) !== -1)
    .map((u) => ({ userId: u.UserID, fullName: u.FullName, position: u.Position }));

  return { status: "success", data: homeroomTeachers };
}

/**
 * สถานะการบันทึกคะแนนของ "วิชา x ห้อง x ภาคเรียน" สำหรับหน้าหลักครูประจำชั้น — 23 ธ.ค. 2569
 * ใช้เกณฑ์เดียวกับหน้าแรกนายทะเบียน (handleGetRegistrarTeacherProgressOverview):
 *   ยังไม่เริ่ม (not_started) = ยังไม่มีช่องเก็บคะแนน หรือยังไม่มีคะแนนที่กรอกเลย
 *   กำลังบันทึก (in_progress) = มีคะแนนแล้วแต่นักเรียนที่กำลังศึกษาบางคนยังกรอกไม่ครบทุกช่อง
 *   ครบ (complete) = นักเรียนที่กำลังศึกษาทุกคนกรอกครบทุกช่อง
 * (นับเฉพาะช่องคะแนนที่ยังมีอยู่ ไม่นับคะแนนค้างของช่องที่ถูกลบ) อ่านอย่างเดียว คืนฟังก์ชัน (subjectId, classId, semester) -> สถานะ
 */
function buildHomeroomScoreStatusFn(classIds, academicYearId) {
  const classIdSet = {};
  classIds.forEach((id) => (classIdSet[String(id)] = true));
  const validCells = getValidScoreCellSet();

  const subCountByComponent = {};
  getCachedSheetData("GradeSubComponents", 1800).forEach((sc) => {
    const k = String(sc.ComponentID);
    subCountByComponent[k] = (subCountByComponent[k] || 0) + 1;
  });
  const expectedBySubjectSem = {};
  getCachedSheetData("GradeComponents", 1800).forEach((c) => {
    if (String(c.AcademicYearID) !== String(academicYearId)) return;
    const k = String(c.SubjectID) + "|" + Number(c.Semester);
    const add = c.ComponentType === "ปลายภาค" ? 1 : subCountByComponent[String(c.ComponentID)] || 0;
    expectedBySubjectSem[k] = (expectedBySubjectSem[k] || 0) + add;
  });

  const studentIdsByClass = {};
  getActiveEnrollments().forEach((e) => {
    const k = String(e.ClassID);
    if (classIdSet[k] !== true) return;
    if (!studentIdsByClass[k]) studentIdsByClass[k] = [];
    studentIdsByClass[k].push(String(e.StudentID));
  });

  // คะแนนที่บันทึกแล้ว จัดกลุ่มตาม วิชา|ห้อง|ภาค -> นักเรียน -> ชุดช่องที่กรอก
  const recorded = {};
  getScoresColumnsForClasses(classIds, ["StudentID", "ClassID", "SubjectID", "AcademicYearID", "Semester", "ComponentID", "SubComponentID"]).forEach((sc) => {
    if (String(sc.AcademicYearID) !== String(academicYearId) || classIdSet[String(sc.ClassID)] !== true) return;
    const cellKey = String(sc.ComponentID) + "|" + (sc.SubComponentID || "");
    if (validCells[cellKey] !== true) return;
    const k = String(sc.SubjectID) + "|" + String(sc.ClassID) + "|" + Number(sc.Semester);
    if (!recorded[k]) recorded[k] = {};
    const sid = String(sc.StudentID);
    if (!recorded[k][sid]) recorded[k][sid] = {};
    recorded[k][sid][cellKey] = true;
  });

  return function (subjectId, classId, semester) {
    const expected = expectedBySubjectSem[String(subjectId) + "|" + Number(semester)] || 0;
    const studentIds = studentIdsByClass[String(classId)] || [];
    if (expected === 0 || studentIds.length === 0) return "not_started";
    const rec = recorded[String(subjectId) + "|" + String(classId) + "|" + Number(semester)] || {};
    let total = 0;
    let completeCount = 0;
    studentIds.forEach((sid) => {
      const n = rec[sid] ? Object.keys(rec[sid]).length : 0;
      total += n;
      if (n >= expected) completeCount++;
    });
    if (total === 0) return "not_started";
    return completeCount === studentIds.length ? "complete" : "in_progress";
  };
}

/**
 * สถานะการส่งคะแนนของ 1 รายวิชา แยกตามห้องที่ครูประจำชั้นดูแล (ใช้แสดงที่หน้าแรกครูประจำชั้น)
 * คืน [{ classId, label, teachers, sem1, sem2 }] โดย sem1/sem2 = true เมื่อส่งผลการเรียนภาคเรียนนั้นแล้ว
 */
function buildHomeroomSubjectClassStatus(subjectId, assignmentsInMyClasses, myClasses, academicYearId, scoreStatusFn) {
  const users = getCachedSheetData("Users", 300);
  const nameById = {};
  users.forEach((u) => (nameById[String(u.UserID)] = u.FullName));
  const result = [];
  myClasses.forEach((c) => {
    const mine = assignmentsInMyClasses.filter(
      (a) => String(a.SubjectID) === String(subjectId) && String(a.ClassID) === String(c.ClassID)
    );
    if (mine.length === 0) return;
    const teachers = Array.from(new Set(mine.map((a) => nameById[String(a.TeacherUserID)] || "").filter(Boolean)));
    result.push({
      classId: c.ClassID,
      label: c.GradeLevel + "/" + c.RoomNumber,
      teachers: teachers.join(", "),
      sem1: isSemesterSubmitted(subjectId, academicYearId, c.ClassID, 1),
      sem2: isSemesterSubmitted(subjectId, academicYearId, c.ClassID, 2),
      // สถานะการบันทึกคะแนนตามเกณฑ์เดียวกับแดชบอร์ดนายทะเบียน: not_started / in_progress / complete — 23 ธ.ค. 2569
      status1: scoreStatusFn ? scoreStatusFn(subjectId, c.ClassID, 1) : "not_started",
      status2: scoreStatusFn ? scoreStatusFn(subjectId, c.ClassID, 2) : "not_started",
    });
  });
  return result;
}

function buildHomeroomStudentList(classIdSet) {
  const studentById = {};
  getSheetData("Students").forEach((st) => (studentById[String(st.StudentID)] = st));
  return getCachedSheetData("StudentEnrollments", 1800)
    .filter((e) => classIdSet[String(e.ClassID)] === true)
    .map((e) => {
      const st = studentById[String(e.StudentID)] || {};
      return {
        classId: e.ClassID,
        studentId: e.StudentID,
        studentNumber: Number(e.StudentNumber) || 0,
        fullName: ((st.PrefixName || "") + (st.FirstName || "") + " " + (st.LastName || "")).trim(),
        gender: st.Gender || "",
        status: st.Status || "",
        isActive: isActiveStudentRow(st),
      };
    })
    .sort((a, b) => a.studentNumber - b.studentNumber);
}

function handleGetDashboardData(body) {
  const role = body.role;
  const userId = body.userId;

  // role มาจากฝั่งหน้าเว็บ จึงต้องตรวจซ้ำว่าผู้ใช้คนนี้มีบทบาทนี้จริง ไม่เช่นนั้นจะขอข้อมูลสรุปของบทบาทอื่นได้ (8 ต.ค. 2569)
  if (!role || !hasAnyRole(userId, [role])) {
    return { status: "error", message: "คุณไม่มีสิทธิ์ดูข้อมูลของบทบาทนี้" };
  }

  if (role === "SUBJECT_TEACHER") {
    const dashboardCacheKey = "dashboard_SUBJECT_TEACHER_v2_" + userId;
    const dashboardCache = CacheService.getScriptCache();
    const cachedDashboard = dashboardCache.get(dashboardCacheKey);
    if (cachedDashboard) {
      try {
        return { status: "success", data: JSON.parse(cachedDashboard) };
      } catch (err) {
        // แคชเสีย ข้ามไปคำนวณใหม่แทน
      }
    }

    const academicYears = handleGetAcademicYears().data;
    // ถ้าไม่มีปีใดถูกตั้งค่าเป็นปีปัจจุบัน (IsCurrent) ให้ fallback ไปใช้ปีล่าสุด (index 0)
    // เพราะ handleGetAcademicYears() เรียงข้อมูลจากปีมากไปน้อยไว้แล้ว
    const currentYear = academicYears.find(
      (y) => y.IsCurrent === true || String(y.IsCurrent).toUpperCase() === "TRUE"
    ) || academicYears[0];
    const currentYearId = currentYear ? currentYear.AcademicYearID : null;

    const myAssignments = getCachedSheetData("TeachingAssignments", 1800).filter(
      (a) => String(a.TeacherUserID) === String(userId) && String(a.AcademicYearID) === String(currentYearId)
    );

    const classes = getCachedSheetData("Classes", 1800);
    const subjects = handleGetSubjects().data;
    const allComponents = getCachedSheetData("GradeComponents", 1800);
    const allSubComponents = getCachedSheetData("GradeSubComponents", 1800);
    const allEnrollments = getActiveEnrollments();
    // คะแนนและสถานะส่งผลการเรียนต้องอ่านสดเสมอ เพื่อให้ % ความคืบหน้าและสถานะส่งผลตรงกับความเป็นจริงเสมอ
    // 17 ธ.ค. 2569: อ่านเฉพาะชีตคะแนนของห้องที่ครูสอน + นับครั้งเดียวเป็นตาราง (เดิมกรองทั้ง array ซ้ำทุกช่องคะแนน)
    const allScores = getScoresColumnsForClasses(
      myAssignments.map((a) => a.ClassID),
      ["ClassID", "ComponentID", "SubComponentID", "StudentID"]
    );
    const allSemesterSubmissions = getSheetData("SemesterSubmissions");
    const validCellsDash = getValidScoreCellSet();
    // นักเรียนที่กำลังศึกษาของแต่ละห้อง (ใช้ทั้งนับช่องที่ต้องกรอกและช่องที่กรอกแล้ว ให้ตรงกับเกณฑ์ตอนส่งผลการเรียน)
    const studentsByClassDash = {};
    allEnrollments.forEach((e) => {
      const k = String(e.ClassID);
      if (!studentsByClassDash[k]) studentsByClassDash[k] = {};
      studentsByClassDash[k][String(e.StudentID)] = true;
    });
    const filledByClassComponent = {};
    const countedCellsDash = {};
    allScores.forEach((s) => {
      const roster = studentsByClassDash[String(s.ClassID)];
      if (!roster || roster[String(s.StudentID)] !== true) return;
      if (validCellsDash[String(s.ComponentID) + "|" + (s.SubComponentID || "")] !== true) return;
      const cellKey = s.ClassID + "|" + s.ComponentID + "|" + (s.SubComponentID || "") + "|" + s.StudentID;
      if (countedCellsDash[cellKey]) return; // แถวซ้ำนับครั้งเดียว
      countedCellsDash[cellKey] = true;
      const fk = String(s.ClassID) + "|" + String(s.ComponentID);
      filledByClassComponent[fk] = (filledByClassComponent[fk] || 0) + 1;
    });

    // ไม่รวมกิจกรรมพัฒนาผู้เรียน (ไม่มีช่องเก็บคะแนน) และตัดรายการวิชา+ห้องที่ซ้ำ
    const seenComboDash = {};
    const scoreAssignments = myAssignments.filter((a) => {
      const subj = subjects.find((s) => String(s.SubjectID) === String(a.SubjectID));
      const key = a.SubjectID + "|" + a.ClassID;
      if (seenComboDash[key] || (subj && subj.SubjectType === "กิจกรรมพัฒนาผู้เรียน")) return false;
      seenComboDash[key] = true;
      return true;
    });

    const progress = scoreAssignments.map((a) => {
      const cls = classes.find((c) => String(c.ClassID) === String(a.ClassID));
      const subj = subjects.find((s) => String(s.SubjectID) === String(a.SubjectID));
      const studentCount = allEnrollments.filter((e) => String(e.ClassID) === String(a.ClassID)).length;

      // คำนวณ % ความคืบหน้าแยกเป็นรายหน่วย/คะแนนสอบ ของแต่ละภาคเรียน (ไม่รวมเป็นก้อนเดียวเหมือนเดิม)
      const semesterComponents = (semester) => {
        const comps = allComponents
          .filter(
            (c) =>
              String(c.SubjectID) === String(a.SubjectID) &&
              String(c.AcademicYearID) === String(a.AcademicYearID) &&
              Number(c.Semester) === semester
          )
          .sort((x, y) => {
            if (x.ComponentType !== y.ComponentType) return x.ComponentType === "หน่วย" ? -1 : 1;
            return Number(x.ComponentOrder || 0) - Number(y.ComponentOrder || 0);
          });

        return comps.map((c) => {
          const isFinalExam = c.ComponentType === "ปลายภาค";
          const subCount = isFinalExam
            ? 0
            : allSubComponents.filter((sc) => String(sc.ComponentID) === String(c.ComponentID)).length;
          const required = isFinalExam ? studentCount : studentCount * subCount;

          // นับเฉพาะคะแนนของช่องที่ยังมีอยู่จริง และของนักเรียนที่ "กำลังศึกษา" (ให้สอดคล้องกับจำนวนที่ต้องกรอก)
          const filled = filledByClassComponent[String(a.ClassID) + "|" + String(c.ComponentID)] || 0;

          const percent = required === 0 ? 0 : Math.min(100, Math.floor((filled / required) * 100)); // ปัดลง ไม่ให้ขึ้น 100% ทั้งที่ยังขาด

          return {
            filled: Math.min(filled, required),
            required: required,
            componentId: c.ComponentID,
            componentName: c.ComponentName,
            componentType: c.ComponentType,
            percent: percent,
          };
        });
      };

      const isSemesterSubmittedLocal = (semester) =>
        allSemesterSubmissions.some(
          (r) =>
            String(r.SubjectID) === String(a.SubjectID) &&
            String(r.AcademicYearID) === String(a.AcademicYearID) &&
            String(r.ClassID) === String(a.ClassID) &&
            String(r.Semester) === String(semester)
        );

      return {
        subjectId: a.SubjectID,
        classId: a.ClassID,
        subjectName: subj ? subj.SubjectName : "",
        className: cls ? cls.GradeLevel + "/" + cls.RoomNumber : String(a.ClassID),
        studentCount: studentCount,
        label:
          (subj ? a.SubjectID + " " + subj.SubjectName : a.SubjectID) +
          " - " +
          (cls ? cls.GradeLevel + "/" + cls.RoomNumber : a.ClassID),
        semester1Components: semesterComponents(1),
        semester2Components: semesterComponents(2),
        isSubmittedSem1: isSemesterSubmittedLocal(1),
        isSubmittedSem2: isSemesterSubmittedLocal(2),
      };
    });

    // การ์ดสรุป: รายวิชาที่สอน แสดง "รหัสวิชา ชื่อรายวิชา" พร้อมห้องที่สอนทุกห้อง (จัดกลุ่มตามรายวิชา ไม่แสดงเป็นตัวเลขเฉยๆ)
    // จัดกลุ่มด้วย SubjectID (ไม่ใช่ชื่อวิชา) เพื่อกันปัญหาชื่อวิชาซ้ำกันคนละรหัสถูกรวมเป็นแถวเดียวกัน — 26 ก.ย. 2569
    const subjectClassMap = {};
    myAssignments.forEach((a) => {
      const subj = subjects.find((s) => String(s.SubjectID) === String(a.SubjectID));
      const cls = classes.find((c) => String(c.ClassID) === String(a.ClassID));
      const subjectId = a.SubjectID;
      const subjectLabel = subj ? subjectId + " " + subj.SubjectName : subjectId;
      const classLabel = cls ? cls.GradeLevel + "/" + cls.RoomNumber : a.ClassID;
      if (!subjectClassMap[subjectId]) subjectClassMap[subjectId] = { name: subjectLabel, classes: [] };
      if (subjectClassMap[subjectId].classes.indexOf(classLabel) === -1) {
        subjectClassMap[subjectId].classes.push(classLabel);
      }
    });
    const subjectList = Object.keys(subjectClassMap).map((id) => subjectClassMap[id]);
    // ห้องที่สอน = นับห้องไม่ซ้ำ รวมทุกวิชา
    const distinctClassCount = new Set(myAssignments.map((a) => String(a.ClassID))).size;
    // นักเรียนที่สอน = รวมจำนวนนักเรียนที่ลงทะเบียนของทุกวิชา/ทุกห้องที่สอน (นับซ้ำได้ถ้าสอนหลายวิชาในห้องเดียวกัน)
    const totalStudents = myAssignments.reduce(
      (sum, a) => sum + allEnrollments.filter((e) => String(e.ClassID) === String(a.ClassID)).length,
      0
    );

    const dashboardResult = {
      cards: [
        { icon: "fa-book-open", label: "รายวิชาที่สอน", value: "ยังไม่มีรายวิชาที่สอน", subjectList: subjectList },
        { icon: "fa-chalkboard", label: "ห้องที่สอน", value: distinctClassCount + " ห้อง" },
        { icon: "fa-user-graduate", label: "นักเรียนที่สอน", value: totalStudents + " คน" },
      ],
      progress: progress,
      quickActions: [],
      academicYearId: currentYearId,
      academicYearLabel: currentYear ? currentYear.Year : "",
      openSemesters: currentYearId ? [1, 2].filter((n) => isGradingPeriodOpen(currentYearId, n)) : [],
      studentCount: Object.keys(
        scoreAssignments.reduce((all, a) => Object.assign(all, studentsByClassDash[String(a.ClassID)] || {}), {})
      ).length,
    };

    try {
      dashboardCache.put(dashboardCacheKey, JSON.stringify(dashboardResult), 60); // แคช Dashboard 60 วินาที ให้โหลดครั้งถัดไปเร็วขึ้น
    } catch (err) {
      // ข้อมูลใหญ่เกินไปสำหรับแคช ข้ามไปได้ ไม่กระทบการทำงาน
    }

    return {
      status: "success",
      data: dashboardResult,
    };
  }

  if (role === "HOMEROOM_TEACHER") {
    const academicYears = getSheetData("AcademicYears");
    academicYears.sort((a, b) => String(b.Year).localeCompare(String(a.Year)));
    // ถ้าไม่มีปีใดถูกตั้งค่าเป็นปีปัจจุบัน (IsCurrent) ให้ fallback ไปใช้ปีล่าสุดแทน (เดิมไม่มี fallback ทำให้นับเป็น 0 ได้)
    const currentYear = academicYears.find(
      (y) => y.IsCurrent === true || String(y.IsCurrent).toUpperCase() === "TRUE"
    ) || academicYears[0];
    const currentYearId = currentYear ? currentYear.AcademicYearID : null;

    const classes = getCachedSheetData("Classes", 1800);
    const myClasses = classes.filter(
      (c) =>
        String(c.AcademicYearID) === String(currentYearId) &&
        (String(c.HomeroomTeacherUserID) === String(userId) ||
          String(c.HomeroomTeacherUserID2) === String(userId))
    );
    const myClassIdSet = {};
    myClasses.forEach((c) => (myClassIdSet[String(c.ClassID)] = true));
    const studentCount = getActiveEnrollments().filter((e) => myClassIdSet[String(e.ClassID)] === true).length;

    // ครูประจำชั้นอนุบาลล้วน (ไม่มีห้องประถม): หน้าหลักแสดงสถานะการบันทึก ปถ.12 แทน เพราะอนุบาลไม่มีรายวิชา/การส่งผลการเรียนแบบประถม
    if (myClasses.length > 0 && myClasses.every((c) => isKindergartenGradeLevel(c.GradeLevel))) {
      return buildKindergartenHomeroomDashboard(myClasses, currentYearId);
    }

    // นับรายวิชาที่ถูกมอบหมายให้สอนในห้องที่ตนเป็นครูประจำชั้น (รวมทุกห้องถ้าดูแลมากกว่า 1 ห้อง)
    // แยกว่าส่งผลการเรียนแล้วหรือยังต่อภาคเรียน (26 ก.ย. 2569 — แทนที่การ์ด "ข้อมูลไม่ครบ"/"เกรดเฉลี่ยห้อง" ที่ยังไม่เปิดใช้งานเดิม)
    const myClassIds = myClasses.map((c) => String(c.ClassID));
    const assignmentsInMyClasses = getCachedSheetData("TeachingAssignments", 1800).filter(
      (a) => String(a.AcademicYearID) === String(currentYearId) && myClassIds.indexOf(String(a.ClassID)) !== -1
    );

    let submittedSem1 = 0;
    let submittedSem2 = 0;
    let notSubmittedSem1 = 0;
    let notSubmittedSem2 = 0;
    assignmentsInMyClasses.forEach((a) => {
      if (isSemesterSubmitted(a.SubjectID, currentYearId, a.ClassID, 1)) {
        submittedSem1++;
      } else {
        notSubmittedSem1++;
      }
      if (isSemesterSubmitted(a.SubjectID, currentYearId, a.ClassID, 2)) {
        submittedSem2++;
      } else {
        notSubmittedSem2++;
      }
    });

    // รายชื่อรายวิชาที่ลงทะเบียนเรียนทั้งหมดของห้อง (ไม่ซ้ำ) เรียงตามลำดับกลุ่มสาระ — 26 ก.ย. 2569
    // ใช้ตรรกะการเรียงเดียวกับตาราง ปถ.06 (sortSubjectsForPt06Report / SUBJECT_GROUP_ORDER_PT06) เพื่อให้สอดคล้องกันทั้งระบบ
    const subjectsMaster = handleGetSubjects().data;
    const homeroomScoreStatusFn = buildHomeroomScoreStatusFn(myClassIds, currentYearId);
    const assignedSubjectIds = Array.from(new Set(assignmentsInMyClasses.map((a) => String(a.SubjectID))));
    let subjectListRows = assignedSubjectIds
      .map((subjectId) => {
        const subj = subjectsMaster.find((s) => String(s.SubjectID) === subjectId);
        if (!subj) return null;
        return {
          subjectId: subjectId,
          subjectName: subj.SubjectName,
          subjectType: subj.SubjectType || "",
          subjectGroup: subj.SubjectGroup || "",
          // สถานะการส่งคะแนนรายห้อง/ภาคเรียน + ชื่อครูผู้สอน ไว้กำกับติดตามที่หน้าแรก — 8 ต.ค. 2569
          classes: buildHomeroomSubjectClassStatus(subjectId, assignmentsInMyClasses, myClasses, currentYearId, homeroomScoreStatusFn),
        };
      })
      .filter(Boolean);
    subjectListRows = sortSubjectsForPt06Report(subjectListRows);

    // กิจกรรมพัฒนาผู้เรียนที่นายทะเบียนบันทึกผลแล้ว — นับแยกต่างหากจากการ์ดรายวิชาข้างบน เพราะไม่ผ่าน TeachingAssignments
    // (นายทะเบียน/ผู้ช่วยนายทะเบียนเป็นผู้บันทึกผลแทนที่หน้า "บันทึกผลกิจกรรมพัฒนาผู้เรียน") — 26 ก.ย. 2569
    // "บันทึกแล้ว" = มีผลอย่างน้อย 1 แถวของห้อง+กิจกรรมนั้นใน ActivityResults (การบันทึกจะบันทึกทั้งห้องพร้อมกันเสมอ)
    const activitySubjectsAll = getSheetData("Subjects").filter((s) => s.SubjectType === "กิจกรรมพัฒนาผู้เรียน");
    const activityResultsInMyClasses = getSheetData("ActivityResults").filter(
      (r) => String(r.AcademicYearID) === String(currentYearId) && myClassIds.indexOf(String(r.ClassID)) !== -1
    );
    let activityTotal = 0;
    let activityRecorded = 0;
    myClasses.forEach((c) => {
      activitySubjectsAll
        .filter((s) => String(s.GradeLevel) === String(c.GradeLevel))
        .forEach((act) => {
          activityTotal++;
          const hasResult = activityResultsInMyClasses.some(
            (r) => String(r.ClassID) === String(c.ClassID) && String(r.SubjectID) === String(act.SubjectID)
          );
          if (hasResult) activityRecorded++;
        });
    });

    return {
      status: "success",
      data: {
        cards: [
          { icon: "fa-user-graduate", label: "จำนวนนักเรียน", value: studentCount + " คน" },
          {
            icon: "fa-circle-check",
            label: "รายวิชาที่ส่งคะแนนแล้ว",
            value: "ภาคเรียนที่ 1: " + submittedSem1 + " วิชา<br>ภาคเรียนที่ 2: " + submittedSem2 + " วิชา",
          },
          {
            icon: "fa-triangle-exclamation",
            label: "รายวิชาที่ยังไม่ส่งคะแนน",
            value: "ภาคเรียนที่ 1: " + notSubmittedSem1 + " วิชา<br>ภาคเรียนที่ 2: " + notSubmittedSem2 + " วิชา",
          },
          {
            icon: "fa-medal",
            label: "กิจกรรมพัฒนาผู้เรียนที่บันทึกผลแล้ว",
            value: activityRecorded + " / " + activityTotal + " กิจกรรม",
          },
        ],
        progress: [],
        quickActions: [],
        subjects: subjectListRows,
        // รายชื่อนักเรียนทุกสถานะของห้องที่ดูแล (สำหรับหน้าหลักแบบใหม่) — 23 ธ.ค. 2569
        classOptions: myClasses.map((c) => ({ classId: c.ClassID, label: c.GradeLevel + "/" + c.RoomNumber })),
        students: buildHomeroomStudentList(myClassIdSet),
      },
    };
  }

  if (role === "DIRECTOR") {
    const academicYears = getSheetData("AcademicYears");
    academicYears.sort((a, b) => String(b.Year).localeCompare(String(a.Year)));
    // ถ้าไม่มีปีใดถูกตั้งค่าเป็นปีปัจจุบัน (IsCurrent) ให้ fallback ไปใช้ปีล่าสุดแทน (เดิมไม่มี fallback ทำให้นับเป็น 0 ได้)
    const currentYear = academicYears.find(
      (y) => y.IsCurrent === true || String(y.IsCurrent).toUpperCase() === "TRUE"
    ) || academicYears[0];
    const currentYearId = currentYear ? currentYear.AcademicYearID : null;

    // นับเฉพาะนักเรียนที่จัดเข้าห้องเรียนแล้วในปีการศึกษาปัจจุบัน (ไม่นับที่ยังไม่ได้จัดห้อง)
    const enrolledStudentCount = new Set(
      getActiveEnrollments()
        .filter((e) => String(e.AcademicYearID) === String(currentYearId))
        .map((e) => String(e.StudentID))
    ).size;

    // GPAX เฉลี่ยรวมทั้งโรงเรียน (คำนวณแบบเดียวกับหน้า "รายงานสรุปผู้บริหาร" — ตัดกิจกรรมพัฒนาผู้เรียนออกเสมอ) — 27 ก.ย. 2569
    const classIdsForGpax = getCachedSheetData("Classes", 1800)
      .filter((c) => String(c.AcademicYearID) === String(currentYearId))
      .map((c) => String(c.ClassID));
    const subjectsForGpax = handleGetSubjects().data;
    const evalTypeByIdForGpax = {};
    const creditByIdForGpax = {};
    subjectsForGpax.forEach((s) => {
      evalTypeByIdForGpax[String(s.SubjectID)] = s.EvaluationType;
      creditByIdForGpax[String(s.SubjectID)] = Number(s.Credit) || 0;
    });
    const gradedResultsForGpax = getFinalResultsBySchoolYear(currentYearId).filter(
      (r) =>
        classIdsForGpax.indexOf(String(r.classId)) !== -1 &&
        evalTypeByIdForGpax[String(r.subjectId)] !== "ผ่าน-ไม่ผ่าน (ผ/มผ)"
    );
    // เฉลี่ย GPA (ถ่วงหน่วยกิต) ของนักเรียนแต่ละคน — 18 ธ.ค. 2569
    const schoolGpaxValue = computeAverageStudentGpa(gradedResultsForGpax, creditByIdForGpax);
    const schoolGpaxForCard = schoolGpaxValue !== null ? schoolGpaxValue.toFixed(2) : "ยังไม่มีข้อมูล";

    return {
      status: "success",
      data: {
        cards: [
          { icon: "fa-user-graduate", label: "นักเรียนทั้งหมด", value: enrolledStudentCount + " คน" },
          { icon: "fa-chart-line", label: "ผลสัมฤทธิ์เฉลี่ยรวม (GPAX)", value: schoolGpaxForCard },
          { icon: "fa-circle-check", label: "อัตราจบการศึกษา", value: "ยังไม่เปิดใช้งาน" },
        ],
        progress: [],
        quickActions: [
          { icon: "fa-chart-pie", label: "รายงานสรุปผู้บริหาร", href: "reports.html" },
        ],
      },
    };
  }

  // REGISTRAR, ASSISTANT_REGISTRAR
  const academicYearsForCount = getSheetData("AcademicYears");
  academicYearsForCount.sort((a, b) => String(b.Year).localeCompare(String(a.Year)));
  // ถ้าไม่มีปีใดถูกตั้งค่าเป็นปีปัจจุบัน (IsCurrent) ให้ fallback ไปใช้ปีล่าสุดแทน (เดิมไม่มี fallback ทำให้นับเป็น 0 ได้)
  const currentYearForCount = academicYearsForCount.find(
    (y) => y.IsCurrent === true || String(y.IsCurrent).toUpperCase() === "TRUE"
  ) || academicYearsForCount[0];
  const currentYearIdForCount = currentYearForCount ? currentYearForCount.AcademicYearID : null;

  // นับเฉพาะนักเรียนที่จัดเข้าห้องเรียนแล้วในปีการศึกษาปัจจุบัน (ไม่นับที่ยังไม่ได้จัดห้อง)
  const enrolledStudentCount = new Set(
    getActiveEnrollments()
      .filter((e) => String(e.AcademicYearID) === String(currentYearIdForCount))
      .map((e) => String(e.StudentID))
  ).size;

  const subjects = handleGetSubjects().data;

  const userRoles = getCachedSheetData("UserRoles", 300);
  const teacherUserIds = {};
  userRoles.forEach((r) => {
    if (r.RoleType === "SUBJECT_TEACHER" || r.RoleType === "HOMEROOM_TEACHER") {
      teacherUserIds[r.UserID] = true;
    }
  });
  const totalTeachers = Object.keys(teacherUserIds).length;

  return {
    status: "success",
    data: {
      cards: [
        { icon: "fa-user-graduate", label: "นักเรียนทั้งหมด", value: enrolledStudentCount + " คน" },
        { icon: "fa-book", label: "รายวิชาทั้งหมด", value: subjects.length + " วิชา" },
        { icon: "fa-chalkboard-user", label: "ครูผู้สอนทั้งหมด", value: totalTeachers + " คน" },
        { icon: "fa-clipboard-check", label: "รออนุมัติผลการเรียน", value: "ยังไม่เปิดใช้งาน" },
      ],
      progress: [],
      quickActions: [
        { icon: "fa-book", label: "จัดการหลักสูตร/รายวิชา", href: "subjects-manage.html" },
        { icon: "fa-clipboard-check", label: "ตรวจสอบ/อนุมัติผลการเรียน", href: "grades-approve.html" },
        { icon: "fa-file-lines", label: "พิมพ์เอกสาร (ปพ.1 / ปพ.3)", href: "documents.html" },
      ],
    },
  };
}


/**
 * อ่านผลการเรียนสรุปทั้งปีจากชีต FinalResults แบบตำแหน่งคอลัมน์ (ไม่อิงชื่อ Header)
 * เพราะคอลัมน์ YearScore100/GradePoint ไม่เคยถูกอ่านผ่าน getSheetData() ที่อื่นในระบบมาก่อน
 * จึงอิงลำดับคอลัมน์ตามที่ syncFinalResultsForYear() เขียนไว้เสมอ (ดูฟังก์ชันนั้นประกอบ):
 * 0 FinalResultID, 1 StudentID, 2 SubjectID, 3 ClassID, 4 AcademicYearID,
 * 5 Sem1Raw70, 6 Sem1Exam30, 7 Sem1Total100, 8 Sem2Raw70, 9 Sem2Exam30, 10 Sem2Total100,
 * 11 YearScore100, 12 GradePoint, 13 ApprovedByUserID, 14 Timestamp
 */
function getFinalResultsByClass(classId, academicYearId) {
  const sheet = SS.getSheetByName("FinalResults");
  const data = sheet.getDataRange().getValues();
  if (data.length < 2) return [];

  return data
    .slice(1)
    .filter((r) => String(r[3]) === String(classId) && String(r[4]) === String(academicYearId))
    .map((r) => ({
      studentId: r[1],
      subjectId: r[2],
      semester1Raw70: Number(r[5]),
      semester1Exam30: Number(r[6]),
      semester1Total100: Number(r[7]),
      semester2Raw70: Number(r[8]),
      semester2Exam30: Number(r[9]),
      semester2Total100: Number(r[10]),
      yearScore100: Number(r[11]),
      gradePoint: Number(r[12]),
    }));
}

/**
 * หน้า "สรุปข้อมูลประจำชั้น" (Homeroom Dashboard) สำหรับครูประจำชั้น
 * แสดงรายชื่อนักเรียนในห้องที่ตนเป็นครูประจำชั้น พร้อมสรุปเกรดเฉลี่ย (GPAX) และความคืบหน้าการส่งผลการเรียนของแต่ละคน
 * ขอบเขตข้อมูล: เฉพาะห้องเรียนที่ userId เป็น HomeroomTeacherUserID หรือ HomeroomTeacherUserID2 ในปีการศึกษาปัจจุบันเท่านั้น
 * ถ้าครูประจำชั้น 1 คนดูแลมากกว่า 1 ห้อง ให้เลือกห้องผ่าน body.classId ได้ (ค่าเริ่มต้น = ห้องแรกที่เจอ)
 */
function handleGetHomeroomSummaryPageData(body) {
  const userId = body.userId;
  const requestedClassId = body.classId;

  const academicYears = getSheetData("AcademicYears");
  academicYears.sort((a, b) => String(b.Year).localeCompare(String(a.Year)));
  // ถ้าไม่มีปีใดถูกตั้งค่าเป็นปีปัจจุบัน (IsCurrent) ให้ fallback ไปใช้ปีล่าสุดแทน
  const currentYear = academicYears.find(
    (y) => y.IsCurrent === true || String(y.IsCurrent).toUpperCase() === "TRUE"
  ) || academicYears[0];
  const currentYearId = currentYear ? currentYear.AcademicYearID : null;

  const classes = getCachedSheetData("Classes", 1800);
  const myClasses = classes.filter(
    (c) =>
      String(c.AcademicYearID) === String(currentYearId) &&
      (String(c.HomeroomTeacherUserID) === String(userId) || String(c.HomeroomTeacherUserID2) === String(userId))
  );

  if (myClasses.length === 0) {
    return {
      status: "success",
      data: { classOptions: [], selectedClassId: null, classLabel: "", cards: [], students: [] },
    };
  }

  const selectedClassId =
    requestedClassId && myClasses.some((c) => String(c.ClassID) === String(requestedClassId))
      ? requestedClassId
      : myClasses[0].ClassID;
  const selectedClass = myClasses.find((c) => String(c.ClassID) === String(selectedClassId));

  const classOptions = myClasses.map((c) => ({
    classId: c.ClassID,
    label: c.GradeLevel + "/" + c.RoomNumber,
  }));

  // แสดงนักเรียนทุกสถานะตามเดิม (แต่ละคนมี isActive/studentStatus) — เฉพาะที่ "กำลังศึกษา" เท่านั้นที่นับในการ์ดสรุปและค่าเฉลี่ย
  const enrollments = getCachedSheetData("StudentEnrollments", 1800).filter(
    (e) => String(e.ClassID) === String(selectedClassId)
  );
  const students = getSheetData("Students");
  const subjects = handleGetSubjects().data;
  const assignments = getCachedSheetData("TeachingAssignments", 1800).filter(
    (a) => String(a.ClassID) === String(selectedClassId) && String(a.AcademicYearID) === String(currentYearId)
  );

  // นับเฉพาะรายวิชาที่ประเมินแบบ "ระดับคะแนน (0-4)" สำหรับคำนวณเกรดเฉลี่ย (GPAX) ตามมาตรฐาน
  // ไม่รวมกิจกรรมพัฒนาผู้เรียนที่ประเมินแบบผ่าน/ไม่ผ่าน เพราะไม่มีความหมายเป็นค่าเกรด 0-4
  const gradedSubjectIds = new Set(
    assignments
      .map((a) => String(a.SubjectID))
      .filter((subjectId) => {
        const subj = subjects.find((s) => String(s.SubjectID) === subjectId);
        return subj && subj.EvaluationType !== "ผ่าน-ไม่ผ่าน (ผ/มผ)";
      })
  );
  const totalGradedSubjects = gradedSubjectIds.size;

  const finalResults = getFinalResultsByClass(selectedClassId, currentYearId).filter((r) =>
    gradedSubjectIds.has(String(r.subjectId))
  );
  const creditBySubjectId = {};
  subjects.forEach((s) => (creditBySubjectId[String(s.SubjectID)] = Number(s.Credit) || 0));

  // "คิดเป็นร้อยละ" รายคน (ภาค 1/ภาค 2/ปลายปี) — 18 ธ.ค. 2569 ใช้ตัวคำนวณเดียวกับ ปถ.06 (buildPt06ReportCore + buildPt06PrintRows)
  // เตรียมข้อมูลของห้องครั้งเดียวแบบเดียวกับการออกรายงานทั้งห้อง (ไม่อ่านชีตซ้ำต่อคน)
  const percentByStudent = {};
  beginSheetMemo();
  try {
    const academicYearsPre = getSheetData("AcademicYears");
    academicYearsPre.sort((a, b) => String(b.Year).localeCompare(String(a.Year)));
    const preloadedPct = {
      academicYears: academicYearsPre,
      students: students,
      finalResultsByClass: getFinalResultsByClass(selectedClassId, currentYearId),
      activityResultsByClass: getSheetData("ActivityResults").filter((r) => String(r.ClassID) === String(selectedClassId)),
      studentScoresByClass: getStudentScoresWhere({ ClassID: selectedClassId }),
    };
    enrollments.forEach((e) => {
      const built = buildPt06ReportCore(selectedClass, e.StudentID, preloadedPct);
      if (!built.error) percentByStudent[String(e.StudentID)] = built.percent;
    });
  } finally {
    endSheetMemo();
  }

  const studentRows = enrollments
    .map((e) => {
      const st = students.find((s) => String(s.StudentID) === String(e.StudentID)) || {};
      const myFinalResults = finalResults.filter((r) => String(r.studentId) === String(e.StudentID));
      // ถ่วงน้ำหนักด้วยหน่วยกิต (18 ธ.ค. 2569)
      const gpax = computeWeightedGpa(
        myFinalResults.map((r) => ({ gradePoint: r.gradePoint, credit: creditBySubjectId[String(r.subjectId)] }))
      );

      return {
        studentId: e.StudentID,
        studentNumber: Number(e.StudentNumber) || 0,
        fullName: (st.PrefixName || "") + (st.FirstName || "") + " " + (st.LastName || ""),
        isActive: isActiveStudentRow(st),
        studentStatus: st.Status || "",
        gpax: gpax,
        percent: percentByStudent[String(e.StudentID)] || { sem1: null, sem2: null, year: null },
        completedSubjects: myFinalResults.length,
        totalSubjects: totalGradedSubjects,
      };
    })
    .sort((a, b) => a.studentNumber - b.studentNumber);

  const activeStudentRows = studentRows.filter((s) => s.isActive);
  const completeCount = activeStudentRows.filter(
    (s) => s.totalSubjects > 0 && s.completedSubjects === s.totalSubjects
  ).length;
  const gpaxValues = activeStudentRows.filter((s) => s.gpax !== null).map((s) => s.gpax);
  const classAvgGpax =
    gpaxValues.length > 0
      ? (Math.round((gpaxValues.reduce((a, b) => a + b, 0) / gpaxValues.length) * 100) / 100).toFixed(2)
      : "-";

  const cards = [
    { icon: "fa-user-graduate", label: "นักเรียนในห้อง", value: activeStudentRows.length + " คน" },
    { icon: "fa-chart-line", label: "เกรดเฉลี่ยห้อง (GPAX)", value: classAvgGpax },
    { icon: "fa-circle-check", label: "ผลการเรียนสมบูรณ์", value: completeCount + " / " + activeStudentRows.length + " คน" },
  ];

  // ค่าเฉลี่ยทั้งห้อง (เฉพาะนักเรียนที่กำลังศึกษา) สำหรับแถวท้ายตาราง — เฉลี่ยรายคนแบบเดียวกับ GPAX ห้อง
  const avgOfActive = (pick) => {
    const vals = activeStudentRows.map(pick).filter((v) => v !== null && v !== undefined);
    return vals.length > 0 ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100 : null;
  };
  const classAverage = {
    gpax: avgOfActive((s) => s.gpax),
    percent: {
      sem1: avgOfActive((s) => s.percent.sem1),
      sem2: avgOfActive((s) => s.percent.sem2),
      year: avgOfActive((s) => s.percent.year),
    },
  };

  return {
    status: "success",
    data: {
      classOptions: classOptions,
      selectedClassId: selectedClassId,
      classLabel: selectedClass.GradeLevel + "/" + selectedClass.RoomNumber,
      cards: cards,
      students: studentRows,
      classAverage: classAverage,
    },
  };
}

/**
 * คำนวณคะแนนสรุปภาคเรียนของ "นักเรียน 1 คน" ในวิชา/ห้อง/ปี/ภาคเรียนที่ระบุ โดยไม่เช็คว่าผู้เรียกเป็นครูผู้สอนวิชานี้หรือไม่
 * (ต่างจาก handleGetGradeSetup/buildFinalizeData ที่สงวนไว้สำหรับครูประจำวิชาเจ้าของวิชานั้นเท่านั้น)
 * ใช้สำหรับหน้ารายงาน ปถ.06 ที่ต้องดูภาพรวมผลการเรียนทุกวิชาของนักเรียน 1 คน แม้จะไม่ได้เป็นผู้สอนวิชานั้นก็ตาม
 * คืนค่า null ถ้ายังไม่เคยตั้งค่าช่องเก็บคะแนน (GradeComponents) ของวิชา/ภาคเรียนนี้เลย (แปลว่าวิชานี้ยังไม่เริ่มกรอกคะแนน)
 *
 * scoresForStudentPreloaded (ไม่บังคับ) = แถวคะแนนของ "นักเรียนคนนี้คนเดียว" จากชีต StudentScores ที่อ่านมาไว้ล่วงหน้าแล้ว (ทุกวิชา/ทุกภาคเรียนของห้อง/ปีนี้)
 * ใส่มาเพื่อไม่ต้องอ่านทั้งชีต StudentScores ซ้ำทุกครั้งที่ฟังก์ชันนี้ถูกเรียก — เดิม (ก่อน 26 ก.ย. 2569) ฟังก์ชันนี้อ่านทั้งชีตเองทุกครั้ง
 * ถูกเรียกซ้ำถึง 2 ครั้ง/วิชา (ภาคเรียนที่ 1 และ 2) ในลูปของหน้ารายงาน ปถ.06 ทำให้ห้องที่มีหลายรายวิชาโหลดช้ามาก
 * ถ้าไม่ส่งพารามิเตอร์นี้มา จะ fallback ไปอ่านทั้งชีตเองเหมือนเดิม (ยังใช้งานได้ปกติ เผื่อมีจุดเรียกอื่นในอนาคต)
 */
function computeSemesterResultForStudent(subjectId, academicYearId, classId, semester, studentId, scoresForStudentPreloaded) {
  const components = getCachedSheetData("GradeComponents", 1800).filter(
    (c) =>
      String(c.SubjectID) === String(subjectId) &&
      String(c.AcademicYearID) === String(academicYearId) &&
      Number(c.Semester) === Number(semester)
  );
  if (components.length === 0) return null;

  const componentsWithSub = components.map((c) => {
    if (c.ComponentType === "ปลายภาค") return Object.assign({}, c, { componentId: c.ComponentID, maxScore: c.MaxScore });
    const subComponents = getCachedSheetData("GradeSubComponents", 1800)
      .filter((sc) => String(sc.ComponentID) === String(c.ComponentID))
      .map((sc) => ({ subComponentId: sc.SubComponentID, maxScore: sc.MaxScore }));
    return Object.assign({}, c, { componentId: c.ComponentID, maxScore: c.MaxScore, subComponents: subComponents });
  });

  const scoresSource =
    scoresForStudentPreloaded ||
    getStudentScoresWhere({ ClassID: classId, SubjectID: subjectId, AcademicYearID: academicYearId, Semester: semester });
  const scoresForStudent = scoresSource.filter(
    (sc) =>
      String(sc.ClassID) === String(classId) &&
      String(sc.SubjectID) === String(subjectId) &&
      String(sc.AcademicYearID) === String(academicYearId) &&
      String(sc.Semester) === String(semester) &&
      String(sc.StudentID) === String(studentId)
  );

  const scoresMap = {};
  scoresForStudent.forEach((sc) => {
    const key = sc.StudentID + "|" + sc.ComponentID + "|" + (sc.SubComponentID || "");
    scoresMap[key] = sc.Score;
  });

  const componentsForCalc = componentsWithSub.map((c) => ({
    componentType: c.ComponentType,
    componentId: c.componentId,
    maxScore: c.maxScore,
    subComponents: c.subComponents,
  }));

  return computeSemesterScores(componentsForCalc, scoresMap, studentId);
}

// ลำดับกลุ่มสาระการเรียนรู้ ตามดรอปดาวน์ในหน้าจัดการหลักสูตร/รายวิชา (subjects-manage.html #f-subjectGroup)
// ใช้จัดเรียงตารางรายวิชาในหน้ารายงาน ปถ.06 ให้ตรงตามลำดับที่โรงเรียนใช้งานจริง ไม่ใช่เรียงตามตัวอักษร
const SUBJECT_GROUP_ORDER_PT06 = [
  "ภาษาไทย",
  "คณิตศาสตร์",
  "วิทยาศาสตร์และเทคโนโลยี",
  "สังคมศึกษา ศาสนาและวัฒนธรรม",
  "สุขศึกษาและพลศึกษา",
  "ศิลปะ",
  "การงานอาชีพ",
  "ภาษาต่างประเทศ",
];
const SUBJECT_TYPE_ORDER_PT06 = ["พื้นฐาน", "เพิ่มเติม", "กิจกรรมพัฒนาผู้เรียน"];

/**
 * จัดเรียงรายวิชาสำหรับแสดงผล/ออกรายงาน ปถ.06: พื้นฐาน -> เพิ่มเติม -> กิจกรรมพัฒนาผู้เรียน
 * ภายในประเภทเดียวกัน เรียงตามลำดับกลุ่มสาระการเรียนรู้ (SUBJECT_GROUP_ORDER_PT06)
 * วิชาที่ไม่พบในลิสต์ลำดับ (กลุ่ม/ประเภทที่ตั้งไว้ไม่ตรงกับลิสต์) จะถูกจัดไว้ท้ายสุดของกลุ่มนั้น ไม่หายไปจากตาราง
 */
function sortSubjectsForPt06Report(rows) {
  return rows.slice().sort((a, b) => {
    const typeA = SUBJECT_TYPE_ORDER_PT06.indexOf(a.subjectType);
    const typeB = SUBJECT_TYPE_ORDER_PT06.indexOf(b.subjectType);
    const typeDiff = (typeA === -1 ? 99 : typeA) - (typeB === -1 ? 99 : typeB);
    if (typeDiff !== 0) return typeDiff;

    const groupA = SUBJECT_GROUP_ORDER_PT06.indexOf(a.subjectGroup);
    const groupB = SUBJECT_GROUP_ORDER_PT06.indexOf(b.subjectGroup);
    const groupDiff = (groupA === -1 ? 99 : groupA) - (groupB === -1 ? 99 : groupB);
    if (groupDiff !== 0) return groupDiff;

    return String(a.subjectId).localeCompare(String(b.subjectId));
  });
}

/**
 * รวบรวมข้อมูลผลการเรียนทุกวิชาของนักเรียน 1 คน (แกนหลักที่ใช้ร่วมกันทั้ง 2 จุดที่มีหน้า "ออกรายงาน ปถ.06" ในระบบ)
 * รับ "cls" (แถวห้องเรียนที่ผ่านการตรวจสิทธิ์/เลือกมาแล้ว) เพื่อไม่ต้องเช็คสิทธิ์ซ้ำในนี้ — ผู้เรียก (buildHomeroomStudentReportData
 * สำหรับครูประจำชั้น หรือ buildPt06StudentReportData สำหรับนายทะเบียน) เป็นผู้รับผิดชอบหาแถวห้องเรียนที่ถูกต้องตามขอบเขตสิทธิ์ของตนก่อนเรียกฟังก์ชันนี้
 * คืนค่า { error: "..." } ถ้าไม่พบข้อมูล มิฉะนั้นคืนค่า { academicYear, cls, student, enrollment, subjectRows, gpax }
 */
// พารามิเตอร์ preloaded (ไม่บังคับ) : ใช้เมื่อจะเรียกฟังก์ชันนี้วนซ้ำหลายนักเรียนในห้องเดียวกัน (เช่น ออกรายงานทั้งห้อง)
// เพื่อให้อ่านชีตที่ไม่ได้ขึ้นกับตัวนักเรียนแต่ละคน (AcademicYears/Students/ActivityResults/StudentScores/FinalResults)
// "ครั้งเดียว" นอกลูปแล้วส่งเข้ามา แทนที่จะอ่านทั้งชีตซ้ำทุกคน ทำให้รายงานทั้งห้องช้ามาก — 27 ก.ย. 2569
// รูปแบบ: { academicYears, students, finalResultsByClass, activityResultsByClass, studentScoresByClass }
// ถ้าไม่ส่งมา (เรียกดูรายบุคคลตามปกติ) พฤติกรรมเดิมทุกประการ (อ่านชีตสดทุกครั้ง)
function buildPt06ReportCore(cls, studentId, preloaded) {
  const academicYearId = cls.AcademicYearID;
  // 17 ธ.ค. 2569: ใช้แคช (เดิมอ่านชีต AcademicYears และ Students ทุกคำขอ)
  const academicYearsList = preloaded && preloaded.academicYears ? preloaded.academicYears : getCachedSheetData("AcademicYears", 1800);
  const academicYear = academicYearsList.find((y) => String(y.AcademicYearID) === String(academicYearId));
  const classId = cls.ClassID;

  const enrollment = getCachedSheetData("StudentEnrollments", 1800).find(
    (e) => String(e.ClassID) === String(classId) && String(e.StudentID) === String(studentId)
  );
  if (!enrollment) {
    return { error: "ไม่พบนักเรียนคนนี้ในห้องเรียนนี้" };
  }

  const studentsList = preloaded && preloaded.students ? preloaded.students : getCachedSheetData("Students", 1800);
  const student = studentsList.find((s) => String(s.StudentID) === String(studentId));
  if (!student) {
    return { error: "ไม่พบข้อมูลนักเรียนคนนี้ในระบบ" };
  }

  const subjects = handleGetSubjects().data;
  const assignments = getCachedSheetData("TeachingAssignments", 1800).filter(
    (a) => String(a.ClassID) === String(classId) && String(a.AcademicYearID) === String(academicYearId)
  );
  // กิจกรรมพัฒนาผู้เรียนไม่ผูกกับ TeachingAssignments อีกต่อไป (นายทะเบียนบันทึกผลเองผ่าน ActivityResults แทน — 26 ก.ย. 2569)
  // จึงตัดออกจากรายการที่มาจากการมอบหมายสอน แล้วไปเพิ่มเป็นแถวแยกต่างหากด้านล่างแทน กันข้อมูลมอบหมายเก่าตกค้างซ้ำซ้อนด้วย
  const assignedSubjectIds = Array.from(new Set(assignments.map((a) => String(a.SubjectID)))).filter((subjectId) => {
    const subj = subjects.find((s) => String(s.SubjectID) === subjectId);
    return !subj || subj.SubjectType !== "กิจกรรมพัฒนาผู้เรียน";
  });

  // ชื่อครูผู้สอนของแต่ละวิชา (ในห้อง/ปีการศึกษานี้) — ใช้แสดงใต้ชื่อรายวิชาในตาราง ปถ.06 บนหน้าเว็บ (ไม่ใช้ในไฟล์ PDF) — 26 ก.ย. 2569
  // รองรับกรณีสอนร่วมกันมากกว่า 1 คนต่อวิชา โดยรวมชื่อด้วย ", "
  const usersForTeacherName = getCachedSheetData("Users", 300);

  const finalResults = (
    preloaded && preloaded.finalResultsByClass
      ? preloaded.finalResultsByClass
      : getFinalResultsByClass(classId, academicYearId)
  ).filter((r) => String(r.studentId) === String(studentId));

  // อ่านชีต StudentScores ของนักเรียนคนนี้ "ครั้งเดียว" ไว้ล่วงหน้า แล้วส่งต่อให้ computeSemesterResultForStudent() ใช้ซ้ำในลูปด้านล่าง
  // (แก้ปัญหาเดิมที่อ่านทั้งชีตซ้ำทุกวิชา/ทุกภาคเรียนที่ยังไม่สรุปผล ทำให้ห้องที่มีหลายรายวิชาเปิดดูรายงานช้ามาก — 26 ก.ย. 2569)
  const studentScores = (
    preloaded && preloaded.studentScoresByClass
      ? preloaded.studentScoresByClass.filter((sc) => String(sc.StudentID) === String(studentId))
      : getStudentScoresWhere({ ClassID: classId, StudentID: studentId })
  );

  let subjectRows = assignedSubjectIds
    .map((subjectId) => {
      const subj = subjects.find((s) => String(s.SubjectID) === subjectId);
      if (!subj) return null;

      const isSubmittedSem1 = isSemesterSubmitted(subjectId, academicYearId, classId, 1);
      const isSubmittedSem2 = isSemesterSubmitted(subjectId, academicYearId, classId, 2);
      const finalRow = finalResults.find((r) => String(r.subjectId) === subjectId);

      let semester1Raw70 = null;
      let semester1Exam30 = null;
      let semester1Total100 = null;
      let semester2Raw70 = null;
      let semester2Exam30 = null;
      let semester2Total100 = null;
      let yearScore100 = null;
      let gradePoint = null;

      if (isSubmittedSem1 && isSubmittedSem2 && finalRow) {
        // ส่งครบทั้งปีแล้ว -> ใช้ค่าที่บันทึกไว้เป็นทางการใน FinalResults (ไม่คำนวณซ้ำ)
        semester1Raw70 = finalRow.semester1Raw70;
        semester1Exam30 = finalRow.semester1Exam30;
        semester1Total100 = finalRow.semester1Total100;
        semester2Raw70 = finalRow.semester2Raw70;
        semester2Exam30 = finalRow.semester2Exam30;
        semester2Total100 = finalRow.semester2Total100;
        yearScore100 = finalRow.yearScore100;
        gradePoint = finalRow.gradePoint;
      } else {
        // ยังส่งไม่ครบทั้งปี -> คำนวณเฉพาะภาคเรียนที่ส่งแล้วให้ดูเป็นข้อมูลล่าสุด (ไม่ใช่ผลอย่างเป็นทางการ)
        if (isSubmittedSem1) {
          const sem1 = computeSemesterResultForStudent(subjectId, academicYearId, classId, 1, studentId, studentScores);
          if (sem1) {
            semester1Raw70 = sem1.raw70;
            semester1Exam30 = sem1.exam30;
            semester1Total100 = sem1.total100;
          }
        }
        if (isSubmittedSem2) {
          const sem2 = computeSemesterResultForStudent(subjectId, academicYearId, classId, 2, studentId, studentScores);
          if (sem2) {
            semester2Raw70 = sem2.raw70;
            semester2Exam30 = sem2.exam30;
            semester2Total100 = sem2.total100;
          }
        }
      }

      const teacherNamesForSubject = Array.from(
        new Set(
          assignments
            .filter((a) => String(a.SubjectID) === subjectId)
            .map((a) => String(a.TeacherUserID))
        )
      )
        .map((uid) => {
          const u = usersForTeacherName.find((usr) => String(usr.UserID) === uid);
          return u ? u.FullName : "";
        })
        .filter(Boolean);

      return {
        subjectId: subjectId,
        subjectName: subj.SubjectName,
        subjectType: subj.SubjectType || "",
        subjectGroup: subj.SubjectGroup || "",
        teacherName: teacherNamesForSubject.join(", "),
        credit: Number(subj.Credit) || 0,
        hours: Number(subj.Hours) || 0,
        evaluationType: subj.EvaluationType,
        semester1Raw70: semester1Raw70,
        semester1Exam30: semester1Exam30,
        semester1Total100: semester1Total100,
        semester2Raw70: semester2Raw70,
        semester2Exam30: semester2Exam30,
        semester2Total100: semester2Total100,
        yearScore100: yearScore100,
        gradePoint: gradePoint,
        isSubmittedSem1: isSubmittedSem1,
        isSubmittedSem2: isSubmittedSem2,
      };
    })
    .filter(Boolean);

  // กิจกรรมพัฒนาผู้เรียนของระดับชั้นนี้ (ตามข้อ 4 ที่ตกลงกับผู้ใช้: ไม่มีครูประจำวิชา นายทะเบียนบันทึกผลเองผ่านหน้า
  // "บันทึกผลกิจกรรมพัฒนาผู้เรียน" แยกต่างหาก) — แสดงทุกกิจกรรมของระดับชั้นเสมอไม่ว่าจะบันทึกผลแล้วหรือยัง
  // ประเมินรายปี ไม่มีคะแนน/ภาคเรียน จึงโชว์ช่องคะแนนทั้งหมดเป็น "-" (semester1/2/yearScore = null, gradePoint = null)
  // และไม่นำผล ผ/มผ ไปคิด GPAX (กรองออกด้วย evaluationType อยู่แล้วด้านล่าง) — 26 ก.ย. 2569
  const activityResultsForStudent = (
    preloaded && preloaded.activityResultsByClass
      ? preloaded.activityResultsByClass.filter((r) => String(r.StudentID) === String(studentId))
      : getSheetData("ActivityResults").filter(
          (r) => String(r.ClassID) === String(classId) && String(r.StudentID) === String(studentId)
        )
  );
  const activityRows = subjects
    .filter((s) => s.SubjectType === "กิจกรรมพัฒนาผู้เรียน" && String(s.GradeLevel) === String(cls.GradeLevel))
    .map((subj) => {
      const found = activityResultsForStudent.find((r) => String(r.SubjectID) === String(subj.SubjectID));
      return {
        subjectId: subj.SubjectID,
        subjectName: subj.SubjectName,
        subjectType: subj.SubjectType || "",
        subjectGroup: subj.SubjectGroup || "",
        teacherName: "",
        credit: Number(subj.Credit) || 0,
        hours: Number(subj.Hours) || 0,
        evaluationType: subj.EvaluationType,
        semester1Raw70: null,
        semester1Exam30: null,
        semester1Total100: null,
        semester2Raw70: null,
        semester2Exam30: null,
        semester2Total100: null,
        yearScore100: null,
        gradePoint: null,
        activityResult: found ? found.Result : null,
        isSubmittedSem1: false,
        isSubmittedSem2: false,
      };
    });

  subjectRows = subjectRows.concat(activityRows);
  subjectRows = sortSubjectsForPt06Report(subjectRows);

  // GPAX รวม: เฉลี่ยเฉพาะรายวิชาที่ประเมินแบบระดับคะแนน (0-4) และมีผลการเรียนครบทั้งปีแล้วเท่านั้น
  const gradedCompleted = subjectRows.filter(
    (r) => r.evaluationType !== "ผ่าน-ไม่ผ่าน (ผ/มผ)" && r.gradePoint !== null
  );
  // ถ่วงน้ำหนักด้วยหน่วยกิต (18 ธ.ค. 2569)
  const gpax = computeWeightedGpa(gradedCompleted.map((r) => ({ gradePoint: r.gradePoint, credit: r.credit })));

  return {
    academicYear: academicYear,
    cls: cls,
    student: student,
    enrollment: enrollment,
    subjectRows: subjectRows,
    gpax: gpax,
    percent: buildPt06PrintRows(subjectRows).percent, // คิดเป็นร้อยละ (ภาค 1/ภาค 2/ปลายปี) — 18 ธ.ค. 2569
  };
}

/**
 * รวบรวมข้อมูลผลการเรียนทุกวิชาของนักเรียน 1 คน — สำหรับหน้า "ออกรายงาน ปถ.06" ฝั่งครูประจำชั้น
 * ขอบเขตสิทธิ์: ต้องเป็นครูประจำชั้นของ classId นั้นจริง (ในปีการศึกษาปัจจุบันของระบบ) และ studentId ต้องลงทะเบียนอยู่ในห้องนั้นจริง
 * คืนค่า { error: "..." } ถ้าไม่มีสิทธิ์/ไม่พบข้อมูล มิฉะนั้นคืนค่า { academicYear, cls, student, enrollment, subjectRows, gpax }
 */
function buildHomeroomStudentReportData(userId, classId, studentId, preloaded) {
  // 17 ธ.ค. 2569: ใช้แคช (เดิมอ่านชีตทุกคำขอ) — .slice() เพราะด้านล่าง sort แบบแก้ array เดิม
  const academicYears = preloaded && preloaded.academicYears ? preloaded.academicYears : getCachedSheetData("AcademicYears", 1800).slice();
  if (!preloaded || !preloaded.academicYears) {
    academicYears.sort((a, b) => String(b.Year).localeCompare(String(a.Year)));
  }
  const currentYear = academicYears.find(
    (y) => y.IsCurrent === true || String(y.IsCurrent).toUpperCase() === "TRUE"
  ) || academicYears[0];
  const currentYearId = currentYear ? currentYear.AcademicYearID : null;

  const classes = getCachedSheetData("Classes", 1800);
  const cls = classes.find(
    (c) =>
      String(c.ClassID) === String(classId) &&
      String(c.AcademicYearID) === String(currentYearId) &&
      (String(c.HomeroomTeacherUserID) === String(userId) || String(c.HomeroomTeacherUserID2) === String(userId))
  );
  if (!cls) {
    return { error: "คุณไม่มีสิทธิ์เข้าถึงข้อมูลห้องเรียนนี้" };
  }

  return buildPt06ReportCore(cls, studentId, preloaded);
}

/**
 * รวบรวมข้อมูลผลการเรียนทุกวิชาของนักเรียน 1 คน — สำหรับหน้า "ออกรายงาน ปถ.06" ฝั่งนายทะเบียน/ผู้ช่วยนายทะเบียน
 * ขอบเขตสิทธิ์: เข้าถึงได้ทุกห้อง/ทุกคนในโรงเรียน (ไม่จำกัดว่าต้องเป็นครูประจำชั้นของห้องนั้น)
 * ปีการศึกษาที่ใช้คำนวณ = ปีการศึกษาของ "ห้องเรียน (classId)" นั้นเอง (ไม่ใช่ปีปัจจุบันของระบบ) เพื่อให้ออกรายงานของห้องเรียนปีการศึกษาก่อนๆ ได้ถูกต้องด้วย
 * คืนค่า { error: "..." } ถ้าไม่พบข้อมูล มิฉะนั้นคืนค่า { academicYear, cls, student, enrollment, subjectRows, gpax }
 */
function buildPt06StudentReportData(classId, studentId, preloaded) {
  const cls = getCachedSheetData("Classes", 1800).find((c) => String(c.ClassID) === String(classId));
  if (!cls) {
    return { error: "ไม่พบห้องเรียนนี้ในระบบ" };
  }
  return buildPt06ReportCore(cls, studentId, preloaded);
}

/**
 * หน้า "ออกรายงาน ปถ.06" (รายงานผลการเรียนทุกวิชาของนักเรียนรายบุคคล) สำหรับครูประจำชั้น
 * แสดงผลการเรียนทุกวิชาที่ห้องเรียนถูกมอบหมายให้เรียนในปีการศึกษาปัจจุบัน ของนักเรียน 1 คนที่เลือก
 * (เนื้อหาข้อมูลคำนวณที่ buildHomeroomStudentReportData() แล้ว เพื่อใช้ร่วมกับการออกรายงาน PDF)
 */
function handleGetHomeroomStudentReportData(body) {
  const userId = body.userId;
  const classId = body.classId;
  const studentId = body.studentId;

  if (!classId || !studentId) {
    return { status: "error", message: "กรุณาเลือกห้องเรียนและนักเรียน" };
  }

  const perfTb = Date.now();
  const result = buildHomeroomStudentReportData(userId, classId, studentId);
  perfMark("pt06.build(total)", perfTb);
  if (result.error) {
    return { status: "error", message: result.error };
  }

  return {
    status: "success",
    data: {
      academicYearLabel: result.academicYear ? result.academicYear.Year : "",
      classLabel: result.cls.GradeLevel + "/" + result.cls.RoomNumber,
      student: {
        studentId: result.student.StudentID,
        studentNumber: result.enrollment.StudentNumber,
        fullName: (result.student.PrefixName || "") + (result.student.FirstName || "") + " " + (result.student.LastName || ""),
      },
      subjects: result.subjectRows,
      gpax: result.gpax,
      percent: result.percent,
    },
  };
}

/**
 * หน้า "ออกรายงาน ปถ.06" (รายงานผลการเรียนทุกวิชาของนักเรียนรายบุคคล) ในระบบนายทะเบียน/ผู้ช่วยนายทะเบียน
 * แสดงผลการเรียนทุกวิชาที่ห้องเรียนนั้นถูกมอบหมายให้เรียนในปีการศึกษาของห้องนั้น ของนักเรียน 1 คนที่เลือก (เลือกได้ทุกห้อง/ทุกคนในโรงเรียน)
 * (เนื้อหาข้อมูลคำนวณที่ buildPt06StudentReportData() แล้ว เพื่อใช้ร่วมกับการออกรายงาน PDF)
 */
function handleGetPt06StudentReportData(body) {
  const classId = body.classId;
  const studentId = body.studentId;

  if (!classId || !studentId) {
    return { status: "error", message: "กรุณาเลือกห้องเรียนและนักเรียน" };
  }

  const result = buildPt06StudentReportData(classId, studentId);
  if (result.error) {
    return { status: "error", message: result.error };
  }

  return {
    status: "success",
    data: {
      academicYearLabel: result.academicYear ? result.academicYear.Year : "",
      classLabel: result.cls.GradeLevel + "/" + result.cls.RoomNumber,
      student: {
        studentId: result.student.StudentID,
        studentNumber: result.enrollment.StudentNumber,
        fullName: (result.student.PrefixName || "") + (result.student.FirstName || "") + " " + (result.student.LastName || ""),
      },
      subjects: result.subjectRows,
      gpax: result.gpax,
      percent: result.percent,
    },
  };
}

/**
 * เตรียมข้อมูลแถวสำหรับพิมพ์ลงเทมเพลต ปถ.06 (เวอร์ชัน 2 — ตารางแยกคอลัมน์ภาคเรียนที่ 1/ภาคเรียนที่ 2/สรุปผลปลายปีในตารางเดียวกัน)
 * ไม่มีแนวคิด "รอบการออกรายงาน" แยกอีกต่อไป (ตัด reportScope ออก) เพราะเทมเพลตนี้ออกแบบให้แสดง "สถานะจริง ณ ตอนออกรายงาน" เสมอ:
 * - ยังไม่ส่งภาคเรียนที่ 1 -> คอลัมน์ภาคเรียนที่ 1 เป็น "-"
 * - ส่งภาคเรียนที่ 1 แล้วแต่ภาคเรียนที่ 2 ยังไม่ส่ง -> คอลัมน์ภาคเรียนที่ 1 มีค่า, ภาคเรียนที่ 2/สรุปปลายปี เป็น "-"
 * - ส่งครบทั้ง 2 ภาคเรียน -> แสดงครบทุกคอลัมน์ รวมถึงคอลัมน์ "สรุปผลปลายปี" (เฉลี่ยภาค 1+2 เหมือนแผงสถิติของรายงาน ปถ.05)
 * จึงไม่ต้องปฏิเสธการออกรายงานอีกต่อไปไม่ว่าจะกรอกคะแนนไปถึงไหน
 * คืนค่า { rows, gpa, basicCreditTotal/Earned, extraCreditTotal/Earned }
 *
 * อัปเดต (26 ก.ย. 2569): คอลัมน์ "ระดับผลการเรียน" ของกิจกรรมพัฒนาผู้เรียน เปลี่ยนมาใช้ผล ผ/มผ จริงที่นายทะเบียนบันทึกไว้
 * ผ่านหน้า "บันทึกผลกิจกรรมพัฒนาผู้เรียน" (เก็บใน ActivityResults) แทน workaround เดิมที่แปลงจาก gradePoint > 0
 */
// ===== เกรดเฉลี่ยถ่วงน้ำหนักด้วยหน่วยกิต (18 ธ.ค. 2569 — ผู้ใช้ยืนยัน: GPA ต้องคิดโดยถ่วงน้ำหนัก) =====
// GPA = Σ(ระดับผลการเรียน × หน่วยกิต) ÷ Σหน่วยกิต ปัดทศนิยม 2 ตำแหน่งตามปกติ
// items: [{ gradePoint, credit }] — ข้ามรายการที่ไม่มีเกรด หรือหน่วยกิตไม่มากกว่า 0
function computeWeightedGpa(items) {
  let sumWeighted = 0;
  let sumCredit = 0;
  (items || []).forEach((it) => {
    if (it.gradePoint === null || it.gradePoint === undefined || it.gradePoint === "") return;
    const gp = Number(it.gradePoint);
    const cr = Number(it.credit);
    if (isNaN(gp) || !(cr > 0)) return;
    sumWeighted += gp * cr;
    sumCredit += cr;
  });
  return sumCredit > 0 ? Math.round((sumWeighted / sumCredit) * 100) / 100 : null;
}

// GPAX เฉลี่ยของกลุ่ม (ห้อง/ระดับชั้น/โรงเรียน) = เฉลี่ย GPA (ถ่วงแล้ว) ของนักเรียนแต่ละคน — นักเรียนทุกคนน้ำหนักเท่ากัน
// results: ผลการเรียน [{ studentId, subjectId, gradePoint }] (กรองเฉพาะวิชาที่ประเมินแบบระดับคะแนนมาแล้ว), creditById: { SubjectID: หน่วยกิต }
function computeAverageStudentGpa(results, creditById) {
  const byStudent = {};
  (results || []).forEach((r) => {
    const k = String(r.studentId);
    (byStudent[k] = byStudent[k] || []).push({ gradePoint: r.gradePoint, credit: creditById[String(r.subjectId)] });
  });
  const gpas = Object.keys(byStudent)
    .map((k) => computeWeightedGpa(byStudent[k]))
    .filter((g) => g !== null);
  return gpas.length > 0 ? Math.round((gpas.reduce((a, b) => a + b, 0) / gpas.length) * 100) / 100 : null;
}

function buildPt06PrintRows(subjectRows) {
  const rows = subjectRows.map((s) => {
    const isActivity = s.evaluationType === "ผ่าน-ไม่ผ่าน (ผ/มผ)";
    const bothSubmitted = s.isSubmittedSem1 && s.isSubmittedSem2;

    // สรุปผลปลายปี: เฉลี่ยระหว่างภาค (เต็ม 70) และปลายภาค (เต็ม 30) ของภาคเรียนที่ 1+2 ตามสูตรเดียวกับแผงสถิติของรายงาน ปถ.05
    let yearRaw70 = null;
    let yearExam30 = null;
    let yearTotal100 = null;
    let gradePoint = null;

    if (bothSubmitted && s.semester1Raw70 !== null && s.semester2Raw70 !== null) {
      // คิดจากคะแนนภาคเรียนด้วยกฎปัดเดียวกับตอนส่งผลการเรียนเสมอ (แถว FinalResults เก่าที่เก็บค่าไม่ปัดจึงไม่ทำให้ตัวเลข/เกรดเพี้ยน)
      const yearScores = computeYearScores(s.semester1Raw70, s.semester1Exam30, s.semester2Raw70, s.semester2Exam30);
      yearRaw70 = yearScores.raw70;
      yearExam30 = yearScores.exam30;
      yearTotal100 = yearScores.total100;
      gradePoint = scoreToGradePoint(yearTotal100);
    }

    return {
      subject: s,
      isActivity: isActivity,
      activityResult: s.activityResult || null,
      sem1Raw70: s.isSubmittedSem1 ? s.semester1Raw70 : null,
      sem1Exam30: s.isSubmittedSem1 ? s.semester1Exam30 : null,
      sem1Total100: s.isSubmittedSem1 ? s.semester1Total100 : null,
      sem2Raw70: s.isSubmittedSem2 ? s.semester2Raw70 : null,
      sem2Exam30: s.isSubmittedSem2 ? s.semester2Exam30 : null,
      sem2Total100: s.isSubmittedSem2 ? s.semester2Total100 : null,
      yearRaw70: yearRaw70,
      yearExam30: yearExam30,
      yearTotal100: yearTotal100,
      gradePoint: gradePoint,
    };
  });

  // หน่วยกิต: "ที่เรียน" = นับทุกวิชาพื้นฐาน/เพิ่มเติมที่มอบหมาย (กิจกรรมพัฒนาผู้เรียนไม่มีหน่วยกิต)
  // "ที่ได้" = นับเฉพาะวิชาที่สรุปผลปลายปีแล้วและ gradePoint > 0 (สอบผ่านจริง ไม่นับกรณีเกรด 0 หรือยังไม่สรุปผล)
  const basicRows = rows.filter((r) => r.subject.subjectType === "พื้นฐาน");
  const extraRows = rows.filter((r) => r.subject.subjectType === "เพิ่มเติม");
  const sumCredit = (arr) => arr.reduce((sum, r) => sum + (Number(r.subject.credit) || 0), 0);
  const sumEarnedCredit = (arr) =>
    arr.reduce((sum, r) => sum + (r.gradePoint > 0 ? Number(r.subject.credit) || 0 : 0), 0);

  // GPA: เฉพาะวิชาที่ประเมินแบบระดับคะแนน (ไม่รวมกิจกรรมพัฒนาผู้เรียน) และสรุปผลปลายปีแล้ว — ถ่วงน้ำหนักด้วยหน่วยกิต (18 ธ.ค. 2569)
  const gradedRows = rows.filter((r) => !r.isActivity && r.gradePoint !== null && r.gradePoint !== undefined);
  const gpa = computeWeightedGpa(gradedRows.map((r) => ({ gradePoint: r.gradePoint, credit: r.subject.credit })));

  // "คิดเป็นร้อยละ" (18 ธ.ค. 2569 ฝ่ายวัดผลสรุป: ไม่ถ่วงน้ำหนัก): Σคะแนนรวม 100 ÷ จำนวนวิชา ของวิชาที่ประเมินแบบระดับคะแนน (ไม่รวมกิจกรรม)
  // แสดงเฉพาะเมื่อทุกวิชามีคะแนนรวมของภาคเรียน/ปลายปีนั้นครบ ไม่ครบ = null ("-") — ต่างจาก GPA ที่ถ่วงหน่วยกิต
  const scoredRows = rows.filter((r) => !r.isActivity);
  const percentOf = (key) => {
    if (scoredRows.length === 0) return null;
    if (scoredRows.some((r) => r[key] === null || r[key] === undefined || r[key] === "")) return null;
    const sum = scoredRows.reduce((acc, r) => acc + Number(r[key]), 0);
    return Math.round((sum / scoredRows.length) * 100) / 100;
  };
  const percent = { sem1: percentOf("sem1Total100"), sem2: percentOf("sem2Total100"), year: percentOf("yearTotal100") };

  return {
    rows: rows,
    gpa: gpa,
    percent: percent,
    basicCreditTotal: sumCredit(basicRows),
    basicCreditEarned: sumEarnedCredit(basicRows),
    extraCreditTotal: sumCredit(extraRows),
    extraCreditEarned: sumEarnedCredit(extraRows),
  };
}

/**
 * คืนค่า Folder ID สำหรับเก็บ PDF รายงาน ปถ.06 — แยกจากโฟลเดอร์รายงาน ปถ.05 ตามที่ผู้ใช้ต้องการ
 * สร้างโฟลเดอร์ใหม่อัตโนมัติในการใช้งานครั้งแรก แล้วจดจำ ID ไว้ใน Script Properties เพื่อใช้ซ้ำในครั้งถัดไป
 * (ไม่ต้องให้ผู้ดูแลระบบสร้าง/หา Folder ID เอง)
 */
function getPt06ReportsFolderId() {
  const props = PropertiesService.getScriptProperties();
  const saved = props.getProperty("PT06_REPORTS_FOLDER_ID");
  if (saved) {
    try {
      DriveApp.getFolderById(saved);
      return saved;
    } catch (err) {
      // โฟลเดอร์เดิมถูกลบไปแล้ว สร้างใหม่แทนด้านล่าง
    }
  }

  const folder = DriveApp.createFolder("W-Score รายงาน ปถ.06");
  props.setProperty("PT06_REPORTS_FOLDER_ID", folder.getId());
  return folder.getId();
}

/**
 * ประมาณขนาดฟอนต์ที่เล็กที่สุดเท่าที่จำเป็น เพื่อให้ข้อความยาวๆ พอดีกับความกว้างคอลัมน์จริง (พิกเซล) แบบเดียวกับ "Shrink to fit"
 * Google Sheets ยังไม่มีฟีเจอร์นี้ให้ใช้ตรงๆ ผ่าน Apps Script จึงประมาณเองจากความยาวตัวอักษรเทียบความกว้างคอลัมน์
 * baseFontSize = ขนาดฟอนต์เดิมของเทมเพลต (เพดานสูงสุด ไม่มีการขยายให้ใหญ่กว่านี้) ลดทีละ 0.5pt จนพอดีหรือถึงขั้นต่ำ 6pt
 */
function fitFontSizeToColumnWidth(text, columnWidthPx, baseFontSize) {
  const minFontSize = 6;
  const avgCharWidthPerPt = 0.62; // ประมาณความกว้างเฉลี่ยของตัวอักษร (พิกเซล) ต่อฟอนต์ 1pt สำหรับฟอนต์ไทยความกว้างปานกลาง
  const paddingPx = 6; // เผื่อ padding ซ้าย-ขวาของเซลล์
  // สระบน/ล่างและวรรณยุกต์ภาษาไทย (เช่น ั ิ ี ึ ื ุ ู ่ ้ ๊ ๋ ็ ์) ซ้อนอยู่บน/ล่างตัวอักษรหลัก ไม่ได้เพิ่มความกว้างแนวนอนจริง
  // ถ้านับรวมเป็นความยาวปกติจะประเมินความกว้างข้อความเกินจริงมาก (ข้อความไทยมีเครื่องหมายพวกนี้แทบทุกคำ) ทำให้ย่อฟอนต์เล็กเกินความจำเป็น
  // จึงตัดออกก่อนนับความยาวเพื่อประเมินความกว้างที่ใกล้เคียงความจริงมากขึ้น — 26 ก.ย. 2569
  const THAI_COMBINING_MARKS = /[ัิ-ฺ็-๎]/g;

  const text2 = String(text || "").replace(THAI_COMBINING_MARKS, "");
  if (text2.length === 0) return baseFontSize;

  const availableWidth = Math.max(columnWidthPx - paddingPx, 10);
  let fontSize = baseFontSize;
  while (fontSize > minFontSize && text2.length * fontSize * avgCharWidthPerPt > availableWidth) {
    fontSize -= 0.25;
  }
  return fontSize;
}

/**
 * กรอกข้อมูลนักเรียน 1 คนลงชีตเทมเพลต ปถ.06 ที่คัดลอกมาแล้ว (sheet = สำเนาของชีต "ปพ.6")
 * เทมเพลตเวอร์ชันนี้ (26 ก.ย. 2569, id เทมเพลต 1Txwjtf81EzQVlt5Wx5DWU7e4A4mGBGsx8G6o-K1AxsM) มีตารางคอลัมน์ A-P:
 * แถว 3 (merge A3:P3) = ชั้น/ปีการศึกษา, แถว 4 (merge A4:P4) = ชื่อ/เลขประจำตัว/ห้อง/เลขที่ (เซลล์ยึด = A ไม่ใช่ C)
 * A ลำดับ, B รหัสวิชา, C รายวิชา(merge C:D), E ประเภท, F เวลา,
 * G-I ภาคเรียนที่ 1 (ระหว่างภาค/ปลายภาค/รวม), J-L ภาคเรียนที่ 2 (ระหว่างภาค/ปลายภาค/รวม),
 * M-P สรุปผลปลายปี (ระหว่างภาค/ปลายภาค/รวม/ระดับผลการเรียน)
 * ตารางเริ่มแถว 8 เผื่อไว้ 22 แถว (8-29) — แทรกแถวเพิ่มอัตโนมัติถ้ารายวิชาเกิน แล้วเลื่อนส่วนสรุปผลลงตามจำนวนแถวที่แทรก
 * printed = ผลลัพธ์จาก buildPt06PrintRows()
 */
// metrics (ไม่บังคับ) = { subjectColWidthPx, baseSubjectFontSize } อ่านจากชีตเทมเพลตครั้งเดียวแล้วส่งเข้ามา (ชีตที่คัดลอกมามีค่าเท่ากันหมด)
// ใช้ตอนออกรายงานทั้งห้อง เพื่อไม่ต้องเรียก API อ่านค่าเดิมซ้ำทุกคน — 28 ต.ค. 2569
function fillPt06Sheet(sheet, student, enrollment, cls, academicYear, printed, metrics) {
  const TEMPLATE_FIRST_DATA_ROW = 8;
  const TEMPLATE_LAST_DATA_ROW = 29; // เผื่อไว้ 22 แถว (8-29) ในเทมเพลตต้นฉบับ
  const TEMPLATE_PROVISIONED_ROWS = TEMPLATE_LAST_DATA_ROW - TEMPLATE_FIRST_DATA_ROW + 1;

  // +1 = แถว "คิดเป็นร้อยละ" ต่อท้ายรายวิชาสุดท้าย (18 ธ.ค. 2569) — วิชาเต็ม 22 แถวพอดี จะแทรกเพิ่ม 1 แถว
  const neededRows = printed.rows.length + 1;
  let rowOffset = 0;
  if (neededRows > TEMPLATE_PROVISIONED_ROWS) {
    rowOffset = neededRows - TEMPLATE_PROVISIONED_ROWS;
    sheet.insertRowsAfter(TEMPLATE_LAST_DATA_ROW, rowOffset);
  }

  const gradeLevelNumber = String(cls.GradeLevel).replace(/[^0-9]/g, "") || cls.GradeLevel;
  const gradeLevelLabel =
    String(cls.GradeLevel).indexOf("อนุบาล") === 0
      ? "ชั้นอนุบาลปีที่ " + gradeLevelNumber
      : "ชั้นประถมศึกษาปีที่ " + gradeLevelNumber;

  // ----- ส่วนหัว (A2 = ชื่อโรงเรียน เป็นข้อความคงที่ในเทมเพลตอยู่แล้ว ไม่ต้องเขียนทับ) -----
  // แก้ไข 26 ก.ย. 2569: ตรวจสอบไฟล์เทมเพลตจริงที่ผู้ใช้แนบมาใหม่ พบว่าเซลล์ยึด (anchor) ของแถวที่ 3/4 คือ A3/A4
  // (merge เต็มแถว A3:P3 และ A4:P4) ไม่ใช่ C3/C4 ตามที่เข้าใจไว้เดิม จึงทำให้ข้อมูลจริงเขียนลงเซลล์ที่ถูกซ่อนใต้ merge
  // และค่าตัวอย่างเดิมที่ค้างอยู่ใน A3/A4 (เซลล์ยึดจริง) ถูกแสดงผลแทนเสมอไม่ว่าจะเขียนอะไรลง C3/C4 ก็ตาม
  sheet.getRange("A3").setValue(gradeLevelLabel + "  ปีการศึกษา " + academicYear.Year);
  sheet
    .getRange("A4")
    .setValue(
      "ชื่อ   " +
        (student.PrefixName || "") + (student.FirstName || "") + " " + (student.LastName || "") +
        "     เลขประจำตัว   " + student.StudentID +
        "     ห้อง   " + cls.RoomNumber +
        "     เลขที่   " + enrollment.StudentNumber
    );

  // ----- ตารางรายวิชา (เริ่มแถว 8, คอลัมน์ A-P รวม 16 คอลัมน์) -----
  const fmt = (v) => (v === null || v === undefined ? "-" : Number(Number(v).toFixed(2)));
  const dataRows = printed.rows.map((r, i) => {
    const s = r.subject;
    const isActivity = r.isActivity;
    const finalGradeCell = isActivity
      ? r.activityResult || "-"
      : r.gradePoint === null || r.gradePoint === undefined
      ? "-"
      : r.gradePoint;
    // ประเภทกิจกรรมพัฒนาผู้เรียน แสดงย่อเป็น "กิจกรรม" ในตาราง (ข้อความเต็มยาวเกินคอลัมน์) — 26 ก.ย. 2569
    const typeCell = isActivity ? "กิจกรรม" : s.subjectType;
    // เวลา (ชั่วโมง) คำนวณตามปกติจากหน่วยกิตเหมือนรายวิชาทั่วไป ไม่เว้นว่างสำหรับกิจกรรมอีกต่อไป — 26 ก.ย. 2569
    const hoursCell = s.hours;

    return [
      i + 1,
      isActivity ? "" : s.subjectId,
      s.subjectName,
      "",
      typeCell,
      hoursCell,
      fmt(r.sem1Raw70),
      fmt(r.sem1Exam30),
      fmt(r.sem1Total100),
      fmt(r.sem2Raw70),
      fmt(r.sem2Exam30),
      fmt(r.sem2Total100),
      fmt(r.yearRaw70),
      fmt(r.yearExam30),
      fmt(r.yearTotal100),
      finalGradeCell,
    ];
  });
  sheet.getRange(TEMPLATE_FIRST_DATA_ROW, 1, dataRows.length, 16).setValues(dataRows);

  // ----- "คิดเป็นร้อยละ" แถวถัดจากรายวิชาสุดท้าย (ใช้ตารางเดิมของเทมเพลต ไม่แก้ฟอร์ม) — 18 ธ.ค. 2569 -----
  // ป้ายในช่องรายวิชา (C) ชิดขวา ค่าอยู่ใต้คอลัมน์คะแนนรวม (100): I = ภาค 1, L = ภาค 2, O = ปลายปี — ตัวปกติ ขีดเส้นใต้ (ผู้ใช้เลือก 19 ธ.ค. 2569)
  const pct = printed.percent || {};
  const pctCell = (v) => (v === null || v === undefined ? "-" : v);
  const pctRow = TEMPLATE_FIRST_DATA_ROW + dataRows.length;
  sheet.getRange(pctRow, 3).setValue("คิดเป็นร้อยละ").setHorizontalAlignment("right").setFontLine("underline");
  sheet
    .getRange(pctRow, 9, 1, 7)
    .setNumberFormat("0.00")
    .setFontLine("underline")
    .setValues([[pctCell(pct.sem1), "", "", pctCell(pct.sem2), "", "", pctCell(pct.year)]]);

  // ปรับย่อขนาดฟอนต์อัตโนมัติเฉพาะคอลัมน์ "รายวิชา" (C:D) ถ้าข้อความยาวเกินความกว้างคอลัมน์จริง
  // (Apps Script ยังไม่มีฟีเจอร์ "Shrink to fit" ให้ใช้ตรงๆ จึงประมาณขนาดฟอนต์จากความยาวตัวอักษรเทียบความกว้างคอลัมน์เอง
  // อ้างอิงขนาดฟอนต์เดิมของเทมเพลตเป็นเพดานสูงสุด ไม่ขยายให้ใหญ่กว่าที่เทมเพลตตั้งไว้)
  // คอลัมน์ "ประเภท" ไม่ต้องย่อ (ข้อความสั้นพอดีคอลัมน์อยู่แล้วเสมอ ตามที่ผู้ใช้ต้องการ) — 26 ก.ย. 2569
  const subjectColWidthPx = metrics ? metrics.subjectColWidthPx : sheet.getColumnWidth(3) + sheet.getColumnWidth(4); // C:D merge = คอลัมน์ "รายวิชา"
  const baseSubjectFontSize = metrics ? metrics.baseSubjectFontSize : sheet.getRange(TEMPLATE_FIRST_DATA_ROW, 3).getFontSize() || 10;

  // รวมแถวที่ติดกันและต้องใช้ขนาดฟอนต์เท่ากันเป็นก้อนเดียว แล้วตั้งทีเดียวต่อก้อน (เดิมเรียก API ทีละแถว ทำให้ช้ามาก) — 28 ต.ค. 2569
  const fontSizes = dataRows.map((rowValues) => fitFontSizeToColumnWidth(rowValues[2], subjectColWidthPx, baseSubjectFontSize));
  let groupStart = 0;
  for (let i = 1; i <= fontSizes.length; i++) {
    if (i === fontSizes.length || fontSizes[i] !== fontSizes[groupStart]) {
      sheet.getRange(TEMPLATE_FIRST_DATA_ROW + groupStart, 3, i - groupStart, 1).setFontSize(fontSizes[groupStart]);
      groupStart = i;
    }
  }

  // ----- สรุปผลการประเมิน (เลื่อนลงตาม rowOffset ถ้ามีการแทรกแถวด้านบน) -----
  // แถว 33-35 คอลัมน์ E:F เขียนรวมทีเดียว (หน่วยกิตพื้นฐาน / เพิ่มเติม / รวม) ส่วน E36 (GPA) เขียนแยกเพราะ F36 ต้องไม่ถูกเขียนทับ
  sheet.getRange(33 + rowOffset, 5, 3, 2).setValues([
    [printed.basicCreditTotal, printed.basicCreditEarned],
    [printed.extraCreditTotal, printed.extraCreditEarned],
    [printed.basicCreditTotal + printed.extraCreditTotal, printed.basicCreditEarned + printed.extraCreditEarned],
  ]);
  sheet.getRange(36 + rowOffset, 5).setValue(printed.gpa !== null ? printed.gpa : "-");

  // E37 (คุณลักษณะอันพึงประสงค์) / E38 (อ่านคิดวิเคราะห์เขียน) / E39 (กิจกรรมพัฒนาผู้เรียนภาพรวม) จากชีต YearEvaluations ของปีเดียวกับรายงาน (25 ธ.ค. 2569)
  // ยังไม่มีผล = ไม่เขียนทับค่าในเทมเพลต
  const yeval = pt06YearEvaluation_(academicYear.AcademicYearID, student.StudentID);
  if (yeval.characteristics) sheet.getRange(37 + rowOffset, 5).setValue(yeval.characteristics);
  if (yeval.readThink) sheet.getRange(38 + rowOffset, 5).setValue(yeval.readThink);
  if (yeval.activity) sheet.getRange(39 + rowOffset, 5).setValue(yeval.activity);
}

// ผลคุณลักษณะฯ/อ่านคิดเขียน/กิจกรรมสำหรับ ปถ.06 — อ่านชีตครั้งเดียวต่อการรัน (ออกทั้งห้องไม่อ่านซ้ำต่อคน)
// อ่านไม่ได้ (เช่น ยังไม่สร้างชีต) = เว้นว่าง ไม่ให้การออกรายงานล้ม
let PT06_YEVAL_MAP = null;
function pt06YearEvaluation_(academicYearId, studentId) {
  if (!PT06_YEVAL_MAP) {
    PT06_YEVAL_MAP = {};
    try {
      const words = { "3": "ดีเยี่ยม", "2": "ดี", "1": "ผ่าน", "0": "ไม่ผ่าน" };
      getSheetData(YEVAL_SHEET).forEach((r) => {
        PT06_YEVAL_MAP[r.AcademicYearID + "|" + r.StudentID] = {
          characteristics: words[String(r.Characteristics)] || "",
          readThink: words[String(r.ReadThinkWrite)] || "",
          activity: YEVAL_ACTIVITY_VALUES.indexOf(String(r.Activity)) !== -1 ? String(r.Activity) : "",
        };
      });
    } catch (err) {
      Logger.log("ปถ.06: อ่านผลประเมินรายปีไม่ได้ " + err);
    }
  }
  return PT06_YEVAL_MAP[academicYearId + "|" + studentId] || {};
}

/**
 * ออกรายงาน ปถ.06 รายบุคคล (PDF) สำหรับนักเรียน 1 คน ในห้องที่ตนเองเป็นครูประจำชั้น
 * แสดงสถานะจริง ณ ตอนออกรายงาน (ภาคเรียนที่ 1/2/สรุปปลายปี คอลัมน์ไหนยังไม่ส่งผลจะเป็น "-" อัตโนมัติ ไม่ต้องเลือกรอบการออกรายงาน)
 * ไม่มีโหมดพรีวิวอีกต่อไป (ตัดออกตามที่ผู้ใช้ต้องการ)
 */
function handleGenerateHomeroomStudentReport(body) {
  const userId = body.userId;
  const classId = body.classId;
  const studentId = body.studentId;

  if (!classId || !studentId) {
    return { status: "error", message: "กรุณาเลือกห้องเรียนและนักเรียน" };
  }

  if (!PT06_TEMPLATE_FILE_ID || PT06_TEMPLATE_FILE_ID.indexOf("ใส่_") === 0) {
    return { status: "error", message: "ระบบยังไม่ได้ตั้งค่าไฟล์เทมเพลต ปถ.06 กรุณาติดต่อผู้ดูแลระบบ" };
  }

  const built = buildHomeroomStudentReportData(userId, classId, studentId);
  if (built.error) {
    return { status: "error", message: built.error };
  }
  if (built.subjectRows.length === 0) {
    return { status: "error", message: "ห้องเรียนนี้ยังไม่มีการมอบหมายรายวิชาในปีการศึกษาปัจจุบัน" };
  }

  const printed = buildPt06PrintRows(built.subjectRows);

  const fileName =
    "ปถ06_" +
    studentId +
    "_" +
    built.student.FirstName +
    built.student.LastName +
    "_ป." +
    String(built.cls.GradeLevel).replace(/[^0-9]/g, "") +
    "-" +
    built.cls.RoomNumber +
    "_" +
    built.academicYear.Year;

  const reportsFolder = DriveApp.getFolderById(getPt06ReportsFolderId());
  const templateFile = DriveApp.getFileById(PT06_TEMPLATE_FILE_ID);
  let pdfT = Date.now(); // จับเวลาขั้นสร้าง PDF ลง PerfLog (18 ธ.ค. 2569)
  const copyFile = templateFile.makeCopy(fileName, reportsFolder);
  perfMark("pdf.copyFile", pdfT);

  try {
    pdfT = Date.now();
    const reportSs = SpreadsheetApp.openById(copyFile.getId());
    perfMark("pdf.open", pdfT);
    pdfT = Date.now();
    const sheet = reportSs.getSheets()[0];
    fillPt06Sheet(sheet, built.student, built.enrollment, built.cls, built.academicYear, printed);
    perfMark("pdf.fill", pdfT);
    pdfT = Date.now();
    SpreadsheetApp.flush();
    perfMark("pdf.flush", pdfT);

    const exportUrl =
      "https://docs.google.com/spreadsheets/d/" +
      copyFile.getId() +
      "/export?format=pdf&size=A4&portrait=true&scale=4&top_margin=0.25&bottom_margin=0.25&left_margin=0.25&right_margin=0.25&horizontal_alignment=CENTER&vertical_alignment=TOP&sheetnames=false&printtitle=false&pagenumbers=false&gridlines=false&fzr=false";
    pdfT = Date.now();
    const pdfResponse = UrlFetchApp.fetch(exportUrl, {
      headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken() },
      muteHttpExceptions: true,
    });
    perfMark("pdf.export", pdfT);

    if (pdfResponse.getResponseCode() !== 200) {
      return { status: "error", message: "ไม่สามารถสร้างไฟล์ PDF ได้ กรุณาลองใหม่อีกครั้ง" };
    }

    const pdfBlob = pdfResponse.getBlob().setName(fileName + ".pdf");
    const pdfFile = reportsFolder.createFile(pdfBlob);
    const base64 = Utilities.base64Encode(pdfBlob.getBytes());

    return {
      status: "success",
      data: { fileName: fileName + ".pdf", driveUrl: pdfFile.getUrl(), base64: base64 },
    };
  } finally {
    pdfT = Date.now();
    copyFile.setTrashed(true);
    perfMark("pdf.trash", pdfT);
  }
}

/**
 * ออกรายงาน ปถ.06 รวมทั้งห้อง (PDF ไฟล์เดียว, นักเรียน 1 คน = 1 หน้า เรียงตามเลขที่) — แบบ A ตามที่ผู้ใช้เลือก สำหรับครูประจำชั้น
 * ทำโดยคัดลอกชีตเทมเพลตซ้ำในไฟล์สำเนาเดียวกันทีละคน (คัดลอกจากต้นฉบับที่ยังว่างอยู่ให้ครบทุกคนก่อน แล้วค่อยกรอกข้อมูล
 * เพื่อไม่ให้สำเนาของคนถัดไปติดข้อมูลของคนก่อนหน้าไปด้วย) แล้ว export ทั้งไฟล์เป็น PDF รวมในครั้งเดียว ไม่มีโหมดพรีวิวอีกต่อไป
 */
function handleGenerateHomeroomClassReport(body) {
  const userId = body.userId;
  const classId = body.classId;

  if (!classId) {
    return { status: "error", message: "กรุณาเลือกห้องเรียน" };
  }

  if (!PT06_TEMPLATE_FILE_ID || PT06_TEMPLATE_FILE_ID.indexOf("ใส่_") === 0) {
    return { status: "error", message: "ระบบยังไม่ได้ตั้งค่าไฟล์เทมเพลต ปถ.06 กรุณาติดต่อผู้ดูแลระบบ" };
  }

  const summary = handleGetHomeroomSummaryPageData({ userId: userId, classId: classId });
  if (summary.status !== "success" || summary.data.students.length === 0) {
    return { status: "error", message: "ไม่พบนักเรียนในห้องเรียนนี้ หรือคุณไม่มีสิทธิ์เข้าถึง" };
  }

  const students = summary.data.students.slice().sort((a, b) => a.studentNumber - b.studentNumber);

  if (students.length > 60) {
    return { status: "error", message: "จำนวนนักเรียนในห้องมากเกินกว่าที่ระบบรองรับต่อการออกรายงาน 1 ครั้ง (สูงสุด 60 คน)" };
  }

  // เตรียมข้อมูลของนักเรียนทุกคนก่อน (ถ้ามีคนที่ไม่มีสิทธิ์เข้าถึง/ไม่พบข้อมูลจริงๆ ให้แจ้งเตือนและไม่ออกรายงานทั้งห้อง
  // ส่วนกรณีวิชายังส่งผลไม่ครบไม่ถือเป็นปัญหาอีกต่อไป เพราะเทมเพลตแสดง "-" ในคอลัมน์ที่ยังไม่มีข้อมูลได้เองแล้ว)
  // เตรียมข้อมูลที่ไม่ได้ขึ้นกับตัวนักเรียนแต่ละคน "ครั้งเดียว" ไว้ล่วงหน้าก่อนวนลูป (แก้ปัญหาอ่านทั้งชีตซ้ำทุกคนในห้อง
  // ทำให้ออกรายงานทั้งห้องช้ามาก — 27 ก.ย. 2569) : หา currentYearId ด้วยวิธีเดียวกับ buildHomeroomStudentReportData เป๊ะ
  beginSheetMemo(); // อ่านชีตเดิมซ้ำในลูปนักเรียนให้เหลืออ่านครั้งเดียวต่อคำขอ — 28 ต.ค. 2569
  const academicYearsPreload = getSheetData("AcademicYears");
  academicYearsPreload.sort((a, b) => String(b.Year).localeCompare(String(a.Year)));
  const currentYearPreload =
    academicYearsPreload.find((y) => y.IsCurrent === true || String(y.IsCurrent).toUpperCase() === "TRUE") ||
    academicYearsPreload[0];
  const currentYearIdPreload = currentYearPreload ? currentYearPreload.AcademicYearID : null;
  const preloaded = {
    academicYears: academicYearsPreload,
    students: getSheetData("Students"),
    finalResultsByClass: getFinalResultsByClass(classId, currentYearIdPreload),
    activityResultsByClass: getSheetData("ActivityResults").filter((r) => String(r.ClassID) === String(classId)),
    studentScoresByClass: getStudentScoresWhere({ ClassID: classId }),
  };

  const perStudent = [];
  const studentsWithIssue = [];
  const t0 = Date.now();

  students.forEach((s) => {
    const built = buildHomeroomStudentReportData(userId, classId, s.studentId, preloaded);
    if (built.error) {
      studentsWithIssue.push(s.fullName + " (" + built.error + ")");
      return;
    }
    const printed = buildPt06PrintRows(built.subjectRows);
    perStudent.push({ built: built, printed: printed });
  });

  endSheetMemo();
  Logger.log("ปถ.06 ทั้งห้อง: เตรียมข้อมูล " + perStudent.length + " คน ใช้เวลา " + (Date.now() - t0) + " ms");

  if (studentsWithIssue.length > 0) {
    return {
      status: "error",
      message: "ไม่สามารถออกรายงานรวมทั้งห้องได้ เนื่องจากมีนักเรียนที่เข้าถึงข้อมูลไม่ได้: " + studentsWithIssue.join("; "),
    };
  }

  const cls = perStudent[0].built.cls;
  const academicYear = perStudent[0].built.academicYear;
  const fileName =
    "ปถ06_รวมห้อง_ป." +
    String(cls.GradeLevel).replace(/[^0-9]/g, "") +
    "-" +
    cls.RoomNumber +
    "_" +
    academicYear.Year;

  const reportsFolder = DriveApp.getFolderById(getPt06ReportsFolderId());
  const templateFile = DriveApp.getFileById(PT06_TEMPLATE_FILE_ID);
  // ค่าเริ่มต้น (18 ธ.ค. 2569 ผู้ใช้เทียบ PDF แล้วเหมือนทุกจุด): ใช้แม่แบบสำเร็จรูป (PdfMulti.js) ไม่ต้องคัดลอกแผ่นทีละคน
  // ใช้ไม่ได้ = วิธีเดิมอัตโนมัติ; ส่ง pdfMode "classic" = บังคับวิธีเดิม
  const multi =
    body.pdfMode !== "classic" && typeof pdfMultiPrepare_ === "function"
      ? pdfMultiPrepare_(PT06_TEMPLATE_FILE_ID, fileName, reportsFolder, perStudent.length)
      : null;
  let pdfT = Date.now(); // จับเวลาขั้นสร้าง PDF ลง PerfLog (18 ธ.ค. 2569)
  const copyFile = multi ? multi.copyFile : templateFile.makeCopy(fileName, reportsFolder);
  if (!multi) perfMark("pdf.copyFile", pdfT);

  try {
    pdfT = Date.now();
    const reportSs = multi ? multi.reportSs : SpreadsheetApp.openById(copyFile.getId());
    if (!multi) perfMark("pdf.open", pdfT);
    pdfT = Date.now();
    const templateSheet = reportSs.getSheets()[0];
    const templateSheetName = templateSheet.getName();

    // ขั้นที่ 1: คัดลอกชีตเปล่าให้ครบทุกคนก่อน (ยังไม่กรอกข้อมูล) เพื่อไม่ให้สำเนาคนหลังติดข้อมูลของคนก่อนหน้า
    // อ่านค่าขนาดคอลัมน์/ฟอนต์ของเทมเพลตครั้งเดียว (ชีตที่คัดลอกมามีค่าเท่ากันหมด) ก่อนคัดลอกและกรอกข้อมูล
    const templateMetrics = {
      subjectColWidthPx: templateSheet.getColumnWidth(3) + templateSheet.getColumnWidth(4),
      baseSubjectFontSize: templateSheet.getRange(8, 3).getFontSize() || 10,
    };
    const t1 = Date.now();
    const sheets = multi
      ? multi.sheets
      : perStudent.map((entry, idx) =>
          idx === 0 ? templateSheet : templateSheet.copyTo(reportSs).setName(templateSheetName + "_" + (idx + 1))
        );
    perfMark("pdf.copySheets", pdfT);
    pdfT = Date.now();
    Logger.log("ปถ.06 ทั้งห้อง: คัดลอกชีต " + sheets.length + " แผ่น ใช้เวลา " + (Date.now() - t1) + " ms");
    const t2 = Date.now();

    // ขั้นที่ 2: ค่อยกรอกข้อมูลแต่ละคนลงชีตของตัวเอง
    sheets.forEach((sheet, idx) => {
      const entry = perStudent[idx];
      fillPt06Sheet(sheet, entry.built.student, entry.built.enrollment, entry.built.cls, entry.built.academicYear, entry.printed, templateMetrics);
    });

    perfMark("pdf.fill", pdfT);
    pdfT = Date.now();
    SpreadsheetApp.flush();
    perfMark("pdf.flush", pdfT);
    Logger.log("ปถ.06 ทั้งห้อง: กรอกข้อมูล ใช้เวลา " + (Date.now() - t2) + " ms");
    const t3 = Date.now();

    const exportUrl =
      "https://docs.google.com/spreadsheets/d/" +
      copyFile.getId() +
      "/export?format=pdf&size=A4&portrait=true&scale=4&top_margin=0.25&bottom_margin=0.25&left_margin=0.25&right_margin=0.25&horizontal_alignment=CENTER&vertical_alignment=TOP&sheetnames=false&printtitle=false&pagenumbers=false&gridlines=false&fzr=false";
    pdfT = Date.now();
    const pdfResponse = UrlFetchApp.fetch(exportUrl, {
      headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken() },
      muteHttpExceptions: true,
    });
    perfMark("pdf.export", pdfT);

    if (pdfResponse.getResponseCode() !== 200) {
      return { status: "error", message: "ไม่สามารถสร้างไฟล์ PDF ได้ กรุณาลองใหม่อีกครั้ง" };
    }

    Logger.log("ปถ.06 ทั้งห้อง: ส่งออก PDF ใช้เวลา " + (Date.now() - t3) + " ms");
    const pdfBlob = pdfResponse.getBlob().setName(fileName + ".pdf");
    const pdfFile = reportsFolder.createFile(pdfBlob);
    const base64 = Utilities.base64Encode(pdfBlob.getBytes());

    return {
      status: "success",
      data: { fileName: fileName + ".pdf", driveUrl: pdfFile.getUrl(), base64: base64, studentCount: perStudent.length, pdfEngine: multi ? "multi" : "classic" },
    };
  } finally {
    pdfT = Date.now();
    copyFile.setTrashed(true);
    perfMark("pdf.trash", pdfT);
  }
}

/**
 * ออกรายงาน ปถ.06 รายบุคคล (PDF) สำหรับนักเรียน 1 คน — ใช้ในระบบนายทะเบียน/ผู้ช่วยนายทะเบียน เลือกได้ทุกห้อง/ทุกคนในโรงเรียน
 * แสดงสถานะจริง ณ ตอนออกรายงาน (ภาคเรียนที่ 1/2/สรุปปลายปี คอลัมน์ไหนยังไม่ส่งผลจะเป็น "-" อัตโนมัติ ไม่ต้องเลือกรอบการออกรายงาน)
 */
function handleGeneratePt06StudentReport(body) {
  const classId = body.classId;
  const studentId = body.studentId;

  if (!classId || !studentId) {
    return { status: "error", message: "กรุณาเลือกห้องเรียนและนักเรียน" };
  }

  if (!PT06_TEMPLATE_FILE_ID || PT06_TEMPLATE_FILE_ID.indexOf("ใส่_") === 0) {
    return { status: "error", message: "ระบบยังไม่ได้ตั้งค่าไฟล์เทมเพลต ปถ.06 กรุณาติดต่อผู้ดูแลระบบ" };
  }

  const built = buildPt06StudentReportData(classId, studentId);
  if (built.error) {
    return { status: "error", message: built.error };
  }
  if (built.subjectRows.length === 0) {
    return { status: "error", message: "ห้องเรียนนี้ยังไม่มีการมอบหมายรายวิชาในปีการศึกษานี้" };
  }

  const printed = buildPt06PrintRows(built.subjectRows);

  const fileName =
    "ปถ06_" +
    studentId +
    "_" +
    built.student.FirstName +
    built.student.LastName +
    "_ป." +
    String(built.cls.GradeLevel).replace(/[^0-9]/g, "") +
    "-" +
    built.cls.RoomNumber +
    "_" +
    built.academicYear.Year;

  const reportsFolder = DriveApp.getFolderById(getPt06ReportsFolderId());
  const templateFile = DriveApp.getFileById(PT06_TEMPLATE_FILE_ID);
  let pdfT = Date.now(); // จับเวลาขั้นสร้าง PDF ลง PerfLog (18 ธ.ค. 2569)
  const copyFile = templateFile.makeCopy(fileName, reportsFolder);
  perfMark("pdf.copyFile", pdfT);

  try {
    pdfT = Date.now();
    const reportSs = SpreadsheetApp.openById(copyFile.getId());
    perfMark("pdf.open", pdfT);
    pdfT = Date.now();
    const sheet = reportSs.getSheets()[0];
    fillPt06Sheet(sheet, built.student, built.enrollment, built.cls, built.academicYear, printed);
    perfMark("pdf.fill", pdfT);
    pdfT = Date.now();
    SpreadsheetApp.flush();
    perfMark("pdf.flush", pdfT);

    const exportUrl =
      "https://docs.google.com/spreadsheets/d/" +
      copyFile.getId() +
      "/export?format=pdf&size=A4&portrait=true&scale=4&top_margin=0.25&bottom_margin=0.25&left_margin=0.25&right_margin=0.25&horizontal_alignment=CENTER&vertical_alignment=TOP&sheetnames=false&printtitle=false&pagenumbers=false&gridlines=false&fzr=false";
    pdfT = Date.now();
    const pdfResponse = UrlFetchApp.fetch(exportUrl, {
      headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken() },
      muteHttpExceptions: true,
    });
    perfMark("pdf.export", pdfT);

    if (pdfResponse.getResponseCode() !== 200) {
      return { status: "error", message: "ไม่สามารถสร้างไฟล์ PDF ได้ กรุณาลองใหม่อีกครั้ง" };
    }

    const pdfBlob = pdfResponse.getBlob().setName(fileName + ".pdf");
    const pdfFile = reportsFolder.createFile(pdfBlob);
    const base64 = Utilities.base64Encode(pdfBlob.getBytes());

    return {
      status: "success",
      data: { fileName: fileName + ".pdf", driveUrl: pdfFile.getUrl(), base64: base64 },
    };
  } finally {
    pdfT = Date.now();
    copyFile.setTrashed(true);
    perfMark("pdf.trash", pdfT);
  }
}

/**
 * ออกรายงาน ปถ.06 รวมทั้งห้อง (PDF ไฟล์เดียว, นักเรียน 1 คน = 1 หน้า เรียงตามเลขที่) — แบบ A ตามที่ผู้ใช้เลือก
 * ใช้ในระบบนายทะเบียน/ผู้ช่วยนายทะเบียน เลือกได้ทุกห้องในโรงเรียน (ใช้รายชื่อจาก handleGetEnrollmentsByClass ซึ่งเรียงตามเลขที่อยู่แล้ว)
 * ทำโดยคัดลอกชีตเทมเพลตซ้ำในไฟล์สำเนาเดียวกันทีละคน (คัดลอกจากต้นฉบับที่ยังว่างอยู่ให้ครบทุกคนก่อน แล้วค่อยกรอกข้อมูล
 * เพื่อไม่ให้สำเนาของคนถัดไปติดข้อมูลของคนก่อนหน้าไปด้วย) แล้ว export ทั้งไฟล์เป็น PDF รวมในครั้งเดียว
 */
function handleGeneratePt06ClassReport(body) {
  const classId = body.classId;

  if (!classId) {
    return { status: "error", message: "กรุณาเลือกห้องเรียน" };
  }

  if (!PT06_TEMPLATE_FILE_ID || PT06_TEMPLATE_FILE_ID.indexOf("ใส่_") === 0) {
    return { status: "error", message: "ระบบยังไม่ได้ตั้งค่าไฟล์เทมเพลต ปถ.06 กรุณาติดต่อผู้ดูแลระบบ" };
  }

  const enrollResult = handleGetEnrollmentsByClass(classId);
  if (enrollResult.status !== "success" || enrollResult.data.length === 0) {
    return { status: "error", message: "ไม่พบนักเรียนในห้องเรียนนี้" };
  }

  const students = enrollResult.data; // เรียงตามเลขที่แล้วจาก handleGetEnrollmentsByClass

  if (students.length > 60) {
    return { status: "error", message: "จำนวนนักเรียนในห้องมากเกินกว่าที่ระบบรองรับต่อการออกรายงาน 1 ครั้ง (สูงสุด 60 คน)" };
  }

  // เตรียมข้อมูลของนักเรียนทุกคนก่อน (ถ้ามีคนที่ไม่พบข้อมูลจริงๆ ให้แจ้งเตือนและไม่ออกรายงานทั้งห้อง
  // ส่วนกรณีวิชายังส่งผลไม่ครบไม่ถือเป็นปัญหาอีกต่อไป เพราะเทมเพลตแสดง "-" ในคอลัมน์ที่ยังไม่มีข้อมูลได้เองแล้ว)
  // เตรียมข้อมูลที่ไม่ได้ขึ้นกับตัวนักเรียนแต่ละคน "ครั้งเดียว" ไว้ล่วงหน้าก่อนวนลูป (แก้ปัญหาอ่านทั้งชีตซ้ำทุกคนในห้อง
  // ทำให้ออกรายงานทั้งห้องช้ามาก — 27 ก.ย. 2569) : ใช้ปีการศึกษาของห้องเรียนนี้เอง (ไม่ใช่ปีปัจจุบันของระบบ) ตามพฤติกรรมเดิม
  beginSheetMemo(); // อ่านชีตเดิมซ้ำในลูปนักเรียนให้เหลืออ่านครั้งเดียวต่อคำขอ — 28 ต.ค. 2569
  const clsForPreload = getCachedSheetData("Classes", 1800).find((c) => String(c.ClassID) === String(classId));
  const preloaded = clsForPreload
    ? {
        academicYears: getSheetData("AcademicYears"),
        students: getSheetData("Students"),
        finalResultsByClass: getFinalResultsByClass(classId, clsForPreload.AcademicYearID),
        activityResultsByClass: getSheetData("ActivityResults").filter((r) => String(r.ClassID) === String(classId)),
        studentScoresByClass: getStudentScoresWhere({ ClassID: classId }),
      }
    : null;

  const perStudent = [];
  const studentsWithIssue = [];
  const t0 = Date.now();

  students.forEach((s) => {
    const built = buildPt06StudentReportData(classId, s.studentId, preloaded);
    if (built.error) {
      studentsWithIssue.push(s.fullName + " (" + built.error + ")");
      return;
    }
    const printed = buildPt06PrintRows(built.subjectRows);
    perStudent.push({ built: built, printed: printed });
  });

  endSheetMemo();
  Logger.log("ปถ.06 ทั้งห้อง: เตรียมข้อมูล " + perStudent.length + " คน ใช้เวลา " + (Date.now() - t0) + " ms");

  if (studentsWithIssue.length > 0) {
    return {
      status: "error",
      message: "ไม่สามารถออกรายงานรวมทั้งห้องได้ เนื่องจากมีนักเรียนที่เข้าถึงข้อมูลไม่ได้: " + studentsWithIssue.join("; "),
    };
  }

  const cls = perStudent[0].built.cls;
  const academicYear = perStudent[0].built.academicYear;
  const fileName =
    "ปถ06_รวมห้อง_ป." +
    String(cls.GradeLevel).replace(/[^0-9]/g, "") +
    "-" +
    cls.RoomNumber +
    "_" +
    academicYear.Year;

  const reportsFolder = DriveApp.getFolderById(getPt06ReportsFolderId());
  const templateFile = DriveApp.getFileById(PT06_TEMPLATE_FILE_ID);
  // ค่าเริ่มต้น (18 ธ.ค. 2569 ผู้ใช้เทียบ PDF แล้วเหมือนทุกจุด): ใช้แม่แบบสำเร็จรูป (PdfMulti.js) ไม่ต้องคัดลอกแผ่นทีละคน
  // ใช้ไม่ได้ = วิธีเดิมอัตโนมัติ; ส่ง pdfMode "classic" = บังคับวิธีเดิม
  const multi =
    body.pdfMode !== "classic" && typeof pdfMultiPrepare_ === "function"
      ? pdfMultiPrepare_(PT06_TEMPLATE_FILE_ID, fileName, reportsFolder, perStudent.length)
      : null;
  let pdfT = Date.now(); // จับเวลาขั้นสร้าง PDF ลง PerfLog (18 ธ.ค. 2569)
  const copyFile = multi ? multi.copyFile : templateFile.makeCopy(fileName, reportsFolder);
  if (!multi) perfMark("pdf.copyFile", pdfT);

  try {
    pdfT = Date.now();
    const reportSs = multi ? multi.reportSs : SpreadsheetApp.openById(copyFile.getId());
    if (!multi) perfMark("pdf.open", pdfT);
    pdfT = Date.now();
    const templateSheet = reportSs.getSheets()[0];
    const templateSheetName = templateSheet.getName();

    // ขั้นที่ 1: คัดลอกชีตเปล่าให้ครบทุกคนก่อน (ยังไม่กรอกข้อมูล) เพื่อไม่ให้สำเนาคนหลังติดข้อมูลของคนก่อนหน้า
    // อ่านค่าขนาดคอลัมน์/ฟอนต์ของเทมเพลตครั้งเดียว (ชีตที่คัดลอกมามีค่าเท่ากันหมด) ก่อนคัดลอกและกรอกข้อมูล
    const templateMetrics = {
      subjectColWidthPx: templateSheet.getColumnWidth(3) + templateSheet.getColumnWidth(4),
      baseSubjectFontSize: templateSheet.getRange(8, 3).getFontSize() || 10,
    };
    const t1 = Date.now();
    const sheets = multi
      ? multi.sheets
      : perStudent.map((entry, idx) =>
          idx === 0 ? templateSheet : templateSheet.copyTo(reportSs).setName(templateSheetName + "_" + (idx + 1))
        );
    perfMark("pdf.copySheets", pdfT);
    pdfT = Date.now();
    Logger.log("ปถ.06 ทั้งห้อง: คัดลอกชีต " + sheets.length + " แผ่น ใช้เวลา " + (Date.now() - t1) + " ms");
    const t2 = Date.now();

    // ขั้นที่ 2: ค่อยกรอกข้อมูลแต่ละคนลงชีตของตัวเอง
    sheets.forEach((sheet, idx) => {
      const entry = perStudent[idx];
      fillPt06Sheet(sheet, entry.built.student, entry.built.enrollment, entry.built.cls, entry.built.academicYear, entry.printed, templateMetrics);
    });

    perfMark("pdf.fill", pdfT);
    pdfT = Date.now();
    SpreadsheetApp.flush();
    perfMark("pdf.flush", pdfT);
    Logger.log("ปถ.06 ทั้งห้อง: กรอกข้อมูล ใช้เวลา " + (Date.now() - t2) + " ms");
    const t3 = Date.now();

    const exportUrl =
      "https://docs.google.com/spreadsheets/d/" +
      copyFile.getId() +
      "/export?format=pdf&size=A4&portrait=true&scale=4&top_margin=0.25&bottom_margin=0.25&left_margin=0.25&right_margin=0.25&horizontal_alignment=CENTER&vertical_alignment=TOP&sheetnames=false&printtitle=false&pagenumbers=false&gridlines=false&fzr=false";
    pdfT = Date.now();
    const pdfResponse = UrlFetchApp.fetch(exportUrl, {
      headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken() },
      muteHttpExceptions: true,
    });
    perfMark("pdf.export", pdfT);

    if (pdfResponse.getResponseCode() !== 200) {
      return { status: "error", message: "ไม่สามารถสร้างไฟล์ PDF ได้ กรุณาลองใหม่อีกครั้ง" };
    }

    Logger.log("ปถ.06 ทั้งห้อง: ส่งออก PDF ใช้เวลา " + (Date.now() - t3) + " ms");
    const pdfBlob = pdfResponse.getBlob().setName(fileName + ".pdf");
    const pdfFile = reportsFolder.createFile(pdfBlob);
    const base64 = Utilities.base64Encode(pdfBlob.getBytes());

    return {
      status: "success",
      data: { fileName: fileName + ".pdf", driveUrl: pdfFile.getUrl(), base64: base64, studentCount: perStudent.length, pdfEngine: multi ? "multi" : "classic" },
    };
  } finally {
    pdfT = Date.now();
    copyFile.setTrashed(true);
    perfMark("pdf.trash", pdfT);
  }
}

/**
 * ===== บันทึกผลกิจกรรมพัฒนาผู้เรียน (นายทะเบียน/ผู้ช่วยนายทะเบียน) =====
 * กิจกรรมพัฒนาผู้เรียนไม่มีครูประจำวิชาโดยตรง (ตกลงกับผู้ใช้แล้วว่าไม่ต้องมีการมอบหมายผ่าน TeachingAssignments)
 * นายทะเบียน/ผู้ช่วยนายทะเบียนเป็นผู้บันทึกผล ผ/มผ แทน โดยตั้งค่าเริ่มต้นเป็น "ผ่านทุกคน" แล้วติ๊กออกเฉพาะคนที่ไม่ผ่าน
 * ประเมินเป็นรายปี (ไม่มีภาคเรียน) และบันทึกได้พร้อมกันทุกห้อง+ทุกกิจกรรมของระดับชั้นเดียวกันในหน้าจอเดียว (26 ก.ย. 2569)
 * เก็บผลไว้ในชีต "ActivityResults" (คอลัมน์: ActivityResultID, AcademicYearID, ClassID, SubjectID, StudentID, Result, RecordedBy, RecordedAt)
 * — ต้องสร้างชีตนี้ไว้ในสเปรดชีตฐานข้อมูลก่อนใช้งานฟีเจอร์นี้
 */
const GRADE_LEVEL_ORDER_ACTIVITY = ["อนุบาล 1", "อนุบาล 2", "อนุบาล 3", "ป.1", "ป.2", "ป.3", "ป.4", "ป.5", "ป.6"];

/**
 * ข้อมูลเริ่มต้นของหน้า "บันทึกผลกิจกรรมพัฒนาผู้เรียน": ปีการศึกษาทั้งหมด + ระดับชั้นที่มีกิจกรรมพัฒนาผู้เรียนอยู่ในระบบ
 */
function handleGetActivityResultsPageData() {
  const academicYears = handleGetAcademicYears().data;
  const subjects = handleGetSubjects().data;

  const gradeLevels = Array.from(
    new Set(subjects.filter((s) => s.SubjectType === "กิจกรรมพัฒนาผู้เรียน").map((s) => s.GradeLevel))
  ).sort((a, b) => GRADE_LEVEL_ORDER_ACTIVITY.indexOf(a) - GRADE_LEVEL_ORDER_ACTIVITY.indexOf(b));

  return { status: "success", data: { academicYears: academicYears, gradeLevels: gradeLevels } };
}

/**
 * ตารางบันทึกผล (matrix) ของระดับชั้นหนึ่ง ในปีการศึกษาหนึ่ง: แถว = นักเรียนทุกคนทุกห้องของระดับชั้นนั้น, คอลัมน์ = กิจกรรมทุกกิจกรรมของระดับชั้นนั้น
 * ค่าเริ่มต้นของแต่ละช่อง = "ผ" (ผ่าน) เสมอถ้ายังไม่เคยบันทึกไว้ ตามที่ตกลงกับผู้ใช้ (นายทะเบียนจะติ๊กออกเฉพาะคนที่ไม่ผ่าน)
 */
function handleGetActivityResultMatrix(body) {
  const academicYearId = body.academicYearId;
  const gradeLevel = body.gradeLevel;

  if (!academicYearId || !gradeLevel) {
    return { status: "error", message: "กรุณาเลือกปีการศึกษาและระดับชั้น" };
  }

  const activities = getSheetData("Subjects")
    .filter((s) => s.SubjectType === "กิจกรรมพัฒนาผู้เรียน" && String(s.GradeLevel) === String(gradeLevel))
    .map((s) => ({ subjectId: s.SubjectID, subjectName: s.SubjectName }));

  if (activities.length === 0) {
    return { status: "error", message: "ไม่พบกิจกรรมพัฒนาผู้เรียนของระดับชั้นนี้ในระบบ" };
  }

  const classes = getCachedSheetData("Classes", 1800)
    .filter((c) => String(c.AcademicYearID) === String(academicYearId) && String(c.GradeLevel) === String(gradeLevel))
    .sort((a, b) => String(a.RoomNumber).localeCompare(String(b.RoomNumber), "th", { numeric: true }));

  if (classes.length === 0) {
    return { status: "error", message: "ไม่พบห้องเรียนของระดับชั้นนี้ในปีการศึกษาที่เลือก" };
  }

  const classIds = classes.map((c) => String(c.ClassID));
  const allStudents = getCachedSheetData("Students", 1800);
  const enrollments = getCachedSheetData("StudentEnrollments", 1800).filter(
    (e) => classIds.indexOf(String(e.ClassID)) !== -1
  );
  const existingResults = getSheetData("ActivityResults").filter(
    (r) => String(r.AcademicYearID) === String(academicYearId) && classIds.indexOf(String(r.ClassID)) !== -1
  );

  const students = enrollments
    .map((e) => {
      const st = allStudents.find((s) => String(s.StudentID) === String(e.StudentID));
      const cls = classes.find((c) => String(c.ClassID) === String(e.ClassID));
      if (!st || !cls) return null;

      const results = {};
      activities.forEach((act) => {
        const found = existingResults.find(
          (r) =>
            String(r.ClassID) === String(e.ClassID) &&
            String(r.StudentID) === String(e.StudentID) &&
            String(r.SubjectID) === String(act.subjectId)
        );
        results[act.subjectId] = found ? found.Result : "ผ";
      });

      return {
        studentId: st.StudentID,
        studentNumber: e.StudentNumber,
        fullName: (st.PrefixName || "") + (st.FirstName || "") + " " + (st.LastName || ""),
        isActive: isActiveStudentRow(st), // false = ไม่ได้ "กำลังศึกษา" ล็อกการบันทึกผล
        studentStatus: st.Status || "",
        classId: cls.ClassID,
        className: cls.GradeLevel + "/" + cls.RoomNumber,
        results: results,
      };
    })
    .filter(Boolean)
    .sort(
      (a, b) =>
        a.className.localeCompare(b.className, "th", { numeric: true }) ||
        Number(a.studentNumber) - Number(b.studentNumber)
    );

  return { status: "success", data: { activities: activities, students: students } };
}

/**
 * บันทึกผลกิจกรรมพัฒนาผู้เรียนพร้อมกันทั้งตาราง (ทุกห้อง + ทุกกิจกรรมของระดับชั้นที่เลือกในคราวเดียว)
 * results = [{ studentId, classId, subjectId, result }] เขียนทับ (upsert) ทุกรายการที่ส่งมา
 */
function handleSaveActivityResultsBulk(body) {
  const academicYearId = body.academicYearId;
  const results = body.results;

  if (!academicYearId || !Array.isArray(results) || results.length === 0) {
    return { status: "error", message: "ไม่พบข้อมูลที่จะบันทึก" };
  }

  // ล็อกนักเรียนที่ไม่ได้มีสถานะ "กำลังศึกษา": ห้ามบันทึกผลกิจกรรมให้
  const activeIdsForActivity = getActiveStudentIdSet();
  if (results.some((item) => activeIdsForActivity[String(item.studentId)] !== true)) {
    return {
      status: "error",
      message: "ไม่สามารถบันทึกได้ เนื่องจากมีนักเรียนที่ไม่ได้มีสถานะ \"กำลังศึกษา\" กรุณาโหลดหน้าใหม่แล้วลองอีกครั้ง",
    };
  }

  const lock = LockService.getScriptLock();
  const gotLock = lock.tryLock(30000);
  if (!gotLock) {
    return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  }

  try {
    const sheet = SS.getSheetByName("ActivityResults");
    if (!sheet) {
      return { status: "error", message: "ไม่พบชีต ActivityResults กรุณาติดต่อผู้ดูแลระบบให้สร้างชีตนี้ก่อนใช้งาน" };
    }

    const range = sheet.getDataRange();
    const data = range.getValues();
    const headers = data[0];
    const colIndex = {};
    headers.forEach((h, i) => (colIndex[h] = i));

    const now = new Date();
    const userEmail = Session.getActiveUser().getEmail() || "";

    // ทำ index แถวเดิมด้วย key = ClassID|SubjectID|StudentID ไว้ก่อน เพื่อหาแถวที่ต้องอัปเดตได้เร็วโดยไม่ต้องวนซ้ำทุกแถวทุกรายการ
    const rowIndexByKey = {};
    for (let r = 1; r < data.length; r++) {
      const key = data[r][colIndex.ClassID] + "|" + data[r][colIndex.SubjectID] + "|" + data[r][colIndex.StudentID];
      rowIndexByKey[key] = r;
    }

    let maxNum = 0;
    for (let r = 1; r < data.length; r++) {
      const idNum = parseInt(String(data[r][colIndex.ActivityResultID]).replace(/[^0-9]/g, ""), 10);
      if (!isNaN(idNum) && idNum > maxNum) maxNum = idNum;
    }

    const rowsToAppend = [];

    results.forEach((item) => {
      const key = item.classId + "|" + item.subjectId + "|" + item.studentId;
      const resultValue = item.result === "มผ" ? "มผ" : "ผ";

      if (rowIndexByKey.hasOwnProperty(key)) {
        const r = rowIndexByKey[key];
        data[r][colIndex.Result] = resultValue;
        data[r][colIndex.RecordedBy] = userEmail;
        data[r][colIndex.RecordedAt] = now;
      } else {
        maxNum += 1;
        const newRow = new Array(headers.length).fill("");
        newRow[colIndex.ActivityResultID] = "AR" + String(maxNum).padStart(6, "0");
        newRow[colIndex.AcademicYearID] = academicYearId;
        newRow[colIndex.ClassID] = item.classId;
        newRow[colIndex.SubjectID] = item.subjectId;
        newRow[colIndex.StudentID] = item.studentId;
        newRow[colIndex.Result] = resultValue;
        newRow[colIndex.RecordedBy] = userEmail;
        newRow[colIndex.RecordedAt] = now;
        rowsToAppend.push(newRow);
      }
    });

    range.setValues(data);
    if (rowsToAppend.length > 0) {
      const lastRow = sheet.getLastRow();
      sheet.getRange(lastRow + 1, 1, rowsToAppend.length, headers.length).setValues(rowsToAppend);
    }

    invalidateSheetCache("ActivityResults");

    return { status: "success", message: "บันทึกผลกิจกรรมพัฒนาผู้เรียนสำเร็จ " + results.length + " รายการ" };
  } finally {
    lock.releaseLock();
  }
}

/**
 * ===== ปถ.12 : รายงานผลการพัฒนาคุณภาพผู้เรียนระดับอนุบาล (อ.1-อ.3) — 5 ต.ค. 2569 =====
 * ครูประจำชั้นอนุบาลบันทึกคะแนน 4 ด้านของนักเรียนในห้องตนเอง พร้อมความคิดเห็นครูประจำชั้น (แยกรายภาคเรียน)
 * ไม่เกี่ยวกับ TeachingAssignments (นายทะเบียนไม่ต้องมอบหมายการสอนใดๆ ให้ห้องอนุบาล) ไม่คำนวณคะแนนรวม/เฉลี่ย
 *
 * ต้องสร้างชีตใหม่ชื่อ "Pt12Results" เองใน Google Sheets ก่อนใช้งาน คอลัมน์เรียงตามนี้ (แถวที่ 1):
 * Pt12ResultID | AcademicYearID | ClassID | StudentID | Semester | ThaiScore | MathScore | EnglishScore | ExperienceScore |
 * CommentPhysical | CommentEmotional | CommentSocial | CommentIntellectual | RecordedBy | RecordedAt
 * (ความเห็นครูประจำชั้นแบ่ง 4 ด้าน: ร่างกาย / อารมณ์และจิตใจ / สังคม / สติปัญญา — อ้างอิงคอลัมน์ด้วยชื่อหัวตาราง ลำดับคอลัมน์ไม่สำคัญ)
 */
const PT12_MAX_SCORES = { thai: 30, math: 30, english: 20, experience: 20 };
const PT12_COMMENT_MAX_LENGTH = 500; // ต่อ 1 ด้าน
const PT12_COMMENT_FIELDS = [
  { key: "commentPhysical", col: "CommentPhysical", label: "ด้านร่างกาย" },
  { key: "commentEmotional", col: "CommentEmotional", label: "ด้านอารมณ์และจิตใจ" },
  { key: "commentSocial", col: "CommentSocial", label: "ด้านสังคม" },
  { key: "commentIntellectual", col: "CommentIntellectual", label: "ด้านสติปัญญา" },
];

function isKindergartenGradeLevel(gradeLevel) {
  return String(gradeLevel || "").trim().indexOf("อนุบาล") === 0;
}

/**
 * ปีการศึกษาปัจจุบัน (IsCurrent = TRUE) ถ้าไม่มีปีใดถูกตั้งไว้ให้ fallback ไปใช้ปีล่าสุด (ตรรกะเดียวกับที่ใช้ทั่วระบบ)
 * ใช้ handleGetAcademicYears() ที่แคชไว้ 5 นาทีและเรียงปีล่าสุดขึ้นก่อนอยู่แล้ว
 */
function getCurrentAcademicYearRow() {
  const years = handleGetAcademicYears().data;
  return (
    years.find((y) => y.IsCurrent === true || String(y.IsCurrent).toUpperCase() === "TRUE") || years[0] || null
  );
}

/**
 * ห้องเรียนที่ userId เป็นครูประจำชั้น (คนที่ 1 หรือคนที่ 2) ในปีการศึกษาที่ระบุ
 */
function getHomeroomClassesOfUser(userId, academicYearId) {
  return getCachedSheetData("Classes", 1800).filter(
    (c) =>
      String(c.AcademicYearID) === String(academicYearId) &&
      (String(c.HomeroomTeacherUserID) === String(userId) || String(c.HomeroomTeacherUserID2) === String(userId))
  );
}

/**
 * ระดับชั้นที่ครูประจำชั้นดูแลในปีการศึกษาปัจจุบัน: "KINDERGARTEN" (อนุบาลล้วน) / "PRIMARY" (ประถมล้วน) / "MIXED" (ทั้งสองแบบ) / "" (ไม่ได้ดูแลห้องใด)
 */
function getHomeroomLevelForUser(userId) {
  const currentYear = getCurrentAcademicYearRow();
  if (!currentYear) return "";
  const myClasses = getHomeroomClassesOfUser(userId, currentYear.AcademicYearID);
  if (myClasses.length === 0) return "";
  const kindergartenCount = myClasses.filter((c) => isKindergartenGradeLevel(c.GradeLevel)).length;
  if (kindergartenCount === 0) return "PRIMARY";
  return kindergartenCount === myClasses.length ? "KINDERGARTEN" : "MIXED";
}

/**
 * อ่านผลคะแนน ปถ.12 ของห้อง (หลายห้องได้) ในปีการศึกษาที่ระบุ ถ้ายังไม่มีชีต Pt12Results คืน [] (ไม่ทำให้หน้าอื่นพัง)
 * ไม่แคชโดยตั้งใจ เพราะเป็นข้อมูลที่ครูเพิ่งบันทึกแล้วต้องเห็นตรงกับที่บันทึกทันที
 */
function getPt12Results(academicYearId, classIds) {
  if (!SS.getSheetByName("Pt12Results")) return [];
  const classIdSet = {};
  classIds.forEach((id) => (classIdSet[String(id)] = true));
  return getSheetData("Pt12Results").filter(
    (r) => String(r.AcademicYearID) === String(academicYearId) && classIdSet[String(r.ClassID)] === true
  );
}

function isPt12RowComplete(r) {
  return ["ThaiScore", "MathScore", "EnglishScore", "ExperienceScore"].every(
    (k) => r[k] !== "" && r[k] !== null && r[k] !== undefined
  );
}

/**
 * หน้าหลักของครูประจำชั้นอนุบาลล้วน: การ์ดสรุปจำนวนนักเรียน + จำนวนคนที่บันทึกคะแนน ปถ.12 ครบ 4 ด้านแล้วแยกรายภาคเรียน
 */
function buildKindergartenHomeroomDashboard(myClasses, currentYearId) {
  const classIds = myClasses.map((c) => String(c.ClassID));
  const totalStudents = getActiveEnrollments().filter(
    (e) => classIds.indexOf(String(e.ClassID)) !== -1
  ).length;

  const results = getPt12Results(currentYearId, classIds);
  const completeCount = (semester) =>
    results.filter((r) => Number(r.Semester) === semester && isPt12RowComplete(r)).length;

  return {
    status: "success",
    data: {
      cards: [
        { icon: "fa-user-graduate", label: "จำนวนนักเรียน", value: totalStudents + " คน" },
        {
          icon: "fa-pen-to-square",
          label: "บันทึกคะแนน ปถ.12 ครบ 4 ด้านแล้ว",
          value:
            "ภาคเรียนที่ 1: " +
            completeCount(1) +
            " / " +
            totalStudents +
            " คน<br>ภาคเรียนที่ 2: " +
            completeCount(2) +
            " / " +
            totalStudents +
            " คน",
        },
      ],
      progress: [],
      quickActions: [{ icon: "fa-file-pdf", label: "ออกรายงาน ปถ.12", href: "pt12-report.html" }],
      subjects: [],
    },
  };
}

/**
 * ตรวจสิทธิ์: ห้องนี้ต้องเป็นห้องอนุบาลที่ userId เป็นครูประจำชั้นในปีการศึกษาปัจจุบันเท่านั้น
 * คืน { cls, currentYear, myKindergartenClasses } หรือ { error } ถ้าไม่ผ่าน
 */
function resolvePt12Class(userId, requestedClassId, requestedYearId) {
  const years = handleGetAcademicYears().data;
  const currentYear = getCurrentAcademicYearRow();
  if (!currentYear) return { error: "ยังไม่ได้ตั้งค่าปีการศึกษาในระบบ" };

  // ปีการศึกษาที่ครูเคยเป็นครูประจำชั้นห้องอนุบาล (ใช้เป็นตัวเลือกปีในหน้าเว็บ) อ่านตารางห้องครั้งเดียว
  const myUserId = String(userId);
  const allClasses = getCachedSheetData("Classes", 1800).filter(
    (c) =>
      isKindergartenGradeLevel(c.GradeLevel) &&
      (String(c.HomeroomTeacherUserID) === myUserId || String(c.HomeroomTeacherUserID2) === myUserId)
  );
  const yearOptions = years
    .filter((y) => allClasses.some((c) => String(c.AcademicYearID) === String(y.AcademicYearID)))
    .map((y) => ({
      academicYearId: y.AcademicYearID,
      year: y.Year,
      isCurrent: String(y.AcademicYearID) === String(currentYear.AcademicYearID),
    }));

  // ปีที่เลือก: ตามที่ขอมา (ต้องเป็นปีที่ครูมีห้องอนุบาลจริง) ถ้าไม่ระบุ ใช้ปีปัจจุบัน ถ้าปีปัจจุบันไม่มีห้องให้ใช้ปีล่าสุดที่มี
  let year = currentYear;
  if (requestedYearId) {
    const found = yearOptions.find((o) => String(o.academicYearId) === String(requestedYearId));
    if (!found) return { error: "คุณไม่มีสิทธิ์เข้าถึงปีการศึกษานี้" };
    year = years.find((y) => String(y.AcademicYearID) === String(requestedYearId));
  } else if (yearOptions.length > 0 && !yearOptions.some((o) => o.isCurrent)) {
    year = years.find((y) => String(y.AcademicYearID) === String(yearOptions[0].academicYearId));
  }

  const myKindergartenClasses = allClasses.filter((c) => String(c.AcademicYearID) === String(year.AcademicYearID));
  const isCurrentYear = String(year.AcademicYearID) === String(currentYear.AcademicYearID);

  if (myKindergartenClasses.length === 0) {
    return { year: year, isCurrentYear: isCurrentYear, yearOptions: yearOptions, myKindergartenClasses: [], cls: null };
  }

  const cls = requestedClassId
    ? myKindergartenClasses.find((c) => String(c.ClassID) === String(requestedClassId))
    : myKindergartenClasses[0];
  if (!cls) return { error: "คุณไม่มีสิทธิ์เข้าถึงห้องเรียนนี้" };

  return {
    year: year,
    isCurrentYear: isCurrentYear,
    yearOptions: yearOptions,
    myKindergartenClasses: myKindergartenClasses,
    cls: cls,
  };
}

/**
 * ดึงข้อมูลหน้า "ออกรายงาน ปถ.12": รายชื่อนักเรียนในห้อง + คะแนน/ความคิดเห็นที่เคยบันทึกไว้ของภาคเรียนที่เลือก
 * body: { userId, academicYearId (ไม่บังคับ ค่าเริ่มต้น = ปีปัจจุบัน), classId (ไม่บังคับ), semester (1|2, ค่าเริ่มต้น 1) }
 * ปีการศึกษาที่ผ่านมาดูได้อย่างเดียว (isEditable = false) แก้ไข/บันทึกได้เฉพาะปีการศึกษาปัจจุบัน
 */
function handleGetPt12PageData(body) {
  const semester = Number(body.semester) === 2 ? 2 : 1;

  const resolved = resolvePt12Class(body.userId, body.classId, body.academicYearId);
  if (resolved.error) return { status: "error", message: resolved.error };

  if (!resolved.cls) {
    return {
      status: "success",
      data: {
        yearOptions: resolved.yearOptions,
        selectedYearId: resolved.year.AcademicYearID,
        isEditable: resolved.isCurrentYear,
        classOptions: [],
        selectedClassId: null,
        classLabel: "",
        semester: semester,
        maxScores: PT12_MAX_SCORES,
        students: [],
      },
    };
  }

  const cls = resolved.cls;
  const classId = String(cls.ClassID);

  const allStudents = getCachedSheetData("Students", 1800);
  const enrollments = getCachedSheetData("StudentEnrollments", 1800).filter((e) => String(e.ClassID) === classId);
  const savedByStudent = {};
  getPt12Results(resolved.year.AcademicYearID, [classId])
    .filter((r) => Number(r.Semester) === semester)
    .forEach((r) => (savedByStudent[String(r.StudentID)] = r));

  const students = enrollments
    .map((e) => {
      const st = allStudents.find((s) => String(s.StudentID) === String(e.StudentID));
      if (!st) return null;
      const saved = savedByStudent[String(e.StudentID)] || {};
      return {
        studentId: st.StudentID,
        studentNumber: e.StudentNumber,
        fullName: (st.PrefixName || "") + (st.FirstName || "") + " " + (st.LastName || ""),
        isActive: isActiveStudentRow(st), // false = ไม่ได้ "กำลังศึกษา" ล็อกการบันทึกผล
        studentStatus: st.Status || "",
        thai: saved.ThaiScore === undefined ? "" : saved.ThaiScore,
        math: saved.MathScore === undefined ? "" : saved.MathScore,
        english: saved.EnglishScore === undefined ? "" : saved.EnglishScore,
        experience: saved.ExperienceScore === undefined ? "" : saved.ExperienceScore,
        commentPhysical: saved.CommentPhysical === undefined ? "" : String(saved.CommentPhysical),
        commentEmotional: saved.CommentEmotional === undefined ? "" : String(saved.CommentEmotional),
        commentSocial: saved.CommentSocial === undefined ? "" : String(saved.CommentSocial),
        commentIntellectual: saved.CommentIntellectual === undefined ? "" : String(saved.CommentIntellectual),
      };
    })
    .filter(Boolean)
    .sort((a, b) => Number(a.studentNumber) - Number(b.studentNumber));

  return {
    status: "success",
    data: {
      yearOptions: resolved.yearOptions,
      selectedYearId: resolved.year.AcademicYearID,
      isEditable: resolved.isCurrentYear,
      academicYearLabel: resolved.year.Year,
      classOptions: resolved.myKindergartenClasses.map((c) => ({
        classId: c.ClassID,
        label: c.GradeLevel + "/" + c.RoomNumber,
      })),
      selectedClassId: cls.ClassID,
      classLabel: cls.GradeLevel + "/" + cls.RoomNumber,
      semester: semester,
      maxScores: PT12_MAX_SCORES,
      students: students,
    },
  };
}

/**
 * บันทึกคะแนน 4 ด้าน + ความเห็นครูประจำชั้น 4 ด้านของนักเรียนที่ส่งมา (upsert ด้วย ปี+ห้อง+นักเรียน+ภาคเรียน)
 * body: { userId, academicYearId, classId, semester, results: [{ studentId, thai, math, english, experience,
 *         commentPhysical, commentEmotional, commentSocial, commentIntellectual }] }
 * ช่องคะแนนเว้นว่างได้ (= ยังไม่บันทึก) แต่ถ้ากรอกต้องเป็นตัวเลข 0 ถึงคะแนนเต็มของด้านนั้น
 */
function handleSavePt12Results(body) {
  const semester = Number(body.semester);
  const results = body.results;

  if ((semester !== 1 && semester !== 2) || !body.classId || !Array.isArray(results) || results.length === 0) {
    return { status: "error", message: "ข้อมูลไม่ครบถ้วน" };
  }

  const resolved = resolvePt12Class(body.userId, body.classId, body.academicYearId);
  if (resolved.error) return { status: "error", message: resolved.error };
  if (!resolved.cls) {
    return { status: "error", message: "คุณไม่ได้เป็นครูประจำชั้นอนุบาลห้องใดในปีการศึกษานี้" };
  }
  if (!resolved.isCurrentYear) {
    return { status: "error", message: "ปีการศึกษาที่ผ่านมาดูข้อมูลได้อย่างเดียว แก้ไขได้เฉพาะปีการศึกษาปัจจุบัน" };
  }

  const classId = String(resolved.cls.ClassID);
  const academicYearId = resolved.year.AcademicYearID;

  const enrolledStudentIds = {};
  getActiveEnrollments()
    .filter((e) => String(e.ClassID) === classId)
    .forEach((e) => (enrolledStudentIds[String(e.StudentID)] = e.StudentNumber));

  const fields = [
    { key: "thai", label: "ภาษาไทย", col: "ThaiScore", max: PT12_MAX_SCORES.thai },
    { key: "math", label: "คณิตศาสตร์", col: "MathScore", max: PT12_MAX_SCORES.math },
    { key: "english", label: "ภาษาอังกฤษ", col: "EnglishScore", max: PT12_MAX_SCORES.english },
    { key: "experience", label: "เสริมประสบการณ์", col: "ExperienceScore", max: PT12_MAX_SCORES.experience },
  ];

  // ตรวจสอบข้อมูลทุกแถวก่อนเริ่มเขียน (ถ้ามีแถวใดไม่ผ่าน จะไม่บันทึกอะไรเลย)
  const cleaned = [];
  for (let i = 0; i < results.length; i++) {
    const item = results[i] || {};
    const sid = String(item.studentId);
    if (!enrolledStudentIds.hasOwnProperty(sid)) {
      return { status: "error", message: "พบนักเรียนที่ไม่ได้อยู่ในห้องเรียนนี้หรือไม่ได้มีสถานะ \"กำลังศึกษา\" กรุณารีเฟรชหน้าแล้วลองใหม่" };
    }
    const numberLabel = "เลขที่ " + enrolledStudentIds[sid];

    const row = { studentId: sid };
    for (let c = 0; c < PT12_COMMENT_FIELDS.length; c++) {
      const cf = PT12_COMMENT_FIELDS[c];
      const text = String(item[cf.key] === undefined || item[cf.key] === null ? "" : item[cf.key]).trim();
      if (text.length > PT12_COMMENT_MAX_LENGTH) {
        return {
          status: "error",
          message: numberLabel + ": ความเห็น" + cf.label + " ยาวเกิน " + PT12_COMMENT_MAX_LENGTH + " ตัวอักษร",
        };
      }
      row[cf.col] = text;
    }

    for (let f = 0; f < fields.length; f++) {
      const field = fields[f];
      const raw = item[field.key];
      if (raw === "" || raw === null || raw === undefined) {
        row[field.col] = "";
        continue;
      }
      const num = Number(raw);
      if (isNaN(num) || num < 0 || num > field.max) {
        return {
          status: "error",
          message: numberLabel + ": คะแนน" + field.label + " ต้องเป็นตัวเลข 0 ถึง " + field.max,
        };
      }
      row[field.col] = Math.round(num * 100) / 100;
    }
    cleaned.push(row);
  }

  const lock = LockService.getScriptLock();
  const gotLock = lock.tryLock(30000);
  if (!gotLock) {
    return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  }

  try {
    const sheet = SS.getSheetByName("Pt12Results");
    if (!sheet) {
      return { status: "error", message: "ไม่พบชีต Pt12Results กรุณาติดต่อผู้ดูแลระบบให้สร้างชีตนี้ก่อนใช้งาน" };
    }

    const range = sheet.getDataRange();
    const data = range.getValues();
    const headers = data[0];
    const colIndex = {};
    headers.forEach((h, i) => (colIndex[h] = i));

    // เช็คว่าหัวคอลัมน์ครบตามที่ระบบใช้ (กันกรณีสร้างชีตไว้ด้วยหัวคอลัมน์เวอร์ชันเก่า เช่นยังเป็น TeacherComment)
    const requiredHeaders = ["Pt12ResultID", "AcademicYearID", "ClassID", "StudentID", "Semester", "RecordedBy", "RecordedAt"]
      .concat(fields.map((f) => f.col))
      .concat(PT12_COMMENT_FIELDS.map((c) => c.col));
    const missingHeaders = requiredHeaders.filter((h) => colIndex[h] === undefined);
    if (missingHeaders.length > 0) {
      return {
        status: "error",
        message: "ชีต Pt12Results ขาดหัวคอลัมน์: " + missingHeaders.join(", ") + " กรุณาติดต่อผู้ดูแลระบบ",
      };
    }

    const now = new Date();
    const rowIndexByStudent = {};
    let maxNum = 0;
    for (let r = 1; r < data.length; r++) {
      const idNum = parseInt(String(data[r][colIndex.Pt12ResultID]).replace(/[^0-9]/g, ""), 10);
      if (!isNaN(idNum) && idNum > maxNum) maxNum = idNum;

      if (
        String(data[r][colIndex.AcademicYearID]) === String(academicYearId) &&
        String(data[r][colIndex.ClassID]) === classId &&
        Number(data[r][colIndex.Semester]) === semester
      ) {
        rowIndexByStudent[String(data[r][colIndex.StudentID])] = r;
      }
    }

    const rowsToAppend = [];
    cleaned.forEach((row) => {
      if (rowIndexByStudent.hasOwnProperty(row.studentId)) {
        const r = rowIndexByStudent[row.studentId];
        fields.forEach((f) => (data[r][colIndex[f.col]] = row[f.col]));
        PT12_COMMENT_FIELDS.forEach((c) => (data[r][colIndex[c.col]] = row[c.col]));
        data[r][colIndex.RecordedBy] = body.userId;
        data[r][colIndex.RecordedAt] = now;
      } else {
        maxNum += 1;
        const newRow = new Array(headers.length).fill("");
        newRow[colIndex.Pt12ResultID] = "P12" + String(maxNum).padStart(6, "0");
        newRow[colIndex.AcademicYearID] = academicYearId;
        newRow[colIndex.ClassID] = classId;
        newRow[colIndex.StudentID] = row.studentId;
        newRow[colIndex.Semester] = semester;
        fields.forEach((f) => (newRow[colIndex[f.col]] = row[f.col]));
        PT12_COMMENT_FIELDS.forEach((c) => (newRow[colIndex[c.col]] = row[c.col]));
        newRow[colIndex.RecordedBy] = body.userId;
        newRow[colIndex.RecordedAt] = now;
        rowsToAppend.push(newRow);
      }
    });

    range.setValues(data);
    if (rowsToAppend.length > 0) {
      const lastRow = sheet.getLastRow();
      sheet.getRange(lastRow + 1, 1, rowsToAppend.length, headers.length).setValues(rowsToAppend);
    }

    return { status: "success", message: "บันทึกคะแนน ปถ.12 ภาคเรียนที่ " + semester + " สำเร็จ " + cleaned.length + " คน" };
  } finally {
    lock.releaseLock();
  }
}

/**
 * รายการที่ยังไม่ครบของนักเรียน 1 คนในภาคเรียนหนึ่ง (อ่านจากแถวที่บันทึกในชีต Pt12Results) คืน [] ถ้าครบทุกอย่าง
 * ครบ = คะแนนครบ 4 ด้าน + ความเห็นครูประจำชั้นครบ 4 ด้าน (ไม่เป็นช่องว่าง)
 */
function getPt12MissingItems(row) {
  const missing = [];
  if (!row) return ["คะแนนและความเห็นทั้งหมด"];
  [
    ["ThaiScore", "คะแนนภาษาไทย"],
    ["MathScore", "คะแนนคณิตศาสตร์"],
    ["EnglishScore", "คะแนนภาษาอังกฤษ"],
    ["ExperienceScore", "คะแนนเสริมประสบการณ์"],
  ].forEach((p) => {
    if (row[p[0]] === "" || row[p[0]] === null || row[p[0]] === undefined) missing.push(p[1]);
  });
  PT12_COMMENT_FIELDS.forEach((f) => {
    if (String(row[f.col] === undefined || row[f.col] === null ? "" : row[f.col]).trim() === "") {
      missing.push("ความเห็น" + f.label);
    }
  });
  return missing;
}

/**
 * คืนค่า Folder ID สำหรับเก็บ PDF รายงาน ปถ.12 — สร้างโฟลเดอร์ใหม่อัตโนมัติครั้งแรก แล้วจำ ID ไว้ใน Script Properties
 */
function getPt12ReportsFolderId() {
  const props = PropertiesService.getScriptProperties();
  const saved = props.getProperty("PT12_REPORTS_FOLDER_ID");
  if (saved) {
    try {
      DriveApp.getFolderById(saved);
      return saved;
    } catch (err) {
      // โฟลเดอร์เดิมถูกลบไปแล้ว สร้างใหม่แทนด้านล่าง
    }
  }
  const folder = DriveApp.createFolder("W-Score รายงาน ปถ.12");
  props.setProperty("PT12_REPORTS_FOLDER_ID", folder.getId());
  return folder.getId();
}

/**
 * กรอกข้อมูลนักเรียน 1 คนลงชีตเทมเพลต ปถ.12 ที่คัดลอกมาแล้ว (sheet = สำเนาของชีต "ปพ.6" ของไฟล์เทมเพลต ปถ.12)
 * แผนที่เซลล์ของเทมเพลต (6 ต.ค. 2569):
 *   B3 (merge B3:F3) = ชั้น/ปีการศึกษา (ต่อท้ายด้วยภาคเรียน), B4 (merge B4:F4) = ชื่อ/เลขประจำตัว/ห้อง/เลขที่
 *   แถว 8-11 = ภาษาไทย/คณิตศาสตร์/ภาษาอังกฤษ/เสริมประสบการณ์ : D = เต็ม, E = ได้, F = หมายเหตุ (เว้นว่าง)
 *   แถว 14-17 (merge A:F ต่อแถว) = ความเห็นครูประจำชั้น ร่างกาย/อารมณ์จิตใจ/สังคม/สติปัญญา
 *   แถว 19-22 = ความเห็นของผู้ปกครอง (เว้นว่างให้เขียนเอง)
 */
function fillPt12Sheet(sheet, student, enrollment, cls, academicYear, semester, row) {
  const gradeNumber = String(cls.GradeLevel).replace(/[^0-9]/g, "") || cls.GradeLevel;
  sheet.getRange("B3").setValue("ชั้นอนุบาลปีที่ " + gradeNumber + "  ปีการศึกษา " + academicYear.Year + "  ภาคเรียนที่ " + semester);
  sheet
    .getRange("B4")
    .setValue(
      "ชื่อ   " +
        (student.PrefixName || "") + (student.FirstName || "") + " " + (student.LastName || "") +
        "     เลขประจำตัว   " + student.StudentID +
        "     ห้อง   " + cls.RoomNumber +
        "     เลขที่   " + enrollment.StudentNumber
    );

  const fmt = (v) => Math.round(Number(v) * 100) / 100;
  sheet.getRange("D8:E11").setValues([
    [PT12_MAX_SCORES.thai, fmt(row.ThaiScore)],
    [PT12_MAX_SCORES.math, fmt(row.MathScore)],
    [PT12_MAX_SCORES.english, fmt(row.EnglishScore)],
    [PT12_MAX_SCORES.experience, fmt(row.ExperienceScore)],
  ]);

  // ความเห็น 4 ด้าน แถว 14-17: ใช้ป้ายชื่อตามเทมเพลต (ด้านอารมณ์จิตใจ) และเพิ่มความสูงแถวตามความยาวข้อความ (เซลล์ที่ merge ไม่ขยายอัตโนมัติ)
  const labels = ["ด้านร่างกาย", "ด้านอารมณ์จิตใจ", "ด้านสังคม", "ด้านสติปัญญา"];
  const keys = ["CommentPhysical", "CommentEmotional", "CommentSocial", "CommentIntellectual"];
  let widthPx = 0;
  for (let c = 1; c <= 6; c++) widthPx += sheet.getColumnWidth(c);
  const THAI_COMBINING_MARKS = /[ัิ-ฺ็-๎]/g;
  const fontPt = 16;
  const lineHeight = 24;

  labels.forEach((label, i) => {
    const rowNum = 14 + i;
    const text = label + " : " + String(row[keys[i]]).trim().replace(/\s*\n\s*/g, " ");
    const cell = sheet.getRange(rowNum, 1);
    cell.setValue(text);
    cell.setWrap(true);
    cell.setVerticalAlignment("middle");
    const charCount = text.replace(THAI_COMBINING_MARKS, "").length;
    const lines = Math.max(1, Math.ceil((charCount * fontPt * 0.62) / Math.max(widthPx - 12, 50)));
    sheet.setRowHeight(rowNum, Math.max(lineHeight, lines * lineHeight));
  });
}

/**
 * ออกรายงาน ปถ.12 (PDF) รายบุคคล แยกตามภาคเรียน — เฉพาะนักเรียนที่บันทึกครบทุกอย่างแล้ว (คะแนน 4 ด้าน + ความเห็น 4 ด้าน)
 * body: { userId, academicYearId, classId, studentId, semester }
 * ครูประจำชั้นห้องนั้นเท่านั้น (ตรวจผ่าน resolvePt12Class) ปีการศึกษาที่ผ่านมาก็ออกรายงานได้ (ดูอย่างเดียว ไม่แก้ข้อมูล)
 */
function handleGeneratePt12StudentReport(body) {
  const semester = Number(body.semester);
  const studentId = body.studentId;
  if (semester !== 1 && semester !== 2) return { status: "error", message: "ภาคเรียนไม่ถูกต้อง" };
  if (!body.classId || !studentId) return { status: "error", message: "กรุณาเลือกห้องเรียนและนักเรียน" };

  if (!PT12_TEMPLATE_FILE_ID || PT12_TEMPLATE_FILE_ID.indexOf("ใส่_") === 0) {
    return { status: "error", message: "ระบบยังไม่ได้ตั้งค่าไฟล์เทมเพลต ปถ.12 กรุณาติดต่อผู้ดูแลระบบ" };
  }

  const resolved = resolvePt12Class(body.userId, body.classId, body.academicYearId);
  if (resolved.error) return { status: "error", message: resolved.error };
  if (!resolved.cls) return { status: "error", message: "ไม่พบห้องเรียน" };

  const cls = resolved.cls;
  const year = resolved.year;
  const classId = String(cls.ClassID);

  const enrollment = getCachedSheetData("StudentEnrollments", 1800).find(
    (e) => String(e.ClassID) === classId && String(e.StudentID) === String(studentId)
  );
  if (!enrollment) return { status: "error", message: "ไม่พบนักเรียนคนนี้ในห้องเรียนที่เลือก" };

  const student = getCachedSheetData("Students", 1800).find((s) => String(s.StudentID) === String(studentId));
  if (!student) return { status: "error", message: "ไม่พบข้อมูลนักเรียน" };

  const row = getPt12Results(year.AcademicYearID, [classId]).find(
    (r) => String(r.StudentID) === String(studentId) && Number(r.Semester) === semester
  );
  const missing = getPt12MissingItems(row);
  if (missing.length > 0) {
    return { status: "error", message: "ข้อมูลยังไม่ครบ ไม่สามารถออกรายงานได้ ยังขาด: " + missing.join(", ") };
  }

  const fileName =
    "ปถ12_" + studentId + "_" + student.FirstName + student.LastName +
    "_อ." + String(cls.GradeLevel).replace(/[^0-9]/g, "") + "-" + cls.RoomNumber +
    "_" + year.Year + "_ภาค" + semester;

  const reportsFolder = DriveApp.getFolderById(getPt12ReportsFolderId());
  let pdfT = Date.now(); // จับเวลาขั้นสร้าง PDF ลง PerfLog (18 ธ.ค. 2569)
  const copyFile = DriveApp.getFileById(PT12_TEMPLATE_FILE_ID).makeCopy(fileName, reportsFolder);
  perfMark("pdf.copyFile", pdfT);

  try {
    pdfT = Date.now();
    const reportSs = SpreadsheetApp.openById(copyFile.getId());
    perfMark("pdf.open", pdfT);
    pdfT = Date.now();
    fillPt12Sheet(reportSs.getSheets()[0], student, enrollment, cls, year, semester, row);
    perfMark("pdf.fill", pdfT);
    pdfT = Date.now();
    SpreadsheetApp.flush();
    perfMark("pdf.flush", pdfT);

    const exportUrl =
      "https://docs.google.com/spreadsheets/d/" +
      copyFile.getId() +
      "/export?format=pdf&size=A4&portrait=true&scale=4&top_margin=0.25&bottom_margin=0.25&left_margin=0.25&right_margin=0.25&horizontal_alignment=CENTER&vertical_alignment=TOP&sheetnames=false&printtitle=false&pagenumbers=false&gridlines=false&fzr=false";
    pdfT = Date.now();
    const pdfResponse = UrlFetchApp.fetch(exportUrl, {
      headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken() },
      muteHttpExceptions: true,
    });
    perfMark("pdf.export", pdfT);
    if (pdfResponse.getResponseCode() !== 200) {
      return { status: "error", message: "ไม่สามารถสร้างไฟล์ PDF ได้ กรุณาลองใหม่อีกครั้ง" };
    }

    const pdfBlob = pdfResponse.getBlob().setName(fileName + ".pdf");
    const pdfFile = reportsFolder.createFile(pdfBlob);
    return {
      status: "success",
      data: {
        fileName: fileName + ".pdf",
        driveUrl: pdfFile.getUrl(),
        base64: Utilities.base64Encode(pdfBlob.getBytes()),
      },
    };
  } finally {
    pdfT = Date.now();
    copyFile.setTrashed(true);
    perfMark("pdf.trash", pdfT);
  }
}

/**
 * อ่านผลการเรียนทั้งปี (FinalResults) ของ "ทั้งโรงเรียน" ในปีการศึกษาที่ระบุ ครั้งเดียว (ไม่จำกัด ClassID เหมือน getFinalResultsByClass)
 * ใช้สำหรับหน้า "รายงานสรุปผู้บริหาร" ที่ต้องคำนวณสถิติภาพรวมทั้งโรงเรียน — ตำแหน่งคอลัมน์อ้างอิงตามชีตเดียวกับ getFinalResultsByClass ทุกประการ
 */
function getFinalResultsBySchoolYear(academicYearId) {
  const sheet = SS.getSheetByName("FinalResults");
  const data = sheet.getDataRange().getValues();
  if (data.length < 2) return [];

  // ใช้คำนวณสถิติภาพรวมเท่านั้น: ไม่นับผลของนักเรียนที่ไม่ได้ "กำลังศึกษา" (6 ต.ค. 2569)
  const activeIds = getActiveStudentIdSet();
  return data
    .slice(1)
    .filter((r) => String(r[4]) === String(academicYearId) && activeIds[String(r[1])] === true)
    .map((r) => ({
      studentId: r[1],
      subjectId: r[2],
      classId: r[3],
      gradePoint: Number(r[12]),
    }));
}

/**
 * หน้า "รายงานสรุปผู้บริหาร" (Executive Report Dashboard) สำหรับผู้อำนวยการสถานศึกษา — 27 ก.ย. 2569
 * อ่านอย่างเดียว (Read-only) ยังไม่มีปุ่มอนุมัติผลการเรียนระดับสถานศึกษาในหน้านี้ (ตกลงกับผู้ใช้ไว้ว่าจะทำในอนาคต)
 * แสดงเฉพาะปีการศึกษาปัจจุบันของระบบเท่านั้น (ยังไม่รองรับเลือกเปรียบเทียบย้อนหลังหลายปี)
 * body.gradeLevel (ไม่บังคับ) : ถ้าระบุ จะกรองเฉพาะ "ตาราง/กราฟสรุปผลสัมฤทธิ์แยกตามกลุ่มสาระ" ให้เหลือเฉพาะระดับชั้นนั้น
 *                                ถ้าไม่ระบุ (ค่าว่าง) = ภาพรวมทั้งโรงเรียนทุกระดับชั้นรวมกัน
 * กิจกรรมพัฒนาผู้เรียน (ประเมินแบบ ผ/มผ) ถูกตัดออกจากทุกการคำนวณในหน้านี้เสมอ (ไม่มีความหมายเป็นเกรด 0-4) เหมือนจุดอื่นๆ ในระบบ
 */
function handleGetDirectorReportData(body) {
  const gradeLevelFilter = body.gradeLevel || "";

  const academicYears = getSheetData("AcademicYears");
  const currentYear =
    academicYears.find((y) => y.IsCurrent === true || String(y.IsCurrent).toUpperCase() === "TRUE") ||
    academicYears.slice().sort((a, b) => String(b.Year).localeCompare(String(a.Year)))[0];
  if (!currentYear) {
    return { status: "error", message: "ยังไม่ได้ตั้งค่าปีการศึกษาในระบบ" };
  }
  const currentYearId = currentYear.AcademicYearID;

  const classes = getCachedSheetData("Classes", 1800).filter((c) => String(c.AcademicYearID) === String(currentYearId));
  if (classes.length === 0) {
    return { status: "error", message: "ยังไม่มีข้อมูลห้องเรียนของปีการศึกษาปัจจุบัน กรุณาติดต่อนายทะเบียน" };
  }
  const classGradeLevelMap = {};
  classes.forEach((c) => (classGradeLevelMap[String(c.ClassID)] = c.GradeLevel));
  const classIdsCurrentYear = classes.map((c) => String(c.ClassID));

  const gradeLevelOptions = Array.from(new Set(classes.map((c) => c.GradeLevel))).sort(
    (a, b) => GRADE_LEVEL_ORDER_ACTIVITY.indexOf(a) - GRADE_LEVEL_ORDER_ACTIVITY.indexOf(b)
  );

  const totalStudents = getActiveEnrollments().filter(
    (e) => classIdsCurrentYear.indexOf(String(e.ClassID)) !== -1
  ).length;

  const subjects = handleGetSubjects().data;
  const subjectGroupById = {};
  const evalTypeById = {};
  const creditById = {};
  const nonActivitySubjectIds = new Set();
  subjects.forEach((s) => {
    subjectGroupById[String(s.SubjectID)] = s.SubjectGroup || "ไม่ระบุกลุ่มสาระ";
    evalTypeById[String(s.SubjectID)] = s.EvaluationType;
    creditById[String(s.SubjectID)] = Number(s.Credit) || 0;
    if (s.SubjectType !== "กิจกรรมพัฒนาผู้เรียน") nonActivitySubjectIds.add(String(s.SubjectID));
  });

  // ผลการเรียนทั้งปีของทุกวิชา/ทุกห้องในปีการศึกษาปัจจุบัน อ่านครั้งเดียว (ไม่วนอ่านซ้ำต่อห้อง/ต่อวิชา)
  const finalResults = getFinalResultsBySchoolYear(currentYearId).filter(
    (r) => classIdsCurrentYear.indexOf(String(r.classId)) !== -1
  );
  const gradedResults = finalResults.filter((r) => evalTypeById[String(r.subjectId)] !== "ผ่าน-ไม่ผ่าน (ผ/มผ)");

  // ----- การ์ดสรุป -----
  // เฉลี่ย GPA (ถ่วงหน่วยกิต) ของนักเรียนแต่ละคน — 18 ธ.ค. 2569
  const schoolGpax = computeAverageStudentGpa(gradedResults, creditById);

  // ----- ความคืบหน้าการส่งผลการเรียน: นับจากคู่ "รายวิชา x ห้องเรียน" ที่ถูกมอบหมายให้สอนจริงในปีนี้ (ไม่รวมกิจกรรมพัฒนาผู้เรียน) -----
  const assignments = getCachedSheetData("TeachingAssignments", 1800).filter(
    (a) => String(a.AcademicYearID) === String(currentYearId) && classIdsCurrentYear.indexOf(String(a.ClassID)) !== -1
  );
  const subjectClassPairs = Array.from(
    new Set(
      assignments.filter((a) => nonActivitySubjectIds.has(String(a.SubjectID))).map((a) => a.SubjectID + "|" + a.ClassID)
    )
  );
  const submissionKeySet = new Set(
    getCachedSheetData("SemesterSubmissions", 1800).map((r) => r.SubjectID + "|" + r.ClassID + "|" + r.Semester)
  );
  let sem1Submitted = 0;
  let sem2Submitted = 0;
  subjectClassPairs.forEach((pair) => {
    if (submissionKeySet.has(pair + "|1")) sem1Submitted++;
    if (submissionKeySet.has(pair + "|2")) sem2Submitted++;
  });
  const totalPairs = subjectClassPairs.length;
  const sem1SubmittedPercent = totalPairs > 0 ? Math.round((sem1Submitted / totalPairs) * 10000) / 100 : 0;
  const sem2SubmittedPercent = totalPairs > 0 ? Math.round((sem2Submitted / totalPairs) * 10000) / 100 : 0;

  // ----- GPAX เฉลี่ยแยกตามระดับชั้น (ใช้ภาพรวมทั้งโรงเรียนเสมอ ไม่ขึ้นกับ body.gradeLevel) -----
  const gpaxByGradeLevel = gradeLevelOptions.map((gl) => {
    const rowsOfLevel = gradedResults.filter((r) => String(classGradeLevelMap[String(r.classId)]) === String(gl));
    const avgGpax = computeAverageStudentGpa(rowsOfLevel, creditById);
    return { gradeLevel: gl, avgGpax: avgGpax, resultCount: rowsOfLevel.length };
  });

  // ----- สรุปผลสัมฤทธิ์แยกตามกลุ่มสาระการเรียนรู้ (กรองตามระดับชั้นถ้ามี body.gradeLevel ระบุมา) -----
  const scopedResults = gradeLevelFilter
    ? gradedResults.filter((r) => String(classGradeLevelMap[String(r.classId)]) === String(gradeLevelFilter))
    : gradedResults;

  // ระดับผลการเรียน 8 ระดับตามตารางหน้าปกรายงาน ปถ.05 (เรียงมากไปน้อยเหมือนกันเพื่อความคุ้นเคย)
  const gradeBuckets = [4, 3.5, 3, 2.5, 2, 1.5, 1, 0];
  const groupNames = Array.from(new Set(scopedResults.map((r) => subjectGroupById[String(r.subjectId)]))).sort();

  const buildDistributionRow = (rows) => {
    const total = rows.length;
    const counts = gradeBuckets.map((lv) => rows.filter((r) => Number(r.gradePoint) === lv).length);
    const percents = counts.map((c) => (total > 0 ? Math.round((c / total) * 10000) / 100 : "-"));
    const avgGradePoint = total > 0 ? Math.round((rows.reduce((s, r) => s + r.gradePoint, 0) / total) * 100) / 100 : null;
    const passCount = rows.filter((r) => Number(r.gradePoint) >= 3).length; // เกณฑ์เดียวกับ "ร้อยละผ่านเกณฑ์ดี" ในรายงาน ปถ.05
    const failCount = rows.filter((r) => Number(r.gradePoint) === 0).length;
    const passPercent = total > 0 ? Math.round((passCount / total) * 10000) / 100 : "-";
    const failPercent = total > 0 ? Math.round((failCount / total) * 10000) / 100 : "-";
    return { total: total, counts: counts, percents: percents, avgGradePoint: avgGradePoint, passPercent: passPercent, failPercent: failPercent };
  };

  const achievementRows = groupNames.map((groupName) =>
    Object.assign({ subjectGroup: groupName }, buildDistributionRow(scopedResults.filter((r) => subjectGroupById[String(r.subjectId)] === groupName)))
  );
  const achievementTotalRow = buildDistributionRow(scopedResults);

  return {
    status: "success",
    data: {
      academicYearLabel: currentYear.Year,
      gradeLevelOptions: gradeLevelOptions,
      cards: {
        totalStudents: totalStudents,
        schoolGpax: schoolGpax,
        sem1SubmittedPercent: sem1SubmittedPercent,
        sem2SubmittedPercent: sem2SubmittedPercent,
      },
      gpaxByGradeLevel: gpaxByGradeLevel,
      submissionProgress: {
        sem1: { submitted: sem1Submitted, total: totalPairs, percent: sem1SubmittedPercent },
        sem2: { submitted: sem2Submitted, total: totalPairs, percent: sem2SubmittedPercent },
      },
      achievementBySubjectGroup: achievementRows.map((r) => ({
        subjectGroup: r.subjectGroup,
        avgGradePoint: r.avgGradePoint,
        passPercent: r.passPercent,
        total: r.total,
      })),
      achievementTable: {
        gradeLevels: gradeBuckets,
        rows: achievementRows,
        totalRow: achievementTotalRow,
      },
    },
  };
}

/**
 * หน้าแรกของนายทะเบียน/ผู้ช่วยนายทะเบียน (dashboard.html) — กำกับติดตามความคืบหน้าการบันทึกคะแนนของครูประจำวิชาทุกคน (อ่านอย่างเดียว) — 5 ต.ค. 2569
 * เกณฑ์ "ครบ" ของนักเรียน 1 คน ในวิชา/ห้อง/ภาคเรียนหนึ่ง = มีคะแนนครบทุกช่องเก็บคะแนน (ทุกหน่วย + ปลายภาค) ตามที่ตั้งค่าไว้ใน GradeComponents/GradeSubComponents
 * ดูเฉพาะ "ภาคเรียนปัจจุบันที่เปิดให้บันทึกอยู่" เท่านั้น (ดู getCurrentOpenSemester) ไม่รวมกิจกรรมพัฒนาผู้เรียน (ไม่มีช่องเก็บคะแนนแบบนี้)
 * body.gradeLevel (ไม่บังคับ) : กรองเฉพาะห้องเรียนของระดับชั้นนั้น ถ้าไม่ระบุ = ทุกระดับชั้น
 */
function handleGetRegistrarTeacherProgressOverview(body) {
  const gradeLevelFilter = body.gradeLevel || "";

  const academicYears = getSheetData("AcademicYears");
  const currentYear =
    academicYears.find((y) => y.IsCurrent === true || String(y.IsCurrent).toUpperCase() === "TRUE") ||
    academicYears.slice().sort((a, b) => String(b.Year).localeCompare(String(a.Year)))[0];
  if (!currentYear) {
    return { status: "error", message: "ยังไม่ได้ตั้งค่าปีการศึกษาในระบบ" };
  }
  const currentYearId = currentYear.AcademicYearID;

  const currentSemester = getCurrentOpenSemester(currentYearId);
  if (!currentSemester) {
    return {
      status: "success",
      data: { noOpenSemester: true, academicYearLabel: currentYear.Year, gradeLevelOptions: [], cards: null, rows: [] },
    };
  }

  let classes = getCachedSheetData("Classes", 1800).filter((c) => String(c.AcademicYearID) === String(currentYearId));
  const gradeLevelOptions = Array.from(new Set(classes.map((c) => c.GradeLevel))).sort(
    (a, b) => GRADE_LEVEL_ORDER_ACTIVITY.indexOf(a) - GRADE_LEVEL_ORDER_ACTIVITY.indexOf(b)
  );
  if (gradeLevelFilter) classes = classes.filter((c) => String(c.GradeLevel) === String(gradeLevelFilter));

  if (classes.length === 0) {
    return {
      status: "success",
      data: {
        noOpenSemester: false,
        academicYearLabel: currentYear.Year,
        currentSemester: currentSemester,
        gradeLevelOptions: gradeLevelOptions,
        cards: { totalCombos: 0, completeCombos: 0, inProgressCombos: 0, notStartedCombos: 0, overallPercent: 0 },
        rows: [],
      },
    };
  }

  const classIds = classes.map((c) => String(c.ClassID));
  const classById = {};
  classes.forEach((c) => (classById[String(c.ClassID)] = c));

  const subjects = handleGetSubjects().data;
  const subjectById = {};
  subjects.forEach((s) => (subjectById[String(s.SubjectID)] = s));

  const usersForTeacherName = getCachedSheetData("Users", 300);

  // คู่ "รายวิชา x ห้องเรียน" ทั้งหมดที่ถูกมอบหมายให้สอนจริงในขอบเขตที่เลือก (ไม่รวมกิจกรรมพัฒนาผู้เรียน ซึ่งไม่มีช่องเก็บคะแนนแบบนี้)
  const assignments = getCachedSheetData("TeachingAssignments", 1800).filter(
    (a) =>
      String(a.AcademicYearID) === String(currentYearId) &&
      classIds.indexOf(String(a.ClassID)) !== -1 &&
      subjectById[String(a.SubjectID)] &&
      subjectById[String(a.SubjectID)].SubjectType !== "กิจกรรมพัฒนาผู้เรียน"
  );
  const comboKeys = Array.from(new Set(assignments.map((a) => a.SubjectID + "|" + a.ClassID)));
  const teacherIdsByCombo = {};
  assignments.forEach((a) => {
    const k = a.SubjectID + "|" + a.ClassID;
    if (!teacherIdsByCombo[k]) teacherIdsByCombo[k] = {};
    teacherIdsByCombo[k][String(a.TeacherUserID)] = true;
  });
  const teacherNameById = {};
  usersForTeacherName.forEach((u) => (teacherNameById[String(u.UserID)] = u.FullName));

  // โครงสร้างช่องเก็บคะแนนของภาคเรียนปัจจุบัน อ่านครั้งเดียว ไม่วนอ่านซ้ำต่อคู่วิชา/ห้อง
  const componentsBySubject = {};
  getCachedSheetData("GradeComponents", 1800)
    .filter((c) => String(c.AcademicYearID) === String(currentYearId) && Number(c.Semester) === currentSemester)
    .forEach((c) => {
      const key = String(c.SubjectID);
      if (!componentsBySubject[key]) componentsBySubject[key] = [];
      componentsBySubject[key].push(c);
    });

  const validCells = getValidScoreCellSet();
  const subComponentCountByComponentId = {};
  getCachedSheetData("GradeSubComponents", 1800).forEach((sc) => {
    const key = String(sc.ComponentID);
    subComponentCountByComponentId[key] = (subComponentCountByComponentId[key] || 0) + 1;
  });

  // คะแนนของภาคเรียนปัจจุบันเฉพาะห้องในขอบเขตที่เลือก อ่านครั้งเดียว แล้วจัดกลุ่มตามคู่วิชา/ห้อง
  const scoresByComboKey = {};
  const classIdSet = {};
  classIds.forEach((id) => (classIdSet[id] = true));
  getSheetColumnsData("StudentScores", ["StudentID", "ClassID", "SubjectID", "AcademicYearID", "Semester", "ComponentID", "SubComponentID"])
    .filter(
      (sc) =>
        String(sc.AcademicYearID) === String(currentYearId) &&
        Number(sc.Semester) === currentSemester &&
        classIdSet[String(sc.ClassID)] === true
    )
    .forEach((sc) => {
      const key = sc.SubjectID + "|" + sc.ClassID;
      if (!scoresByComboKey[key]) scoresByComboKey[key] = [];
      scoresByComboKey[key].push(sc);
    });

  const enrollmentsByClassId = {};
  getActiveEnrollments()
    .filter((e) => classIds.indexOf(String(e.ClassID)) !== -1)
    .forEach((e) => {
      const key = String(e.ClassID);
      if (!enrollmentsByClassId[key]) enrollmentsByClassId[key] = [];
      enrollmentsByClassId[key].push(String(e.StudentID));
    });

  const STATUS_PRIORITY = { not_started: 0, in_progress: 1, complete: 2 };

  // วิชา x ห้อง ที่ครูกด "ส่งผลการเรียน" ของภาคเรียนปัจจุบันแล้ว (อ่านครั้งเดียว) — 8 ต.ค. 2569
  const submittedComboSet = {};
  getCachedSheetData("SemesterSubmissions", 1800).forEach((r) => {
    if (String(r.AcademicYearID) === String(currentYearId) && Number(r.Semester) === Number(currentSemester)) {
      submittedComboSet[String(r.SubjectID) + "|" + String(r.ClassID)] = true;
    }
  });

  const rows = comboKeys
    .map((key) => {
      const parts = key.split("|");
      const subjectId = parts[0];
      const classId = parts[1];
      const subject = subjectById[subjectId];
      const cls = classById[classId];
      if (!subject || !cls) return null;

      const studentIds = enrollmentsByClassId[classId] || [];
      const totalStudents = studentIds.length;
      if (totalStudents === 0) return null; // ห้องนี้ยังไม่มีนักเรียนลงทะเบียน ไม่มีอะไรให้ติดตาม

      const components = componentsBySubject[subjectId] || [];
      const expectedPerStudent = components.reduce((sum, c) => {
        if (c.ComponentType === "ปลายภาค") return sum + 1;
        return sum + (subComponentCountByComponentId[String(c.ComponentID)] || 0);
      }, 0);

      const teacherNames = Object.keys(teacherIdsByCombo[key] || {})
        .map((uid) => teacherNameById[uid] || "")
        .filter(Boolean)
        .join(", ");

      let completeCount = 0;
      let totalRecordedCells = 0;

      if (components.length > 0 && expectedPerStudent > 0) {
        const comboScores = scoresByComboKey[subjectId + "|" + classId] || [];
        const recordedSetByStudent = {};
        comboScores.forEach((sc) => {
          const sid = String(sc.StudentID);
          if (!recordedSetByStudent[sid]) recordedSetByStudent[sid] = new Set();
          const cellKey = sc.ComponentID + "|" + (sc.SubComponentID || "");
          if (validCells[cellKey] === true) recordedSetByStudent[sid].add(cellKey); // ไม่นับคะแนนค้างของช่องที่ถูกลบแล้ว
        });
        studentIds.forEach((sid) => {
          const recordedCount = recordedSetByStudent[sid] ? recordedSetByStudent[sid].size : 0;
          totalRecordedCells += recordedCount;
          if (recordedCount >= expectedPerStudent) completeCount++;
        });
      }

      const percent = totalStudents > 0 ? Math.round((completeCount / totalStudents) * 100) : 0;
      const status =
        components.length === 0 || expectedPerStudent === 0 || totalRecordedCells === 0
          ? "not_started"
          : percent === 100
          ? "complete"
          : "in_progress";

      return {
        subjectId: subjectId,
        subjectName: subject.SubjectName,
        subjectGroup: subject.SubjectGroup || "",
        classId: classId,
        className: cls.GradeLevel + "/" + cls.RoomNumber,
        gradeLevel: cls.GradeLevel,
        teacherNames: teacherNames || "ไม่พบข้อมูลครูผู้สอน",
        totalStudents: totalStudents,
        completeCount: completeCount,
        percent: percent,
        status: status,
        submitted: submittedComboSet[subjectId + "|" + classId] === true,
      };
    })
    .filter(Boolean)
    .sort((a, b) => STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status] || a.percent - b.percent || a.className.localeCompare(b.className, "th", { numeric: true }));

  const totalCombos = rows.length;
  const completeCombos = rows.filter((r) => r.status === "complete").length;
  const notStartedCombos = rows.filter((r) => r.status === "not_started").length;
  const inProgressCombos = totalCombos - completeCombos - notStartedCombos;
  const totalStudentsAll = rows.reduce((sum, r) => sum + r.totalStudents, 0);
  const totalCompleteAll = rows.reduce((sum, r) => sum + r.completeCount, 0);
  const overallPercent = totalStudentsAll > 0 ? Math.round((totalCompleteAll / totalStudentsAll) * 100) : 0;

  return {
    status: "success",
    data: {
      noOpenSemester: false,
      academicYearLabel: currentYear.Year,
      currentSemester: currentSemester,
      gradeLevelOptions: gradeLevelOptions,
      cards: {
        totalCombos: totalCombos,
        completeCombos: completeCombos,
        inProgressCombos: inProgressCombos,
        notStartedCombos: notStartedCombos,
        overallPercent: overallPercent,
      },
      rows: rows,
    },
  };
}

/**
 * รายละเอียดเจาะลึกของ 1 คู่ "รายวิชา x ห้องเรียน" สำหรับ Modal "ดูรายละเอียด" ในหน้าแรกนายทะเบียน — 5 ต.ค. 2569
 * คืนรายชื่อนักเรียนที่ยังกรอกคะแนนไม่ครบ พร้อมระบุว่าขาดช่องเก็บคะแนนใดบ้าง (ใช้ภาคเรียนปัจจุบันที่เปิดอยู่เสมอ เหมือนหน้าภาพรวม)
 */
function handleGetTeacherProgressDetail(body) {
  const subjectId = body.subjectId;
  const classId = body.classId;
  if (!subjectId || !classId) {
    return { status: "error", message: "ข้อมูลไม่ครบถ้วน" };
  }

  const academicYears = getSheetData("AcademicYears");
  const currentYear =
    academicYears.find((y) => y.IsCurrent === true || String(y.IsCurrent).toUpperCase() === "TRUE") ||
    academicYears.slice().sort((a, b) => String(b.Year).localeCompare(String(a.Year)))[0];
  if (!currentYear) {
    return { status: "error", message: "ยังไม่ได้ตั้งค่าปีการศึกษาในระบบ" };
  }
  const currentYearId = currentYear.AcademicYearID;

  const currentSemester = getCurrentOpenSemester(currentYearId);
  if (!currentSemester) {
    return { status: "error", message: "ขณะนี้ไม่มีภาคเรียนใดเปิดให้บันทึกคะแนนอยู่" };
  }

  const cls = getCachedSheetData("Classes", 1800).find((c) => String(c.ClassID) === String(classId));
  const subject = handleGetSubjects().data.find((s) => String(s.SubjectID) === String(subjectId));
  if (!cls || !subject) {
    return { status: "error", message: "ไม่พบข้อมูลวิชาหรือห้องเรียนนี้" };
  }

  const components = getCachedSheetData("GradeComponents", 1800)
    .filter(
      (c) =>
        String(c.SubjectID) === String(subjectId) &&
        String(c.AcademicYearID) === String(currentYearId) &&
        Number(c.Semester) === currentSemester
    )
    .sort((a, b) => {
      if (a.ComponentType !== b.ComponentType) return a.ComponentType === "หน่วย" ? -1 : 1;
      return Number(a.ComponentOrder || 0) - Number(b.ComponentOrder || 0);
    });

  if (components.length === 0) {
    return {
      status: "success",
      data: { className: cls.GradeLevel + "/" + cls.RoomNumber, subjectLabel: subjectId + " " + subject.SubjectName, notSetUp: true, missingStudents: [] },
    };
  }

  const subComponentsByComponentId = {};
  getCachedSheetData("GradeSubComponents", 1800).forEach((sc) => {
    const key = String(sc.ComponentID);
    if (!subComponentsByComponentId[key]) subComponentsByComponentId[key] = [];
    subComponentsByComponentId[key].push(sc);
  });

  const enrollments = getActiveEnrollments().filter((e) => String(e.ClassID) === String(classId));
  const allStudents = getCachedSheetData("Students", 1800);
  const scores = getStudentScoresWhere({
    ClassID: classId,
    SubjectID: subjectId,
    AcademicYearID: currentYearId,
    Semester: currentSemester,
  });

  const students = enrollments
    .map((e) => {
      const st = allStudents.find((s) => String(s.StudentID) === String(e.StudentID));
      return {
        studentId: e.StudentID,
        studentNumber: Number(e.StudentNumber) || 0,
        fullName: st ? (st.PrefixName || "") + (st.FirstName || "") + " " + (st.LastName || "") : e.StudentID,
      };
    })
    .sort((a, b) => a.studentNumber - b.studentNumber);

  const missingStudents = [];
  let completeCount = 0;

  students.forEach((st) => {
    const scoresForStudent = scores.filter((sc) => String(sc.StudentID) === String(st.studentId));
    const missingComponents = [];

    components.forEach((c) => {
      const isFinalExam = c.ComponentType === "ปลายภาค";
      const expected = isFinalExam ? 1 : (subComponentsByComponentId[String(c.ComponentID)] || []).length;
      const recorded = isFinalExam
        ? scoresForStudent.filter((sc) => String(sc.ComponentID) === String(c.ComponentID)).length
        : new Set(
            scoresForStudent
              .filter((sc) => String(sc.ComponentID) === String(c.ComponentID))
              .map((sc) => String(sc.SubComponentID))
              // นับเฉพาะช่องที่ยังมีอยู่จริง (ไม่นับคะแนนค้างของช่องที่ถูกลบไปแล้ว)
              .filter((id) => (subComponentsByComponentId[String(c.ComponentID)] || []).some((x) => String(x.SubComponentID) === id))
          ).size;

      if (recorded < expected) {
        missingComponents.push({ componentName: c.ComponentName, recorded: recorded, expected: expected });
      }
    });

    if (missingComponents.length > 0) {
      missingStudents.push({
        studentId: st.studentId,
        studentNumber: st.studentNumber,
        fullName: st.fullName,
        missingComponents: missingComponents,
      });
    } else {
      completeCount++;
    }
  });

  return {
    status: "success",
    data: {
      className: cls.GradeLevel + "/" + cls.RoomNumber,
      subjectLabel: subjectId + " " + subject.SubjectName,
      currentSemester: currentSemester,
      totalStudents: students.length,
      completeCount: completeCount,
      notSetUp: false,
      missingStudents: missingStudents,
    },
  };
}

/**
 * แปลงชื่อระดับชั้นให้เป็นรหัสย่อ สำหรับใช้สร้าง ClassID
 */
function gradeLevelCode(gradeLevel) {
  const map = {
    "อนุบาล 1": "AN1",
    "อนุบาล 2": "AN2",
    "อนุบาล 3": "AN3",
    "ป.1": "P1",
    "ป.2": "P2",
    "ป.3": "P3",
    "ป.4": "P4",
    "ป.5": "P5",
    "ป.6": "P6",
  };
  return map[gradeLevel] || gradeLevel.replace(/\s/g, "");
}

/**
 * ดึงรายการห้องเรียนทั้งหมด
 */
function handleGetClasses() {
  const classes = getSheetData("Classes");
  return { status: "success", data: classes };
}

/**
 * เพิ่มห้องเรียนใหม่ (ClassID สร้างอัตโนมัติจาก ระดับชั้น+ห้องที่+ปีการศึกษา)
 */
function handleAddClass(body) {
  const required = ["gradeLevel", "roomNumber", "academicYearId"];
  for (const field of required) {
    if (!body[field]) {
      return { status: "error", message: "กรุณากรอกข้อมูลให้ครบถ้วน" };
    }
  }

  const classId = "C-" + gradeLevelCode(body.gradeLevel) + "-" + body.roomNumber + "-" + body.academicYearId;

  if (findRowIndexByColumnValue("Classes", "ClassID", classId) !== -1) {
    return { status: "error", message: "มีห้องเรียนนี้อยู่ในระบบแล้ว" };
  }

  const sheet = SS.getSheetByName("Classes");
  sheet.appendRow([
    classId,
    body.gradeLevel,
    body.roomNumber,
    body.academicYearId,
    body.homeroomTeacherUserId || "",
    body.homeroomTeacherUserId2 || "",
    0,
  ]);

  CacheService.getScriptCache().remove("classesPageData");
  invalidateSheetCache("Classes");
  return { status: "success", message: "เพิ่มห้องเรียนเรียบร้อยแล้ว" };
  }

/**
 * แก้ไขห้องเรียน (แก้ได้เฉพาะครูประจำชั้น ไม่ให้แก้ระดับชั้น/ห้องที่/ปีการศึกษา
 * เพราะเป็นส่วนประกอบของ ClassID)
 */
function handleUpdateClass(body) {
  if (!body.classId) {
    return { status: "error", message: "ไม่พบห้องเรียนที่ต้องการแก้ไข" };
  }

  const rowIndex = findRowIndexByColumnValue("Classes", "ClassID", body.classId);
  if (rowIndex === -1) {
    return { status: "error", message: "ไม่พบห้องเรียนนี้ในระบบ" };
  }

  const sheet = SS.getSheetByName("Classes");
  const existing = sheet.getRange(rowIndex, 1, 1, 7).getValues()[0];

  sheet.getRange(rowIndex, 1, 1, 7).setValues([[
    existing[0], // ClassID เดิม
    existing[1], // GradeLevel เดิม
    existing[2], // RoomNumber เดิม
    existing[3], // AcademicYearID เดิม
    body.homeroomTeacherUserId || "",
    body.homeroomTeacherUserId2 || "",
    existing[6], // StudentCount เดิม
  ]]);

  CacheService.getScriptCache().remove("classesPageData");
  invalidateSheetCache("Classes");
  return { status: "success", message: "แก้ไขห้องเรียนเรียบร้อยแล้ว" };
  }

/**
 * ลบห้องเรียน
 */
function handleDeleteClass(body) {
  const classId = typeof body === "object" ? body.classId : body;
  const force = typeof body === "object" && !!body.force;

  if (!classId) {
    return { status: "error", message: "ไม่พบห้องเรียนที่ต้องการลบ" };
  }

  const rowIndex = findRowIndexByColumnValue("Classes", "ClassID", classId);
  if (rowIndex === -1) {
    return { status: "error", message: "ไม่พบห้องเรียนนี้ในระบบ" };
  }

  if (!force) {
    const enrollmentCount = getSheetData("StudentEnrollments").filter((e) => String(e.ClassID) === String(classId)).length;
    const assignmentCount = getSheetData("TeachingAssignments").filter((a) => String(a.ClassID) === String(classId)).length;
    const scoreCount = getStudentScoresWhere({ ClassID: classId }, true);
    const finalResultCount = getSheetData("FinalResults").filter((r) => String(r.ClassID) === String(classId)).length;

    if (enrollmentCount > 0 || assignmentCount > 0 || scoreCount > 0 || finalResultCount > 0) {
      const parts = [];
      if (enrollmentCount > 0) parts.push(`นักเรียนที่ลงทะเบียน ${enrollmentCount} คน`);
      if (assignmentCount > 0) parts.push(`การมอบหมายการสอน ${assignmentCount} รายการ`);
      if (scoreCount > 0) parts.push(`คะแนนที่กรอกไว้แล้ว ${scoreCount} รายการ`);
      if (finalResultCount > 0) parts.push(`ผลการเรียนที่ตัดสินแล้ว ${finalResultCount} รายการ`);

      return {
        status: "confirm_required",
        message: `ห้องเรียนนี้มี${parts.join(", ")} ผูกอยู่ หากลบห้องนี้ ข้อมูลดังกล่าวจะไม่ถูกลบไปด้วย แต่จะกลายเป็นข้อมูลที่ไม่มีห้องเรียนอ้างอิงอยู่ ต้องการดำเนินการลบต่อหรือไม่`,
      };
    }
  }

  SS.getSheetByName("Classes").deleteRow(rowIndex);

  CacheService.getScriptCache().remove("classesPageData");
  invalidateSheetCache("Classes");
  return { status: "success", message: "ลบห้องเรียนเรียบร้อยแล้ว" };
  }



function handleGetClassesPageData() {
  const cache = CacheService.getScriptCache();
  const cached = cache.get("classesPageData");
  if (cached) {
    return { status: "success", data: JSON.parse(cached) };
  }

  const academicYears = getSheetData("AcademicYears");
  academicYears.sort((a, b) => String(b.Year).localeCompare(String(a.Year)));

  const users = getCachedSheetData("Users", 300);
  const userRoles = getCachedSheetData("UserRoles", 300);
  const homeroomUserIds = userRoles.filter((r) => r.RoleType === "HOMEROOM_TEACHER").map((r) => r.UserID);
  const homeroomTeachers = users
    .filter((u) => homeroomUserIds.indexOf(u.UserID) !== -1)
    .map((u) => ({ userId: u.UserID, fullName: u.FullName, position: u.Position }));

  // จำนวนนักเรียนในห้อง นับเฉพาะนักเรียนที่ "กำลังศึกษา" (ไม่ใช้ค่า StudentCount ที่เก็บไว้ในชีต เพราะไม่ตามการเปลี่ยนสถานะนักเรียน)
  const activeCountByClass = {};
  getActiveEnrollments().forEach((e) => {
    const k = String(e.ClassID);
    activeCountByClass[k] = (activeCountByClass[k] || 0) + 1;
  });
  const classes = getCachedSheetData("Classes", 1800).map((c) =>
    Object.assign({}, c, { StudentCount: activeCountByClass[String(c.ClassID)] || 0 })
  );

  const data = { academicYears, homeroomTeachers, classes };
  cache.put("classesPageData", JSON.stringify(data), 120); // แคชสั้นกว่ารายวิชา เพราะ StudentCount เปลี่ยนบ่อยกว่า
  return { status: "success", data };
}


function handleGetEnrollmentsByClass(classId) {
  const enrollments = getSheetData("StudentEnrollments").filter((e) => String(e.ClassID) === String(classId));
  const students = getSheetData("Students");

  const merged = enrollments.map((e) => {
    const s = students.find((st) => String(st.StudentID) === String(e.StudentID)) || {};
    return {
      enrollmentId: e.EnrollmentID,
      studentId: e.StudentID,
      studentNumber: e.StudentNumber,
      fullName: (s.PrefixName || "") + (s.FirstName || "") + " " + (s.LastName || ""),
      status: s.Status || "",
    };
  });

  merged.sort((a, b) => Number(a.studentNumber) - Number(b.studentNumber));
  return { status: "success", data: merged };
}


function handleGetEnrollmentsPageData() {
  const academicYears = getSheetData("AcademicYears");
  academicYears.sort((a, b) => String(b.Year).localeCompare(String(a.Year)));

  const classes = getCachedSheetData("Classes", 1800);

  return { status: "success", data: { academicYears, classes } };
}


/**
 * สถิติจำนวนนักเรียนที่จัดเข้าห้องแล้ว ของปีการศึกษาปัจจุบัน แยกรายห้อง (รวม/ชาย/หญิง) — 20 ธ.ค. 2569
 * นับเฉพาะนักเรียนที่ "กำลังศึกษา" ตามกติกาเดียวกับการ์ดสรุป/จำนวนนักเรียนในห้องของระบบ (อ่านอย่างเดียว)
 * หน้าเว็บนำไปรวมเป็นระดับ (ปฐมวัย/ประถมศึกษา) และสายชั้นเอง
 */
function handleGetEnrollmentStats() {
  const years = getSheetData("AcademicYears");
  const current = years.find((y) => y.IsCurrent === true || String(y.IsCurrent).toUpperCase() === "TRUE");
  if (!current) return { status: "error", message: "ยังไม่ได้ตั้งปีการศึกษาปัจจุบัน" };
  const yearId = String(current.AcademicYearID);

  const studentById = {};
  getSheetData("Students").forEach((s) => (studentById[String(s.StudentID)] = s));

  const byClass = {};
  const classes = getSheetData("Classes")
    .filter((c) => String(c.AcademicYearID) === yearId)
    .map((c) => {
      const row = { classId: String(c.ClassID), gradeLevel: c.GradeLevel, roomNumber: c.RoomNumber, total: 0, male: 0, female: 0 };
      byClass[row.classId] = row;
      return row;
    });

  getSheetData("StudentEnrollments").forEach((e) => {
    if (String(e.AcademicYearID) !== yearId) return;
    const row = byClass[String(e.ClassID)];
    const st = studentById[String(e.StudentID)];
    if (!row || !isActiveStudentRow(st)) return;
    row.total++;
    if (st.Gender === "ชาย") row.male++;
    else if (st.Gender === "หญิง") row.female++;
  });

  return { status: "success", data: { year: current.Year, academicYearId: yearId, classes: classes } };
}

function handleGetAvailableStudents(academicYearId) {
  const enrollments = getSheetData("StudentEnrollments").filter(
    (e) => String(e.AcademicYearID) === String(academicYearId)
  );
  const enrolledIds = enrollments.map((e) => String(e.StudentID));

  const students = getSheetData("Students").filter(
    (s) => isActiveStudentRow(s) && enrolledIds.indexOf(String(s.StudentID)) === -1
  );

  const sanitized = students.map((s) => ({
    studentId: s.StudentID,
    fullName: (s.PrefixName || "") + (s.FirstName || "") + " " + (s.LastName || ""),
    status: s.Status || "",
  }));

  return { status: "success", data: sanitized };
}



function handleAddEnrollment(body) {
  if (!body.studentId || !body.classId || !body.academicYearId || !body.studentNumber) {
    return { status: "error", message: "กรุณาเลือกนักเรียนและระบุเลขที่ให้ครบถ้วน" };
  }

  const lock = LockService.getScriptLock();
  const gotLock = lock.tryLock(20000);
  if (!gotLock) {
    return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  }

  try {
    const sheet = SS.getSheetByName("StudentEnrollments");
    const enrollments = getSheetData("StudentEnrollments");

    const dupStudentYear = enrollments.some(
      (e) => String(e.StudentID) === String(body.studentId) && String(e.AcademicYearID) === String(body.academicYearId)
    );
    if (dupStudentYear) {
      return { status: "error", message: "นักเรียนคนนี้ถูกจัดเข้าห้องเรียนในปีการศึกษานี้แล้ว" };
    }

    const dupNumber = enrollments.some(
      (e) => String(e.ClassID) === String(body.classId) && String(e.StudentNumber) === String(body.studentNumber)
    );
    if (dupNumber) {
      return { status: "error", message: "เลขที่นี้มีนักเรียนคนอื่นใช้อยู่แล้วในห้องนี้" };
    }

    const enrollmentId = "ENR-" + new Date().getTime();
    sheet.appendRow([enrollmentId, body.studentId, body.classId, body.academicYearId, body.studentNumber]);

    adjustClassStudentCount(body.classId, 1);

    invalidateSheetCache("StudentEnrollments");
    return { status: "success", message: "เพิ่มนักเรียนเข้าห้องเรียนสำเร็จ" };
  } finally {
    lock.releaseLock();
  }
}


function handleAddEnrollmentsBulk(body) {
  if (!body.studentIds || !Array.isArray(body.studentIds) || body.studentIds.length === 0 || !body.classId || !body.academicYearId) {
    return { status: "error", message: "กรุณาเลือกนักเรียนอย่างน้อย 1 คน" };
  }

  const lock = LockService.getScriptLock();
  const gotLock = lock.tryLock(20000);
  if (!gotLock) {
    return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  }

  try {
    const sheet = SS.getSheetByName("StudentEnrollments");
    const enrollments = getSheetData("StudentEnrollments");

    // กันข้อมูลซ้ำ: ตัดคนที่ถูกจัดห้องในปีนี้ไปแล้วออก (เผื่อเปิดโมดัลค้างไว้)
    const alreadyEnrolledIds = enrollments
      .filter((e) => String(e.AcademicYearID) === String(body.academicYearId))
      .map((e) => String(e.StudentID));

    let selectedIds = body.studentIds.filter((id) => alreadyEnrolledIds.indexOf(String(id)) === -1);

    if (selectedIds.length === 0) {
      return { status: "error", message: "นักเรียนที่เลือกถูกจัดเข้าห้องเรียนในปีการศึกษานี้ไปแล้วทั้งหมด" };
    }

    // เรียงลำดับตามเลขประจำตัวนักเรียนจากน้อยไปมาก
    selectedIds.sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }));

    // หาเลขที่เริ่มต้น = เลขที่มากสุดในห้องนี้ + 1
    const currentNumbersInClass = enrollments
      .filter((e) => String(e.ClassID) === String(body.classId))
      .map((e) => Number(e.StudentNumber) || 0);
    let nextNumber = currentNumbersInClass.length > 0 ? Math.max(...currentNumbersInClass) + 1 : 1;

    selectedIds.forEach((studentId) => {
      const enrollmentId = "ENR-" + new Date().getTime() + "-" + studentId;
      sheet.appendRow([enrollmentId, studentId, body.classId, body.academicYearId, nextNumber]);
      nextNumber++;
    });

    adjustClassStudentCount(body.classId, selectedIds.length);

    invalidateSheetCache("StudentEnrollments");
    return { status: "success", message: `เพิ่มนักเรียนเข้าห้องเรียนสำเร็จ ${selectedIds.length} คน` };
  } finally {
    lock.releaseLock();
  }
}

function handleUpdateEnrollmentNumber(body) {
  if (!body.enrollmentId || !body.studentNumber) {
    return { status: "error", message: "ข้อมูลไม่ครบถ้วน" };
  }

  const lock = LockService.getScriptLock();
  const gotLock = lock.tryLock(20000);
  if (!gotLock) {
    return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  }

  try {
    const enrollments = getSheetData("StudentEnrollments");
    const target = enrollments.find((e) => String(e.EnrollmentID) === String(body.enrollmentId));
    if (!target) {
      return { status: "error", message: "ไม่พบข้อมูลการลงทะเบียนนี้" };
    }

    const dupNumber = enrollments.some(
      (e) =>
        String(e.ClassID) === String(target.ClassID) &&
        String(e.StudentNumber) === String(body.studentNumber) &&
        String(e.EnrollmentID) !== String(body.enrollmentId)
    );
    if (dupNumber) {
      return { status: "error", message: "เลขที่นี้มีนักเรียนคนอื่นใช้อยู่แล้วในห้องนี้" };
    }

    const rowIndex = findRowIndexByColumnValue("StudentEnrollments", "EnrollmentID", body.enrollmentId);
    if (rowIndex === -1) {
      return { status: "error", message: "ไม่พบข้อมูลการลงทะเบียนนี้" };
    }

    SS.getSheetByName("StudentEnrollments").getRange(rowIndex, 5).setValue(body.studentNumber);
    invalidateSheetCache("StudentEnrollments");
    return { status: "success", message: "แก้ไขเลขที่สำเร็จ" };
  } finally {
    lock.releaseLock();
  }
}

function handleDeleteEnrollment(enrollmentId) {
  const lock = LockService.getScriptLock();
  const gotLock = lock.tryLock(20000);
  if (!gotLock) {
    return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  }

  try {
    const enrollments = getSheetData("StudentEnrollments");
    const target = enrollments.find((e) => String(e.EnrollmentID) === String(enrollmentId));
    if (!target) {
      return { status: "error", message: "ไม่พบข้อมูลการลงทะเบียนนี้" };
    }

    const rowIndex = findRowIndexByColumnValue("StudentEnrollments", "EnrollmentID", enrollmentId);
    if (rowIndex === -1) {
      return { status: "error", message: "ไม่พบข้อมูลการลงทะเบียนนี้" };
    }

    SS.getSheetByName("StudentEnrollments").deleteRow(rowIndex);
    adjustClassStudentCount(target.ClassID, -1);

    invalidateSheetCache("StudentEnrollments");
    return { status: "success", message: "นำนักเรียนออกจากห้องเรียนสำเร็จ" };
  } finally {
    lock.releaseLock();
  }
}

/**
 * ปรับจำนวนนักเรียนในห้อง (StudentCount) ขึ้น/ลง
 * ฟังก์ชันนี้ไม่มี LockService ของตัวเอง เพราะถูกเรียกใช้จากภายในฟังก์ชันที่ถือ Lock ไว้อยู่แล้วเสมอ
 * (handleAddEnrollment, handleAddEnrollmentsBulk, handleDeleteEnrollment) ห้ามเรียกใช้นอกเหนือจาก
 * ภายใต้ Lock เพราะจะเสี่ยงต่อการอ่าน/เขียนค่าทับกันเมื่อมีการลงทะเบียนพร้อมกันหลายคำขอ
 */
function adjustClassStudentCount(classId, delta) {
  const rowIndex = findRowIndexByColumnValue("Classes", "ClassID", classId);
  if (rowIndex === -1) return;

  const sheet = SS.getSheetByName("Classes");
  const currentCount = Number(sheet.getRange(rowIndex, 7).getValue()) || 0;
  const newCount = Math.max(0, currentCount + delta);
  sheet.getRange(rowIndex, 7).setValue(newCount);
  CacheService.getScriptCache().remove("classesPageData");
  invalidateSheetCache("Classes");
}


function handleGetTeachingAssignmentsPageData() {
  const academicYears = getSheetData("AcademicYears");
  academicYears.sort((a, b) => String(b.Year).localeCompare(String(a.Year)));

  const classes = getCachedSheetData("Classes", 1800);
  const subjects = handleGetSubjects().data;

  const users = getCachedSheetData("Users", 300);
  const userRoles = getCachedSheetData("UserRoles", 300);
  const subjectTeacherUserIds = userRoles
    .filter((r) => r.RoleType === "SUBJECT_TEACHER")
    .map((r) => r.UserID);
  const teachers = users
    .filter((u) => subjectTeacherUserIds.indexOf(u.UserID) !== -1)
    .map((u) => ({ userId: u.UserID, fullName: u.FullName, position: u.Position }));

  const assignments = getSheetData("TeachingAssignments");

  return {
    status: "success",
    data: { academicYears, classes, subjects, teachers, assignments },
  };
}

function handleAddTeachingAssignment(body) {
  const classId = body.classId;
  const subjectId = body.subjectId;
  const academicYearId = body.academicYearId;
  const teacherUserId = body.teacherUserId;

  if (!classId || !subjectId || !academicYearId || !teacherUserId) {
    return { status: "error", message: "กรุณาระบุข้อมูลให้ครบถ้วน" };
  }

  // ล็อกกันข้อมูลชนกันตอนมีการมอบหมายการสอนพร้อมกันหลายรายการ (เช่น เพิ่มครูสอนวิชาเดียวกันพร้อมกัน)
  // และกันแคช TeachingAssignments ที่ครูประจำวิชาใช้ตรวจสอบสิทธิ์ทุก request ไม่ตรงกับข้อมูลจริง
  const lock = LockService.getScriptLock();
  const gotLock = lock.tryLock(20000);
  if (!gotLock) {
    return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  }

  try {
    const assignments = getSheetData("TeachingAssignments");

    const sameGroup = assignments.filter(
      (a) =>
        String(a.ClassID) === String(classId) &&
        String(a.SubjectID) === String(subjectId) &&
        String(a.AcademicYearID) === String(academicYearId)
    );

    const duplicate = sameGroup.find((a) => String(a.TeacherUserID) === String(teacherUserId));
    if (duplicate) {
      return { status: "error", message: "ครูคนนี้ถูกมอบหมายให้สอนวิชานี้ในห้องนี้อยู่แล้ว" };
    }

    if (sameGroup.length >= 4) {
      return { status: "error", message: "วิชานี้ในห้องนี้มีครูผู้สอนครบ 4 คนแล้ว" };
    }

    let maxNum = 0;
    assignments.forEach((a) => {
      const match = String(a.TeachingAssignmentID).match(/^TA(\d+)$/);
      if (match) {
        const n = parseInt(match[1], 10);
        if (n > maxNum) maxNum = n;
      }
    });
    const newId = "TA" + String(maxNum + 1).padStart(4, "0");

    SS.getSheetByName("TeachingAssignments").appendRow([newId, academicYearId, classId, subjectId, teacherUserId]);
    invalidateSheetCache("TeachingAssignments");

    return { status: "success", data: { teachingAssignmentId: newId } };
  } finally {
    lock.releaseLock();
  }
}

/**
 * เพิ่มมอบหมายการสอนหลายห้องพร้อมกันในครั้งเดียว (ครู 1 คน + วิชา 1 วิชา + ห้องที่สอนหลายห้อง)
 * ตรวจสอบฝั่ง Server ครบทุกเงื่อนไข ไม่พึ่งพาการกรองข้อมูลจากฝั่งเว็บอย่างเดียว:
 * - ห้องเรียนต้องมีอยู่จริงและอยู่ในปีการศึกษาที่ระบุ
 * - ระดับชั้นของห้องต้องตรงกับระดับชั้นของวิชา
 * - ไม่ซ้ำกับที่มอบหมายไว้แล้ว และไม่เกิน 4 คนต่อวิชา/ห้อง
 * ห้องที่ไม่ผ่านเงื่อนไขจะถูกข้าม (ไม่ทำให้ทั้งคำขอ error) พร้อมแจ้งเหตุผลกลับไปให้ผู้ใช้เห็น
 */
function handleAddTeachingAssignmentsBulk(body) {
  const academicYearId = body.academicYearId;
  const subjectId = body.subjectId;
  const teacherUserId = body.teacherUserId;
  const classIds = body.classIds;

  if (!academicYearId || !subjectId || !teacherUserId || !Array.isArray(classIds) || classIds.length === 0) {
    return { status: "error", message: "กรุณาระบุครู วิชา และห้องที่สอนให้ครบถ้วน" };
  }

  const lock = LockService.getScriptLock();
  const gotLock = lock.tryLock(20000);
  if (!gotLock) {
    return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  }

  try {
    const subjects = getSheetData("Subjects");
    const subject = subjects.find((s) => String(s.SubjectID) === String(subjectId));
    if (!subject) {
      return { status: "error", message: "ไม่พบวิชานี้ในระบบ" };
    }

    const classes = getSheetData("Classes");
    const assignments = getSheetData("TeachingAssignments");

    let maxNum = 0;
    assignments.forEach((a) => {
      const match = String(a.TeachingAssignmentID).match(/^TA(\d+)$/);
      if (match) {
        const n = parseInt(match[1], 10);
        if (n > maxNum) maxNum = n;
      }
    });

    const newRows = [];
    const skipped = [];
    const addedCountByClass = {}; // กันกรณีห้องเดียวกันถูกส่งซ้ำมาในคำขอเดียว

    classIds.forEach((classId) => {
      const cls = classes.find((c) => String(c.ClassID) === String(classId));

      if (!cls || String(cls.AcademicYearID) !== String(academicYearId)) {
        skipped.push(classId + " (ไม่พบห้องเรียนนี้ในปีการศึกษาที่ระบุ)");
        return;
      }
      if (String(cls.GradeLevel) !== String(subject.GradeLevel)) {
        skipped.push(`${cls.GradeLevel}/${cls.RoomNumber} (ระดับชั้นไม่ตรงกับวิชา)`);
        return;
      }

      const sameGroup = assignments.filter(
        (a) =>
          String(a.ClassID) === String(classId) &&
          String(a.SubjectID) === String(subjectId) &&
          String(a.AcademicYearID) === String(academicYearId)
      );

      if (sameGroup.some((a) => String(a.TeacherUserID) === String(teacherUserId))) {
        skipped.push(`${cls.GradeLevel}/${cls.RoomNumber} (ครูคนนี้ถูกมอบหมายไว้แล้ว)`);
        return;
      }

      const currentCount = sameGroup.length + (addedCountByClass[classId] || 0);
      if (currentCount >= 4) {
        skipped.push(`${cls.GradeLevel}/${cls.RoomNumber} (มีครูผู้สอนครบ 4 คนแล้ว)`);
        return;
      }

      maxNum += 1;
      const newId = "TA" + String(maxNum).padStart(4, "0");
      newRows.push([newId, academicYearId, classId, subjectId, teacherUserId]);
      addedCountByClass[classId] = currentCount + 1;
    });

    if (newRows.length > 0) {
      const sheet = SS.getSheetByName("TeachingAssignments");
      const lastRow = sheet.getLastRow();
      sheet.getRange(lastRow + 1, 1, newRows.length, 5).setValues(newRows);
      invalidateSheetCache("TeachingAssignments");
    }

    const message =
      newRows.length > 0
        ? `มอบหมายสำเร็จ ${newRows.length} ห้อง` + (skipped.length > 0 ? ` (ข้าม ${skipped.length} ห้อง: ${skipped.join(", ")})` : "")
        : `ไม่สามารถมอบหมายห้องใดได้เลย: ${skipped.join(", ")}`;

    return {
      status: newRows.length > 0 ? "success" : "error",
      message: message,
      data: { addedCount: newRows.length, skipped: skipped },
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * นำมอบหมายการสอนออก
 * ถ้าวิชา/ห้อง/ปีนี้มีคะแนนที่กรอกไว้แล้ว (StudentScores) จะยังไม่ลบทันที แต่ตอบกลับ status "confirm_required"
 * พร้อมข้อความเตือนจำนวนคะแนนที่พบ ให้ฝั่งเว็บถามยืนยันอีกครั้งก่อนส่งซ้ำพร้อม force: true
 * (ข้อมูลคะแนนจะไม่ถูกลบไปด้วย เพียงแต่ครูจะเข้าถึงไม่ได้จนกว่าจะมอบหมายให้ใหม่)
 */
/**
 * แก้ไขข้อมูลมอบหมายการสอนที่มีอยู่แล้ว (เปลี่ยนครู/วิชา/ห้อง/ปีการศึกษาของแถวเดิมได้)
 * body: { teachingAssignmentId, academicYearId, classId, subjectId, teacherUserId, force }
 * - ถ้าเปลี่ยนวิชา/ห้อง/ปีการศึกษาไปจากเดิม และของเดิมมีคะแนนกรอกไว้แล้ว ต้องส่ง force:true มายืนยันอีกครั้ง
 *   (คะแนนอ้างอิงตาม ClassID/SubjectID/AcademicYearID ไม่ใช่ TeachingAssignmentID
 *    เปลี่ยนแล้วจะเข้าถึงคะแนนชุดเดิมไม่ได้ทันที แต่ข้อมูลคะแนนจะไม่ถูกลบ)
 */
function handleUpdateTeachingAssignment(body) {
  const teachingAssignmentId = body.teachingAssignmentId;
  const academicYearId = body.academicYearId;
  const classId = body.classId;
  const subjectId = body.subjectId;
  const teacherUserId = body.teacherUserId;
  const force = !!body.force;

  if (!teachingAssignmentId || !academicYearId || !classId || !subjectId || !teacherUserId) {
    return { status: "error", message: "กรุณาระบุข้อมูลให้ครบถ้วน" };
  }

  const lock = LockService.getScriptLock();
  const gotLock = lock.tryLock(20000);
  if (!gotLock) {
    return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  }

  try {
    const assignments = getSheetData("TeachingAssignments");
    const original = assignments.find((a) => String(a.TeachingAssignmentID) === String(teachingAssignmentId));
    if (!original) {
      return { status: "error", message: "ไม่พบข้อมูลมอบหมายการสอนนี้" };
    }

    const classes = getSheetData("Classes");
    const cls = classes.find((c) => String(c.ClassID) === String(classId));
    if (!cls || String(cls.AcademicYearID) !== String(academicYearId)) {
      return { status: "error", message: "ไม่พบห้องเรียนนี้ในปีการศึกษาที่ระบุ" };
    }

    const subjects = getSheetData("Subjects");
    const subject = subjects.find((s) => String(s.SubjectID) === String(subjectId));
    if (!subject) {
      return { status: "error", message: "ไม่พบวิชานี้ในระบบ" };
    }
    if (String(cls.GradeLevel) !== String(subject.GradeLevel)) {
      return { status: "error", message: "ระดับชั้นของห้องเรียนไม่ตรงกับวิชาที่เลือก" };
    }

    const sameGroup = assignments.filter(
      (a) =>
        String(a.TeachingAssignmentID) !== String(teachingAssignmentId) &&
        String(a.ClassID) === String(classId) &&
        String(a.SubjectID) === String(subjectId) &&
        String(a.AcademicYearID) === String(academicYearId)
    );
    if (sameGroup.some((a) => String(a.TeacherUserID) === String(teacherUserId))) {
      return { status: "error", message: "ครูคนนี้ถูกมอบหมายไว้แล้วสำหรับวิชา/ห้องนี้" };
    }
    if (sameGroup.length >= 4) {
      return { status: "error", message: "ห้องเรียนนี้มีครูผู้สอนวิชานี้ครบ 4 คนแล้ว" };
    }

    const scopeChanged =
      String(original.ClassID) !== String(classId) ||
      String(original.SubjectID) !== String(subjectId) ||
      String(original.AcademicYearID) !== String(academicYearId);

    if (scopeChanged && !force) {
      const scoreCount = getStudentScoresWhere(
        { ClassID: original.ClassID, SubjectID: original.SubjectID, AcademicYearID: original.AcademicYearID },
        true
      );

      if (scoreCount > 0) {
        return {
          status: "confirm_required",
          message: `วิชา/ห้องเดิมมีคะแนนที่กรอกไว้แล้ว ${scoreCount} รายการ หากเปลี่ยนวิชา/ห้อง/ปีการศึกษา จะเข้าถึงคะแนนชุดเดิมไม่ได้ทันที (ข้อมูลจะไม่ถูกลบ จะกลับมาเห็นได้ถ้ามอบหมายกลับค่าเดิมอีกครั้ง) ต้องการดำเนินการต่อหรือไม่`,
        };
      }
    }

    const rowIndex = findRowIndexByColumnValue("TeachingAssignments", "TeachingAssignmentID", teachingAssignmentId);
    if (rowIndex === -1) {
      return { status: "error", message: "ไม่พบข้อมูลมอบหมายการสอนนี้" };
    }

    SS.getSheetByName("TeachingAssignments")
      .getRange(rowIndex, 1, 1, 5)
      .setValues([[teachingAssignmentId, academicYearId, classId, subjectId, teacherUserId]]);

    invalidateSheetCache("TeachingAssignments");
    return { status: "success", message: "บันทึกการแก้ไขเรียบร้อยแล้ว" };
  } finally {
    lock.releaseLock();
  }
}

function handleDeleteTeachingAssignment(body) {
  const teachingAssignmentId = body.teachingAssignmentId;
  const force = !!body.force;

  if (!teachingAssignmentId) {
    return { status: "error", message: "ไม่พบข้อมูลมอบหมายการสอนนี้" };
  }

  const lock = LockService.getScriptLock();
  const gotLock = lock.tryLock(20000);
  if (!gotLock) {
    return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  }

  try {
    const assignments = getSheetData("TeachingAssignments");
    const target = assignments.find((a) => String(a.TeachingAssignmentID) === String(teachingAssignmentId));

    if (!target) {
      return { status: "error", message: "ไม่พบข้อมูลมอบหมายการสอนนี้" };
    }

    if (!force) {
      const scoreCount = getStudentScoresWhere(
        { ClassID: target.ClassID, SubjectID: target.SubjectID, AcademicYearID: target.AcademicYearID },
        true
      );

      if (scoreCount > 0) {
        return {
          status: "confirm_required",
          message: `วิชา/ห้องนี้มีคะแนนที่กรอกไว้แล้ว ${scoreCount} รายการ หากนำครูออก จะเข้าถึงคะแนนเหล่านี้ไม่ได้ทันที (ข้อมูลจะไม่ถูกลบ จะกลับมาเห็นได้ถ้ามอบหมายให้ใหม่อีกครั้ง) ต้องการดำเนินการต่อหรือไม่`,
        };
      }
    }

    const rowIndex = findRowIndexByColumnValue("TeachingAssignments", "TeachingAssignmentID", teachingAssignmentId);
    if (rowIndex === -1) {
      return { status: "error", message: "ไม่พบข้อมูลมอบหมายการสอนนี้" };
    }

    SS.getSheetByName("TeachingAssignments").deleteRow(rowIndex);
    invalidateSheetCache("TeachingAssignments");
    return { status: "success" };
  } finally {
    lock.releaseLock();
  }
}


function handleGetTeacherSubjectsPageData(userId) {
  // ใช้ข้อมูลปีการศึกษา/รายวิชาที่แคชไว้แล้วจาก handleGetAcademicYears()/handleGetSubjects() แทนการอ่านทั้งชีตซ้ำ
  const academicYears = handleGetAcademicYears().data;

  const myAssignments = getCachedSheetData("TeachingAssignments", 1800).filter(
    (a) => String(a.TeacherUserID) === String(userId)
  );

  const classes = getSheetData("Classes");
  const subjects = handleGetSubjects().data;

  const assignments = myAssignments.map((a) => {
    const cls = classes.find((c) => String(c.ClassID) === String(a.ClassID));
    const subj = subjects.find((s) => String(s.SubjectID) === String(a.SubjectID));
    return {
      teachingAssignmentId: a.TeachingAssignmentID,
      academicYearId: a.AcademicYearID,
      classId: a.ClassID,
      className: cls ? cls.GradeLevel + "/" + cls.RoomNumber : a.ClassID,
      subjectId: a.SubjectID,
      subjectName: subj ? subj.SubjectName : a.SubjectID,
    };
  });

  return {
    status: "success",
    data: { academicYears, assignments },
  };
}

/**
 * ดึงโครงสร้างการเก็บคะแนน (หน่วย + ปลายภาค) ของวิชา/ปีการศึกษา/ภาคเรียนที่ระบุ
 * ถ้ายังไม่เคยตั้งค่ามาก่อน จะสร้างค่าเริ่มต้นให้อัตโนมัติ (4 หน่วย + ปลายภาค)
 * ต้องเป็นครูที่ได้รับมอบหมายให้สอนวิชานี้ในปีการศึกษานี้เท่านั้นจึงจะเข้าถึงได้
 */
function handleGetGradeSetup(body) {
  const subjectId = body.subjectId;
  const academicYearId = body.academicYearId;
  const semester = Number(body.semester);

  if (!isAssignedToTeach(body.userId, subjectId, academicYearId)) {
    return { status: "error", message: "คุณไม่มีสิทธิ์เข้าถึงข้อมูลวิชานี้" };
  }

  const sheet = SS.getSheetByName("GradeComponents");
  let components = getCachedSheetData("GradeComponents", 1800).filter(
    (c) =>
      String(c.SubjectID) === String(subjectId) &&
      String(c.AcademicYearID) === String(academicYearId) &&
      Number(c.Semester) === semester
  );

  if (components.length === 0) {
    // ล็อกกันไม่ให้สร้างชุดค่าเริ่มต้น (4 หน่วย + ปลายภาค) ซ้ำซ้อน กรณีเปิดหลายหน้าพร้อมกัน
    // (บันทึกคะแนน/ตัดสินผลการเรียน/ออกรายงาน ต่างก็เรียกฟังก์ชันนี้ และอาจมาถึงพร้อมกันในครั้งแรกที่ยังไม่เคยตั้งค่า)
    const lock = LockService.getScriptLock();
    const gotLock = lock.tryLock(20000);
    if (!gotLock) {
      return { status: "error", message: "ขณะนี้มีผู้ใช้งานเข้าถึงข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
    }

    try {
      // เช็คซ้ำอีกครั้งด้วยข้อมูลสดหลังได้ล็อกแล้ว เผื่อมีคำขออื่นสร้างข้อมูลเสร็จไปก่อนระหว่างที่รอคิว
      components = getSheetData("GradeComponents").filter(
        (c) =>
          String(c.SubjectID) === String(subjectId) &&
          String(c.AcademicYearID) === String(academicYearId) &&
          Number(c.Semester) === semester
      );

      if (components.length === 0) {
        const startOrder = semester === 1 ? 1 : 5;
        const allComponents = getSheetData("GradeComponents");
        let maxNum = 0;
        allComponents.forEach((c) => {
          const match = String(c.ComponentID).match(/^GC(\d+)$/);
          if (match) {
            const n = parseInt(match[1], 10);
            if (n > maxNum) maxNum = n;
          }
        });

        for (let i = 0; i < 4; i++) {
          maxNum++;
          const order = startOrder + i;
          sheet.appendRow([
            "GC" + String(maxNum).padStart(5, "0"),
            academicYearId,
            subjectId,
            semester,
            "หน่วย",
            order,
            "หน่วยที่ " + order,
            10,
          ]);
        }
        maxNum++;
        sheet.appendRow([
          "GC" + String(maxNum).padStart(5, "0"),
          academicYearId,
          subjectId,
          semester,
          "ปลายภาค",
          "",
          "ปลายภาคเรียนที่ " + semester,
          30,
        ]);

        invalidateSheetCache("GradeComponents");

        components = getSheetData("GradeComponents").filter(
          (c) =>
            String(c.SubjectID) === String(subjectId) &&
            String(c.AcademicYearID) === String(academicYearId) &&
            Number(c.Semester) === semester
        );
      }
    } finally {
      lock.releaseLock();
    }
  }

  const subComponents = getCachedSheetData("GradeSubComponents", 1800);

  const componentsWithSub = components
    .sort((a, b) => {
      if (a.ComponentType !== b.ComponentType) return a.ComponentType === "หน่วย" ? -1 : 1;
      return Number(a.ComponentOrder || 0) - Number(b.ComponentOrder || 0);
    })
    .map((c) => ({
      componentId: c.ComponentID,
      componentType: c.ComponentType,
      componentOrder: c.ComponentOrder,
      componentName: c.ComponentName,
      maxScore: c.MaxScore,
      subComponents: subComponents
        .filter((sc) => String(sc.ComponentID) === String(c.ComponentID))
        .sort((a, b) => Number(a.OrderIndex || 0) - Number(b.OrderIndex || 0))
        .map((sc) => ({
          subComponentId: sc.SubComponentID,
          subComponentName: sc.SubComponentName,
          maxScore: sc.MaxScore,
        })),
    }));

  return { status: "success", data: componentsWithSub };
}

/**
 * เพิ่มช่องเก็บคะแนนย่อยในหน่วยที่ระบุ ต้องเป็นครูที่สอนวิชานี้จริงเท่านั้น
 */
function handleAddGradeSubComponent(body) {
  const componentId = body.componentId;
  const subComponentName = String(body.subComponentName || "").trim();
  const maxScore = 10;

  if (!subComponentName) {
    return { status: "error", message: "กรุณาระบุชื่อช่องเก็บคะแนน" };
  }

  const component = getSheetData("GradeComponents").find((c) => String(c.ComponentID) === String(componentId));
  if (!component) {
    return { status: "error", message: "ไม่พบหน่วยการเรียนรู้นี้" };
  }
  if (!isAssignedToTeach(body.userId, component.SubjectID, component.AcademicYearID)) {
    return { status: "error", message: "คุณไม่มีสิทธิ์แก้ไขข้อมูลวิชานี้" };
  }

  // ห้ามแก้โครงสร้างช่องเก็บคะแนน (เพิ่ม/ลบ) ถ้าภาคเรียนนี้ของวิชานี้มีห้องใดห้องหนึ่ง "ส่งผลการเรียน" ไปแล้ว
  // (GradeComponents/GradeSubComponents ใช้ร่วมกันทุกห้องของวิชา/ปี/ภาคเรียนเดียวกัน ไม่ได้แยกตามห้อง จึงต้องเช็คทุกห้อง)
  if (isSemesterSubmittedForAnyClass(component.SubjectID, component.AcademicYearID, component.Semester)) {
    return {
      status: "error",
      message: `ไม่สามารถแก้ไขโครงสร้างช่องเก็บคะแนนได้ เนื่องจากภาคเรียนที่ ${component.Semester} ของวิชานี้มีบางห้อง "ส่งผลการเรียน" ไปแล้ว กรุณา "ถอนผลการเรียน" ของห้องนั้นก่อน จึงจะแก้ไขโครงสร้างคะแนนได้`,
    };
  }

  // เพิ่ม/ลบช่องเก็บคะแนนได้เฉพาะในช่วงเวลาที่นายทะเบียนเปิดให้บันทึกคะแนนของภาคเรียนนั้น (7 ต.ค. 2569)
  if (!isGradingPeriodOpen(component.AcademicYearID, component.Semester)) {
    return { status: "error", message: GRADE_STRUCTURE_PERIOD_CLOSED_MESSAGE };
  }

  // ล็อกกันช่องเก็บคะแนนซ้ำรหัส/เกิน 10 ช่อง กรณีกดเพิ่มพร้อมกัน (เช่น กดปุ่มรัว หรือเปิดหลายแท็บ)
  const lock = LockService.getScriptLock();
  const gotLock = lock.tryLock(20000);
  if (!gotLock) {
    return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  }

  try {
    // เช็คซ้ำอีกครั้งหลังได้ lock แล้ว เผื่อมีการส่งผลการเรียนแทรกเข้ามาระหว่างรอคิว
    if (isSemesterSubmittedForAnyClass(component.SubjectID, component.AcademicYearID, component.Semester)) {
      return {
        status: "error",
        message: `ไม่สามารถแก้ไขโครงสร้างช่องเก็บคะแนนได้ เนื่องจากภาคเรียนที่ ${component.Semester} ของวิชานี้มีบางห้อง "ส่งผลการเรียน" ไปแล้ว กรุณา "ถอนผลการเรียน" ของห้องนั้นก่อน จึงจะแก้ไขโครงสร้างคะแนนได้`,
      };
    }

    const allSub = getSheetData("GradeSubComponents");
    const existing = allSub.filter((sc) => String(sc.ComponentID) === String(componentId));

    if (existing.length >= 10) {
      return { status: "error", message: "หน่วยนี้มีช่องเก็บคะแนนครบ 10 ช่องแล้ว" };
    }

    let maxNum = 0;
    allSub.forEach((sc) => {
      const match = String(sc.SubComponentID).match(/^GSC(\d+)$/);
      if (match) {
        const n = parseInt(match[1], 10);
        if (n > maxNum) maxNum = n;
      }
    });
    const newId = "GSC" + String(maxNum + 1).padStart(5, "0");

    // ลำดับใหม่ = ลำดับมากสุดที่มีอยู่ + 1 (ไม่ใช้จำนวนช่อง เพราะลำดับอาจซ้ำถ้าเคยลบช่องกลาง)
    const nextOrder = existing.reduce((m, sc) => Math.max(m, Number(sc.OrderIndex) || 0), 0) + 1;
    SS.getSheetByName("GradeSubComponents").appendRow([newId, componentId, subComponentName, maxScore, nextOrder]);
    invalidateSheetCache("GradeSubComponents");

    return { status: "success", data: { subComponentId: newId } };
  } finally {
    lock.releaseLock();
  }
}

const GRADE_STRUCTURE_PERIOD_CLOSED_MESSAGE =
  "ไม่สามารถเพิ่ม/ลบช่องเก็บคะแนนได้ เนื่องจากยังไม่ถึง หรือพ้นช่วงเวลาที่นายทะเบียนกำหนดให้บันทึกคะแนนของภาคเรียนนี้แล้ว กรุณาติดต่อนายทะเบียนเพื่อขอเปิดช่วงเวลา";

/**
 * แก้ไขชื่อช่องเก็บคะแนน (เฉพาะชื่อ ไม่แตะรหัสช่อง/คะแนนที่บันทึกไว้) — 7 ต.ค. 2569
 * แก้ได้ตราบที่ภาคเรียนนั้นของวิชานี้ยังไม่ถูก "ส่งผลการเรียน" (ไม่ผูกกับช่วงเวลาบันทึกคะแนน เพราะไม่กระทบการคำนวณ)
 */
function handleUpdateGradeSubComponent(body) {
  const subComponentId = body.subComponentId;
  const newName = String(body.subComponentName || "").trim();

  if (!subComponentId) return { status: "error", message: "ไม่พบช่องเก็บคะแนนที่ต้องการแก้ไข" };
  if (!newName) return { status: "error", message: "กรุณาระบุชื่อช่องเก็บคะแนน" };
  if (newName.length > 100) return { status: "error", message: "ชื่อช่องเก็บคะแนนยาวเกินไป (ไม่เกิน 100 ตัวอักษร)" };

  const subComponent = getSheetData("GradeSubComponents").find((sc) => String(sc.SubComponentID) === String(subComponentId));
  if (!subComponent) return { status: "error", message: "ไม่พบช่องเก็บคะแนนนี้" };

  const component = getSheetData("GradeComponents").find((c) => String(c.ComponentID) === String(subComponent.ComponentID));
  if (!component || !isAssignedToTeach(body.userId, component.SubjectID, component.AcademicYearID)) {
    return { status: "error", message: "คุณไม่มีสิทธิ์แก้ไขข้อมูลวิชานี้" };
  }

  if (isSemesterSubmittedForAnyClass(component.SubjectID, component.AcademicYearID, component.Semester)) {
    return {
      status: "error",
      message: `ไม่สามารถแก้ไขชื่อช่องเก็บคะแนนได้ เนื่องจากภาคเรียนที่ ${component.Semester} ของวิชานี้ "ส่งผลการเรียน" ไปแล้ว`,
    };
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  }

  try {
    const sheet = SS.getSheetByName("GradeSubComponents");
    const data = sheet.getDataRange().getValues();
    const idCol = data[0].indexOf("SubComponentID");
    const nameCol = data[0].indexOf("SubComponentName");
    if (idCol === -1 || nameCol === -1) {
      return { status: "error", message: "ไม่พบคอลัมน์ในชีต GradeSubComponents กรุณาติดต่อผู้ดูแลระบบ" };
    }

    for (let r = 1; r < data.length; r++) {
      if (String(data[r][idCol]).trim() === String(subComponentId).trim()) {
        sheet.getRange(r + 1, nameCol + 1).setValue(newName);
        invalidateSheetCache("GradeSubComponents");
        return { status: "success" };
      }
    }
    return { status: "error", message: "ไม่พบช่องเก็บคะแนนนี้" };
  } finally {
    lock.releaseLock();
  }
}

/**
 * ลบช่องเก็บคะแนนย่อย ต้องเป็นครูที่สอนวิชานี้จริงเท่านั้น
 * 7 ต.ค. 2569: ถ้าช่องนี้มีคะแนนบันทึกไว้แล้ว ต้องยืนยัน (body.force = true) ก่อน — ครั้งแรกคืน status "needs_confirm" พร้อมจำนวนที่กระทบ
 * เมื่อลบจริง จะลบแถวคะแนนของช่องนั้นออกจากทุกห้องของวิชา/ภาคเรียนเดียวกันพร้อมกัน (ไม่ปล่อยคะแนนค้าง) และเรียงลำดับช่องที่เหลือใหม่เป็น 1,2,3...
 * เพิ่ม/ลบได้เฉพาะในช่วงเวลาที่นายทะเบียนเปิดให้บันทึกคะแนนของภาคเรียนนั้น
 */
function handleDeleteGradeSubComponent(body) {
  const subComponentId = body.subComponentId;
  const force = body.force === true;

  const subComponent = getSheetData("GradeSubComponents").find(
    (sc) => String(sc.SubComponentID) === String(subComponentId)
  );
  if (!subComponent) {
    return { status: "error", message: "ไม่พบช่องเก็บคะแนนนี้" };
  }

  const component = getSheetData("GradeComponents").find(
    (c) => String(c.ComponentID) === String(subComponent.ComponentID)
  );
  if (!component || !isAssignedToTeach(body.userId, component.SubjectID, component.AcademicYearID)) {
    return { status: "error", message: "คุณไม่มีสิทธิ์แก้ไขข้อมูลวิชานี้" };
  }

  const submittedMessage = `ไม่สามารถแก้ไขโครงสร้างช่องเก็บคะแนนได้ เนื่องจากภาคเรียนที่ ${component.Semester} ของวิชานี้ "ส่งผลการเรียน" ไปแล้ว (โครงสร้างช่องเก็บคะแนนใช้ร่วมกันทุกห้องของวิชา/ปี/ภาคเรียนเดียวกัน) กรุณา "ถอนผลการเรียน" ให้ครบทุกห้องก่อน`;

  // ห้ามแก้โครงสร้างช่องเก็บคะแนน (เพิ่ม/ลบ) ถ้าภาคเรียนนี้ของวิชานี้มีห้องใดส่งผลการเรียนไปแล้ว
  if (isSemesterSubmittedForAnyClass(component.SubjectID, component.AcademicYearID, component.Semester)) {
    return { status: "error", message: submittedMessage };
  }

  if (!isGradingPeriodOpen(component.AcademicYearID, component.Semester)) {
    return { status: "error", message: GRADE_STRUCTURE_PERIOD_CLOSED_MESSAGE };
  }

  // ยังไม่ยืนยัน: นับจำนวนคะแนนที่จะหายไปให้ครูเห็นก่อน (อ่านสด เพราะเป็นข้อมูลที่ครูเพิ่งกรอก)
  if (!force) {
    const affected = getStudentScoresWhere({ SubComponentID: subComponentId });
    if (affected.length > 0) {
      const studentSet = {};
      const classSet = {};
      affected.forEach((sc) => {
        studentSet[String(sc.StudentID)] = true;
        classSet[String(sc.ClassID)] = true;
      });
      return {
        status: "needs_confirm",
        message: "ช่องเก็บคะแนนนี้มีคะแนนที่บันทึกไว้แล้ว",
        data: {
          scoreCount: affected.length,
          studentCount: Object.keys(studentSet).length,
          classCount: Object.keys(classSet).length,
        },
      };
    }
  }

  // ล็อกกันการลบชนกัน (เช่น ครูที่สอนวิชาเดียวกันคนละห้องเปิดหน้านี้พร้อมกัน)
  // GradeComponents/GradeSubComponents ใช้ร่วมกันทุกห้องของวิชา/ปี/ภาคเรียนเดียวกัน
  const lock = LockService.getScriptLock();
  const gotLock = lock.tryLock(20000);
  if (!gotLock) {
    return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  }

  try {
    // เช็คซ้ำอีกครั้งหลังได้ lock แล้ว เผื่อมีการส่งผลการเรียนแทรกเข้ามาระหว่างรอคิว
    if (isSemesterSubmittedForAnyClass(component.SubjectID, component.AcademicYearID, component.Semester)) {
      return { status: "error", message: submittedMessage };
    }

    // หาตำแหน่งแถว "หลังได้ lock แล้ว" เท่านั้น (ข้อมูลสดล่าสุด ไม่ใช่ตำแหน่งเก่า)
    const subSheet = SS.getSheetByName("GradeSubComponents");
    const subData = subSheet.getDataRange().getValues();
    const subHeaders = subData[0];
    const subIdCol = subHeaders.indexOf("SubComponentID");
    const subCompCol = subHeaders.indexOf("ComponentID");
    const subOrderCol = subHeaders.indexOf("OrderIndex");

    let targetRow = -1;
    for (let r = 1; r < subData.length; r++) {
      if (String(subData[r][subIdCol]).trim() === String(subComponentId).trim()) {
        targetRow = r + 1;
        break;
      }
    }
    if (targetRow === -1) {
      return { status: "error", message: "ไม่พบช่องเก็บคะแนนนี้" };
    }

    // 1) ลบแถวคะแนนของช่องนี้ออกจากทุกห้องก่อน (กันคะแนนค้าง) แล้วจึงลบตัวช่อง
    // 17 ธ.ค. 2569: ทำกับทุกชีตคะแนน (สวิตช์ปิด = StudentScores เดิมชีตเดียว เหมือนเดิม)
    const scoreStoresForDelete = SCORES_PARTITION_ENABLED ? getAllScoreStores() : [getLegacyScoreStore()];
    let deletedScoreCount = 0;
    const sbDeletedScoreIds = [];
    scoreStoresForDelete.forEach((st) => {
      const scoreSheet = st.sheet;
      const scoreData = scoreSheet.getDataRange().getValues();
      const scoreSubCol = scoreData[0].indexOf("SubComponentID");
      const scoreIdCol = scoreData[0].indexOf("ScoreID");
      const scoreRowsToDelete = [];
      for (let r = 1; r < scoreData.length; r++) {
        if (String(scoreData[r][scoreSubCol]).trim() === String(subComponentId).trim()) {
          scoreRowsToDelete.push(r + 1);
          if (scoreIdCol !== -1) sbDeletedScoreIds.push(String(scoreData[r][scoreIdCol])); // ส่งการลบไปสำเนา Supabase (18 ธ.ค. 2569)
        }
      }
      if (scoreRowsToDelete.length > 0) {
        deleteSheetRowsDescending(scoreSheet, scoreRowsToDelete);
        bumpScoresVersion(st.sfx); // แถวคะแนนถูกลบ สารบัญแถวคะแนนเดิมใช้ไม่ได้
      }
      deletedScoreCount += scoreRowsToDelete.length;
    });
    if (sbDeletedScoreIds.length && typeof SB_pushScoreChanges === "function") SB_pushScoreChanges([], sbDeletedScoreIds);

    subSheet.deleteRow(targetRow);

    // 2) เรียงลำดับ (OrderIndex) ของช่องที่เหลือในหน่วยเดียวกันใหม่เป็น 1,2,3...
    if (subOrderCol !== -1) {
      const remaining = [];
      for (let r = 1; r < subData.length; r++) {
        if (r + 1 === targetRow) continue;
        if (String(subData[r][subCompCol]) === String(subComponent.ComponentID)) {
          remaining.push({ oldRow: r + 1, order: Number(subData[r][subOrderCol]) || 0 });
        }
      }
      remaining.sort((a, b) => a.order - b.order || a.oldRow - b.oldRow);
      remaining.forEach((item, i) => {
        // แถวที่อยู่ต่ำกว่าแถวที่ลบจะเลื่อนขึ้น 1 แถว
        const newRow = item.oldRow > targetRow ? item.oldRow - 1 : item.oldRow;
        if (item.order !== i + 1) subSheet.getRange(newRow, subOrderCol + 1).setValue(i + 1);
      });
    }

    invalidateSheetCache("GradeSubComponents");
    return { status: "success", data: { deletedScoreCount: deletedScoreCount } };
  } finally {
    lock.releaseLock();
  }
}

function handleGetGradeEntryPageData(body) {
  const classId = body.classId;
  const subjectId = body.subjectId;
  const academicYearId = body.academicYearId;
  const semester = Number(body.semester);

  if (!isAssignedToTeach(body.userId, subjectId, academicYearId, classId)) {
    return { status: "error", message: "คุณไม่มีสิทธิ์เข้าถึงข้อมูลห้องเรียน/วิชานี้" };
  }

  const setupResult = handleGetGradeSetup({ subjectId, academicYearId, semester, userId: body.userId });
  const components = setupResult.data;

  const enrollments = getCachedSheetData("StudentEnrollments", 1800).filter(
    (e) => String(e.ClassID) === String(classId)
  );
  const students = getCachedSheetData("Students", 1800);

  const studentList = enrollments
    .map((e) => {
      const st = students.find((s) => String(s.StudentID) === String(e.StudentID));
      return {
        studentId: e.StudentID,
        studentNumber: e.StudentNumber,
        fullName: st ? (st.PrefixName || "") + st.FirstName + " " + st.LastName : e.StudentID,
        isActive: isActiveStudentRow(st), // false = ไม่ได้ "กำลังศึกษา" ล็อกการบันทึกคะแนน
        studentStatus: st ? st.Status || "" : "",
      };
    })
    .sort((a, b) => Number(a.studentNumber) - Number(b.studentNumber));

  // คะแนนต้องอ่านสด ห้ามแคช เพราะเป็นข้อมูลที่ครูกำลังแก้ไข/ต้องเห็นค่าล่าสุดเสมอ
  const scores = getStudentScoresWhere({
    ClassID: classId,
    SubjectID: subjectId,
    AcademicYearID: academicYearId,
    Semester: semester,
  });

  // เช็คว่า "ภาคเรียนนี้" ของวิชา/ห้องนี้ถูกส่งผลการเรียนไปแล้วหรือยัง (แยกเช็คเป็นรายภาคเรียน)
  // ถ้าส่งไปแล้ว หน้าเว็บจะล็อกการแก้ไขคะแนนของภาคเรียนนี้ เพื่อไม่ให้ผลการเรียนที่ส่งไปเพี้ยนไปจากคะแนนจริง
  const isSubmitted = isSemesterSubmitted(subjectId, academicYearId, classId, semester);
  // เช็คว่านายทะเบียนเปิดให้บันทึกคะแนนของปี/ภาคเรียนนี้อยู่หรือไม่ (ถ้าไม่เคยตั้งค่าไว้ ถือว่าเปิดเสมอ)
  const isPeriodOpen = isGradingPeriodOpen(academicYearId, semester);

  return {
    status: "success",
    data: { components, students: studentList, scores, isSubmitted, isPeriodOpen },
  };
}

function handleSaveStudentScores(body) {
  const classId = body.classId;
  const subjectId = body.subjectId;
  const academicYearId = body.academicYearId;
  const semester = body.semester;
  const scores = body.scores;

  if (!classId || !subjectId || !academicYearId || !semester || !Array.isArray(scores)) {
    return { status: "error", message: "ข้อมูลไม่ครบถ้วน" };
  }

  if (!isAssignedToTeach(body.userId, subjectId, academicYearId, classId)) {
    return { status: "error", message: "คุณไม่มีสิทธิ์บันทึกคะแนนวิชา/ห้องเรียนนี้" };
  }

  // ล็อกการแก้ไขคะแนน เฉพาะภาคเรียนที่ถูก "ส่งผลการเรียน" ไปแล้ว (แยกล็อกเป็นรายภาคเรียน)
  // ป้องกันไม่ให้คะแนนของภาคเรียนนั้นเปลี่ยนไปโดยที่ผลการเรียนที่ส่งไปแล้วไม่ได้อัพเดทตาม
  // ส่วนอีกภาคเรียนที่ยังไม่ได้ส่ง ยังแก้ไขคะแนนได้ตามปกติ
  if (isSemesterSubmitted(subjectId, academicYearId, classId, semester)) {
    return {
      status: "error",
      message: `ไม่สามารถแก้ไขคะแนนได้ เนื่องจากภาคเรียนที่ ${semester} ของวิชา/ห้องนี้ "ส่งผลการเรียน" ไปแล้ว กรุณา "ถอนผลการเรียน" ในเมนูตัดสินผลการเรียนก่อน จึงจะแก้ไขคะแนนได้`,
    };
  }

  // เช็คว่าอยู่ในช่วงเวลาที่นายทะเบียนเปิดให้บันทึกคะแนนของภาคเรียนนี้หรือไม่ (ถ้าไม่เคยตั้งค่าไว้ ถือว่าเปิดเสมอ)
  // หมดเวลาแล้ว = ดูข้อมูลได้อย่างเดียว ห้ามบันทึก/แก้ไขคะแนนต่อ
  if (!isGradingPeriodOpen(academicYearId, semester)) {
    return {
      status: "error",
      message: `ไม่สามารถบันทึกคะแนนได้ เนื่องจากยังไม่ถึง หรือพ้นช่วงเวลาที่นายทะเบียนกำหนดให้บันทึกคะแนนของภาคเรียนที่ ${semester} แล้ว`,
    };
  }

  // ตรวจสอบคะแนนที่ส่งมาทุกช่อง ต้องไม่ติดลบและไม่เกินคะแนนเต็มของช่องนั้นจริง (กันข้อมูลผิดปกติหลุดเข้าระบบ
  // แม้หน้าเว็บจะจำกัดค่าไว้แล้ว แต่ฝั่ง Server ต้องตรวจซ้ำเสมอ เผื่อมีการยิง request ตรงเข้ามา)
  const componentsForValidation = getCachedSheetData("GradeComponents", 1800).filter(
    (c) =>
      String(c.SubjectID) === String(subjectId) &&
      String(c.AcademicYearID) === String(academicYearId) &&
      Number(c.Semester) === Number(semester)
  );
  const subComponentsForValidation = getCachedSheetData("GradeSubComponents", 1800);

  for (let i = 0; i < scores.length; i++) {
    const s = scores[i];
    if (s.score === "" || s.score === null || s.score === undefined) continue;

    const comp = componentsForValidation.find((c) => String(c.ComponentID) === String(s.componentId));
    if (!comp) {
      return { status: "error", message: "พบข้อมูลคะแนนที่ไม่ตรงกับวิชา/ภาคเรียนนี้ กรุณาโหลดหน้าใหม่แล้วลองอีกครั้ง" };
    }

    let maxScore;
    if (comp.ComponentType === "ปลายภาค") {
      maxScore = Number(comp.MaxScore) || 0;
    } else {
      const subComp = subComponentsForValidation.find((sc) => String(sc.SubComponentID) === String(s.subComponentId));
      if (!subComp || String(subComp.ComponentID) !== String(comp.ComponentID)) {
        return { status: "error", message: "พบข้อมูลคะแนนที่ไม่ตรงกับช่องเก็บคะแนน กรุณาโหลดหน้าใหม่แล้วลองอีกครั้ง" };
      }
      maxScore = Number(subComp.MaxScore) || 0;
    }

    const scoreNum = Number(s.score);
    if (isNaN(scoreNum) || scoreNum < 0 || scoreNum > maxScore) {
      return {
        status: "error",
        message: `พบคะแนนที่ไม่ถูกต้อง (${s.score}) เกินคะแนนเต็ม (${maxScore}) หรือติดลบ กรุณาตรวจสอบคะแนนอีกครั้งก่อนบันทึก`,
      };
    }
  }

  // ล็อกนักเรียนที่ไม่ได้มีสถานะ "กำลังศึกษา": ห้ามบันทึกคะแนนให้ (ตรวจฝั่ง Server เสมอ เผื่อมีการยิง request ตรง)
  const activeIdsForScores = getActiveStudentIdSet();
  const lockedInScores = scores.filter((s) => activeIdsForScores[String(s.studentId)] !== true);
  if (lockedInScores.length > 0) {
    return {
      status: "error",
      message: "ไม่สามารถบันทึกคะแนนได้ เนื่องจากมีนักเรียนที่ไม่ได้มีสถานะ \"กำลังศึกษา\" กรุณาโหลดหน้าใหม่แล้วลองอีกครั้ง",
    };
  }

  // กันชนกันตอนมีครูหลายคนบันทึกคะแนนพร้อมกัน (รองรับสูงสุด ~80 คนพร้อมกัน)
  let sbScoreUpserts = null; // แถวที่แก้/เพิ่ม + ScoreID ที่ลบ -> ส่งไปสำเนา Supabase หลังปล่อย lock (ระยะ 2.4)
  let sbScoreDeletes = null;
  const lock = LockService.getScriptLock();
  const gotLock = lock.tryLock(20000); // รอคิวสูงสุด 20 วินาที
  if (!gotLock) {
    return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกคะแนนพร้อมกันจำนวนมาก กรุณาลองบันทึกใหม่อีกครั้ง" };
  }

  try {
    // ตรวจซ้ำอีกครั้ง "หลังได้ lock แล้ว" (กันกรณีที่มีการ "ส่งผลการเรียน" ของภาคเรียนนี้แทรกเข้ามาระหว่างที่ request นี้
    // เพิ่งผ่านการเช็คด้านบนแต่ยังไม่ได้คิว lock พอดี ซึ่งจะทำให้คะแนนถูกบันทึกทับหลังผลถูกส่ง/อนุมัติไปแล้วโดยไม่ตั้งใจ)
    if (isSemesterSubmitted(subjectId, academicYearId, classId, semester)) {
      return {
        status: "error",
        message: `ไม่สามารถแก้ไขคะแนนได้ เนื่องจากภาคเรียนที่ ${semester} ของวิชา/ห้องนี้ "ส่งผลการเรียน" ไปแล้ว กรุณา "ถอนผลการเรียน" ในเมนูตัดสินผลการเรียนก่อน จึงจะแก้ไขคะแนนได้`,
      };
    }

    // 12 ธ.ค. 2569: เลิกอ่าน StudentScores ทั้งชีต (ทุกคอลัมน์) ทุกครั้งที่บันทึก — ชีตมี >120,000 แถว
    // 1) อ่านเฉพาะคอลัมน์ที่ใช้กรอง (ScoreID..Semester) ครั้งเดียว เพื่อหาแถวของห้อง/วิชา/ปี/ภาคนี้ + เลข ScoreID สูงสุด
    // 2) อ่านคอลัมน์ ComponentID/SubComponentID/Score เฉพาะแถวที่ตรง (อ่านเป็นช่วงแถวที่ติดกัน)
    // 3) เขียนคะแนนที่เปลี่ยน/ลบแถว เป็นช่วงแถวที่ติดกัน แทนการเรียกทีละแถว
    const tStart = Date.now();
    // 17 ธ.ค. 2569: ชีตคะแนนของห้องนี้ (สวิตช์ปิด = StudentScores เดิม)
    const scoreStore = getScoreStoreForClass(classId);
    if (!scoreStore) {
      return { status: "error", message: "ยังไม่ได้ตั้งค่าชีตคะแนนสำหรับห้องนี้ กรุณาติดต่อนายทะเบียน" };
    }
    const sheet = scoreStore.sheet;
    const lastCol = sheet.getLastColumn();
    const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];

    const colIndex = {};
    headers.forEach((h, i) => (colIndex[h] = i));
    const requiredCols = ["ScoreID", "StudentID", "ClassID", "SubjectID", "AcademicYearID", "Semester", "ComponentID", "SubComponentID", "Score"];
    for (let i = 0; i < requiredCols.length; i++) {
      if (colIndex[requiredCols[i]] === undefined) throw new Error("ไม่พบคอลัมน์ " + requiredCols[i] + " ในชีต " + scoreStore.label);
    }

    const lastRow = sheet.getLastRow();
    const dataRowCount = Math.max(lastRow - 1, 0);

    // --- 1) คอลัมน์กรอง (อ่านเป็นก้อนเดียวที่ครอบคอลัมน์ที่ต้องใช้) ---
    const keyNames = ["ScoreID", "StudentID", "ClassID", "SubjectID", "AcademicYearID", "Semester"];
    const keyIdx = keyNames.map((n) => colIndex[n]);
    const kMin = Math.min.apply(null, keyIdx);
    const kMax = Math.max.apply(null, keyIdx);
    const keyBlock = dataRowCount > 0 ? sheet.getRange(2, kMin + 1, dataRowCount, kMax - kMin + 1).getValues() : [];
    const kScoreId = colIndex.ScoreID - kMin;
    const kStudent = colIndex.StudentID - kMin;
    const kClass = colIndex.ClassID - kMin;
    const kSubject = colIndex.SubjectID - kMin;
    const kYear = colIndex.AcademicYearID - kMin;
    const kSem = colIndex.Semester - kMin;

    const wantClass = String(classId);
    const wantSubject = String(subjectId);
    const wantYear = String(academicYearId);
    const wantSem = String(semester);

    let maxScoreNum = 0;
    const matchedRows = []; // เลขแถวจริงในชีต (1-based รวม header) เรียงจากน้อยไปมาก
    for (let r = 0; r < keyBlock.length; r++) {
      const row = keyBlock[r];
      const m = /^SCR(\d+)$/.exec(String(row[kScoreId] || ""));
      if (m) {
        const n = Number(m[1]);
        if (n > maxScoreNum) maxScoreNum = n;
      }
      // ข้ามแถวคะแนนของนักเรียนที่ไม่ได้ "กำลังศึกษา": หน้ากรอกไม่ส่งคะแนนของคนเหล่านี้มา ถ้าไม่ข้ามจะถูกลบทิ้งผิดๆ ในขั้นตอนลบด้านล่าง
      if (
        String(row[kClass]) === wantClass &&
        String(row[kSubject]) === wantSubject &&
        String(row[kYear]) === wantYear &&
        String(row[kSem]) === wantSem &&
        activeIdsForScores[String(row[kStudent])] === true
      ) {
        matchedRows.push(r + 2);
      }
    }
    const tKeys = Date.now();
    perfMark("save.readKeys(" + dataRowCount + ")", tStart);

    // ===== ทดลองวัด (อ่านอย่างเดียว ไม่เปลี่ยนผลการบันทึก) 12 ธ.ค. 2569 =====
    // วัดว่าการค้นแถวของห้องด้วย TextFinder + อ่านเฉพาะแถวนั้น เร็วกว่าและได้ผลตรงกับการอ่านทั้งชีตหรือไม่
    if (SAVE_LOOKUP_PROBE) {
      try {
        probeSaveLookup(sheet, colIndex, lastRow, wantClass, wantSubject, wantYear, wantSem, activeIdsForScores, matchedRows, maxScoreNum, keyBlock, kScoreId);
      } catch (probeErr) {
        perfMark("probe.error", Date.now());
      }
    }

    // --- 2) คอลัมน์รายละเอียด เฉพาะแถวที่ตรง ---
    const detailIdx = [colIndex.ComponentID, colIndex.SubComponentID, colIndex.Score];
    const dMin = Math.min.apply(null, detailIdx);
    const dMax = Math.max.apply(null, detailIdx);
    const dComp = colIndex.ComponentID - dMin;
    const dSub = colIndex.SubComponentID - dMin;
    const dScore = colIndex.Score - dMin;
    const detailByRow = {}; // เลขแถว -> แถวค่าของคอลัมน์ dMin..dMax

    const matchedRuns = groupConsecutiveRows(matchedRows);
    if (matchedRuns.length > 60) {
      // กระจัดกระจายมาก อ่านก้อนเดียวตั้งแต่แถวแรกถึงแถวสุดท้ายที่ตรง (เรียก API ครั้งเดียว)
      const first = matchedRows[0];
      const last = matchedRows[matchedRows.length - 1];
      const block = sheet.getRange(first, dMin + 1, last - first + 1, dMax - dMin + 1).getValues();
      matchedRows.forEach((rowNum) => (detailByRow[rowNum] = block[rowNum - first]));
    } else {
      matchedRuns.forEach((run) => {
        const block = sheet.getRange(run[0], dMin + 1, run[1] - run[0] + 1, dMax - dMin + 1).getValues();
        for (let i = 0; i < block.length; i++) detailByRow[run[0] + i] = block[i];
      });
    }

    // เก็บ key ของแถวเดิมที่อยู่ใน scope นี้ (ห้อง/วิชา/ปี/ภาคเรียนเดียวกัน) -> เลขแถวจริงในชีท
    const existingMap = {};
    matchedRows.forEach((rowNum) => {
      const d = detailByRow[rowNum];
      const studentId = keyBlock[rowNum - 2][kStudent];
      const key = studentId + "|" + d[dComp] + "|" + (d[dSub] || "");
      existingMap[key] = rowNum;
    });
    const tDetail = Date.now();

    const validScores = scores.filter((s) => s.score !== "" && s.score !== null && s.score !== undefined);
    const incomingKeys = {};
    const rowsToAppend = [];
    const newScoreByRow = {}; // เฉพาะแถวที่ค่าคะแนนเปลี่ยนจริงเท่านั้น
    const scoreColNum = colIndex.Score + 1;

    validScores.forEach((s) => {
      const key = s.studentId + "|" + s.componentId + "|" + (s.subComponentId || "");
      incomingKeys[key] = true;

      if (existingMap[key]) {
        const rowNum = existingMap[key];
        const newScore = Number(s.score);
        if (Number(detailByRow[rowNum][dScore]) !== newScore) {
          newScoreByRow[rowNum] = newScore;
        }
      } else {
        rowsToAppend.push(s);
      }
    });

    // เลข ScoreID เริ่มต้นของแถวใหม่ — จองก่อนเขียนอะไรลงชีต (ถ้าจองไม่ได้ จะหยุดโดยยังไม่มีการเขียนใดๆ)
    const firstNewScoreNum = rowsToAppend.length > 0 ? allocateScoreIdStart(rowsToAppend.length, maxScoreNum) : 0;

    // --- 3) เขียนกลับเฉพาะ "แถวที่คะแนนเปลี่ยนจริง" โดยรวมแถวที่ติดกันเป็นช่วงเดียว (setValues ครั้งเดียวต่อช่วง) ---
    const changedRows = Object.keys(newScoreByRow)
      .map(Number)
      .sort((a, b) => a - b);
    groupConsecutiveRows(changedRows).forEach((run) => {
      const values = [];
      for (let r = run[0]; r <= run[1]; r++) values.push([newScoreByRow[r]]);
      sheet.getRange(run[0], scoreColNum, values.length, 1).setValues(values);
    });

    // แถวเดิมที่ไม่มีคะแนนส่งมาแล้ว (ครูลบคะแนนออก) -> ลบทิ้ง โดยลบเป็นช่วงจากล่างขึ้นบน (เลขแถวด้านบนจึงไม่เลื่อน)
    const rowsToDelete = Object.keys(existingMap)
      .filter((key) => !incomingKeys[key])
      .map((key) => existingMap[key])
      .sort((a, b) => a - b);
    groupConsecutiveRows(rowsToDelete)
      .reverse()
      .forEach((run) => sheet.deleteRows(run[0], run[1] - run[0] + 1));

    // ลบแถวแล้ว -> ตำแหน่งแถวเลื่อน สารบัญแถวคะแนนเดิมใช้ไม่ได้
    if (rowsToDelete.length > 0) bumpScoresVersion(scoreStore.sfx);
    // ScoreID ของแถวสุดท้ายก่อนเพิ่มแถว (ใช้ต่อท้ายสารบัญเมื่อไม่มีการลบ)
    const lastScoreIdBeforeAppend = keyBlock.length > 0 ? keyBlock[keyBlock.length - 1][kScoreId] : "";

    // เพิ่มแถวใหม่ (คะแนนที่ยังไม่เคยมีมาก่อน) — เลข ScoreID ต่อจากเลขสูงสุดที่อ่านไว้ในขั้นที่ 1
    let sbNewRows = [];
    if (rowsToAppend.length > 0) {
      const newRows = rowsToAppend.map((s, i) => [
        "SCR" + String(firstNewScoreNum + i).padStart(6, "0"),
        s.studentId,
        classId,
        subjectId,
        academicYearId,
        semester,
        s.componentId,
        s.subComponentId || "",
        Number(s.score),
      ]);

      const appendAt = sheet.getLastRow();
      // ให้แน่ใจว่าชีตมีแถวพอสำหรับต่อท้าย (เพิ่มแถวว่างก่อนเขียน ถ้าไม่พอ) — 17 ธ.ค. 2569
      const needMaxRows = appendAt + newRows.length;
      if (sheet.getMaxRows() < needMaxRows) sheet.insertRowsAfter(sheet.getMaxRows(), needMaxRows - sheet.getMaxRows() + 500);
      sheet.getRange(appendAt + 1, 1, newRows.length, 9).setValues(newRows);
      sbNewRows = newRows;
      if (rowsToDelete.length === 0 && appendAt === lastRow) {
        // เพิ่มต่อท้ายอย่างเดียว: ต่อท้ายสารบัญเดิม (ภายใน lock) แทนการทิ้งทั้งชุด
        try {
          appendRowsToScoreIndexes(
            ["ScoreID", "StudentID", "ClassID", "SubjectID", "AcademicYearID", "Semester", "ComponentID", "SubComponentID", "Score"],
            appendAt,
            lastScoreIdBeforeAppend,
            newRows,
            scoreStore.sfx
          ); // ลำดับคอลัมน์ตรงกับ newRows ที่เพิ่งเขียน
        } catch (err) {
          bumpScoresVersion(scoreStore.sfx);
        }
      } else {
        bumpScoresVersion(scoreStore.sfx);
      }
    }

    Logger.log(
      "บันทึกคะแนน: ชีต " + dataRowCount + " แถว, ตรง " + matchedRows.length + " แถว (" + matchedRuns.length + " ช่วง), แก้ " +
        changedRows.length + ", ลบ " + rowsToDelete.length + ", เพิ่ม " + rowsToAppend.length +
        " | อ่านคอลัมน์กรอง " + (tKeys - tStart) + " ms, อ่านรายละเอียด " + (tDetail - tKeys) + " ms, เขียน " + (Date.now() - tDetail) + " ms"
    );

    // เตรียมการเปลี่ยนแปลงสำหรับสำเนา Supabase (ลำดับคอลัมน์ ScoreID..Score เหมือนชีต) — ระยะ 2.4
    sbScoreUpserts = changedRows
      .map((rowNum) => {
        const k = keyBlock[rowNum - 2];
        const d = detailByRow[rowNum];
        return [k[kScoreId], k[kStudent], k[kClass], k[kSubject], k[kYear], k[kSem], d[dComp], d[dSub], newScoreByRow[rowNum]];
      })
      .concat(sbNewRows);
    sbScoreDeletes = rowsToDelete.map((rowNum) => keyBlock[rowNum - 2][kScoreId]);

    return { status: "success" };
  } finally {
    lock.releaseLock();
    // ส่งไปสำเนา Supabase หลังปล่อย lock แล้ว (ครูคนถัดไปไม่ต้องรอ) ไม่โยน error — ระยะ 2.4
    if (sbScoreUpserts && typeof SB_pushScoreChanges === "function") SB_pushScoreChanges(sbScoreUpserts, sbScoreDeletes);
  }
}


// เปิด/ปิดการทดลองวัดวิธีค้นแถวแบบใหม่ในการบันทึกคะแนน (อ่านอย่างเดียว) — ปิดได้โดยตั้งเป็น false
const SAVE_LOOKUP_PROBE = false;

function probeSaveLookup(sheet, colIndex, lastRow, wantClass, wantSubject, wantYear, wantSem, activeIds, trueMatchedRows, trueMaxScoreNum, keyBlock, kScoreId) {
  if (lastRow < 2) return;
  // 1) ค้นแถวของห้องด้วย TextFinder ในคอลัมน์ ClassID (ข้อมูลสด)
  const t1 = Date.now();
  const found = sheet
    .getRange(2, colIndex.ClassID + 1, lastRow - 1, 1)
    .createTextFinder(wantClass)
    .matchEntireCell(true)
    .matchCase(true)
    .findAll();
  const classRows = found.map((r) => r.getRow()).sort((a, b) => a - b);
  perfMark("probe.findClass(n=" + classRows.length + ")", t1);

  // 2) อ่านคอลัมน์ StudentID..Semester เฉพาะแถวของห้อง (รวมช่วงที่ใกล้กัน)
  const t2 = Date.now();
  const kNames = ["StudentID", "ClassID", "SubjectID", "AcademicYearID", "Semester"];
  const kIdx = kNames.map((n) => colIndex[n]);
  const cMin = Math.min.apply(null, kIdx);
  const cMax = Math.max.apply(null, kIdx);
  const runs = groupConsecutiveRows(classRows);
  const blocks = [];
  runs.forEach((run) => {
    const lb = blocks[blocks.length - 1];
    if (lb && run[0] - lb.end - 1 <= SCORE_INDEX_MERGE_GAP) {
      if (run[1] > lb.end) lb.end = run[1];
      lb.runs.push(run);
    } else {
      blocks.push({ start: run[0], end: run[1], runs: [run] });
    }
  });
  const probeMatched = [];
  blocks.forEach((b) => {
    const vals = sheet.getRange(b.start, cMin + 1, b.end - b.start + 1, cMax - cMin + 1).getValues();
    b.runs.forEach((run) => {
      for (let r = run[0]; r <= run[1]; r++) {
        const row = vals[r - b.start];
        if (
          String(row[colIndex.ClassID - cMin]) === wantClass &&
          String(row[colIndex.SubjectID - cMin]) === wantSubject &&
          String(row[colIndex.AcademicYearID - cMin]) === wantYear &&
          String(row[colIndex.Semester - cMin]) === wantSem &&
          activeIds[String(row[colIndex.StudentID - cMin])] === true
        ) {
          probeMatched.push(r);
        }
      }
    });
  });
  perfMark("probe.readClassRows(" + runs.length + "runs/" + blocks.length + "reads)", t2);
  const same =
    probeMatched.length === trueMatchedRows.length && probeMatched.every((r, i) => r === trueMatchedRows[i]);
  perfMark("probe.rowsMatch=" + (same ? "OK" : "DIFF(" + probeMatched.length + "vs" + trueMatchedRows.length + ")"), Date.now());

  // 3) เลข ScoreID สูงสุด: เดาจากแถวสุดท้าย แล้วตรวจด้วย TextFinder แบบ regex ว่าไม่มีเลขที่สูงกว่าอยู่จริง
  const t3 = Date.now();
  const lastId = String(keyBlock[keyBlock.length - 1][kScoreId] || "");
  const m = /^SCR(\d+)$/.exec(lastId);
  const guessMax = m ? Number(m[1]) : -1;
  let higherExists = null;
  if (guessMax >= 0) {
    // ตรวจเลข guessMax+1 .. guessMax+50 ว่าไม่มีอยู่ในคอลัมน์ ScoreID
    const cands = [];
    for (let i = 1; i <= 50; i++) cands.push(String(guessMax + i).padStart(6, "0"));
    const hit = sheet
      .getRange(2, colIndex.ScoreID + 1, lastRow - 1, 1)
      .createTextFinder("^SCR(" + cands.join("|") + ")$")
      .useRegularExpression(true)
      .findNext();
    higherExists = hit !== null;
  }
  perfMark("probe.maxId(guess=" + guessMax + ",true=" + trueMaxScoreNum + ",higherFound=" + higherExists + ")", t3);
}

/**
 * รวมเลขแถวที่เรียงจากน้อยไปมากให้เป็นช่วงที่ติดกัน เช่น [5,6,7,10] -> [[5,7],[10,10]] (12 ธ.ค. 2569)
 */
function groupConsecutiveRows(sortedRows) {
  const runs = [];
  if (!sortedRows || sortedRows.length === 0) return runs;
  let start = sortedRows[0];
  let prev = start;
  for (let i = 1; i < sortedRows.length; i++) {
    if (sortedRows[i] === prev + 1) {
      prev = sortedRows[i];
    } else {
      runs.push([start, prev]);
      start = sortedRows[i];
      prev = start;
    }
  }
  runs.push([start, prev]);
  return runs;
}

// ===== ตัดสินผลการเรียน (Finalize Grades) =====

// แปลงคะแนนเต็ม 100 เป็นผลการเรียน 0-4 ตามมาตรฐาน 8 ระดับ
function scoreToGradePoint(score) {
  if (score >= 80) return 4;
  if (score >= 75) return 3.5;
  if (score >= 70) return 3;
  if (score >= 65) return 2.5;
  if (score >= 60) return 2;
  if (score >= 55) return 1.5;
  if (score >= 50) return 1;
  return 0;
}

function computeUnitScoreServer(comp, scoresMap, studentId) {
  if (!comp.subComponents || comp.subComponents.length === 0) return 0;

  const ratios = comp.subComponents.map((sc) => {
    const key = studentId + "|" + comp.componentId + "|" + sc.subComponentId;
    const score = Number(scoresMap[key]) || 0;
    const max = Number(sc.maxScore) || 1;
    return score / max;
  });

  const avgRatio = ratios.reduce((a, b) => a + b, 0) / ratios.length;
  return avgRatio * Number(comp.maxScore || 10);
}

function computeSemesterScores(components, scoresMap, studentId) {
  let unitsRaw = 0;
  let unitsMax = 0;
  let examRaw = 0;
  let examMax = 0;

  components.forEach((comp) => {
    if (comp.componentType === "ปลายภาค") {
      const key = studentId + "|" + comp.componentId + "|";
      examRaw += Number(scoresMap[key]) || 0;
      examMax += Number(comp.maxScore || 0);
    } else {
      unitsRaw += computeUnitScoreServer(comp, scoresMap, studentId);
      unitsMax += Number(comp.maxScore || 0);
    }
  });

  // แปลงสัดส่วนคะแนนหน่วย (ระหว่างภาค) ให้เป็นฐาน 70 และคะแนนปลายภาคให้เป็นฐาน 30 เสมอ
  // ไม่ว่าคะแนนเต็มจริงที่ตั้งค่าไว้ของแต่ละส่วนจะเป็นเท่าไหร่ก็ตาม แล้วจึงรวมกันเป็นคะแนนเต็ม 100
  // 9 ต.ค. 2569: กฎปัดเศษใหม่
  //   - ระหว่างภาค (ฐาน 70) ของแต่ละภาคเรียน ปัดเป็น "จำนวนเต็ม" (ปัดขึ้นเมื่อ .5 พอดี)
  //   - ปลายภาค (ฐาน 30) ไม่ปัดเป็นจำนวนเต็ม คงทศนิยม 2 ตำแหน่ง (คิดเป็นสตางค์ ตัดปัญหาเลขคลาดเคลื่อน)
  //   - รวมภาคเรียน = ระหว่างภาค (จำนวนเต็ม) + ปลายภาค
  const raw70 = toScoreInt(unitsMax > 0 ? (unitsRaw / unitsMax) * 70 : 0);
  const exam30Cents = toScoreCents(examMax > 0 ? (examRaw / examMax) * 30 : 0);

  return { raw70: raw70, exam30: exam30Cents / 100, total100: (raw70 * 100 + exam30Cents) / 100 };
}

/**
 * ปัดคะแนนเป็นจำนวนเต็ม (ปัดขึ้นเมื่อเป็น .5 พอดี) เช่น 54.5 -> 55, 54.49 -> 54
 * เติมค่าเล็กน้อย (1e-6) กันเลขทศนิยมคลาดเคลื่อน ต้องใช้กฎเดียวกับหน้าเว็บ (scoreInt ใน grade-entry.js)
 */
function toScoreInt(x) {
  return Math.round(Number(x) + 1e-6);
}

/**
 * ปัดคะแนนเป็นทศนิยม 2 ตำแหน่ง (ปัดขึ้นเมื่อเป็น .5 พอดี) คืนค่าเป็น "จำนวนเต็มหน่วยสตางค์" เช่น 79.995 -> 8000
 * เติมค่าเล็กน้อย (1e-6) เพื่อกันกรณีเลขทศนิยมคลาดเคลื่อน เช่น 49.99999999999999 ต้องได้ 5000 และ 0.285 ต้องได้ 29 ไม่ใช่ 28
 * ต้องใช้กฎเดียวกับหน้าเว็บ (scoreCents ใน grade-entry.js)
 */
function toScoreCents(x) {
  return Math.round(Number(x) * 100 + 1e-6);
}

/**
 * คะแนนทั้งปีจากคะแนนของ 2 ภาคเรียน (9 ต.ค. 2569)
 *   รวมปี   = ปัดเป็นจำนวนเต็ม( ค่าเฉลี่ยของ "คะแนนรวมภาคเรียน" ภาค 1 และภาค 2 )  <- ค่าเดียวที่ใช้ตัดเกรด
 *   ระหว่างปี = ปัดเป็นจำนวนเต็ม( ค่าเฉลี่ยระหว่างภาค 2 ภาค )
 *   ปลายปี  = รวมปี - ระหว่างปี  (ทำให้ ระหว่างปี + ปลายปี = รวมปี พอดีเสมอ)
 */
function computeYearScores(sem1Raw70, sem1Exam30, sem2Raw70, sem2Exam30) {
  const total1Cents = toScoreInt(sem1Raw70) * 100 + toScoreCents(sem1Exam30);
  const total2Cents = toScoreInt(sem2Raw70) * 100 + toScoreCents(sem2Exam30);
  const total100 = Math.round((total1Cents + total2Cents) / 200 + 1e-9);
  const raw70 = Math.round((toScoreInt(sem1Raw70) + toScoreInt(sem2Raw70)) / 2 + 1e-9);
  const exam30Cents = total100 * 100 - raw70 * 100;
  return { raw70: raw70, exam30: exam30Cents / 100, total100: total100 };
}

// ===== ควบคุมช่วงเวลาเปิด/ปิดการบันทึกคะแนน (Sheet: GradingPeriods) =====
// คอลัมน์ (เรียงตามลำดับ): AcademicYearID, Semester, StartDateTime, EndDateTime, ManualStatus
// 1 แถว = 1 ช่วงเวลาที่นายทะเบียนอนุญาตให้บันทึกคะแนนของปีการศึกษา/ภาคเรียนนั้น (ตั้งแยกอิสระรายภาคเรียน)
// ถ้าไม่มีแถวที่ตรงกับปี/ภาคเรียนใด ให้ถือว่า "เปิด" เสมอ (ค่าเริ่มต้น) เพื่อไม่ให้กระทบปีการศึกษาเดิมที่ยังไม่เคยตั้งค่านี้มาก่อน
//
// ManualStatus = ปุ่มเปิด/ปิดแบบไม่กำหนดเวลา (บังคับ override ทับ StartDateTime/EndDateTime เสมอ):
//   "OPEN"   -> บังคับเปิดไม่จำกัดเวลา ไม่สนช่วงเวลาที่ตั้งไว้
//   "CLOSED" -> บังคับปิดทันที ไม่สนช่วงเวลาที่ตั้งไว้
//   ""       -> (ค่าเริ่มต้น/AUTO) ใช้ตาม StartDateTime/EndDateTime ตามปกติ

function findGradingPeriodRow(academicYearId, semester) {
  return getSheetData("GradingPeriods").find(
    (r) =>
      String(r.AcademicYearID) === String(academicYearId) &&
      String(r.Semester) === String(semester)
  );
}

function isGradingPeriodOpen(academicYearId, semester) {
  const row = findGradingPeriodRow(academicYearId, semester);
  if (!row) return true; // ยังไม่ได้ตั้งค่า -> เปิดให้บันทึกได้เสมอ

  const manualStatus = String(row.ManualStatus || "").trim().toUpperCase();
  if (manualStatus === "OPEN") return true; // บังคับเปิดไม่จำกัดเวลา
  if (manualStatus === "CLOSED") return false; // บังคับปิดทันที

  if (!row.StartDateTime || !row.EndDateTime) return true; // ยังไม่ได้ตั้งช่วงเวลา -> เปิดให้บันทึกได้เสมอ

  const now = Date.now();
  const start = new Date(row.StartDateTime).getTime();
  const end = new Date(row.EndDateTime).getTime();
  if (isNaN(start) || isNaN(end)) return true; // ข้อมูลวันที่ผิดปกติ -> ไม่ล็อก กันระบบพังจากข้อมูลเสีย

  return now >= start && now <= end;
}

/**
 * หาว่า "ภาคเรียนปัจจุบันที่เปิดให้บันทึกคะแนนอยู่" ของปีการศึกษานี้คือภาคเรียนไหน — ใช้สำหรับหน้าติดตามความคืบหน้าของนายทะเบียน
 * หลักการ: ถ้าภาคเรียนที่ 2 เปิดอยู่ ถือว่าเป็นภาคเรียนปัจจุบัน (เพราะตามปกติต้องปิดภาคเรียนที่ 1 ก่อนจะเปิดภาคเรียนที่ 2)
 * ถ้าไม่ใช่ ให้ดูภาคเรียนที่ 1 แทน (ถ้ายังไม่เคยตั้งค่า GradingPeriods ไว้เลย ถือว่าเปิดเสมอ จึงได้ภาคเรียนที่ 1 เป็นค่าเริ่มต้นไปโดยปริยาย)
 * คืนค่า null ถ้าทั้งสองภาคเรียนถูกบังคับปิด หรือพ้นช่วงเวลาที่ตั้งไว้แล้วทั้งคู่ (ไม่มีภาคเรียนใดเปิดอยู่ตอนนี้เลย)
 */
function getCurrentOpenSemester(academicYearId) {
  if (isGradingPeriodOpen(academicYearId, 2)) return 2;
  if (isGradingPeriodOpen(academicYearId, 1)) return 1;
  return null;
}

/**
 * ดึงรายการช่วงเวลาบันทึกคะแนนทั้งหมด (ทุกปีการศึกษา/ภาคเรียน) พร้อมรายชื่อปีการศึกษา
 * สำหรับหน้าตั้งค่า "ตั้งเวลาบันทึกคะแนน" (นายทะเบียน/ผู้ช่วยนายทะเบียน)
 */
function handleGetGradingPeriods() {
  const academicYears = handleGetAcademicYears().data;
  const periods = getSheetData("GradingPeriods");
  return { status: "success", data: { academicYears, periods } };
}

/**
 * ตั้ง/แก้ไข ช่วงเวลาที่อนุญาตให้บันทึกคะแนนของปีการศึกษา + ภาคเรียนที่ระบุ (upsert ทับแถวเดิมถ้ามีอยู่แล้ว)
 */
function handleSetGradingPeriod(body) {
  const academicYearId = body.academicYearId;
  const semester = Number(body.semester);
  const startDateTime = body.startDateTime;
  const endDateTime = body.endDateTime;

  if (!academicYearId || (semester !== 1 && semester !== 2) || !startDateTime || !endDateTime) {
    return { status: "error", message: "กรุณากรอกข้อมูลให้ครบถ้วน" };
  }

  const startMs = new Date(startDateTime).getTime();
  const endMs = new Date(endDateTime).getTime();
  if (isNaN(startMs) || isNaN(endMs) || endMs <= startMs) {
    return { status: "error", message: "ช่วงเวลาไม่ถูกต้อง วันเวลาสิ้นสุดต้องอยู่หลังวันเวลาเริ่มต้น" };
  }

  const sheet = SS.getSheetByName("GradingPeriods");
  const values = sheet.getDataRange().getValues();
  const headers = values[0];
  const yearCol = headers.indexOf("AcademicYearID");
  const semCol = headers.indexOf("Semester");
  const startCol = headers.indexOf("StartDateTime");
  const endCol = headers.indexOf("EndDateTime");
  const manualCol = headers.indexOf("ManualStatus"); // อาจไม่มีในชีทเก่า ถ้าไม่พบให้ข้ามได้ ไม่ error

  if (yearCol === -1 || semCol === -1 || startCol === -1 || endCol === -1) {
    return { status: "error", message: "โครงสร้าง Sheet GradingPeriods ไม่ถูกต้อง" };
  }

  let rowIndex = -1;
  for (let i = 1; i < values.length; i++) {
    if (
      String(values[i][yearCol]) === String(academicYearId) &&
      String(values[i][semCol]) === String(semester)
    ) {
      rowIndex = i + 1; // เลขแถวจริง (1-based รวม header)
      break;
    }
  }

  if (rowIndex === -1) {
    const newRow = headers.map((h) => {
      if (h === "AcademicYearID") return academicYearId;
      if (h === "Semester") return semester;
      if (h === "StartDateTime") return startDateTime;
      if (h === "EndDateTime") return endDateTime;
      return ""; // รวมถึง ManualStatus ถ้ามีคอลัมน์นี้ -> เริ่มต้นเป็น AUTO เสมอ
    });
    sheet.appendRow(newRow);
  } else {
    sheet.getRange(rowIndex, startCol + 1).setValue(startDateTime);
    sheet.getRange(rowIndex, endCol + 1).setValue(endDateTime);
    // ตั้งช่วงเวลาใหม่ -> กลับไปใช้ตามช่วงเวลานี้เสมอ (ล้างสถานะบังคับเปิด/ปิดด้วยมือทิ้งไปโดยอัตโนมัติ)
    if (manualCol !== -1) {
      sheet.getRange(rowIndex, manualCol + 1).setValue("");
    }
  }

  return { status: "success", message: "บันทึกช่วงเวลาบันทึกคะแนนเรียบร้อยแล้ว" };
}

/**
 * ปุ่มเปิด/ปิดการบันทึกคะแนนแบบ "ไม่กำหนดเวลา" (บังคับ override ทับ StartDateTime/EndDateTime เสมอ)
 * manualStatus: "OPEN" = บังคับเปิดไม่จำกัดเวลา, "CLOSED" = บังคับปิดทันที, "" = เคลียร์กลับไปใช้ตามช่วงเวลาที่ตั้งไว้ (AUTO)
 */
function handleSetGradingPeriodManualStatus(body) {
  const academicYearId = body.academicYearId;
  const semester = Number(body.semester);
  const manualStatus = String(body.manualStatus || "").trim().toUpperCase();

  if (!academicYearId || (semester !== 1 && semester !== 2)) {
    return { status: "error", message: "กรุณาระบุปีการศึกษาและภาคเรียนให้ถูกต้อง" };
  }
  if (manualStatus !== "OPEN" && manualStatus !== "CLOSED" && manualStatus !== "") {
    return { status: "error", message: "สถานะไม่ถูกต้อง" };
  }

  const sheet = SS.getSheetByName("GradingPeriods");
  const values = sheet.getDataRange().getValues();
  const headers = values[0];
  const yearCol = headers.indexOf("AcademicYearID");
  const semCol = headers.indexOf("Semester");
  const manualCol = headers.indexOf("ManualStatus");

  if (yearCol === -1 || semCol === -1 || manualCol === -1) {
    return {
      status: "error",
      message: "ไม่พบคอลัมน์ ManualStatus ใน Sheet GradingPeriods กรุณาเพิ่มคอลัมน์นี้ก่อนใช้งานปุ่มเปิด/ปิดแบบไม่กำหนดเวลา",
    };
  }

  let rowIndex = -1;
  for (let i = 1; i < values.length; i++) {
    if (
      String(values[i][yearCol]) === String(academicYearId) &&
      String(values[i][semCol]) === String(semester)
    ) {
      rowIndex = i + 1; // เลขแถวจริง (1-based รวม header)
      break;
    }
  }

  if (rowIndex === -1) {
    // ยังไม่เคยมีแถวของปี/ภาคเรียนนี้เลย -> สร้างแถวใหม่ เว้นช่วงเวลาว่างไว้ (ใช้ปุ่มบังคับเปิด/ปิดอย่างเดียวได้โดยไม่ต้องตั้งช่วงเวลา)
    const newRow = headers.map((h) => {
      if (h === "AcademicYearID") return academicYearId;
      if (h === "Semester") return semester;
      if (h === "ManualStatus") return manualStatus;
      return "";
    });
    sheet.appendRow(newRow);
  } else {
    sheet.getRange(rowIndex, manualCol + 1).setValue(manualStatus);
  }

  return { status: "success", message: "บันทึกสถานะเรียบร้อยแล้ว" };
}

/**
 * สถานะช่วงเวลาบันทึกคะแนนของปีการศึกษาปัจจุบัน (ภาคเรียนที่ 1 และ 2) สำหรับตัวนับถอยหลังที่ Header
 * ใช้ได้ทุกบทบาทที่ login แล้ว (ตั้งใจไม่ใส่ไว้ใน ACTION_ROLES)
 */
function handleGetGradingPeriodStatus() {
  const academicYears = handleGetAcademicYears().data;
  const currentYear = academicYears.find(
    (y) => y.IsCurrent === true || String(y.IsCurrent).toUpperCase() === "TRUE"
  ) || academicYears[0];
  const academicYearId = currentYear ? currentYear.AcademicYearID : null;

  const periods = [1, 2].map((semester) => {
    const row = academicYearId ? findGradingPeriodRow(academicYearId, semester) : null;
    const isConfigured = !!(row && row.StartDateTime && row.EndDateTime);
    const manualStatus = row ? String(row.ManualStatus || "").trim().toUpperCase() : "";
    return {
      semester,
      startDateTime: isConfigured ? row.StartDateTime : null,
      endDateTime: isConfigured ? row.EndDateTime : null,
      isConfigured,
      manualStatus, // "OPEN" | "CLOSED" | "" (ใช้ตามช่วงเวลาปกติ)
      isOpen: academicYearId ? isGradingPeriodOpen(academicYearId, semester) : true,
    };
  });

  return { status: "success", data: { academicYearId, periods } };
}

// ===== สถานะการส่งผลการเรียนแยกรายภาคเรียน (Sheet: SemesterSubmissions) =====
// คอลัมน์: SubmissionID, SubjectID, ClassID, AcademicYearID, Semester, UserID, Timestamp
// เป็น "จุดล็อก" ของแต่ละภาคเรียนแยกอิสระจากกัน ครูสามารถส่งภาคเรียนที่ 1 ได้ก่อน โดยยังไม่ต้องมีคะแนนภาคเรียนที่ 2 เลย

/**
 * ปรับเป็นอ่านผ่านแคช (getCachedSheetData) แทนการอ่านทั้งชีตสดทุกครั้ง (getSheetData) — 26 ก.ย. 2569
 * เดิมฟังก์ชันนี้ถูกเรียกซ้ำๆ ภายในลูปวนทุกรายวิชาของหน้ารายงาน ปถ.06 (2 ครั้ง/วิชา สำหรับภาคเรียนที่ 1 และ 2)
 * ทำให้ห้องที่มีหลายรายวิชาต้องอ่านทั้งชีต SemesterSubmissions ซ้ำหลายสิบครั้งต่อการเปิดดูรายงาน 1 ครั้ง ทำให้หน้าโหลดช้ามาก
 * แคชไว้ 60 วินาที และต้องเรียก invalidateSheetCache("SemesterSubmissions") ทันทีทุกจุดที่เขียน/ลบแถวในชีตนี้
 * (ดู handleSubmitFinalResults / handleWithdrawFinalResults) เพื่อไม่ให้เห็นสถานะการส่งผลเก่าค้างอยู่
 */
function isSemesterSubmitted(subjectId, academicYearId, classId, semester) {
  return getCachedSheetData("SemesterSubmissions", 1800).some(
    (r) =>
      String(r.SubjectID) === String(subjectId) &&
      String(r.AcademicYearID) === String(academicYearId) &&
      String(r.ClassID) === String(classId) &&
      String(r.Semester) === String(semester)
  );
}

// เหมือน isSemesterSubmitted() แต่ไม่เจาะจงห้องเรียน (ไม่มี classId) — ใช้ตรวจก่อนแก้ "โครงสร้าง" ช่องเก็บคะแนน
// (GradeComponents/GradeSubComponents) ซึ่งใช้ร่วมกันทุกห้องของวิชา/ปีการศึกษา/ภาคเรียนเดียวกัน จึงต้องเช็คว่ามีห้องใดห้องหนึ่ง
// ส่งผลการเรียนไปแล้วหรือยัง ไม่ใช่เช็คเฉพาะห้องเดียว — 27 ก.ย. 2569
function isSemesterSubmittedForAnyClass(subjectId, academicYearId, semester) {
  return getCachedSheetData("SemesterSubmissions", 1800).some(
    (r) =>
      String(r.SubjectID) === String(subjectId) &&
      String(r.AcademicYearID) === String(academicYearId) &&
      String(r.Semester) === String(semester)
  );
}

// ลบแถวตามเลขแถวที่ระบุ โดยจัดกลุ่มแถวที่ติดกันเป็นช่วงต่อเนื่องแล้วลบทีละก้อนด้วย deleteRows()
// เรียงจากแถวมากไปน้อยก่อนเสมอ เพื่อไม่ให้เลขแถวเคลื่อนระหว่างลบ
function deleteSheetRowsDescending(sheet, rowNums) {
  const sorted = rowNums.slice().sort((a, b) => b - a);
  let i = 0;
  while (i < sorted.length) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j] - sorted[j + 1] === 1) j++;
    const endRow = sorted[i];
    const startRow = sorted[j];
    sheet.deleteRows(startRow, endRow - startRow + 1);
    i = j + 1;
  }
}

// ผลการเรียนทั้งปี (yearScore100/gradePoint ใน FinalResults) มีความหมายก็ต่อเมื่อส่งครบทั้ง 2 ภาคเรียนแล้วเท่านั้น
// ฟังก์ชันนี้จะถูกเรียกทุกครั้งหลังส่ง/ถอนผลการเรียนภาคเรียนใดภาคเรียนหนึ่ง เพื่อ sync ข้อมูลสรุปทั้งปีให้ตรงกับความเป็นจริงเสมอ:
// - ถ้าส่งครบทั้ง 2 ภาคเรียนแล้ว -> คำนวณคะแนนปีการศึกษา/ผลการเรียนจริง แล้วบันทึก (insert/update) ลง FinalResults
// - ถ้ายังไม่ครบ (เพิ่งส่งภาคเดียว หรือเพิ่งถอนภาคใดภาคหนึ่งออกไป) -> ลบข้อมูลสรุปทั้งปีเดิมทิ้ง ไม่ให้มีข้อมูลที่ไม่สมบูรณ์ค้างอยู่
// (ปถ.05 และรายงานอื่นๆ ที่ต้องใช้ผลทั้งปี จะยังคงเช็คจาก FinalResults เหมือนเดิม ไม่ต้องแก้ที่อื่น)
function syncFinalResultsForYear(subjectId, academicYearId, classId, userId) {
  const bothSubmitted =
    isSemesterSubmitted(subjectId, academicYearId, classId, 1) &&
    isSemesterSubmitted(subjectId, academicYearId, classId, 2);

  const sheet = SS.getSheetByName("FinalResults");
  const data = sheet.getDataRange().getValues();
  const headers = data[0];
  const colIndex = {};
  headers.forEach((h, i) => (colIndex[h] = i));

  const existingRowNums = [];
  const existingMap = {};
  for (let r = 1; r < data.length; r++) {
    const row = data[r];
    if (
      String(row[colIndex.SubjectID]) === String(subjectId) &&
      String(row[colIndex.AcademicYearID]) === String(academicYearId) &&
      String(row[colIndex.ClassID]) === String(classId)
    ) {
      existingRowNums.push(r + 1);
      existingMap[String(row[colIndex.StudentID])] = r + 1;
    }
  }

  if (!bothSubmitted) {
    deleteSheetRowsDescending(sheet, existingRowNums);
    return;
  }

  const built = buildFinalizeData(subjectId, academicYearId, classId, userId);
  if (built.status !== "success") return;
  const results = built.data;

  const now = new Date().toISOString();
  const rowsToAppend = [];

  const allFinalIds = getSheetData("FinalResults");
  let maxNum = allFinalIds.reduce((max, r) => {
    const match = String(r.FinalResultID || "").match(/^FR(\d+)$/);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);

  results.forEach((res) => {
    // ไม่บันทึก/ไม่อัปเดตผลการเรียนของนักเรียนที่ไม่ได้ "กำลังศึกษา" (แถวเดิมที่เคยบันทึกไว้คงอยู่ตามเดิม)
    if (res.isActive === false) return;
    const rowValues = [
      null,
      res.studentId,
      subjectId,
      classId,
      academicYearId,
      res.semester1Raw70,
      res.semester1Exam30,
      res.semester1Total100,
      res.semester2Raw70,
      res.semester2Exam30,
      res.semester2Total100,
      res.yearScore100,
      res.gradePoint,
      userId,
      now,
    ];

    const existingRowNum = existingMap[String(res.studentId)];
    if (existingRowNum) {
      rowValues[0] = data[existingRowNum - 1][colIndex.FinalResultID];
      for (let c = 1; c < headers.length; c++) {
        data[existingRowNum - 1][c] = rowValues[c];
      }
    } else {
      maxNum += 1;
      rowValues[0] = "FR" + String(maxNum).padStart(6, "0");
      rowsToAppend.push(rowValues);
    }
  });

  sheet.getRange(1, 1, data.length, headers.length).setValues(data);

  if (rowsToAppend.length > 0) {
    const lastRow = sheet.getLastRow();
    sheet.getRange(lastRow + 1, 1, rowsToAppend.length, headers.length).setValues(rowsToAppend);
  }
}

/**
 * ต้องได้รับ userId ของครูผู้เรียก (ที่ผ่านการตรวจสิทธิ์แล้วจากผู้เรียก) เพื่อส่งต่อให้ handleGetGradeSetup
 * ตรวจสิทธิ์ระดับห้อง/วิชาให้ทำที่ผู้เรียกฟังก์ชันนี้ (handleGetFinalizePageData/handleSubmitFinalResults) ก่อนเสมอ
 */
function buildFinalizeData(subjectId, academicYearId, classId, userId) {
  const setup1 = handleGetGradeSetup({ subjectId, academicYearId, semester: "1", userId });
  const setup2 = handleGetGradeSetup({ subjectId, academicYearId, semester: "2", userId });

  if (setup1.status !== "success") return setup1;
  if (setup2.status !== "success") return setup2;

  const components1 = setup1.data;
  const components2 = setup2.data;

  const allEnrollments = getCachedSheetData("StudentEnrollments", 1800).filter(
    (e) => String(e.ClassID) === String(classId)
  );
  const allStudents = getCachedSheetData("Students", 1800);

  const students = allEnrollments
    .map((e) => {
      const st = allStudents.find((s) => String(s.StudentID) === String(e.StudentID));
      if (!st) return null;
      return {
        studentId: st.StudentID,
        studentNumber: e.StudentNumber,
        fullName: st.PrefixName + st.FirstName + " " + st.LastName,
        isActive: isActiveStudentRow(st), // false = ไม่ได้ "กำลังศึกษา" ไม่บันทึกลง FinalResults
        studentStatus: st.Status || "",
      };
    })
    .filter(Boolean)
    .sort((a, b) => Number(a.studentNumber) - Number(b.studentNumber));

  const allScores = getStudentScoresWhere({ ClassID: classId, SubjectID: subjectId, AcademicYearID: academicYearId });

  const scoresMap1 = {};
  const scoresMap2 = {};
  allScores.forEach((sc) => {
    const key = sc.StudentID + "|" + sc.ComponentID + "|" + (sc.SubComponentID || "");
    if (String(sc.Semester) === "1") scoresMap1[key] = sc.Score;
    else if (String(sc.Semester) === "2") scoresMap2[key] = sc.Score;
  });

  const results = students.map((st) => {
    const sem1 = computeSemesterScores(components1, scoresMap1, st.studentId);
    const sem2 = computeSemesterScores(components2, scoresMap2, st.studentId);
    // คะแนนปี/เกรดคิดจากค่าที่ปัดแล้วเหมือนที่แสดงบนหน้าจอ (ดู computeYearScores)
    const yearScore100 = computeYearScores(sem1.raw70, sem1.exam30, sem2.raw70, sem2.exam30).total100;
    const gradePoint = scoreToGradePoint(yearScore100);

    return {
      studentId: st.studentId,
      studentNumber: st.studentNumber,
      fullName: st.fullName,
      isActive: st.isActive,
      studentStatus: st.studentStatus,
      semester1Raw70: sem1.raw70,
      semester1Exam30: sem1.exam30,
      semester1Total100: sem1.total100,
      semester2Raw70: sem2.raw70,
      semester2Exam30: sem2.exam30,
      semester2Total100: sem2.total100,
      yearScore100: yearScore100,
      gradePoint: gradePoint,
    };
  });

  return { status: "success", data: results };
}

/**
 * เหมือน buildFinalizeData แต่คำนวณเฉพาะภาคเรียนที่ 1 (ไม่แตะภาคเรียนที่ 2/ปีการศึกษา/ผลการเรียนเลย)
 * ใช้สำหรับออกรายงาน ปถ.05 กรณีส่งผลการเรียนแค่ภาคเรียนที่ 1 (ยังไม่ครบทั้งปี)
 */
function buildSemester1OnlyData(subjectId, academicYearId, classId, userId) {
  const setup1 = handleGetGradeSetup({ subjectId, academicYearId, semester: "1", userId });
  if (setup1.status !== "success") return setup1;
  const components1 = setup1.data;

  const allEnrollments = getCachedSheetData("StudentEnrollments", 1800).filter(
    (e) => String(e.ClassID) === String(classId)
  );
  const allStudents = getCachedSheetData("Students", 1800);

  const students = allEnrollments
    .map((e) => {
      const st = allStudents.find((s) => String(s.StudentID) === String(e.StudentID));
      if (!st) return null;
      return {
        studentId: st.StudentID,
        studentNumber: e.StudentNumber,
        fullName: st.PrefixName + st.FirstName + " " + st.LastName,
        isActive: isActiveStudentRow(st), // false = ไม่ได้ "กำลังศึกษา" ไม่บันทึกลง FinalResults
        studentStatus: st.Status || "",
      };
    })
    .filter(Boolean)
    .sort((a, b) => Number(a.studentNumber) - Number(b.studentNumber));

  const allScores = getStudentScoresWhere({ ClassID: classId, SubjectID: subjectId, AcademicYearID: academicYearId, Semester: 1 });

  const scoresMap1 = {};
  allScores.forEach((sc) => {
    const key = sc.StudentID + "|" + sc.ComponentID + "|" + (sc.SubComponentID || "");
    scoresMap1[key] = sc.Score;
  });

  const results = students.map((st) => {
    const sem1 = computeSemesterScores(components1, scoresMap1, st.studentId);
    return {
      studentId: st.studentId,
      studentNumber: st.studentNumber,
      fullName: st.fullName,
      isActive: st.isActive,
      studentStatus: st.studentStatus,
      semester1Raw70: sem1.raw70,
      semester1Exam30: sem1.exam30,
      semester1Total100: sem1.total100,
    };
  });

  return { status: "success", data: results };
}

function handleGetFinalizePageData(body) {
  const subjectId = body.subjectId;
  const academicYearId = body.academicYearId;
  const classId = body.classId;

  if (!isAssignedToTeach(body.userId, subjectId, academicYearId, classId)) {
    return { status: "error", message: "คุณไม่มีสิทธิ์เข้าถึงข้อมูลห้องเรียน/วิชานี้" };
  }

  const built = buildFinalizeData(subjectId, academicYearId, classId, body.userId);
  if (built.status !== "success") return built;

  const results = built.data;

  const isSubmittedSem1 = isSemesterSubmitted(subjectId, academicYearId, classId, 1);
  const isSubmittedSem2 = isSemesterSubmitted(subjectId, academicYearId, classId, 2);

  return {
    status: "success",
    data: {
      students: results,
      isSubmittedSem1: isSubmittedSem1,
      isSubmittedSem2: isSubmittedSem2,
      // ครบทั้งปี (ใช้เป็นเงื่อนไขเดิมสำหรับหน้ารายงาน ปถ.05 ไม่ต้องแก้ที่หน้านั้น)
      isSubmitted: isSubmittedSem1 && isSubmittedSem2,
    },
  };
}

/**
 * ตรวจสอบว่านักเรียนทุกคนในห้องนี้ กรอกคะแนนครบทุกช่องเก็บคะแนนของวิชา/ภาคเรียนนี้แล้วหรือยัง
 * ใช้เป็นเงื่อนไขก่อนอนุญาตให้ "ส่งผลการเรียน" (ปิดช่องโหว่เดิมที่ส่งได้แม้คะแนนไม่ครบ แล้วช่องที่ขาดถูกคิดเป็น 0 แบบเงียบๆ) — 5 ต.ค. 2569
 * คืน array ของนักเรียนที่ยังขาดคะแนน (ว่าง = ครบทุกคนแล้ว) ถ้ายังไม่ได้ตั้งค่าช่องเก็บคะแนนของภาคเรียนนี้เลย ถือว่านักเรียนทุกคน "ขาดคะแนน" เช่นกัน
 */
function getMissingScoreStudents(subjectId, academicYearId, classId, semester) {
  const enrollments = getActiveEnrollments().filter((e) => String(e.ClassID) === String(classId));
  if (enrollments.length === 0) return [];

  const allStudents = getCachedSheetData("Students", 1800);
  const studentInfo = (studentId) => {
    const st = allStudents.find((s) => String(s.StudentID) === String(studentId));
    return st ? (st.PrefixName || "") + (st.FirstName || "") + " " + (st.LastName || "") : String(studentId);
  };

  const components = getCachedSheetData("GradeComponents", 1800).filter(
    (c) =>
      String(c.SubjectID) === String(subjectId) &&
      String(c.AcademicYearID) === String(academicYearId) &&
      Number(c.Semester) === Number(semester)
  );

  if (components.length === 0) {
    // ยังไม่ได้ตั้งค่าช่องเก็บคะแนนของภาคเรียนนี้เลย = ไม่มีช่องให้กรอก ถือว่ายังกรอกคะแนนไม่ครบทั้งห้อง
    return enrollments
      .map((e) => ({ studentId: e.StudentID, studentNumber: e.StudentNumber, fullName: studentInfo(e.StudentID) }))
      .sort((a, b) => Number(a.studentNumber) - Number(b.studentNumber));
  }

  const subComponentsByComponentId = {};
  getCachedSheetData("GradeSubComponents", 1800).forEach((sc) => {
    const key = String(sc.ComponentID);
    if (!subComponentsByComponentId[key]) subComponentsByComponentId[key] = [];
    subComponentsByComponentId[key].push(sc);
  });

  const scores = getStudentScoresWhere({
    ClassID: classId,
    SubjectID: subjectId,
    AcademicYearID: academicYearId,
    Semester: Number(semester),
  });

  const missing = [];
  enrollments.forEach((e) => {
    const sid = String(e.StudentID);
    const scoresForStudent = scores.filter((sc) => String(sc.StudentID) === sid);

    const isMissing = components.some((c) => {
      const isFinalExam = c.ComponentType === "ปลายภาค";
      const expected = isFinalExam ? 1 : (subComponentsByComponentId[String(c.ComponentID)] || []).length;
      const recorded = isFinalExam
        ? scoresForStudent.filter((sc) => String(sc.ComponentID) === String(c.ComponentID)).length
        : new Set(
            scoresForStudent
              .filter((sc) => String(sc.ComponentID) === String(c.ComponentID))
              .map((sc) => String(sc.SubComponentID))
              // นับเฉพาะช่องที่ยังมีอยู่จริง (ไม่นับคะแนนค้างของช่องที่ถูกลบไปแล้ว)
              .filter((id) => (subComponentsByComponentId[String(c.ComponentID)] || []).some((x) => String(x.SubComponentID) === id))
          ).size;
      return recorded < expected;
    });

    if (isMissing) {
      missing.push({ studentId: e.StudentID, studentNumber: e.StudentNumber, fullName: studentInfo(e.StudentID) });
    }
  });

  return missing.sort((a, b) => Number(a.studentNumber) - Number(b.studentNumber));
}

function handleSubmitFinalResults(body) {
  const subjectId = body.subjectId;
  const academicYearId = body.academicYearId;
  const classId = body.classId;
  const semester = Number(body.semester);
  const userId = body.userId;

  if (!subjectId || !academicYearId || !classId || (semester !== 1 && semester !== 2)) {
    return { status: "error", message: "ข้อมูลไม่ครบถ้วน" };
  }

  if (!isAssignedToTeach(userId, subjectId, academicYearId, classId)) {
    return { status: "error", message: "คุณไม่มีสิทธิ์บันทึกผลการเรียนวิชา/ห้องเรียนนี้" };
  }

  const enrollmentCount = getActiveEnrollments().filter(
    (e) => String(e.ClassID) === String(classId)
  ).length;
  if (enrollmentCount === 0) {
    return { status: "error", message: "ไม่พบนักเรียนในห้องเรียนนี้" };
  }

  // ปิดช่องโหว่: ห้ามส่งผลการเรียนถ้ายังมีนักเรียนกรอกคะแนนไม่ครบทุกช่องเก็บคะแนนของภาคเรียนนี้ (เช็คก่อนเข้าคิว lock เพื่อตอบกลับเร็วถ้าเห็นได้ชัดว่าไม่ครบ)
  const missingBeforeLock = getMissingScoreStudents(subjectId, academicYearId, classId, semester);
  if (missingBeforeLock.length > 0) {
    return {
      status: "error",
      message: `ไม่สามารถส่งผลการเรียนได้ เนื่องจากยังมีนักเรียน ${missingBeforeLock.length} คน กรอกคะแนนภาคเรียนที่ ${semester} ไม่ครบทุกช่องเก็บคะแนน กรุณากรอกคะแนนให้ครบทุกคนก่อนส่งผลการเรียน`,
      missingStudents: missingBeforeLock,
    };
  }

  const lock = LockService.getScriptLock();
  const gotLock = lock.tryLock(20000);
  if (!gotLock) {
    return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  }

  try {
    // ตรวจซ้ำอีกครั้ง "หลังได้ lock แล้ว" เผื่อมีคะแนนบางช่องถูกลบออกไประหว่างที่คำขอนี้กำลังรอคิวพอดี (กันคะแนนไม่ครบหลุดเข้า FinalResults)
    const missingAfterLock = getMissingScoreStudents(subjectId, academicYearId, classId, semester);
    if (missingAfterLock.length > 0) {
      return {
        status: "error",
        message: `ไม่สามารถส่งผลการเรียนได้ เนื่องจากยังมีนักเรียน ${missingAfterLock.length} คน กรอกคะแนนภาคเรียนที่ ${semester} ไม่ครบทุกช่องเก็บคะแนน กรุณากรอกคะแนนให้ครบทุกคนก่อนส่งผลการเรียน`,
        missingStudents: missingAfterLock,
      };
    }

    // ต้องส่งภาคเรียนที่ 1 ก่อนเสมอ จึงจะส่งภาคเรียนที่ 2 ได้ (เช็คซ้ำในนี้ด้วยเพราะถืออยู่ในโซนที่ล็อกแล้ว
    // กันกรณีภาคเรียนที่ 1 เพิ่งถูกถอนออกไปพร้อมๆ กับที่คำขอนี้กำลังรอคิว)
    if (semester === 2 && !isSemesterSubmitted(subjectId, academicYearId, classId, 1)) {
      return {
        status: "error",
        message: 'ต้อง "ส่งผลการเรียน" ภาคเรียนที่ 1 ก่อน จึงจะส่งผลการเรียนภาคเรียนที่ 2 ได้',
      };
    }

    // เช็คซ้ำอีกครั้งด้วยข้อมูลสดหลังได้ล็อกแล้ว กันการส่งซ้ำซ้อนถ้ามีคำขอมาพร้อมกัน
    if (!isSemesterSubmitted(subjectId, academicYearId, classId, semester)) {
      const sheet = SS.getSheetByName("SemesterSubmissions");
      const allSubs = getSheetData("SemesterSubmissions");
      let maxNum = allSubs.reduce((max, r) => {
        const match = String(r.SubmissionID || "").match(/^SUB(\d+)$/);
        return match ? Math.max(max, Number(match[1])) : max;
      }, 0);
      sheet.appendRow([
        "SUB" + String(maxNum + 1).padStart(6, "0"),
        subjectId,
        classId,
        academicYearId,
        semester,
        userId,
        new Date().toISOString(),
      ]);
      invalidateSheetCache("SemesterSubmissions");
    }

    // ส่งครบทั้ง 2 ภาคเรียนแล้วหรือยัง ถ้าครบให้คำนวณคะแนนปีการศึกษาจริงและบันทึกลง FinalResults
    syncFinalResultsForYear(subjectId, academicYearId, classId, userId);

    return { status: "success" };
  } finally {
    lock.releaseLock();
  }
}

function handleWithdrawFinalResults(body) {
  const subjectId = body.subjectId;
  const academicYearId = body.academicYearId;
  const classId = body.classId;
  const semester = Number(body.semester);

  if (!subjectId || !academicYearId || !classId || (semester !== 1 && semester !== 2)) {
    return { status: "error", message: "ข้อมูลไม่ครบถ้วน" };
  }

  if (!isAssignedToTeach(body.userId, subjectId, academicYearId, classId)) {
    return { status: "error", message: "คุณไม่มีสิทธิ์ลบผลการเรียนวิชา/ห้องเรียนนี้" };
  }

  const lock = LockService.getScriptLock();
  const gotLock = lock.tryLock(20000);
  if (!gotLock) {
    return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  }

  try {
    // รักษาลำดับให้สอดคล้องกับตอนส่ง: ถ้าจะถอนภาคเรียนที่ 1 ต้องถอนภาคเรียนที่ 2 ออกไปก่อน (ถ้ามี)
    // ป้องกันไม่ให้เกิดสถานะ "ส่งภาค 2 แล้วแต่ภาค 1 ไม่ได้ส่ง" ซึ่งขัดกับกฎการส่งตามลำดับ
    if (semester === 1 && isSemesterSubmitted(subjectId, academicYearId, classId, 2)) {
      return {
        status: "error",
        message: 'ต้อง "ถอนผลการเรียน" ภาคเรียนที่ 2 ก่อน จึงจะถอนผลการเรียนภาคเรียนที่ 1 ได้',
      };
    }

    const sheet = SS.getSheetByName("SemesterSubmissions");
    const data = sheet.getDataRange().getValues();
    const headers = data[0];
    const colIndex = {};
    headers.forEach((h, i) => (colIndex[h] = i));

    const rowsToDelete = [];
    for (let r = 1; r < data.length; r++) {
      const row = data[r];
      if (
        String(row[colIndex.SubjectID]) === String(subjectId) &&
        String(row[colIndex.AcademicYearID]) === String(academicYearId) &&
        String(row[colIndex.ClassID]) === String(classId) &&
        String(row[colIndex.Semester]) === String(semester)
      ) {
        rowsToDelete.push(r + 1);
      }
    }
    deleteSheetRowsDescending(sheet, rowsToDelete);
    invalidateSheetCache("SemesterSubmissions");

    // ถอนภาคเรียนนี้ออกแล้ว ผลการเรียนทั้งปีย่อมไม่สมบูรณ์อีกต่อไป -> sync ให้ FinalResults ถูกลบออกไปด้วย
    syncFinalResultsForYear(subjectId, academicYearId, classId, body.userId);

    return { status: "success" };
  } finally {
    lock.releaseLock();
  }
}

/**
 * สร้างรายงาน "ปถ.05" (แบบบันทึกผลการพัฒนาคุณภาพของผู้เรียนรายวิชา) เป็นไฟล์ PDF
 * โดยคัดลอกจากไฟล์ Google Sheets ต้นแบบ (PT05_TEMPLATE_FILE_ID) แล้วกรอกข้อมูลจริงลงไป
 * ใช้ข้อมูลชุดเดียวกับที่คำนวณไว้แล้วใน buildFinalizeData() (หน้า "ตัดสินผลการเรียน")
 * ต้องเป็นครูที่ได้รับมอบหมายให้สอนวิชา/ห้องเรียนนี้เท่านั้นจึงจะเรียกใช้ได้
 */
function handleGenerateSubjectReport(body) {
  const subjectId = body.subjectId;
  const academicYearId = body.academicYearId;
  const classId = body.classId;
  const userId = body.userId;

  if (!subjectId || !academicYearId || !classId) {
    return { status: "error", message: "ข้อมูลไม่ครบถ้วน" };
  }

  if (!isAssignedToTeach(userId, subjectId, academicYearId, classId)) {
    return { status: "error", message: "คุณไม่มีสิทธิ์ออกรายงานวิชา/ห้องเรียนนี้" };
  }

  if (
    !PT05_TEMPLATE_FILE_ID ||
    PT05_TEMPLATE_FILE_ID.indexOf("ใส่_") === 0 ||
    !PT05_REPORTS_FOLDER_ID ||
    PT05_REPORTS_FOLDER_ID.indexOf("ใส่_") === 0
  ) {
    return { status: "error", message: "ระบบยังไม่ได้ตั้งค่าไฟล์เทมเพลต/โฟลเดอร์เก็บรายงาน ปถ.05 กรุณาติดต่อผู้ดูแลระบบ" };
  }

  // ต้อง "ส่งผลการเรียน" อย่างน้อยภาคเรียนที่ 1 ในเมนูตัดสินผลการเรียนของวิชา/ห้องนี้ก่อน จึงจะออกรายงาน ปถ.05 ได้
  // - ส่งแค่ภาคเรียนที่ 1 -> ออกรายงานได้ แต่แสดงเฉพาะข้อมูลภาคเรียนที่ 1 (คอลัมน์ภาคเรียนที่ 2/ปีการศึกษา/ผลการเรียน เป็น "-")
  // - ส่งครบทั้ง 2 ภาคเรียน -> ออกรายงานแบบเต็ม แสดงข้อมูลครบทุกคอลัมน์
  const isSem1Submitted = isSemesterSubmitted(subjectId, academicYearId, classId, 1);
  const isSem2Submitted = isSemesterSubmitted(subjectId, academicYearId, classId, 2);

  if (!isSem1Submitted) {
    return {
      status: "error",
      message: 'กรุณา "ส่งผลการเรียน" อย่างน้อยภาคเรียนที่ 1 ในเมนูตัดสินผลการเรียนของวิชา/ห้องนี้ก่อน จึงจะออกรายงาน ปถ.05 ได้',
    };
  }
  const reportScope = isSem2Submitted ? "full" : "sem1";

  const built =
    reportScope === "full"
      ? buildFinalizeData(subjectId, academicYearId, classId, userId)
      : buildSemester1OnlyData(subjectId, academicYearId, classId, userId);
  if (built.status !== "success") return built;

  const students = built.data;
  if (students.length === 0) {
    return { status: "error", message: "ไม่พบนักเรียนในห้องเรียนนี้" };
  }
  if (students.length > 40) {
    return { status: "error", message: "จำนวนนักเรียนเกินกว่าที่เทมเพลตรองรับ (สูงสุด 40 คน)" };
  }

  const subject = getSheetData("Subjects").find((s) => String(s.SubjectID) === String(subjectId));
  const cls = getSheetData("Classes").find((c) => String(c.ClassID) === String(classId));
  const academicYear = getSheetData("AcademicYears").find(
    (y) => String(y.AcademicYearID) === String(academicYearId)
  );
  const users = getSheetData("Users");

  if (!subject || !cls || !academicYear) {
    return { status: "error", message: "ไม่พบข้อมูลวิชา/ห้องเรียน/ปีการศึกษาที่เกี่ยวข้อง" };
  }

  // ครูผู้สอน (สูงสุด 3 คน) — เอาจากผู้ที่ได้รับมอบหมายให้สอนวิชานี้ ห้องนี้ ปีการศึกษานี้
  const teacherUserIds = [];
  getSheetData("TeachingAssignments").forEach((a) => {
    if (
      String(a.SubjectID) === String(subjectId) &&
      String(a.AcademicYearID) === String(academicYearId) &&
      String(a.ClassID) === String(classId) &&
      teacherUserIds.indexOf(String(a.TeacherUserID)) === -1
    ) {
      teacherUserIds.push(String(a.TeacherUserID));
    }
  });
  const teacherNames = teacherUserIds.slice(0, 3).map((uid) => {
    const u = users.find((usr) => String(usr.UserID) === String(uid));
    return u ? u.FullName : "";
  });

  const homeroomTeacher = users.find((u) => String(u.UserID) === String(cls.HomeroomTeacherUserID));
  const homeroomTeacherName = homeroomTeacher ? homeroomTeacher.FullName : "";

  const gradeLevelNumber = String(cls.GradeLevel).replace(/[^0-9]/g, "") || cls.GradeLevel;

  const sumOf = (arr) => arr.reduce((a, b) => a + b, 0);
  const avgOf = (arr) => sumOf(arr) / arr.length;
  const stdDevOf = (arr) => {
    const m = avgOf(arr);
    return Math.sqrt(arr.reduce((s, v) => s + Math.pow(v - m, 2), 0) / arr.length);
  };
  const round2 = (v) => Number(v.toFixed(2));

  // สรุปสถิติผลการเรียนของทั้งห้อง ตามช่องในเทมเพลต (ระดับ 4, 3.5, 3, 2.5, 2, 1.5, 1, 0)
  // มีความหมาย/คำนวณได้ก็ต่อเมื่อส่งผลครบทั้งปีแล้วเท่านั้น (ต้องมี gradePoint) — ถ้าเป็นรายงานภาคเรียนที่ 1 เพียงอย่างเดียว ใส่ "-" แทนทั้งหมด
  const gradeLevels = [4, 3.5, 3, 2.5, 2, 1.5, 1, 0];
  const total = students.length;
  let counts, percents, passPercent, failPercent, avgGrade, stdDev;

  if (reportScope === "full") {
    counts = gradeLevels.map((lv) => students.filter((st) => Number(st.gradePoint) === lv).length);
    percents = counts.map((c) => (c > 0 ? ((c / total) * 100).toFixed(2) : "-"));
    const passCount = students.filter((st) => Number(st.gradePoint) >= 3).length;
    const failCount = students.filter((st) => Number(st.gradePoint) === 0).length;
    passPercent = ((passCount / total) * 100).toFixed(2);
    failPercent = failCount > 0 ? ((failCount / total) * 100).toFixed(2) : "-";
    avgGrade = students.reduce((sum, st) => sum + Number(st.gradePoint), 0) / total;
    const variance = students.reduce((sum, st) => sum + Math.pow(Number(st.gradePoint) - avgGrade, 2), 0) / total;
    stdDev = Math.sqrt(variance);
  } else {
    counts = gradeLevels.map(() => "-");
    percents = gradeLevels.map(() => "-");
    passPercent = "-";
    failPercent = "-";
    avgGrade = null;
    stdDev = null;
  }

  // สถิติคะแนนดิบระดับ "ทั้งปี" สำหรับแผงสรุปในชีต "ประเมินผลสัมฤทธิ์" (คอลัมน์ K:M) — เช่นเดียวกัน มีความหมายเฉพาะตอนส่งครบทั้งปีแล้ว
  // คิดต่อนักเรียน 1 คน: ระหว่างภาค = เฉลี่ยระหว่างภาคของภาคเรียนที่ 1 และ 2 (เต็ม 70)
  //                       ปลายภาค = เฉลี่ยปลายภาคของภาคเรียนที่ 1 และ 2 (เต็ม 30)
  //                       รวม = คะแนนปีการศึกษา (yearScore100, เต็ม 100)
  let midtermValues = [];
  let finalExamValues = [];
  let yearTotalValues = [];
  let scorePanelRows = null;

  if (reportScope === "full") {
    // ใช้กฎปัดเดียวกับตอนส่งผลการเรียน (computeYearScores) เพื่อให้ ระหว่างภาค + ปลายภาค = รวม พอดีเสมอ (8 ต.ค. 2569)
    const yearScoresList = students.map((st) =>
      computeYearScores(st.semester1Raw70, st.semester1Exam30, st.semester2Raw70, st.semester2Exam30)
    );
    midtermValues = yearScoresList.map((y) => y.raw70);
    finalExamValues = yearScoresList.map((y) => y.exam30);
    yearTotalValues = yearScoresList.map((y) => y.total100);

    scorePanelRows = {
      sum: [midtermValues, finalExamValues, yearTotalValues].map((arr) => round2(sumOf(arr))),
      avg: [midtermValues, finalExamValues, yearTotalValues].map((arr) => round2(avgOf(arr))),
      sd: [midtermValues, finalExamValues, yearTotalValues].map((arr) => round2(stdDevOf(arr))),
      max: [midtermValues, finalExamValues, yearTotalValues].map((arr) => round2(Math.max.apply(null, arr))),
      min: [midtermValues, finalExamValues, yearTotalValues].map((arr) => round2(Math.min.apply(null, arr))),
    };
  }

  // คัดลอกไฟล์เทมเพลตไปไว้ในโฟลเดอร์เก็บรายงาน
  const fileName =
    "ปถ05_" +
    subjectId +
    "_" +
    subject.SubjectName +
    "_ป." +
    gradeLevelNumber +
    "-" +
    cls.RoomNumber +
    "_" +
    academicYear.Year +
    (reportScope === "sem1" ? "_ภาคเรียนที่1" : "");
  const reportsFolder = DriveApp.getFolderById(PT05_REPORTS_FOLDER_ID);
  const templateFile = DriveApp.getFileById(PT05_TEMPLATE_FILE_ID);
  let pdfT = Date.now(); // จับเวลาขั้นสร้าง PDF ลง PerfLog (18 ธ.ค. 2569)
  const copyFile = templateFile.makeCopy(fileName, reportsFolder);
  perfMark("pdf.copyFile", pdfT);

  try {
    pdfT = Date.now();
    const reportSs = SpreadsheetApp.openById(copyFile.getId());
    perfMark("pdf.open", pdfT);
    pdfT = Date.now();
    const coverSheet = reportSs.getSheetByName("หน้าปก");
    const scoreSheet = reportSs.getSheetByName("ประเมินผลสัมฤทธิ์");

    // ----- หน้าปก -----
    coverSheet
      .getRange("A9")
      .setValue("ชั้นประถมศึกษาปีที่  " + gradeLevelNumber + "/" + cls.RoomNumber + "  ปีการศึกษา  " + academicYear.Year);
    coverSheet.getRange("A11").setValue("กลุ่มสาระการเรียนรู้" + (subject.SubjectGroup || ""));
    coverSheet.getRange("A12").setValue("รหัสวิชา  " + subjectId + "  รายวิชา  " + subject.SubjectName);
    coverSheet.getRange("A13").setValue("เวลาเรียน  " + (subject.Hours || "") + "  ชั่วโมง/ปี");

    coverSheet.getRange("I15").setValue(teacherNames[0] || "");
    coverSheet.getRange("I16").setValue(teacherNames[1] || "");
    coverSheet.getRange("I17").setValue(teacherNames[2] || "");
    coverSheet.getRange("I18").setValue(homeroomTeacherName);

    // หมายเหตุ: เทมเพลตเวอร์ชันนี้ตัดคอลัมน์ "จำนวนนักเรียนที่เข้าสอบ" ออก และเลื่อนบล็อกสถิติขึ้น 1 แถวเทียบกับเวอร์ชันก่อนหน้า
    coverSheet.getRange("A23").setValue(total);

    const countCells = ["G23", "I23", "K23", "M23", "O23", "Q23", "S23", "U23"];
    const percentCells = ["G24", "I24", "K24", "M24", "O24", "Q24", "S24", "U24"];
    countCells.forEach((cell, idx) => coverSheet.getRange(cell).setValue(counts[idx] > 0 ? counts[idx] : "-"));
    percentCells.forEach((cell, idx) => coverSheet.getRange(cell).setValue(percents[idx]));
    // ระดับ "ร" (W23/W24) และ "มส" (Y23/Y24) — ระบบยังไม่มีการติดตามผลไม่สมบูรณ์/ไม่ผ่านสอบ จึงไม่มีข้อมูล
    coverSheet.getRange("W23").setValue("-");
    coverSheet.getRange("Y23").setValue("-");
    coverSheet.getRange("W24").setValue("-");
    coverSheet.getRange("Y24").setValue("-");

    coverSheet.getRange("L25").setValue(passPercent);
    coverSheet.getRange("AA25").setValue(avgGrade !== null ? avgGrade.toFixed(2) : "-");
    coverSheet.getRange("L26").setValue(failPercent);
    coverSheet.getRange("AA26").setValue(stdDev !== null ? stdDev.toFixed(2) : "-");

    // ----- ประเมินผลสัมฤทธิ์ -----
    scoreSheet
      .getRange("A1")
      .setValue("แบบประเมินผลคุณภาพผู้เรียน  รายวิชา  " + subject.SubjectName + "  (" + subjectId + ")");
    scoreSheet
      .getRange("A2")
      .setValue("ชั้นประถมศึกษาปีที่  " + gradeLevelNumber + "/" + cls.RoomNumber + "  ปีการศึกษา  " + academicYear.Year);

    // เทมเพลตเวอร์ชันนี้เพิ่มคอลัมน์ "ปีการศึกษา" (ระหว่าง/ปลายภาค/รวม) ไว้ก่อนคอลัมน์ "ผลการเรียน"
    // ระหว่าง = เฉลี่ยระหว่างภาคของภาคเรียนที่ 1 และ 2 (เต็ม 70), ปลายภาค = เฉลี่ยปลายภาคของภาคเรียนที่ 1 และ 2 (เต็ม 30)
    // รวม = คะแนนปีการศึกษา (yearScore100, เต็ม 100) — ใช้ค่าเดียวกับที่คำนวณไว้แล้วสำหรับแผงสถิติด้านล่าง
    const maxDataRows = 40;
    const rows = [];
    for (let i = 0; i < maxDataRows; i++) {
      const st = students[i];
      if (!st) {
        rows.push(["", "", "", "", "", "", "", "", "", "", "", ""]);
        continue;
      }
      if (reportScope === "full") {
        rows.push([
          st.studentNumber,
          st.fullName,
          Number(st.semester1Raw70.toFixed(2)),
          Number(st.semester1Exam30.toFixed(2)),
          Number(st.semester1Total100.toFixed(2)),
          Number(st.semester2Raw70.toFixed(2)),
          Number(st.semester2Exam30.toFixed(2)),
          Number(st.semester2Total100.toFixed(2)),
          Number(midtermValues[i].toFixed(2)),
          Number(finalExamValues[i].toFixed(2)),
          Number(yearTotalValues[i].toFixed(2)),
          st.gradePoint,
        ]);
      } else {
        // ส่งแค่ภาคเรียนที่ 1 -> แสดงเฉพาะคอลัมน์ภาคเรียนที่ 1 ส่วนภาคเรียนที่ 2/ปีการศึกษา/ผลการเรียน ยังไม่มีข้อมูลจริง ใส่ "-"
        rows.push([
          st.studentNumber,
          st.fullName,
          Number(st.semester1Raw70.toFixed(2)),
          Number(st.semester1Exam30.toFixed(2)),
          Number(st.semester1Total100.toFixed(2)),
          "-",
          "-",
          "-",
          "-",
          "-",
          "-",
          "-",
        ]);
      }
    }
    scoreSheet.getRange(7, 1, maxDataRows, 12).setValues(rows);

    // แผงสรุปสถิติผลสัมฤทธิ์ "สารสนเทศระดับห้องเรียน" (คอลัมน์ M:O ในเทมเพลตเวอร์ชันนี้) — คิดคะแนนเป็นระดับ "ทั้งปี" ตามที่กำหนด
    // มีความหมายเฉพาะตอนส่งครบทั้งปีแล้ว ถ้าเป็นรายงานภาคเรียนที่ 1 เพียงอย่างเดียว ใส่ "-" แทนทั้งแผง
    if (reportScope === "full") {
      scoreSheet.getRange("M10:O10").setValues([scorePanelRows.sum]);
      scoreSheet.getRange("M13:O13").setValues([scorePanelRows.avg]);
      scoreSheet.getRange("M16:O16").setValues([scorePanelRows.sd]);
      scoreSheet.getRange("M19:O19").setValues([scorePanelRows.max]);
      scoreSheet.getRange("M22:O22").setValues([scorePanelRows.min]);
    } else {
      const dashRow = [["-", "-", "-"]];
      scoreSheet.getRange("M10:O10").setValues(dashRow);
      scoreSheet.getRange("M13:O13").setValues(dashRow);
      scoreSheet.getRange("M16:O16").setValues(dashRow);
      scoreSheet.getRange("M19:O19").setValues(dashRow);
      scoreSheet.getRange("M22:O22").setValues(dashRow);
    }

    // ผลการเรียนเฉลี่ย — เป็นค่าเดียว ไม่แยกระหว่าง/ปลายภาค จึงใส่ไว้ที่ช่อง "รวม" เท่านั้น (มีความหมายเฉพาะตอนส่งครบทั้งปีแล้ว)
    scoreSheet.getRange("M26").setValue("-");
    scoreSheet.getRange("N26").setValue("-");
    scoreSheet.getRange("O26").setValue(avgGrade !== null ? round2(avgGrade) : "-");

    // ตารางกระจายผลการเรียน (N28:O35) — ใช้ตัวเลขชุดเดียวกับที่กรอกในชีต "หน้าปก"
    // คอลัมน์ M28:M35 (ระดับผลการเรียน) เป็นค่าที่มีอยู่แล้วในเทมเพลต ไม่ต้องเขียนทับ
    const distributionRows = gradeLevels.map((lv, idx) => [counts[idx] > 0 ? counts[idx] : "-", percents[idx]]);
    scoreSheet.getRange(28, 14, gradeLevels.length, 2).setValues(distributionRows);

    perfMark("pdf.fill", pdfT);
    pdfT = Date.now();
    SpreadsheetApp.flush();
    perfMark("pdf.flush", pdfT);

    // ส่งออกเป็น PDF ทุกชีตในไฟล์ (ไม่ระบุ gid) รวมเป็นไฟล์เดียว หน้าปกก่อน แล้วตามด้วยตารางคะแนน
    const exportUrl =
      "https://docs.google.com/spreadsheets/d/" +
      copyFile.getId() +
      "/export?format=pdf&size=A4&portrait=true&scale=4&top_margin=0.25&bottom_margin=0.25&left_margin=0.25&right_margin=0.25&horizontal_alignment=CENTER&vertical_alignment=TOP&sheetnames=false&printtitle=false&pagenumbers=false&gridlines=false&fzr=false";
    pdfT = Date.now();
    const pdfResponse = UrlFetchApp.fetch(exportUrl, {
      headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken() },
      muteHttpExceptions: true,
    });
    perfMark("pdf.export", pdfT);

    if (pdfResponse.getResponseCode() !== 200) {
      return { status: "error", message: "ไม่สามารถสร้างไฟล์ PDF ได้ กรุณาลองใหม่อีกครั้ง" };
    }

    const pdfBlob = pdfResponse.getBlob().setName(fileName + ".pdf");
    const pdfFile = reportsFolder.createFile(pdfBlob);
    const base64 = Utilities.base64Encode(pdfBlob.getBytes());

    return {
      status: "success",
      data: {
        fileName: fileName + ".pdf",
        driveUrl: pdfFile.getUrl(),
        base64: base64,
      },
    };
  } finally {
    // เก็บเฉพาะไฟล์ PDF ไว้ ลบไฟล์ Google Sheets ชั่วคราวที่ใช้กรอกข้อมูลทิ้ง
    pdfT = Date.now();
    copyFile.setTrashed(true);
    perfMark("pdf.trash", pdfT);
  }
}

/**
 * ===== ตรวจก่อนใช้กฎปัดเศษใหม่ (9 ต.ค. 2569) — "ไม่เขียนข้อมูลใดๆ" แสดงผลที่ View > Logs เท่านั้น =====
 * เทียบผล (คะแนนปี/เกรด) ที่เก็บไว้ใน FinalResults กับผลที่จะได้เมื่อคำนวณด้วยกฎใหม่ แล้วแสดงเฉพาะนักเรียนที่ "เกรดเปลี่ยน"
 * วิธีใช้: Apps Script Editor > เลือกฟังก์ชัน previewFinalResultsRoundingChanges > กด Run > ดูผลที่ View > Logs
 * ถ้าพอใจผล ค่อยรัน recomputeAllFinalResultsWithRounding() เพื่อเขียนผลใหม่ลงชีตจริง
 */
function previewFinalResultsRoundingChanges() {
  // อ่านตามตำแหน่งคอลัมน์ (เหมือน getFinalResultsByClass): 1 StudentID, 2 SubjectID, 3 ClassID, 4 AcademicYearID, 11 YearScore100, 12 GradePoint
  const finalRows = SS.getSheetByName("FinalResults")
    .getDataRange()
    .getValues()
    .slice(1)
    .map((x) => ({ StudentID: x[1], SubjectID: x[2], ClassID: x[3], AcademicYearID: x[4], YearScore100: x[11], GradePoint: x[12] }));
  const assignments = getSheetData("TeachingAssignments");
  const done = {};
  let totalStudents = 0;
  let scoreChanged = 0;
  let gradeChanged = 0;

  finalRows.forEach((r) => {
    const key = [r.SubjectID, r.AcademicYearID, r.ClassID].join("|");
    if (done[key]) return;
    done[key] = true;

    const teacher = assignments.find(
      (a) =>
        String(a.SubjectID) === String(r.SubjectID) &&
        String(a.AcademicYearID) === String(r.AcademicYearID) &&
        String(a.ClassID) === String(r.ClassID)
    );
    if (!teacher) {
      Logger.log("ข้าม (ไม่พบครูผู้สอนที่มอบหมาย): " + key);
      return;
    }

    const built = buildFinalizeData(r.SubjectID, r.AcademicYearID, r.ClassID, teacher.TeacherUserID);
    if (built.status !== "success") return;

    const oldByStudent = {};
    finalRows.forEach((f) => {
      if (
        String(f.SubjectID) === String(r.SubjectID) &&
        String(f.AcademicYearID) === String(r.AcademicYearID) &&
        String(f.ClassID) === String(r.ClassID)
      ) {
        oldByStudent[String(f.StudentID)] = f;
      }
    });

    built.data.forEach((res) => {
      const old = oldByStudent[String(res.studentId)];
      if (!old || res.isActive === false) return;
      totalStudents++;
      if (Number(old.YearScore100) !== Number(res.yearScore100)) scoreChanged++;
      if (Number(old.GradePoint) !== Number(res.gradePoint)) {
        gradeChanged++;
        Logger.log(
          key + " | นักเรียน " + res.studentId + " " + (res.fullName || "") +
            " | คะแนนปี " + old.YearScore100 + " -> " + res.yearScore100 +
            " | เกรด " + old.GradePoint + " -> " + res.gradePoint
        );
      }
    });
  });

  Logger.log(
    "สรุป: ตรวจ " + totalStudents + " รายการ | คะแนนปีเปลี่ยน " + scoreChanged + " | เกรดเปลี่ยน " + gradeChanged +
      " (ยังไม่มีการเขียนข้อมูลใดๆ)"
  );
}

/**
 * ===== งานบำรุงรักษา (รันมือครั้งเดียวจาก Apps Script Editor) — 7 ต.ค. 2569 =====
 * คำนวณคะแนนปี/เกรดใน FinalResults ใหม่ทั้งหมดด้วยกฎการปัดล่าสุด (ทศนิยม 2 ตำแหน่ง ตัดเกรดตามค่าที่แสดง)
 * ใช้กับวิชา/ห้อง/ปีที่ "ส่งผลการเรียนครบทั้ง 2 ภาคเรียน" และมีแถวใน FinalResults อยู่แล้วเท่านั้น (ไม่สร้างผลใหม่ให้วิชาที่ยังส่งไม่ครบ)
 * วิธีใช้: เปิด Apps Script Editor > เลือกฟังก์ชัน recomputeAllFinalResultsWithRounding > กด Run > ดูผลที่ View > Logs
 */
function recomputeAllFinalResultsWithRounding() {
  const finalRows = getSheetData("FinalResults");
  const assignments = getSheetData("TeachingAssignments");
  const done = {};
  let recomputed = 0;
  let skipped = 0;

  finalRows.forEach((r) => {
    const key = [r.SubjectID, r.AcademicYearID, r.ClassID].join("|");
    if (done[key]) return;
    done[key] = true;

    const teacher = assignments.find(
      (a) =>
        String(a.SubjectID) === String(r.SubjectID) &&
        String(a.AcademicYearID) === String(r.AcademicYearID) &&
        String(a.ClassID) === String(r.ClassID)
    );
    if (!teacher) {
      skipped++;
      Logger.log("ข้าม (ไม่พบครูผู้สอนที่มอบหมาย): " + key);
      return;
    }
    // ขอ lock ทีละชุด (ใช้ lock เดียวกับตอนส่ง/ถอนผลการเรียน) กันชนกับครูที่กำลังส่งผลอยู่
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(20000)) {
      skipped++;
      Logger.log("ข้าม (ระบบกำลังถูกใช้งาน ขอ lock ไม่ได้): " + key + " — รันฟังก์ชันนี้ซ้ำอีกครั้งได้");
      return;
    }
    try {
      syncFinalResultsForYear(r.SubjectID, r.AcademicYearID, r.ClassID, teacher.TeacherUserID);
      recomputed++;
    } finally {
      lock.releaseLock();
    }
  });

  Logger.log("คำนวณใหม่แล้ว " + recomputed + " ชุด (วิชา/ห้อง/ปี) ข้าม " + skipped + " ชุด");
}

/**
 * ===== ล้างเซสชันที่หมดอายุ (8 ต.ค. 2569) =====
 * ชีต Sessions เพิ่มแถวทุกครั้งที่ login แต่แถวหมดอายุจะถูกลบเฉพาะเมื่อมีคนใช้ token นั้นอีกครั้ง ทำให้ชีตโตขึ้นเรื่อยๆ
 * และ verifySession ต้องอ่านทั้งชีตทุกครั้งที่แคชหมด -> ฟังก์ชันนี้ลบแถวที่หมดอายุทิ้งทั้งหมดในครั้งเดียว
 * ตั้งให้รันอัตโนมัติวันละครั้งด้วย setupSessionCleanupTrigger() (รันมือครั้งเดียว)
 */
function cleanupExpiredSessions() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    Logger.log("ขอ lock ไม่ได้ ข้ามรอบนี้");
    return;
  }
  try {
    const sheet = SS.getSheetByName("Sessions");
    if (!sheet) return;
    const lastRow = sheet.getLastRow();
    if (lastRow < 2) return;

    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    const expIdx = headers.indexOf("ExpiresAt");
    if (expIdx === -1) throw new Error("ไม่พบคอลัมน์ ExpiresAt ในชีต Sessions");

    const expValues = sheet.getRange(2, expIdx + 1, lastRow - 1, 1).getValues();
    const now = Date.now();
    const rowsToDelete = [];
    expValues.forEach((row, i) => {
      const t = new Date(row[0]).getTime();
      if (isNaN(t) || t < now) rowsToDelete.push(i + 2);
    });

    if (rowsToDelete.length > 0) deleteSheetRowsDescending(sheet, rowsToDelete);
    Logger.log("ลบเซสชันที่หมดอายุแล้ว " + rowsToDelete.length + " รายการ");
  } finally {
    lock.releaseLock();
  }
}

/**
 * รันมือครั้งเดียวจาก Apps Script Editor เพื่อตั้งให้ cleanupExpiredSessions() ทำงานอัตโนมัติทุกวันเวลาตี 3 (ไม่สร้างซ้ำถ้ามีอยู่แล้ว)
 */
function setupSessionCleanupTrigger() {
  const exists = ScriptApp.getProjectTriggers().some((t) => t.getHandlerFunction() === "cleanupExpiredSessions");
  if (exists) {
    Logger.log("มี trigger ล้างเซสชันอยู่แล้ว ไม่สร้างซ้ำ");
    return;
  }
  ScriptApp.newTrigger("cleanupExpiredSessions").timeBased().everyDays(1).atHour(3).create();
  Logger.log("ตั้ง trigger ล้างเซสชันรายวัน (ตี 3) เรียบร้อย");
}
// =====================================================================
// ===== ปถ.01 (ปพ.7) ใบรับรองผลการเรียน — 20 ธ.ค. 2569 =====
// แม่แบบ: สร้างใหม่ตามไฟล์ "ปถ.01.xlsx" ของผู้ใช้ ให้พอดี A4 (ฟอนต์ Sarabun ขนาดเดียวกันทั้งตาราง)
//   A1 เลขที่ · A5/E5 ชื่อ/เลขประชาชน · A6/E6 เลขประจำตัว/วันเกิด · A7/E7 บิดา/มารดา · A8 สถานภาพ
//   แถว 10 หัวปี (A/D/G) · แถว 11-34 รายวิชา 24 แถว (A ชื่อ, B ชั่วโมง, C เกรด / D-F / G-I)
//   แถว 36-44 คอลัมน์ A-C สรุปรายวิชาพื้นฐาน + แยกชั้นปี · G35-I45 กลุ่มสาระ · A47 วันที่ออก · B51/E51 ผู้ลงนาม
// กติกา (ตรวจกับตัวอย่างที่ผู้ใช้ทำมือ 16853 ตรงทุกค่า):
//   - ช่วงชั้น ป.4-6 (หรือ ป.1-3) แสดง 3 ปี ปีปัจจุบันแสดงหัวปีอย่างเดียว
//   - ใช้เฉพาะปีที่จบแล้ว (ผลใน HistoricalResults) ไม่รวมกิจกรรมพัฒนาผู้เรียน
//   - ชั่วโมง = หน่วยกิต x 40, ผลการเรียนเฉลี่ย = ถ่วงด้วยชั่วโมง ปัดทศนิยม 2 ตำแหน่ง (ปัดครึ่งขึ้น)
//   - กลุ่มสาระ = พื้นฐาน + เพิ่มเติม ตามอักษรตัวแรกของรหัสวิชา
// เลขที่: รันต่อเนื่องตามปี พ.ศ. ที่ออก บันทึกในชีต Pt01Issues (สร้างด้วย Pt01_1_CreateLog ใน CurriculumSetup.js)
// =====================================================================
const PT01_TEMPLATE_FILE_ID = "1GG43iAqaqlJDAoSzgzIgAflJrCy-nhJRscp7CwkSTZ4"; // แม่แบบ A4 v2 (20 ธ.ค. 2569): Sarabun, กว้าง 936px, แถวรายวิชาปรับสูงอัตโนมัติ, ครุฑ 3 ซม.
const PT01_LOG_SHEET = "Pt01Issues";
const PT01_LOG_HEADERS = ["IssueID", "DocNo", "IssueYear", "StudentID", "StudentName", "ClassID", "GradeLevel", "IssueDate", "RegistrarName", "DirectorName", "Mode", "IssuedBy", "IssuedAt", "Status"];
const PT01_THAI_MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
const PT01_GROUPS = [
  { key: "ท", label: "ภาษาไทย" },
  { key: "ค", label: "คณิตศาสตร์" },
  { key: "ว", label: "วิทยาศาสตร์และเทคโนโลยี" },
  { key: "ส", label: "สังคมศึกษา ศาสนาและวัฒนธรรม" },
  { key: "พ", label: "สุขศึกษาและพลศึกษา" },
  { key: "ศ", label: "ศิลปะ" },
  { key: "ง", label: "การงานอาชีพ" },
  { key: "อ", label: "ภาษาต่างประเทศ" },
  { key: "IS", label: "การศึกษาค้นคว้าด้วยตนเอง (IS)" },
];
const PT01_FOREIGN_PREFIX = { "อ": 1, "จ": 1, "ญ": 1, "ฝ": 1, "ซ": 1, "ร": 1, "ม": 1 };

// ปัดทศนิยม 2 ตำแหน่งแบบปัดครึ่งขึ้น (กันเศษทศนิยมของเลขฐานสอง เช่น 2.375)
function pt01Round2_(x) {
  return Math.round(x * 100 + 1e-7) / 100;
}

function pt01Avg_(rows) {
  let hours = 0;
  let sum = 0;
  rows.forEach((r) => {
    if (typeof r.gradeNum !== "number") return;
    hours += r.hours;
    sum += r.gradeNum * r.hours;
  });
  return { hours: hours, gpa: hours > 0 ? pt01Round2_(sum / hours) : null };
}

function pt01GroupKey_(row) {
  if (/ค้นคว้า|\bIS\b/i.test(row.subjectName) || /^I/i.test(row.subjectId)) return "IS";
  const p = String(row.subjectId).charAt(0);
  if (PT01_FOREIGN_PREFIX[p]) return "อ";
  return p;
}

// "2014-06-12" (ค.ศ.) หรือ Date -> "12 มิถุนายน พ.ศ. 2557"
function pt01ThaiDate_(v) {
  let d = null;
  if (v instanceof Date) d = v;
  else {
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(String(v || "").trim());
    if (m) {
      let y = Number(m[1]);
      if (y > 2400) y -= 543;
      d = new Date(y, Number(m[2]) - 1, Number(m[3]));
    }
  }
  if (!d || isNaN(d.getTime())) return String(v || "");
  return d.getDate() + " " + PT01_THAI_MONTHS[d.getMonth()] + " " + (d.getFullYear() + 543);
}

function pt01GradeWord_(n) {
  return "ประถมศึกษาปีที่ " + n;
}

// ประเภทใบรับรอง (เลือกตอนออกเอกสาร) -> ชื่อเรื่องกลางหน้า
const PT01_DOC_TYPES = {
  transcript: "ใบรับรองผลการเรียน",
  status: "ใบรับรองสถานภาพนักเรียน",
  conduct: "ใบรับรองความประพฤติ",
};

// ข้อความ "มีสถานภาพทางการเรียนดังนี้ ..." เริ่มต้นของแต่ละประเภท (ผู้ใช้แก้รายคนได้ที่หน้าเว็บ)
function pt01DefaultStatusText_(docType, gradeNumber, year) {
  const g = "กำลังศึกษาชั้น" + pt01GradeWord_(gradeNumber);
  if (docType === "status") return g + " ปีการศึกษา " + year + " มีสถานภาพเป็นนักเรียนของโรงเรียนนี้จริง";
  if (docType === "conduct") return g + " เป็นผู้มีความประพฤติเรียบร้อย ไม่เคยถูกลงโทษทางวินัย";
  return g + " มีความประพฤติเรียบร้อย โดยมีผลการเรียนดังนี้";
}

/**
 * ข้อมูลที่ใช้ร่วมกันของทุกคน (อ่านครั้งเดียวต่อคำขอ)
 */
function pt01Context_() {
  const info = curriculumYearInfo_("");
  const cur = info.years.find((y) => String(y.AcademicYearID) === String(info.currentYearId));
  const yearIdByYear = {};
  const yearById = {};
  info.years.forEach((y) => {
    yearIdByYear[String(y.Year)] = String(y.AcademicYearID);
    yearById[String(y.AcademicYearID)] = String(y.Year);
  });
  const subjectById = {};
  getSheetData("Subjects").forEach((s) => (subjectById[String(s.SubjectID).trim()] = s));
  const curriculum = {}; // ปี -> ชั้น -> รหัส -> แถว
  getSheetData("CurriculumYears").forEach((r) => {
    const y = String(r.AcademicYearID).trim();
    const g = String(r.GradeLevel).trim();
    const sid = String(r.SubjectID).trim();
    const useOwn = String(r.SubjectName === undefined || r.SubjectName === null ? "" : r.SubjectName).trim() !== "";
    const src = useOwn ? r : subjectById[sid] || r;
    curriculum[y] = curriculum[y] || {};
    curriculum[y][g] = curriculum[y][g] || {};
    curriculum[y][g][sid] = { name: src.SubjectName, type: src.SubjectType, credit: src.Credit, orderIndex: r.OrderIndex };
  });
  const histByStudent = {};
  getSheetData(HIST_SHEET).forEach((r) => {
    const k = String(r.StudentID).trim();
    (histByStudent[k] = histByStudent[k] || []).push(r);
  });
  const studentById = {};
  getSheetData("Students").forEach((s) => (studentById[String(s.StudentID).trim()] = s));
  // ปีปัจจุบัน: รายวิชาที่แต่ละห้องเรียนจริง (ตารางสอน) + ห้องของนักเรียนแต่ละคน
  const taByClass = {};
  getSheetData("TeachingAssignments").forEach((r) => {
    if (String(r.AcademicYearID).trim() !== String(info.currentYearId)) return;
    const c = String(r.ClassID).trim();
    (taByClass[c] = taByClass[c] || []).push(String(r.SubjectID).trim());
  });
  const curClassIds = {};
  getCachedSheetData("Classes", 1800).forEach((c) => {
    if (String(c.AcademicYearID) === String(info.currentYearId)) curClassIds[String(c.ClassID)] = true;
  });
  const classOfStudent = {};
  getActiveEnrollments().forEach((e) => {
    const c = String(e.ClassID).trim();
    if (curClassIds[c]) classOfStudent[String(e.StudentID).trim()] = c;
  });
  return {
    info: info,
    taByClass: taByClass,
    classOfStudent: classOfStudent,
    currentYearId: String(info.currentYearId),
    currentYear: cur ? Number(cur.Year) : NaN,
    yearIdByYear: yearIdByYear,
    yearById: yearById,
    subjectById: subjectById,
    curriculum: curriculum,
    histByStudent: histByStudent,
    studentById: studentById,
  };
}

/**
 * คำนวณเนื้อหาใบรับรองของนักเรียน 1 คน (ไม่แตะชีต) — currentGradeLevel เช่น "ป.6"
 */
function buildPt01Data_(ctx, studentId, currentGradeLevel) {
  const sid = String(studentId).trim();
  const g = histGradeNumber_(currentGradeLevel);
  if (isNaN(g)) return { error: "ระดับชั้นไม่รองรับ (เฉพาะ ป.1-ป.6)" };
  const st = ctx.studentById[sid];
  if (!st) return { error: "ไม่พบข้อมูลนักเรียน " + sid };
  const blockStart = g <= 3 ? 1 : 4;
  const blockGrades = [blockStart, blockStart + 1, blockStart + 2];
  const hist = ctx.histByStudent[sid] || [];
  const own = (v) => String(v === undefined || v === null ? "" : v).trim();

  const columns = blockGrades.map((gn) => {
    const isDone = gn < g;
    const label = "ป." + gn;
    let rows = [];
    let year = ctx.currentYear - (g - gn);
    let yearId = ctx.yearIdByYear[String(year)] || "";
    if (isDone) {
      const mine = hist.filter((r) => String(r.GradeLevel).trim() === label);
      if (mine.length) {
        // เรียนซ้ำชั้น -> ใช้ปีล่าสุด
        const latest = mine.reduce((a, r) => (Number(ctx.yearById[String(r.AcademicYearID).trim()]) > Number(ctx.yearById[a]) ? String(r.AcademicYearID).trim() : a), String(mine[0].AcademicYearID).trim());
        yearId = latest;
        year = Number(ctx.yearById[latest]) || year;
        const cur = (ctx.curriculum[latest] || {})[label] || {};
        mine
          .filter((r) => String(r.AcademicYearID).trim() === latest)
          .forEach((r) => {
            const subjectId = own(r.SubjectID);
            const c = cur[subjectId] || {};
            const fallback = ctx.subjectById[subjectId] || {};
            const subjectName = own(r.SubjectName) || own(c.name) || own(fallback.SubjectName) || subjectId;
            const subjectType = own(r.SubjectType) || own(c.type) || own(fallback.SubjectType);
            if (subjectType === "กิจกรรมพัฒนาผู้เรียน") return;
            const creditRaw = own(r.Credit) !== "" ? r.Credit : c.credit !== undefined && own(c.credit) !== "" ? c.credit : fallback.Credit;
            const credit = Number(creditRaw) || 0;
            const gradeStr = own(r.Grade);
            const gradeNum = gradeStr !== "" && !isNaN(Number(gradeStr)) ? Number(gradeStr) : null;
            rows.push({
              subjectId: subjectId,
              subjectName: subjectName,
              subjectType: subjectType,
              hours: Math.round(credit * 40),
              grade: gradeStr,
              gradeNum: gradeNum,
              OrderIndex: c.orderIndex,
            });
          });
        rows.sort((a, b) =>
          pp1SubjectCompare_(
            { SubjectType: a.subjectType, SubjectID: a.subjectId, SubjectName: a.subjectName, OrderIndex: a.OrderIndex },
            { SubjectType: b.subjectType, SubjectID: b.subjectId, SubjectName: b.subjectName, OrderIndex: b.OrderIndex }
          )
        );
      }
    } else if (gn === g) {
      // ปีปัจจุบัน: แสดงรายวิชาที่กำลังเรียน (ตารางสอนของห้อง ไม่มีตารางสอน -> หลักสูตรของชั้น) โดยยังไม่มีผลการเรียน
      const cur = (ctx.curriculum[yearId] || {})[label] || {};
      const fromTa = ctx.taByClass[ctx.classOfStudent[sid] || ""] || [];
      const ids = fromTa.length ? fromTa : Object.keys(cur);
      const seen = {};
      ids.forEach((raw) => {
        const subjectId = String(raw || "").trim();
        if (!subjectId || seen[subjectId]) return;
        seen[subjectId] = true;
        const c = cur[subjectId] || {};
        const fallback = ctx.subjectById[subjectId] || {};
        const subjectName = own(c.name) || own(fallback.SubjectName) || subjectId;
        const subjectType = own(c.type) || own(fallback.SubjectType);
        if (subjectType === "กิจกรรมพัฒนาผู้เรียน") return;
        const creditRaw = c.credit !== undefined && own(c.credit) !== "" ? c.credit : fallback.Credit;
        rows.push({
          subjectId: subjectId,
          subjectName: subjectName,
          subjectType: subjectType,
          hours: Math.round((Number(creditRaw) || 0) * 40),
          grade: "",
          gradeNum: null,
          OrderIndex: c.orderIndex,
        });
      });
      rows.sort((a, b) =>
        pp1SubjectCompare_(
          { SubjectType: a.subjectType, SubjectID: a.subjectId, SubjectName: a.subjectName, OrderIndex: a.OrderIndex },
          { SubjectType: b.subjectType, SubjectID: b.subjectId, SubjectName: b.subjectName, OrderIndex: b.OrderIndex }
        )
      );
    }
    return {
      gradeNumber: gn,
      gradeLevel: label,
      year: isNaN(year) ? "" : String(year),
      academicYearId: yearId,
      isDone: isDone,
      missing: isDone && rows.length === 0,
      basic: rows.filter((r) => r.subjectType === "พื้นฐาน"),
      extra: rows.filter((r) => r.subjectType !== "พื้นฐาน"),
    };
  });

  const done = columns.filter((c) => c.isDone);
  const doneRows = [];
  done.forEach((c) => c.basic.concat(c.extra).forEach((r) => doneRows.push(r)));
  const doneBasic = [];
  done.forEach((c) => c.basic.forEach((r) => doneBasic.push(r)));
  const rangeLabel = done.length === 0 ? "" : done.length === 1 ? done[0].gradeLevel : done[0].gradeLevel + "-" + done[done.length - 1].gradeLevel;
  const blockLabel = "ป." + blockGrades[0] + "-" + blockGrades[2];

  const isMath = (r) => r.subjectId.charAt(0) === "ค";
  const isSci = (r) => r.subjectId.charAt(0) === "ว";
  const isEng = (r) => r.subjectId.charAt(0) === "อ";
  const basicSummary = done.length
    ? [
        { label: "คณิตศาสตร์พื้นฐาน " + rangeLabel, ...pt01Avg_(doneBasic.filter(isMath)) },
        { label: "วิทยาศาสตร์และเทคโนโลยีพื้นฐาน " + rangeLabel, ...pt01Avg_(doneBasic.filter(isSci)) },
        { label: "ภาษาอังกฤษพื้นฐาน " + rangeLabel, ...pt01Avg_(doneBasic.filter(isEng)) },
        { label: "คณิตศาสตร์/วิทยาศาสตร์ฯ พื้นฐาน " + rangeLabel, ...pt01Avg_(doneBasic.filter((r) => isMath(r) || isSci(r))) },
        { label: "คณิต/วิทย์ฯ/ภาษาอังกฤษพื้นฐาน " + rangeLabel, ...pt01Avg_(doneBasic.filter((r) => isMath(r) || isSci(r) || isEng(r))) },
      ]
    : [];
  const yearAverages = done.map((c) => ({ label: "ผลการเรียนเฉลี่ย " + c.gradeLevel, ...pt01Avg_(c.basic.concat(c.extra)) }));
  const groups = PT01_GROUPS.map((gr) => ({ label: gr.label, ...pt01Avg_(doneRows.filter((r) => pt01GroupKey_(r) === gr.key)) }));
  const overall = { label: "ผลการเรียนเฉลี่ยตลอด 3 ปี (" + blockLabel + ")", ...pt01Avg_(doneRows) };

  return {
    student: {
      studentId: sid,
      fullName: own(st.PrefixName) + own(st.FirstName) + " " + own(st.LastName),
      citizenId: own(st.CitizenID),
      birthDate: pt01ThaiDate_(st.BirthDate),
      fatherName: own(st.FatherName),
      motherName: own(st.MotherName),
    },
    currentGradeLevel: "ป." + g,
    gradeNumber: g,
    currentYear: isNaN(ctx.currentYear) ? "" : String(ctx.currentYear),
    statusText: pt01DefaultStatusText_("transcript", g, ctx.currentYear),
    blockLabel: blockLabel,
    columns: columns,
    basicSummary: basicSummary,
    yearAverages: yearAverages,
    groups: groups,
    overall: overall,
    missingYears: columns.filter((c) => c.missing).map((c) => c.gradeLevel + " (" + c.year + ")"),
  };
}

/**
 * หน้า ออก ปถ.01: ห้องเรียนปีปัจจุบัน (ป.1-ป.6) + รายชื่อ + ความพร้อมข้อมูลรายคน — อ่านอย่างเดียว (ทางด่วนตอบได้)
 */
function handleGetPt01PageData(body) {
  const ctx = pt01Context_();
  const classes = getCachedSheetData("Classes", 60)
    .filter((c) => String(c.AcademicYearID) === ctx.currentYearId && !isNaN(histGradeNumber_(c.GradeLevel)))
    .map((c) => ({ classId: String(c.ClassID), gradeLevel: String(c.GradeLevel).trim(), roomNumber: String(c.RoomNumber), students: [] }));
  const classById = {};
  classes.forEach((c) => (classById[c.classId] = c));
  getActiveEnrollments().forEach((e) => {
    const c = classById[String(e.ClassID)];
    if (!c) return;
    const sid = String(e.StudentID).trim();
    const st = ctx.studentById[sid] || {};
    const built = buildPt01Data_(ctx, sid, c.gradeLevel);
    const lacks = [];
    if (!String(st.CitizenID || "").trim()) lacks.push("เลขประจำตัวประชาชน");
    if (!String(st.BirthDate || "").trim()) lacks.push("วันเกิด");
    if (!String(st.FatherName || "").trim()) lacks.push("ชื่อบิดา");
    if (!String(st.MotherName || "").trim()) lacks.push("ชื่อมารดา");
    c.students.push({
      studentId: sid,
      studentNumber: Number(e.StudentNumber) || 0,
      fullName: String(st.PrefixName || "") + String(st.FirstName || "") + " " + String(st.LastName || ""),
      missingYears: built.error ? [] : built.missingYears,
      missingInfo: lacks,
      overallGpa: built.error || built.overall.gpa === null ? "" : built.overall.gpa.toFixed(2),
    });
  });
  classes.forEach((c) => c.students.sort((a, b) => a.studentNumber - b.studentNumber));
  classes.sort(
    (a, b) =>
      histGradeNumber_(a.gradeLevel) - histGradeNumber_(b.gradeLevel) ||
      String(a.roomNumber).localeCompare(String(b.roomNumber), "th", { numeric: true })
  );
  const today = Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd");
  return {
    status: "success",
    data: { currentYear: isNaN(ctx.currentYear) ? "" : String(ctx.currentYear), today: today, classes: classes },
  };
}

// ข้อความ "ป้าย ตัวหนา + ค่า ตัวปกติ" ในเซลล์เดียว (เหมือนแม่แบบ)
function pt01SetLabeled_(range, label, value) {
  const text = label + value;
  const rich = SpreadsheetApp.newRichTextValue()
    .setText(text)
    .setTextStyle(0, label.length, SpreadsheetApp.newTextStyle().setBold(true).build());
  if (value.length > 0) rich.setTextStyle(label.length, text.length, SpreadsheetApp.newTextStyle().setBold(false).build());
  range.setRichTextValue(rich.build());
}

// ขนาดตัวอักษรเดียวกันทั้งตาราง (20 ธ.ค. 2569): ปกติใช้ขนาดของแม่แบบ (14) ถ้ามีชื่อวิชา/ข้อความยาวเกินคอลัมน์ -> ย่อทั้งตารางเท่ากัน
// ความกว้างตัวอักษรเฉลี่ย ~0.47 px ต่อ pt (วัดจาก PDF ฟอนต์ Sarabun ของ Google ชีต, ไม่นับสระบน/ล่าง/วรรณยุกต์)
// ขนาดอักษรที่พอดีความกว้างของข้อความเดียว (ไม่นับสระบน/ล่าง) ต่ำสุด minSize
function pt01FitSize_(text, colPx, maxSize, minSize) {
  // ความกว้างโดยประมาณต่อ 1pt: ไทย (ไม่นับสระบน/ล่าง/วรรณยุกต์) 0.47, ตัวใหญ่/ตัวเลข ละติน 0.6/0.55, ตัวเล็กละติน 0.5, เว้นวรรค 0.25
  let em = 0;
  Array.from(String(text || "")).forEach((c) => {
    if (/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/.test(c)) return;
    if (/[A-Z]/.test(c)) em += 0.6;
    else if (/[a-z]/.test(c)) em += 0.5;
    else if (/[0-9]/.test(c)) em += 0.55;
    else if (c === " " || c === "\u00A0") em += 0.25;
    else em += 0.47;
  });
  if (!em) return maxSize;
  const fit = Math.floor(((colPx - 8) / em) * 2) / 2;
  return Math.max(minSize, Math.min(maxSize, fit));
}

function pt01UniformFontSize_(texts, colPx, baseSize) {
  const marks = /[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g;
  let size = baseSize;
  texts.forEach((t) => {
    const n = String(t || "").replace(marks, "").length;
    if (!n) return;
    const fit = Math.floor(((colPx - 8) / (n * 0.47)) * 2) / 2;
    if (fit < size) size = fit;
  });
  return Math.max(10, size);
}

/**
 * กรอกข้อมูล 1 คนลงแผ่นที่คัดลอกจากแม่แบบ (แม่แบบ A4 รุ่น 20 ธ.ค. 2569)
 *   แถว 10 หัวปี (A/D/G) · แถว 11-34 รายวิชา 24 แถว (A ชื่อ, B ชั่วโมง, C เกรด / D-F / G-I)
 *   แถว 35 หัวกล่องกลุ่มสาระ (G-I) · แถว 36-44 คอลัมน์ A-C สรุปรายวิชาพื้นฐาน + แยกชั้นปี
 *   H36:I44 กลุ่มสาระ 9 กลุ่ม · แถว 45 ตลอดช่วงชั้น · A47 วันที่ออก · B51 นายทะเบียน · E51 ผู้อำนวยการ
 * opts = { docNoText, issueDateText, registrarName, directorName, nameColPx, baseFontSize, colWidths, sheetWidthPx }
 */
// ชื่อวิชายาวเกินความกว้างช่อง -> ตัดแล้วต่อ "ฯ" (ตัดที่ช่องว่างในชื่อถ้ามีในช่วงท้าย ไม่งั้นตัดตามความกว้าง)
// text = "รหัส<NBSP>ชื่อ" · px = ความกว้างคอลัมน์ · size = ขนาดอักษรของช่องในแม่แบบ
function pt01AbbrevName_(text, px, size) {
  const marks = /[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/;
  const limit = Math.floor((px - 8) / (0.47 * size)); // จำนวนตัวอักษรฐาน (ไม่นับสระบน/ล่าง/วรรณยุกต์) ที่พอดีช่อง
  const chars = Array.from(String(text));
  const count = (arr) => arr.filter((c) => !marks.test(c)).length;
  if (count(chars) <= limit) return text;
  let out = [];
  let n = 0;
  for (let i = 0; i < chars.length; i++) {
    if (!marks.test(chars[i])) {
      if (n >= limit - 1) break; // เหลือที่ให้ "ฯ" 1 ตัว
      n++;
    }
    out.push(chars[i]);
  }
  // ตัดที่รอยต่อคำ: ช่องว่างล่าสุด หรือหน้าคำเชื่อมที่พบบ่อย (และ/เพื่อ/เตรียม/ด้วย/ของ) ถ้าอยู่ในช่วง 45% หลังของข้อความ
  let str = out.join("");
  let cut = str.lastIndexOf(" ");
  ["และ", "เพื่อ", "เตรียม", "ด้วย", "ของ"].forEach((w) => {
    const k = str.lastIndexOf(w);
    if (k > cut) cut = k;
  });
  if (cut > str.length * 0.45) str = str.slice(0, cut);
  out = Array.from(str);
  // ไม่ให้ลงท้ายด้วยสระนำ (เ แ โ ใ ไ) ที่ไม่มีพยัญชนะตาม
  while (out.length && /[\u0E40-\u0E44]/.test(out[out.length - 1])) out.pop();
  return out.join("").replace(/\s+$/, "") + "ฯ";
}

function fillPt01Sheet_(sheet, d, opts) {
  // แม่แบบจัดหน้าเสร็จเอง (ความสูงแถว ขนาด/สไตล์ตัวอักษร ความกว้าง ครุฑ ที่ติดรูป) — โค้ดนี้ "ใส่ข้อมูลลงช่องเท่านั้น" ไม่ปรับรูปแบบ
  // หาตำแหน่งจากข้อความหลัก (anchor) ในแม่แบบ จึงเพิ่ม/ลดจำนวนแถวรายวิชาในแม่แบบได้โดยไม่ต้องแก้โค้ด:
  //   แถวหัวปี = แถวที่คอลัมน์ A ขึ้นต้น "ปีการศึกษา" · แถวรายวิชา = ถัดลงไปจนถึงแถวหัวกลุ่มสาระ (คอลัมน์ G ขึ้นต้น "กลุ่มสาระ")
  //   ใต้หัวกลุ่มสาระ 9 แถว = กลุ่มสาระ (G-I) + สรุปซ้าย (A-C), แถวถัดไป = ตลอดช่วงชั้น · "ออกให้ ณ วันที่" (A) · "(ชื่อนายทะเบียน)" (B) · "(ชื่อผู้อำนวยการ)" (E)
  const grid = sheet.getRange(1, 1, sheet.getMaxRows(), 9).getValues();
  const find = (col, re, from) => {
    for (let r = from || 0; r < grid.length; r++) if (re.test(String(grid[r][col] || ""))) return r + 1;
    return 0;
  };
  const yearRow = find(0, /^ปีการศึกษา/, 8);
  const grpRow = find(6, /^กลุ่มสาระ/, yearRow);
  const dateRow = find(0, /^ออกให้ ณ วันที่/, grpRow);
  const regRow = find(1, /^\(ชื่อนายทะเบียน\)/, grpRow);
  const dirRow = find(4, /^\(ชื่อผู้อำนวยการ\)/, grpRow);
  if (!yearRow || !grpRow || !dateRow || !regRow || !dirRow) throw new Error("แม่แบบ ปถ.01 ไม่ครบจุดอ้างอิง (หัวปี/หัวกลุ่มสาระ/วันที่/ชื่อผู้ลงนาม)");
  const FIRST = yearRow + 1;
  const cap = grpRow - FIRST;

  const colRows = d.columns.map((c) => {
    const out = [];
    if (c.basic.length) {
      out.push({ head: "รายวิชาพื้นฐาน" });
      c.basic.forEach((r) => out.push(r));
    }
    if (c.extra.length) {
      out.push({ head: "รายวิชาเพิ่มเติม" });
      c.extra.forEach((r) => out.push(r));
    }
    return out;
  });
  const need = Math.max(...colRows.map((x) => x.length), 0);
  // แถวรายวิชาในแม่แบบไม่พอ -> แทรกแถวต่อท้าย (ใช้รูปแบบแถวสุดท้าย) ตำแหน่งใต้ตารางเลื่อนตาม
  const off = Math.max(0, need - cap);
  if (off > 0) sheet.insertRowsAfter(grpRow - 1, off);

  pt01SetLabeled_(sheet.getRange("A1"), "เลขที่ ", opts.docNoText);
  if (opts.docTitle) sheet.getRange("A2").setValue(opts.docTitle);
  pt01SetLabeled_(sheet.getRange("A5"), "ขอรับรองว่า  ", d.student.fullName);
  pt01SetLabeled_(sheet.getRange("E5"), "เลขประจำตัวประชาชน  ", d.student.citizenId);
  pt01SetLabeled_(sheet.getRange("A6"), "เลขประจำตัว ", d.student.studentId);
  pt01SetLabeled_(sheet.getRange("E6"), "เกิดวันที่  ", d.student.birthDate);
  pt01SetLabeled_(sheet.getRange("A7"), "ชื่อ - สกุลบิดา ", d.student.fatherName);
  pt01SetLabeled_(sheet.getRange("E7"), "ชื่อ - สกุลมารดา ", d.student.motherName);
  pt01SetLabeled_(sheet.getRange("A8"), "มีสถานภาพทางการเรียนดังนี้ ", d.statusText);

  const yearHeads = d.columns.reduce((acc, c) => acc.concat(["ปีการศึกษา " + c.year + " ชั้น" + pt01GradeWord_(c.gradeNumber), "", ""]), []);
  sheet.getRange(yearRow, 1, 1, 9).setValues([yearHeads]);

  // รายวิชา (ช่องที่เกินจำนวนวิชาของคอลัมน์นั้นเว้นว่าง)
  const rows = Math.max(cap, need);
  const nameSize = sheet.getRange(FIRST, 1).getFontSize() || 14; // ขนาดอักษรช่องชื่อวิชาในแม่แบบ
  const colPx = [sheet.getColumnWidth(1), 0, 0, sheet.getColumnWidth(4), 0, 0, sheet.getColumnWidth(7)];
  const nameCells = [];
  const values = [];
  const weights = [];
  for (let i = 0; i < rows; i++) {
    const vRow = [];
    const wRow = [];
    colRows.forEach((list) => {
      const r = list[i];
      if (!r) {
        vRow.push("", "", "");
        wRow.push("normal", "normal", "normal");
      } else if (r.head) {
        vRow.push(r.head, "", "");
        wRow.push("bold", "normal", "normal");
      } else {
        // เว้นวรรคแบบไม่ตัดบรรทัด (NBSP) ระหว่างรหัสกับชื่อ -> ชื่อยาวตัดที่ท้ายบรรทัด ไม่ดันชื่อลงบรรทัดใหม่ทั้งก้อน
        const nm = r.subjectId + "\u00A0" + r.subjectName;
        nameCells.push({ row: FIRST + i, col: vRow.length + 1, text: nm });
        vRow.push(nm, r.hours, r.grade === "" ? "" : r.gradeNum !== null ? r.gradeNum : r.grade);
        wRow.push("normal", "normal", "normal");
      }
    });
    values.push(vRow);
    weights.push(wRow);
  }
  sheet.getRange(FIRST, 1, rows, 9).setValues(values).setFontWeights(weights);
  // ชื่อวิชา (ไทย/อังกฤษ) ยาวเกินช่อง -> ย่อขนาดอักษรเฉพาะเซลล์นั้นทีละ 0.5pt จนพอดี (ต่ำสุด 6pt) ไม่ตัดข้อความ
  nameCells.forEach((c) => {
    const f = pt01FitSize_(c.text, colPx[c.col - 1], nameSize, 6);
    if (f < nameSize) sheet.getRange(c.row, c.col).setFontSize(f);
  });

  // ใต้ตาราง (ตำแหน่งเลื่อนตามแถวที่แทรก)
  const g0 = grpRow + off; // แถวหัวกลุ่มสาระ
  const fmt = (x) => (x === null ? "" : x);
  const left = [];
  if (d.basicSummary.length) {
    left.push(["ผลการเรียนเฉลี่ยรายวิชาพื้นฐาน", "", ""]);
    d.basicSummary.forEach((s) => left.push([s.label, s.hours || "", fmt(s.gpa)]));
    left.push(["ผลการเรียนเฉลี่ยแยกตามชั้นปี", "", ""]);
    d.yearAverages.forEach((s) => left.push([s.label, s.hours || "", fmt(s.gpa)]));
  }
  while (left.length < 9) left.push(["", "", ""]);
  const left9 = left.slice(0, 9);
  const leftRange = sheet.getRange(g0 + 1, 1, 9, 3);
  leftRange.setValues(left9);
  leftRange.setFontWeights(left9.map((r) => [/^ผลการเรียนเฉลี่ย(รายวิชาพื้นฐาน|แยกตามชั้นปี)$/.test(r[0]) ? "bold" : "normal", "normal", "normal"]));
  sheet.getRange(g0 + 1, 2, 9, 1).setNumberFormat("0");
  sheet.getRange(g0 + 1, 3, 9, 1).setNumberFormat("0.00");

  // กลุ่มสาระ 9 แถว + ตลอดช่วงชั้น (H-I) และป้ายหัว/ป้ายแถวสุดท้าย (G)
  const right = d.groups.map((x) => [x.hours || "", fmt(x.gpa)]);
  right.push([d.overall.hours || "", fmt(d.overall.gpa)]);
  sheet.getRange(g0 + 1, 8, 10, 2).setValues(right);
  sheet.getRange(g0 + 1, 8, 10, 1).setNumberFormat("0");
  sheet.getRange(g0 + 1, 9, 10, 1).setNumberFormat("0.00");
  sheet.getRange(g0, 7).setValue("กลุ่มสาระการเรียนรู้ (" + d.blockLabel + ")");
  sheet.getRange(g0 + 10, 7).setValue(d.overall.label);

  sheet.getRange(dateRow + off, 1).setValue(opts.issueDateText);
  sheet.getRange(regRow + off, 2).setValue("(" + opts.registrarName + ")");
  sheet.getRange(dirRow + off, 5).setValue("(" + opts.directorName + ")");
}

// พื้นที่พิมพ์ A4 (ขอบ 0.3 นิ้วทุกด้าน) เป็นพิกเซลจอ 96 dpi: กว้าง 7.67 นิ้ว สูง 11.09 นิ้ว
const PT01_PRINT_W = 736.3;
const PT01_PRINT_H = 1064.6;
// ความกว้างคอลัมน์ตอนออกเอกสาร (รวม 936px): คอลัมน์เวลา/ผลการเรียนกว้างพอให้หัวตารางขนาดเท่าตัวอักษรอื่น
// หัวตารางในคอลัมน์แคบ ถ้าข้อความไม่พอให้ย่อขนาด (ไม่ขยายคอลัมน์)
const PT01_COL_WIDTHS = [238, 37, 37, 238, 37, 37, 238, 37, 37];
const PT01_FONT_MAX = 17; // ขนาดตัวอักษรเดียวทั้งเอกสาร (หัวเรื่องใหญ่ 2 เท่า) — ลดลงเองถ้ารายวิชาเยอะจนไม่พอดีหน้า
const PT01_FONT_MIN = 12;
const PT01_PHOTO_CM_H = 4;
const PT01_PHOTO_MARGIN_PX = 4;
const PT01_ROW_MAX = 34;
const PT01_PHOTO_FIRST_ROW = 48;
const PT01_PHOTO_ROWS = 3; // แถว 48-50 เท่านั้นที่ปรับได้ (ที่ว่างติดรูป 3x4 ซม. ไม่มีกรอบ รูปกินพื้นที่ลงไปถึงแถว 53 ได้)

// ขนาดอักษรหัวตารางในคอลัมน์แคบ: เท่าตัวอักษรอื่นถ้าพอ ไม่พอให้ย่อ (ต่ำสุด 6.5pt) — ไม่ขยายคอลัมน์
function pt01HeadSizes_(s, cw) {
  return {
    col: Math.min(pt01FitSize_("ชั่วโมง", cw[1], s, 6.5), pt01FitSize_("ผลการ", cw[2], s, 6.5)),
    grp: Math.min(pt01FitSize_("น้ำหนักรวม", cw[7], s, 6.5), pt01FitSize_("เรียนเฉลี่ย", cw[8], s, 6.5)),
  };
}

// ความสูงแถวที่ไม่ใช่รายวิชา ขึ้นกับขนาดตัวอักษร s (Google ชีตไม่ยอมให้แถวเตี้ยกว่าข้อความ ~1.7 เท่าของ pt)
// คืน [[แถวในแม่แบบ, จำนวนแถว, ความสูง px]] ยกเว้นแถวรูป 48-50
function pt01Rows_(s, hd) {
  const t = Math.round(s * 1.7); // แถวข้อความ 1 บรรทัด
  const g = Math.round(s * 1.35); // แถวตารางกลุ่มสาระ
  const hdr9 = Math.max(t, Math.round(hd.col * 2 * 1.75)); // หัวตารางรายวิชา 2 บรรทัด (ขนาดหัวย่อได้)
  const hdr35 = Math.max(t, Math.round(hd.grp * 2 * 1.75)); // หัวตารางกลุ่มสาระ 2 บรรทัด
  return {
    t: t,
    list: [
      [1, 1, 156], [2, 1, Math.round(s * 3.9)], [3, 6, t], [9, 1, hdr9], [10, 1, t],
      [35, 1, hdr35], [36, 10, g], [46, 1, 6], [47, 1, t], [51, 2, t], [53, 1, 2 * t], [54, 1, t],
    ],
  };
}

// เลือกขนาดตัวอักษรใหญ่สุดที่ทำให้พอดีหน้า A4 (สัดส่วนหน้าเต็ม ขอบเท่ากัน) + กำหนดความสูงแถวทั้งหมด
// คืน { rowH, size }
function pt01FitPage_(sheet, first, need, opts) {
  const W = opts.sheetWidthPx;
  const off = need - 24; // แถวที่อยู่ใต้ตารางรายวิชาเลื่อนตามจำนวนแถวที่แทรก/ลบ
  const kW = PT01_PRINT_W / W; // อัตราย่อเมื่อพอดีความกว้าง
  const photoNeed = Math.ceil(((PT01_PHOTO_CM_H / 2.54) * 96) / kW) + PT01_PHOTO_MARGIN_PX;
  const pageH = W * (PT01_PRINT_H / PT01_PRINT_W);
  const nameInner = opts.colWidths[0] - 8;
  const lineExtra = (sz) => Math.round(sz * 1.3); // ความสูงที่เพิ่มต่อ 1 บรรทัดที่ตัดลงมา
  const linesAt = (sz) => (opts.rowChars || []).map((n) => Math.min(2, Math.max(1, Math.ceil((n * 0.47 * sz) / nameInner))));
  let size = PT01_FONT_MAX;
  let pick = null;
  for (; size >= PT01_FONT_MIN; size--) {
    const hd = pt01HeadSizes_(size, opts.colWidths);
    const r = pt01Rows_(size, hd);
    const photoRowsH = Math.max(3 * 18, photoNeed - 4 * r.t); // ใต้รูป = แถวลายเซ็น 2 + แถว 53 (2t)
    let fixed = photoRowsH;
    r.list.forEach((x) => (fixed += x[1] * x[2]));
    const lines = linesAt(size);
    const extra = lines.reduce((a, n) => a + (n - 1) * lineExtra(size), 0);
    const ideal = Math.floor((pageH - fixed - extra) / need);
    const minRow = Math.ceil(size * 1.3);
    // แถวรายวิชาชิดกัน (สูงสุด 1.4 เท่าของตัวอักษร) ส่วนความสูงที่เหลือเติมไว้ที่พื้นที่เหนือลายมือชื่อ/ที่ติดรูป เพื่อให้เต็มหน้า A4
    const rowH = Math.max(minRow, Math.min(Math.ceil(size * 1.4), ideal));
    const slack = Math.max(0, pageH - fixed - extra - need * rowH);
    pick = { r: r, hd: hd, lines: lines, photoRowsH: photoRowsH + slack, fixed: fixed + extra + slack, rowH: rowH };
    if (ideal >= minRow) break;
  }
  size = Math.max(size, PT01_FONT_MIN);
  const rowH = pick.rowH;
  pick.r.list.forEach((x) => sheet.setRowHeights(x[0] >= 35 ? x[0] + off : x[0], x[1], x[2]));
  sheet.setRowHeights(PT01_PHOTO_FIRST_ROW + off, PT01_PHOTO_ROWS, Math.round((pick.photoRowsH / PT01_PHOTO_ROWS) * 100) / 100);
  sheet.setRowHeights(first, need, rowH);
  pick.lines.forEach((n, i) => {
    if (n > 1) sheet.setRowHeight(first + i, rowH + (n - 1) * lineExtra(size));
  });
  const totalH = pick.fixed + need * rowH;
  const k = Math.min(kW, PT01_PRINT_H / totalH); // อัตราย่อตอนพิมพ์
  try {
    const img = sheet.getImages()[0];
    if (img) {
      const h = Math.round(((PT01_GARUDA_CM / 2.54) * 96) / k);
      const w = Math.round((h * 659) / 738);
      // ครุฑกึ่งกลางหน้า (ภาพมีพื้นโปร่งใสด้านซ้ายมากกว่าด้านขวา วัดจาก PDF จริงเยื้องขวา ~4.5% ของความกว้างภาพ)
      let x = Math.round((W - w) / 2 - w * 0.045);
      let col = 1;
      while (col < 9 && x >= opts.colWidths[col - 1]) {
        x -= opts.colWidths[col - 1];
        col++;
      }
      img.setHeight(h).setWidth(w).setAnchorCell(sheet.getRange(1, col)).setAnchorCellXOffset(x).setAnchorCellYOffset(2);
    }
  } catch (e) {
    // ปรับครุฑไม่ได้ -> ใช้ขนาด/ตำแหน่งตามแม่แบบ (ไม่ให้การออกเอกสารล้ม)
  }
  return { rowH: rowH, size: size, hd: pick.hd, lines: pick.lines };
}

function getPt01ReportsFolderId_() {
  const props = PropertiesService.getScriptProperties();
  const saved = props.getProperty("PT01_REPORTS_FOLDER_ID");
  if (saved) {
    try {
      DriveApp.getFolderById(saved);
      return saved;
    } catch (err) {
      // โฟลเดอร์เดิมถูกลบ -> สร้างใหม่
    }
  }
  const folder = DriveApp.createFolder("W-Score ใบรับรองผลการเรียน ปถ.01");
  props.setProperty("PT01_REPORTS_FOLDER_ID", folder.getId());
  return folder.getId();
}

/**
 * จองเลขที่ (ล็อกสั้นๆ) — mode "new" = เลขใหม่ต่อจากเลขล่าสุดของปีที่ออก, "reprint" = ใช้เลขเดิมล่าสุดของคนนั้นในปีที่ออก (ไม่มี = เลขใหม่)
 * คืน { numbers: {studentId: docNo}, appendedRows: [แถวในชีต] } หรือ { error }
 */
function pt01ReserveNumbers_(entries, mode, issueYear, meta) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { error: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  try {
    const sheet = SS.getSheetByName(PT01_LOG_SHEET);
    if (!sheet) return { error: "ยังไม่ได้สร้างชีต " + PT01_LOG_SHEET + " (ให้ผู้ดูแลระบบรัน Pt01_1_CreateLog)" };
    const values = sheet.getDataRange().getValues();
    const headers = values[0].map((h) => String(h).trim());
    const col = {};
    PT01_LOG_HEADERS.forEach((h) => {
      col[h] = headers.indexOf(h);
      if (col[h] === -1) throw new Error("ชีต " + PT01_LOG_SHEET + " ไม่มีคอลัมน์ " + h);
    });
    let maxNo = 0;
    const lastNoByStudent = {};
    for (let i = 1; i < values.length; i++) {
      const row = values[i];
      if (String(row[col.IssueYear]).trim() !== String(issueYear)) continue;
      const no = Number(row[col.DocNo]) || 0;
      if (no > maxNo) maxNo = no;
      if (String(row[col.Status]).trim() !== "ยกเลิก") {
        const sid = String(row[col.StudentID]).trim();
        if (!lastNoByStudent[sid] || no > lastNoByStudent[sid]) lastNoByStudent[sid] = no;
      }
    }
    const numbers = {};
    const append = [];
    const now = Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd HH:mm:ss");
    entries.forEach((e) => {
      let no = mode === "reprint" ? lastNoByStudent[e.studentId] || 0 : 0;
      const isNew = !no;
      if (isNew) no = ++maxNo;
      numbers[e.studentId] = no;
      const row = new Array(headers.length).fill("");
      row[col.IssueID] = issueYear + "-" + no + "-" + e.studentId + (isNew ? "" : "-R" + Date.now());
      row[col.DocNo] = no;
      row[col.IssueYear] = String(issueYear);
      row[col.StudentID] = e.studentId;
      row[col.StudentName] = e.fullName;
      row[col.ClassID] = e.classId;
      row[col.GradeLevel] = e.gradeLevel;
      row[col.IssueDate] = meta.issueDate;
      row[col.RegistrarName] = meta.registrarName;
      row[col.DirectorName] = meta.directorName;
      row[col.Mode] = isNew ? "ออกใหม่" : "พิมพ์ซ้ำ";
      row[col.IssuedBy] = meta.userId || "";
      row[col.IssuedAt] = now;
      row[col.Status] = "กำลังสร้าง";
      append.push(row);
    });
    const start = sheet.getLastRow() + 1;
    if (append.length) {
      sheet.getRange(start, 1, append.length, headers.length).setNumberFormat("@").setValues(append.map((r) => r.map((v) => String(v))));
    }
    return { numbers: numbers, firstRow: start, count: append.length, statusCol: col.Status + 1, maxNo: maxNo, docNoCol: col.DocNo + 1, yearCol: col.IssueYear + 1 };
  } finally {
    lock.releaseLock();
  }
}

// ปิดรายการจองเลข: สำเร็จ / ไม่สำเร็จ (ถ้าเลขชุดนี้ยังเป็นเลขท้ายสุดของปี -> ลบแถวทิ้ง เลขจะไม่ขาดช่วง; ไม่งั้นทำเครื่องหมาย "ยกเลิก")
function pt01FinishReservation_(res, ok) {
  if (!res || !res.count) return;
  const sheet = SS.getSheetByName(PT01_LOG_SHEET);
  if (ok) {
    sheet.getRange(res.firstRow, res.statusCol, res.count, 1).setValue("สำเร็จ");
    return;
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    sheet.getRange(res.firstRow, res.statusCol, res.count, 1).setValue("ยกเลิก");
    return;
  }
  try {
    if (sheet.getLastRow() === res.firstRow + res.count - 1) sheet.deleteRows(res.firstRow, res.count);
    else sheet.getRange(res.firstRow, res.statusCol, res.count, 1).setValue("ยกเลิก");
  } finally {
    lock.releaseLock();
  }
}

/**
 * ออกใบรับรอง ปถ.01 เป็น PDF (นายทะเบียน/ผู้ช่วย)
 * body = { classId, studentIds?: [] (ไม่ส่ง = ทั้งห้อง), mode: "new"|"reprint"|"draft", issueDate: "yyyy-MM-dd", registrarName, directorName }
 */
function handleGeneratePt01Report(body) {
  const classId = String(body.classId || "").trim();
  const mode = ["new", "reprint", "draft"].indexOf(body.mode) !== -1 ? body.mode : "new";
  const registrarName = String(body.registrarName || "").trim();
  const directorName = String(body.directorName || "").trim();
  const docType = PT01_DOC_TYPES[body.docType] ? body.docType : "transcript";
  const statusTexts = body.statusTexts && typeof body.statusTexts === "object" ? body.statusTexts : {};
  if (!classId) return { status: "error", message: "กรุณาเลือกห้องเรียน" };
  if (!registrarName || !directorName) return { status: "error", message: "กรุณากรอกชื่อนายทะเบียนและผู้อำนวยการ" };
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(body.issueDate || "").trim());
  if (!m) return { status: "error", message: "กรุณาเลือกวันที่ออกเอกสาร" };
  const issueDateObj = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const issueYear = issueDateObj.getFullYear() + 543;
  const issueDateText = "ออกให้ ณ วันที่ " + issueDateObj.getDate() + " เดือน " + PT01_THAI_MONTHS[issueDateObj.getMonth()] + " พ.ศ. " + issueYear;

  const ctx = pt01Context_();
  const cls = getCachedSheetData("Classes", 60).find((c) => String(c.ClassID) === classId);
  if (!cls || String(cls.AcademicYearID) !== ctx.currentYearId) return { status: "error", message: "ไม่พบห้องเรียนในปีการศึกษาปัจจุบัน" };
  const gradeLevel = String(cls.GradeLevel).trim();
  const wanted = Array.isArray(body.studentIds) && body.studentIds.length ? new Set(body.studentIds.map((x) => String(x).trim())) : null;
  const enrolls = getActiveEnrollments()
    .filter((e) => String(e.ClassID) === classId && (!wanted || wanted.has(String(e.StudentID).trim())))
    .sort((a, b) => (Number(a.StudentNumber) || 0) - (Number(b.StudentNumber) || 0));
  if (enrolls.length === 0) return { status: "error", message: "ไม่พบนักเรียนที่เลือก" };
  if (enrolls.length > 60) return { status: "error", message: "ออกได้ครั้งละไม่เกิน 60 คน" };

  const entries = [];
  const errors = [];
  enrolls.forEach((e) => {
    const d = buildPt01Data_(ctx, e.StudentID, gradeLevel);
    if (!d.error) {
      const custom = String(statusTexts[String(e.StudentID).trim()] || "").trim();
      d.statusText = custom || pt01DefaultStatusText_(docType, d.gradeNumber, ctx.currentYear);
    }
    if (d.error) errors.push(String(e.StudentID) + ": " + d.error);
    else entries.push({ studentId: d.student.studentId, fullName: d.student.fullName, classId: classId, gradeLevel: gradeLevel, data: d });
  });
  if (errors.length) return { status: "error", message: "ออกเอกสารไม่ได้: " + errors.slice(0, 5).join("; ") };

  let res = null;
  if (mode !== "draft") {
    res = pt01ReserveNumbers_(entries, mode, issueYear, {
      issueDate: body.issueDate,
      registrarName: registrarName,
      directorName: directorName,
      userId: body.userId,
    });
    if (res.error) return { status: "error", message: res.error };
  }

  const roomLabel = "ป." + String(gradeLevel).replace(/[^0-9]/g, "") + "-" + cls.RoomNumber;
  const fileName =
    "ปถ01_" + (entries.length === 1 ? entries[0].studentId + "_" + entries[0].fullName.replace(/\s+/g, "") : "รวมห้อง_" + roomLabel) + "_" + issueYear + (mode === "draft" ? "_ร่าง" : "");
  const folder = DriveApp.getFolderById(getPt01ReportsFolderId_());
  let copyFile = null;
  let ok = false;
  try {
    let t = Date.now();
    copyFile = DriveApp.getFileById(PT01_TEMPLATE_FILE_ID).makeCopy(fileName, folder);
    const ss = SpreadsheetApp.openById(copyFile.getId());
    const tpl = ss.getSheets()[0];
    const tplName = tpl.getName();
    const colWidths = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((c) => tpl.getColumnWidth(c));
    const sheetWidthPx = colWidths.reduce((a, b) => a + b, 0);
    const nameColPx = colWidths[0];
    const baseFontSize = tpl.getRange(12, 1).getFontSize() || 14;
    const sheets = entries.map((en, i) => (i === 0 ? tpl : tpl.copyTo(ss).setName(tplName + "_" + (i + 1))));
    perfMark("pt01.copySheets", t);
    t = Date.now();
    sheets.forEach((sh, i) => {
      const en = entries[i];
      const no = res ? res.numbers[en.studentId] : "";
      fillPt01Sheet_(sh, en.data, {
        docNoText: (no ? no : "        ") + "/" + issueYear,
        docTitle: PT01_DOC_TYPES[docType],
        issueDateText: issueDateText,
        registrarName: registrarName,
        directorName: directorName,
        nameColPx: nameColPx,
        baseFontSize: baseFontSize,
        colWidths: colWidths,
        sheetWidthPx: sheetWidthPx,
      });
    });
    SpreadsheetApp.flush();
    perfMark("pt01.fill", t);
    t = Date.now();
    const url =
      "https://docs.google.com/spreadsheets/d/" +
      copyFile.getId() +
      "/export?format=pdf&size=A4&portrait=true&scale=4&top_margin=0.3&bottom_margin=0.3&left_margin=0.3&right_margin=0.3&horizontal_alignment=CENTER&vertical_alignment=TOP&sheetnames=false&printtitle=false&pagenumbers=false&gridlines=false&fzr=false";
    const resp = UrlFetchApp.fetch(url, { headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    perfMark("pt01.export", t);
    if (resp.getResponseCode() !== 200) return { status: "error", message: "ไม่สามารถสร้างไฟล์ PDF ได้ กรุณาลองใหม่อีกครั้ง (ยังไม่ได้ใช้เลขที่)" };
    const blob = resp.getBlob().setName(fileName + ".pdf");
    const pdfFile = folder.createFile(blob);
    ok = true;
    const nums = res ? entries.map((en) => res.numbers[en.studentId]) : [];
    return {
      status: "success",
      data: {
        fileName: fileName + ".pdf",
        driveUrl: pdfFile.getUrl(),
        base64: Utilities.base64Encode(blob.getBytes()),
        studentCount: entries.length,
        issueYear: issueYear,
        firstNo: nums.length ? Math.min.apply(null, nums) : "",
        lastNo: nums.length ? Math.max.apply(null, nums) : "",
        missingYears: entries.filter((en) => en.data.missingYears.length).map((en) => en.studentId + " " + en.data.missingYears.join(", ")),
      },
    };
  } finally {
    if (res) pt01FinishReservation_(res, ok);
    if (copyFile) copyFile.setTrashed(true);
  }
}

/**
 * ===== ปพ.1 ระเบียนแสดงผลการเรียน (29 ธ.ค. 2569) =====
 * ข้อมูลรายคน ป.1-ป.6 (อ่านอย่างเดียว ทางด่วนใช้ร่วมได้) — ใส่แม่แบบ/ออก PDF/ทะเบียน อยู่ใน Pp1Report.js
 */
function pp1Context_() {
  const ctx = pt01Context_();
  // ห้อง/ชั้นปีปัจจุบันของนักเรียนทุกสถานะ (นักเรียนที่ย้ายแล้วก็ขอ ปพ.1 ได้)
  const gradeOfClass = {};
  getCachedSheetData("Classes", 1800).forEach((c) => {
    const m = /^ป\.([1-6])$/.exec(String(c.GradeLevel).trim());
    if (m && String(c.AcademicYearID) === ctx.currentYearId) gradeOfClass[String(c.ClassID).trim()] = Number(m[1]);
  });
  ctx.gradeOfStudent = {};
  getCachedSheetData("StudentEnrollments", 1800).forEach((e) => {
    const c = String(e.ClassID).trim();
    const sid = String(e.StudentID).trim();
    if (!gradeOfClass[c]) return;
    ctx.gradeOfStudent[sid] = gradeOfClass[c];
    if (!ctx.classOfStudent[sid]) ctx.classOfStudent[sid] = c;
  });
  ctx.finalByStudent = {};
  getSheetData("FinalResults").forEach((r) => {
    if (String(r.AcademicYearID).trim() !== ctx.currentYearId) return;
    const k = String(r.StudentID).trim();
    (ctx.finalByStudent[k] = ctx.finalByStudent[k] || {})[String(r.SubjectID).trim()] = r;
  });
  ctx.activityByStudent = {};
  getSheetData("ActivityResults").forEach((r) => {
    if (String(r.AcademicYearID).trim() !== ctx.currentYearId) return;
    const k = String(r.StudentID).trim();
    (ctx.activityByStudent[k] = ctx.activityByStudent[k] || {})[String(r.SubjectID).trim()] = String(r.Result).trim();
  });
  return ctx;
}

function pp1BirthParts_(v) {
  const m = /^(\d{1,2}) (\S+) (\d{4})$/.exec(pt01ThaiDate_(v));
  return m ? m.slice(1) : ["", "", ""];
}

function buildPp1Data_(ctx, studentId) {
  const sid = String(studentId).trim();
  const st = ctx.studentById[sid];
  if (!st) return { error: "ไม่พบข้อมูลนักเรียน" };
  const own = (v) => String(v === undefined || v === null ? "" : v).trim();
  const hist = ctx.histByStudent[sid] || [];
  const ACT = "กิจกรรมพัฒนาผู้เรียน";
  const problems = [];
  const missingYears = [];
  const nowGrade = ctx.gradeOfStudent[sid] || 6; // ชั้นปีปัจจุบัน (ย้ายก่อนถึง ป.6 ได้) ปีที่ยังไม่ได้เรียน = เว้นว่างทั้งช่อง
  const nowLabel = "ป." + nowGrade;
  const isDate = (v) => /^\d{1,2} \S+ \d{4}$/.test(v);

  const years = [1, 2, 3, 4, 5, 6].map((gn) => {
    const label = "ป." + gn;
    if (gn > nowGrade) return { gradeNumber: gn, year: "", future: true, basic: [], extra: [], activities: [] };
    let year = ctx.currentYear - (nowGrade - gn);
    let yearId = ctx.yearIdByYear[String(year)] || "";
    const rows = [];
    const add = (subjectId, r, gradeRaw) => {
      const cur = ((ctx.curriculum[yearId] || {})[label] || {})[subjectId] || {};
      const fb = ctx.subjectById[subjectId] || {};
      const creditRaw = own(r.Credit) !== "" ? r.Credit : own(cur.credit) !== "" ? cur.credit : fb.Credit;
      const grade = own(gradeRaw);
      rows.push({
        subjectId: subjectId,
        subjectName: own(r.SubjectName) || own(cur.name) || own(fb.SubjectName) || subjectId,
        subjectType: own(r.SubjectType) || own(cur.type) || own(fb.SubjectType),
        hours: Math.round((Number(creditRaw) || 0) * 40),
        grade: grade,
        gradeNum: grade !== "" && !isNaN(Number(grade)) ? Number(grade) : null,
        orderIndex: cur.orderIndex,
      });
    };
    if (gn < nowGrade) {
      const mine = hist.filter((r) => own(r.GradeLevel) === label);
      if (mine.length) {
        // เรียนซ้ำชั้น -> ใช้ปีล่าสุด
        yearId = mine.map((r) => own(r.AcademicYearID)).reduce((a, y) => (Number(ctx.yearById[y]) > Number(ctx.yearById[a]) ? y : a));
        year = Number(ctx.yearById[yearId]) || year;
        mine.filter((r) => own(r.AcademicYearID) === yearId).forEach((r) => add(own(r.SubjectID), r, r.Grade));
      }
    } else {
      const cur = (ctx.curriculum[yearId] || {})[label] || {};
      const ta = ctx.taByClass[ctx.classOfStudent[sid] || ""] || [];
      const typeOf = (id) => own((cur[id] || {}).type) || own((ctx.subjectById[id] || {}).SubjectType);
      const taught = (ta.length ? ta : Object.keys(cur)).filter((id) => id && typeOf(id) !== ACT);
      const acts = Object.keys(cur).filter((id) => typeOf(id) === ACT);
      const finals = ctx.finalByStudent[sid] || {};
      const results = ctx.activityByStudent[sid] || {};
      Array.from(new Set(taught)).forEach((id) => add(id, {}, finals[id] ? finals[id].GradePoint : ""));
      acts.forEach((id) => add(id, {}, results[id] || ""));
    }
    rows.sort((a, b) =>
      pp1SubjectCompare_(
        { SubjectType: a.subjectType, SubjectID: a.subjectId, SubjectName: a.subjectName, OrderIndex: a.orderIndex },
        { SubjectType: b.subjectType, SubjectID: b.subjectId, SubjectName: b.subjectName, OrderIndex: b.orderIndex }
      )
    );
    const study = rows.filter((r) => r.subjectType !== ACT);
    if (gn < nowGrade && !study.some((r) => r.gradeNum !== null)) missingYears.push(label);
    return {
      gradeNumber: gn,
      year: isNaN(year) ? "" : String(year),
      basic: study.filter((r) => r.subjectType === "พื้นฐาน"),
      extra: study.filter((r) => r.subjectType !== "พื้นฐาน"),
      activities: rows.filter((r) => r.subjectType === ACT).map((r) => ({ name: r.subjectName, hours: r.hours, result: r.grade })),
    };
  });

  // ปีที่ไม่มีผลการเรียนเลย (ย้ายเข้ามาทีหลัง) = เว้นว่างทั้งปี รวมกิจกรรมที่เคยใส่ "ผ" รอไว้ และไม่กันการออก (ผู้ใช้สั่ง 29 ธ.ค. 2569)
  years.forEach((y) => {
    if (missingYears.indexOf("ป." + y.gradeNumber) !== -1) y.basic = y.extra = y.activities = [];
  });

  const all = [];
  years.forEach((y) => y.basic.concat(y.extra).forEach((r) => all.push({ gn: y.gradeNumber, r: r })));
  const blankPast = all.filter((x) => x.gn < nowGrade && x.r.gradeNum === null);
  const blankNow = all.filter((x) => x.gn === nowGrade && x.r.gradeNum === null);
  const failed = all.filter((x) => x.r.gradeNum !== null && x.r.gradeNum < 1);
  const acts = [];
  years.forEach((y) => y.activities.forEach((a) => acts.push(a.result)));
  const actYearsMissing = years.filter((y) => !y.future && !y.activities.length && missingYears.indexOf("ป." + y.gradeNumber) === -1).map((y) => "ป." + y.gradeNumber);
  const ev = pt06YearEvaluation_(ctx.currentYearId, sid);

  const summary = {
    subjects: failed.length ? "ไม่ผ่าน" : blankPast.length || blankNow.length || !all.length ? "" : "ผ่าน",
    readThink: ev.readThink || "",
    characteristics: ev.characteristics || "",
    activities: acts.indexOf("มผ") !== -1 ? "ไม่ผ่าน" : actYearsMissing.length || acts.some((a) => a !== "ผ") ? "" : "ผ่าน",
  };

  const birth = pp1BirthParts_(st.BirthDate);
  const admissionRaw = histDashBlank_(st.AdmissionDate instanceof Date ? "" : st.AdmissionDate);
  const admission = st.AdmissionDate instanceof Date || /^\d{4}-\d{1,2}-\d{1,2}/.test(admissionRaw) ? pt01ThaiDate_(st.AdmissionDate) : "";
  const lastGrade = histDashBlank_(st.LastGradeLevel);
  const student = {
    studentId: sid,
    prefixName: own(st.PrefixName),
    firstName: own(st.FirstName),
    lastName: own(st.LastName),
    fullName: own(st.PrefixName) + own(st.FirstName) + " " + own(st.LastName),
    citizenId: own(st.CitizenID),
    gender: own(st.Gender),
    nationality: own(st.Nationality),
    religion: own(st.Religion),
    birthDay: birth[0],
    birthMonth: birth[1],
    birthYear: birth[2],
    fatherName: own(st.FatherName),
    motherName: own(st.MotherName),
    admissionDate: isDate(admission) ? admission : "",
    previousSchool: histDashBlank_(st.PreviousSchool),
    previousSchoolProvince: histDashBlank_(st.PreviousSchoolProvince),
    lastGradeLevel: lastGrade,
  };

  const lack = [];
  if (!student.citizenId) lack.push("เลขประจำตัวประชาชน");
  if (!student.birthDay) lack.push("วันเกิด");
  if (!student.nationality) lack.push("สัญชาติ");
  if (!student.religion) lack.push("ศาสนา");
  if (!student.fatherName) lack.push("ชื่อบิดา");
  if (!student.motherName) lack.push("ชื่อมารดา");
  if (!student.admissionDate) lack.push("วันเข้าเรียน");
  if (lack.length) problems.push("ขาด " + lack.join("/"));
  if (blankPast.length) problems.push("เกรดว่าง " + Array.from(new Set(blankPast.map((x) => "ป." + x.gn))).join("/") + " " + blankPast.length + " วิชา");
  if (blankNow.length) problems.push(nowLabel + " ยังไม่มีเกรด " + blankNow.length + " วิชา");
  if (failed.length) problems.push("ได้ 0: " + failed.map((x) => x.r.subjectId).join("/"));
  if (summary.activities === "ไม่ผ่าน") problems.push("กิจกรรมไม่ผ่าน");
  else if (!summary.activities) problems.push("ผลกิจกรรมไม่ครบ");
  [["readThink", "อ่าน คิดวิเคราะห์ เขียน"], ["characteristics", "คุณลักษณะฯ"]].forEach((p) => {
    if (!summary[p[0]]) problems.push("ยังไม่มีผล" + p[1]);
    else if (summary[p[0]] === "ไม่ผ่าน") problems.push(p[1] + "ไม่ผ่าน");
  });

  const notes = missingYears.length ? ["เว้นว่าง " + missingYears.join("/") + " (ไม่มีผล)"] : []; // แจ้งให้ทราบ ไม่กันการออก
  // ศึกษาต่อสถานศึกษาอื่น (ยังไม่จบ): ไม่ใช้เกณฑ์การจบ กันเฉพาะข้อมูลส่วนตัวไม่ครบ/เกรดปีเก่าว่างบางวิชา (29 ธ.ค. 2569)
  const moveProblems = [];
  if (lack.length) moveProblems.push("ขาด " + lack.join("/"));
  if (blankPast.length) moveProblems.push("เกรดว่าง " + Array.from(new Set(blankPast.map((x) => "ป." + x.gn))).join("/") + " " + blankPast.length + " วิชา");
  const moveNotes = notes.slice();
  if (blankNow.length) moveNotes.push(nowLabel + " เว้นเกรดว่าง " + blankNow.length + " วิชา");
  if (failed.length) moveNotes.push("ได้ 0: " + failed.map((x) => x.r.subjectId).join("/"));

  // จำนวนแถวที่แม่แบบรับได้โดยประมาณ: ป.1-3 = 20, ป.4-5 = 26, ป.6 = 23 (ตรวจจริงตามแม่แบบอีกครั้งตอนออก ใน pp1Layout_); กิจกรรมปีละ 5
  const overflow = [];
  years.forEach((y, i) => {
    const n = 1 + (y.basic.length ? y.basic.length + 1 : 0) + (y.extra.length ? y.extra.length + 1 : 0);
    if (n > (i < 3 ? 20 : i < 5 ? 26 : 23)) overflow.push("ป." + y.gradeNumber + " มีวิชามากกว่าช่องในแบบฟอร์ม");
    if (y.activities.length > 5) overflow.push("ป." + y.gradeNumber + " มีกิจกรรมมากกว่าช่องในแบบฟอร์ม");
  });

  const upper = all.filter((x) => x.gn >= 4).map((x) => x.r);
  return {
    student: student,
    years: years,
    summary: summary,
    groups: PT01_GROUPS.map((g) => ({ label: g.label, ...pt01Avg_(upper.filter((r) => pt01GroupKey_(r) === g.key)) })),
    overall: pt01Avg_(upper),
    problems: problems,
    notes: notes,
    moveProblems: moveProblems,
    moveNotes: moveNotes,
    grade: nowGrade,
    overflow: overflow,
  };
}

const PP1_MOVED_GROUP = "MOVED"; // กลุ่มนักเรียนสถานะ "ย้าย" ในหน้า ปพ.1

// นักเรียนสถานะ "ย้าย" ที่ปีปัจจุบันอยู่ชั้น ป.1-6 (แถวจัดห้องของปีปัจจุบัน)
function pp1MovedEnrollments_(ctx) {
  const seen = {};
  return getCachedSheetData("StudentEnrollments", 1800).filter((e) => {
    const sid = String(e.StudentID).trim();
    const st = ctx.studentById[sid];
    if (!st || String(st.Status).trim() !== "ย้าย" || !ctx.gradeOfStudent[sid] || ctx.classOfStudent[sid] !== String(e.ClassID).trim() || seen[sid]) return false;
    return (seen[sid] = true);
  });
}

// หน้าออก ปพ.1: ห้อง ป.1-6 ปีปัจจุบัน + กลุ่มนักเรียนย้าย + สิ่งที่ยังไม่ครบรายคน
// problems = กันกรณีจบการศึกษา (เฉพาะ ป.6), moveProblems = กันกรณีศึกษาต่อสถานศึกษาอื่น
function handleGetPp1PageData() {
  const ctx = pp1Context_();
  const classes = getCachedSheetData("Classes", 60)
    .filter((c) => String(c.AcademicYearID) === ctx.currentYearId && /^ป\.[1-6]$/.test(String(c.GradeLevel).trim()))
    .map((c) => ({ classId: String(c.ClassID), gradeLevel: String(c.GradeLevel).trim(), roomNumber: String(c.RoomNumber), students: [] }))
    .sort((a, b) => a.gradeLevel.localeCompare(b.gradeLevel) || a.roomNumber.localeCompare(b.roomNumber, "th", { numeric: true }));
  const byId = {};
  classes.forEach((c) => (byId[c.classId] = c));
  const moved = { classId: PP1_MOVED_GROUP, gradeLevel: "ย้าย", roomNumber: "", students: [] };
  const add = (group, e) => {
    const c = byId[String(e.ClassID)];
    if (!c) return;
    const d = buildPp1Data_(ctx, e.StudentID);
    if (d.error) return;
    (group || c).students.push({
      className: c.gradeLevel + "/" + c.roomNumber,
      studentId: d.student.studentId,
      studentNumber: Number(e.StudentNumber) || 0,
      fullName: d.student.fullName,
      gpa: d.overall.gpa === null ? "" : d.overall.gpa.toFixed(2),
      problems: d.grade === 6 ? d.problems.concat(d.overflow) : ["ยังไม่ถึง ป.6"],
      notes: d.notes,
      moveProblems: d.moveProblems.concat(d.overflow),
      moveNotes: d.moveNotes,
    });
  };
  getActiveEnrollments().forEach((e) => add(null, e));
  pp1MovedEnrollments_(ctx).forEach((e) => add(moved, e));
  classes.concat([moved]).forEach((c) => c.students.sort((a, b) => a.className.localeCompare(b.className) || a.studentNumber - b.studentNumber));
  if (moved.students.length) classes.push(moved);
  return { status: "success", data: { currentYear: isNaN(ctx.currentYear) ? "" : String(ctx.currentYear), classes: classes } };
}
