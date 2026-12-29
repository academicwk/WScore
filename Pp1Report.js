// =====================================================================
// Pp1Report.js — ออก ปพ.1 เป็น PDF + ทะเบียนชุดที่/เลขที่ (29 ธ.ค. 2569)
// ข้อมูลรายคนคำนวณใน รหัส.js (buildPp1Data_) ไฟล์นี้ใส่ลงแม่แบบ ออก PDF และดูแลทะเบียน Pp1Issues
// แม่แบบจัดหน้าเองใน Google ชีต (2 แท็บ = 2 หน้า) โค้ดใส่ข้อมูลอย่างเดียว
// ห้ามแทรก/ลบแถวหรือคอลัมน์ในแม่แบบ ยกเว้นแถวในตารางรายวิชาหน้า 1 (ใต้แถว 19 ถึงเหนือที่ลงนาม) และช่องลงนามที่ย้ายได้
// =====================================================================
const PP1_TEMPLATE_FILE_ID = "1SC_uqyHyFRMG71ZueEKI38-LIt7VuD7CNlTixlQ3RW4";
const PP1_LOG_SHEET = "Pp1Issues";
const PP1_LOG_HEADERS = [
  "IssueID", "SetNo", "DocNo", "StudentID", "StudentName", "ClassID", "GradeLevel", "AcademicYearID",
  "ApproveDate", "LeaveDate", "Gpa", "Status", "IssuedBy", "IssuedAt", "CancelledBy", "CancelledAt", "CancelReason", "LeaveReason",
];
// สาเหตุที่ออกจากโรงเรียน (ผู้ใช้สั่ง 29 ธ.ค. 2569)
const PP1_REASONS = { graduate: "จบการศึกษาระดับประถมศึกษา", transfer: "ศึกษาต่อสถานศึกษาอื่น" };
// ข้อมูล ปพ.1 ในชีต Students = สำเนาจากทะเบียน (แถวที่ "ออกแล้ว") หน้าเว็บแก้เองไม่ได้
const PP1_STUDENT_COLS = [["Pp1SetNo", "SetNo"], ["Pp1DocNo", "DocNo"], ["ApproveDate", "ApproveDate"], ["LeaveDate", "LeaveDate"], ["LeaveReason", "LeaveReason"]];
const PP1_MAX_PER_CALL = 45;

// ---------- ติดตั้ง (รันครั้งเดียว) ----------
function Pp1_1_CreateLog() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error("ระบบกำลังบันทึกข้อมูลอื่นอยู่ กรุณาลองใหม่อีกครั้ง");
  try {
    if (ss.getSheetByName(PP1_LOG_SHEET)) {
      Logger.log("มีชีต " + PP1_LOG_SHEET + " อยู่แล้ว — ไม่ทำอะไร");
      return;
    }
    const sheet = ss.insertSheet(PP1_LOG_SHEET, ss.getNumSheets());
    sheet.getRange(1, 1, sheet.getMaxRows(), PP1_LOG_HEADERS.length).setNumberFormat("@");
    sheet.getRange(1, 1, 1, PP1_LOG_HEADERS.length).setValues([PP1_LOG_HEADERS]).setFontWeight("bold");
    sheet.setFrozenRows(1);
    SpreadsheetApp.flush();
    Logger.log("สร้างชีต " + PP1_LOG_SHEET + " แล้ว (" + PP1_LOG_HEADERS.length + " คอลัมน์ ยังไม่มีข้อมูล)");
  } finally {
    lock.releaseLock();
  }
}

// ดูอย่างเดียว: คอลัมน์ที่จะเพิ่มในชีต Students และ Pp1Issues
function Pp1_3_PreviewLeaveColumns() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const st = ss.getSheetByName("Students");
  const h = st.getRange(1, 1, 1, st.getLastColumn()).getValues()[0].map(String);
  const lg = ss.getSheetByName(PP1_LOG_SHEET);
  const lh = lg.getRange(1, 1, 1, lg.getLastColumn()).getValues()[0].map(String);
  const msg = [
    "Students: " + (st.getLastRow() - 1) + " คน " + h.length + " คอลัมน์ (ท้ายสุด " + h[h.length - 1] + ")",
    "จะเพิ่มท้ายชีต Students: " + (PP1_STUDENT_COLS.map((c) => c[0]).filter((c) => h.indexOf(c) === -1).join(", ") || "มีครบแล้ว"),
    PP1_LOG_SHEET + ": " + (lg.getLastRow() - 1) + " รายการ จะเพิ่ม: " + (lh.indexOf("LeaveReason") === -1 ? "LeaveReason" : "มีแล้ว"),
    "คอลัมน์ใหม่ว่างทั้งหมด คอลัมน์เดิมไม่ถูกแตะ ยังไม่มีการแก้ไขข้อมูลใดๆ",
  ];
  Logger.log(msg.join("\n"));
  return msg;
}

// เพิ่มคอลัมน์ (รันครั้งเดียว รันซ้ำได้) — ตาราง Supabase ต้องมีคอลัมน์ก่อน
function Pp1_4_AddLeaveColumns() {
  const names = PP1_STUDENT_COLS.map((c) => c[0]);
  const remote = JSON.stringify(SB_rpc_("ws_cols", { p_table: "Students" }));
  const lack = names.filter((c) => remote.indexOf('"' + c + '"') === -1);
  if (lack.length) throw new Error("ตาราง Students ใน Supabase ยังไม่มีคอลัมน์ " + lack.join(", ") + " (ยังไม่ได้แก้ชีต)");
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error("ระบบกำลังบันทึกข้อมูลอื่นอยู่ กรุณาลองใหม่อีกครั้ง");
  const log = [];
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const st = ss.getSheetByName("Students");
    const h = st.getRange(1, 1, 1, st.getLastColumn()).getValues()[0].map((x) => String(x).trim());
    const has = names.filter((c) => h.indexOf(c) !== -1).length;
    if (has === names.length) log.push("Students มีคอลัมน์ครบแล้ว");
    else {
      if (has || h.length !== 17 || h[16] !== "Nationality") throw new Error("โครงสร้างชีต Students ไม่ตรงกับที่คาด (ยังไม่ได้แก้ชีต)");
      const lackCols = 17 + names.length - st.getMaxColumns();
      if (lackCols > 0) st.insertColumnsAfter(st.getMaxColumns(), lackCols);
      st.getRange(1, 18, st.getMaxRows(), names.length).setNumberFormat("@");
      st.getRange(1, 18, 1, names.length).setValues([names]);
      log.push("Students เพิ่ม " + names.join(", "));
    }
    const lg = ss.getSheetByName(PP1_LOG_SHEET);
    const w = lg.getLastColumn();
    if (lg.getRange(1, 1, 1, w).getValues()[0].map((x) => String(x).trim()).indexOf("LeaveReason") !== -1) log.push(PP1_LOG_SHEET + " มี LeaveReason แล้ว");
    else {
      if (lg.getMaxColumns() <= w) lg.insertColumnAfter(w);
      lg.getRange(1, w + 1, lg.getMaxRows(), 1).setNumberFormat("@");
      lg.getRange(1, w + 1).setValue("LeaveReason").setFontWeight("bold");
      log.push(PP1_LOG_SHEET + " เพิ่ม LeaveReason");
    }
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  invalidateSheetCache("Students");
  try {
    const data = SB_readMainSheet_("Students");
    SB_rpc_("ws_merge", { p_table: "Students", p_filter_col: null, p_filter_vals: null, p_rows: data.rows });
    SB_saveTypes_("Students", data.types);
    log.push("Supabase: ตาราง Students พร้อม (" + SB_remoteChecksum_("Students").n + " แถว)");
  } catch (e) {
    log.push("ส่งไป Supabase ไม่สำเร็จ (ชีตปลอดภัย รอบซิงก์ 5 นาทีจะลองใหม่): " + e.message);
  }
  Logger.log(log.join("\n"));
  return log;
}

// ทดสอบฉบับร่างจากหน้า Apps Script (ไม่ลงทะเบียน): จบการศึกษา ป.6 และศึกษาต่อที่อื่น ป.5 อย่างละ 1 คน
function Pp1_2_TestDraft() {
  const classes = handleGetPp1PageData({}).data.classes;
  [["graduate", "ป.6"], ["transfer", "ป.5"]].forEach((x) => {
    const c = classes.find((k) => k.gradeLevel === x[1]);
    const t = Date.now();
    const r = handleGeneratePp1Report({ classId: c.classId, mode: "draft", reason: x[0], studentIds: [c.students[0].studentId], approveDate: "2027-03-31", leaveDate: "2027-03-31" });
    Logger.log(x[0] + " " + r.status + " " + (r.message || "") + " " + Math.round((Date.now() - t) / 1000) + " วินาที " + (r.data ? r.data.driveUrl : ""));
  });
}

function getPp1ReportsFolderId_() {
  const props = PropertiesService.getScriptProperties();
  const saved = props.getProperty("PP1_REPORTS_FOLDER_ID");
  if (saved) {
    try {
      if (!DriveApp.getFolderById(saved).isTrashed()) return saved;
    } catch (err) {
      // โฟลเดอร์เดิมถูกลบ -> สร้างใหม่
    }
  }
  const folder = DriveApp.createFolder("W-Score รายงาน ปพ.1");
  props.setProperty("PP1_REPORTS_FOLDER_ID", folder.getId());
  return folder.getId();
}

// ---------- ทะเบียน ----------
function pp1OpenLog_() {
  const sheet = SS.getSheetByName(PP1_LOG_SHEET);
  if (!sheet) return null;
  const values = sheet.getDataRange().getValues();
  const headers = values[0].map((h) => String(h).trim());
  const col = {};
  PP1_LOG_HEADERS.forEach((h) => {
    col[h] = headers.indexOf(h);
    if (col[h] === -1 && h !== "LeaveReason") throw new Error("ชีต " + PP1_LOG_SHEET + " ไม่มีคอลัมน์ " + h);
  });
  return { sheet: sheet, values: values, col: col, width: headers.length };
}

// "00012" กับ "12" คือเลขเดียวกัน
function pp1NoKey_(v) {
  const t = String(v === undefined || v === null ? "" : v).trim();
  return /^\d+$/.test(t) ? String(Number(t)) : t;
}

// ทำให้ช่อง ปพ.1 ในชีต Students ตรงกับทะเบียน (เขียนเฉพาะแถวที่ต่าง) — ผู้เรียกต้องถือ lock แล้ว
// ตรวจทุกคนที่อยู่ในทะเบียน ถ้าครั้งก่อนเขียนไม่สำเร็จ ครั้งถัดไปจะแก้ให้เอง
function pp1SyncStudents_() {
  const log = pp1OpenLog_();
  const want = {};
  log.values.slice(1).forEach((r) => {
    const g = (h) => (log.col[h] === -1 ? "" : sdcText_(r[log.col[h]]));
    const sid = g("StudentID");
    if (!sid) return;
    if (g("Status") === "ออกแล้ว") want[sid] = PP1_STUDENT_COLS.map((c) => g(c[1]));
    else if (!want[sid]) want[sid] = PP1_STUDENT_COLS.map(() => "");
  });
  const sheet = SS.getSheetByName("Students");
  const values = sheet.getDataRange().getValues();
  const col = pp1StudentCol_(values[0]);
  if (!col) throw new Error("ชีต Students ยังไม่มีคอลัมน์ข้อมูล ปพ.1");
  const cId = values[0].map((h) => String(h).trim()).indexOf("StudentID");
  let n = 0;
  for (let i = 1; i < values.length; i++) {
    const w = want[String(values[i][cId]).trim()];
    if (!w || w.every((v, k) => v === sdcText_(values[i][col - 1 + k]))) continue;
    sheet.getRange(i + 1, col, 1, w.length).setNumberFormat("@").setValues([w]);
    n++;
  }
  if (n) {
    SpreadsheetApp.flush();
    invalidateSheetCache("Students");
  }
  return n;
}

// คอลัมน์แรก (1-based) ของชุดช่อง ปพ.1 ที่เรียงติดกัน, 0 = ยังไม่มี
function pp1StudentCol_(headers) {
  const h = headers.map((x) => String(x).trim());
  const c = h.indexOf(PP1_STUDENT_COLS[0][0]);
  return c !== -1 && PP1_STUDENT_COLS.every((p, k) => h[c + k] === p[0]) ? c + 1 : 0;
}

function handleGetPp1Register() {
  const log = pp1OpenLog_();
  if (!log) return { status: "error", message: "ยังไม่ได้สร้างชีตทะเบียน " + PP1_LOG_SHEET };
  const rows = log.values
    .slice(1)
    .filter((r) => String(r[log.col.IssueID]).trim())
    .map((r) => {
      const g = (h) => (log.col[h] === -1 ? "" : sdcText_(r[log.col[h]]));
      return {
        leaveDate: g("LeaveDate"), leaveReason: g("LeaveReason"),
        issueId: g("IssueID"), setNo: g("SetNo"), docNo: g("DocNo"), studentId: g("StudentID"), studentName: g("StudentName"),
        classId: g("ClassID"), academicYearId: g("AcademicYearID"), approveDate: g("ApproveDate"), gpa: g("Gpa"),
        status: g("Status"), issuedAt: g("IssuedAt"), cancelReason: g("CancelReason"),
      };
    });
  return { status: "success", data: { rows: rows } };
}

function handleCancelPp1Issue(body) {
  const issueId = String(body.issueId || "").trim();
  const reason = String(body.reason || "").replace(/\s+/g, " ").trim();
  if (!issueId) return { status: "error", message: "ไม่พบรายการที่ต้องการยกเลิก" };
  if (!reason) return { status: "error", message: "กรุณาระบุเหตุผลที่ยกเลิก" };
  if (reason.length > 200 || /[<>]/.test(reason) || /^[=+@]/.test(reason)) return { status: "error", message: "เหตุผลยาวเกินไปหรือมีอักขระที่ไม่อนุญาต" };
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  try {
    const log = pp1OpenLog_();
    if (!log) return { status: "error", message: "ยังไม่ได้สร้างชีตทะเบียน " + PP1_LOG_SHEET };
    const i = log.values.findIndex((r, k) => k > 0 && String(r[log.col.IssueID]).trim() === issueId);
    if (i === -1) return { status: "error", message: "ไม่พบรายการนี้ในทะเบียน" };
    if (String(log.values[i][log.col.Status]).trim() !== "ออกแล้ว") return { status: "error", message: "รายการนี้ถูกยกเลิกไปแล้ว" };
    const set = (h, v) => log.sheet.getRange(i + 1, log.col[h] + 1).setNumberFormat("@").setValue(v);
    set("CancelledBy", String(body.userId || ""));
    set("CancelledAt", Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd HH:mm:ss"));
    set("CancelReason", reason);
    set("Status", "ยกเลิก");
    SpreadsheetApp.flush();
    let note = "";
    try {
      pp1SyncStudents_();
    } catch (err) {
      Logger.log("ปพ.1: ล้างข้อมูลในชีต Students ไม่สำเร็จ " + err);
      note = " แต่ยังล้างข้อมูล ปพ.1 ในข้อมูลนักเรียนไม่สำเร็จ ระบบจะแก้ให้เมื่อออกหรือยกเลิกครั้งถัดไป";
    }
    return { status: "success", message: "ยกเลิกเลขนี้ในทะเบียนแล้ว" + note };
  } finally {
    lock.releaseLock();
  }
}

// จองเลขก่อนสร้าง PDF: ตรวจเลขซ้ำ/นักเรียนที่ออกไปแล้ว ภายใต้ lock เดียวกับการเขียน
function pp1Reserve_(entries, meta) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { error: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  try {
    const log = pp1OpenLog_();
    if (!log) return { error: "ยังไม่ได้สร้างชีตทะเบียน " + PP1_LOG_SHEET };
    const st = SS.getSheetByName("Students");
    if (log.col.LeaveReason === -1 || !pp1StudentCol_(st.getRange(1, 1, 1, st.getLastColumn()).getValues()[0])) {
      return { error: "ชีตยังไม่มีคอลัมน์สาเหตุที่ออก/ข้อมูล ปพ.1 กรุณาแจ้งผู้ดูแลระบบ" };
    }
    const usedNo = {};
    const activeStudent = {};
    log.values.slice(1).forEach((r) => {
      const g = (h) => String(r[log.col[h]]).trim();
      if (!g("IssueID")) return;
      usedNo[pp1NoKey_(g("SetNo")) + "|" + pp1NoKey_(g("DocNo"))] = g("StudentID") + " " + g("StudentName"); // เลขที่ยกเลิกแล้วก็ใช้ซ้ำไม่ได้ (กระดาษใช้ไปแล้ว)
      if (g("Status") === "ออกแล้ว") activeStudent[g("StudentID")] = g("SetNo") + "/" + g("DocNo");
    });
    const problems = [];
    entries.forEach((e) => {
      const k = pp1NoKey_(e.setNo) + "|" + pp1NoKey_(e.docNo);
      if (usedNo[k]) problems.push("ชุดที่ " + e.setNo + " เลขที่ " + e.docNo + " ใช้ไปแล้ว (" + usedNo[k] + ")");
      usedNo[k] = e.studentId + " " + e.fullName;
      if (activeStudent[e.studentId]) problems.push(e.studentId + " " + e.fullName + " ออกไปแล้ว (" + activeStudent[e.studentId] + ") ต้องยกเลิกเลขเดิมก่อน");
    });
    if (problems.length) return { error: problems.slice(0, 5).join(" ; ") + (problems.length > 5 ? " ..." : "") };
    const now = Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd HH:mm:ss");
    const rows = entries.map((e) => {
      const row = new Array(log.width).fill("");
      const set = (h, v) => (row[log.col[h]] = String(v === undefined || v === null ? "" : v));
      set("IssueID", "PP1-" + Utilities.getUuid().slice(0, 12));
      set("SetNo", e.setNo);
      set("DocNo", e.docNo);
      set("StudentID", e.studentId);
      set("StudentName", e.fullName);
      set("ClassID", e.classId);
      set("GradeLevel", "ป." + e.data.grade);
      set("LeaveReason", meta.leaveReason);
      set("AcademicYearID", meta.academicYearId);
      set("ApproveDate", meta.approveDate);
      set("LeaveDate", meta.leaveDate);
      set("Gpa", e.data.overall.gpa === null ? "" : e.data.overall.gpa.toFixed(2));
      set("Status", "ออกแล้ว");
      set("IssuedBy", meta.userId);
      set("IssuedAt", now);
      return row;
    });
    const start = log.sheet.getLastRow() + 1;
    if (start + rows.length - 1 > log.sheet.getMaxRows()) log.sheet.insertRowsAfter(log.sheet.getMaxRows(), rows.length + 100);
    log.sheet.getRange(start, 1, rows.length, log.width).setNumberFormat("@").setValues(rows);
    SpreadsheetApp.flush();
    return { ids: rows.map((r) => r[log.col.IssueID]) };
  } finally {
    lock.releaseLock();
  }
}

// สร้าง PDF ไม่สำเร็จ (ยังไม่มีอะไรพิมพ์ลงกระดาษ) -> เอาแถวที่เพิ่งจองออก เลขจึงใช้ใหม่ได้
function pp1Release_(ids) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const log = pp1OpenLog_();
    for (let i = log.values.length - 1; i > 0; i--) {
      if (ids.indexOf(String(log.values[i][log.col.IssueID]).trim()) !== -1) log.sheet.deleteRow(i + 1);
    }
  } finally {
    lock.releaseLock();
  }
}

// ---------- ใส่ข้อมูลลงแม่แบบ ----------
const PP1_COLS = [[0, 10, 12], [14, 24, 26], [28, 38, 40]]; // ชื่อ, เวลา, ผล (0-based) ของคอลัมน์ปีซ้าย/กลาง/ขวา

// ---------- ตัดชื่อวิชายาวขึ้นแถวใหม่ (29 ธ.ค. 2569) ----------
// ความกว้างตัวอักษร Sarabun (1/1000 em): ASCII 32-126 และไทย 0E01-0E5B (สระ/วรรณยุกต์ลอย = 0)
const PP1_W_ASCII = [243,237,354,686,529,903,668,192,318,318,448,607,252,340,252,415,550,550,550,550,550,550,550,550,550,550,252,252,607,607,607,454,795,596,589,585,623,552,550,636,678,292,440,605,548,798,682,661,573,661,581,529,558,657,602,831,605,573,567,308,382,308,585,323,400,514,542,473,542,518,331,541,558,245,247,487,291,839,549,557,545,545,350,416,377,552,479,668,460,462,451,320,242,320,607];
const PP1_W_THAI = [576,594,606,603,607,638,454,556,570,606,616,807,830,612,612,539,708,831,831,592,607,581,657,542,637,645,655,622,622,720,720,616,614,572,484,581,580,612,512,602,677,580,636,720,587,565,546,534,0,485,485,0,0,0,0,0,0,0,0,0,0,0,589,310,579,379,378,390,293,621,0,0,0,0,0,0,0,0,621,660,676,685,694,678,678,675,744,674,692,767,1020];
const PP1_PX_PER_PT = 0.811; // วัดจาก PDF จริงที่ Google ชีตส่งออก
const PP1_ROW_PER_PT = 16 / 11; // แถว 16px ใช้ได้ไม่เกิน 11pt ถ้าใหญ่กว่านี้ Google ตัดสระล่าง (ุ ู) ทิ้ง

// คำที่ห้ามตัดกลาง (ไม่พบในรายการ = ไม่ตัดในช่วงนั้น)
const PP1_WORDS = (
  "กล้า กับ การ กิจกรรม กีฬา ของ ขั้น ขั้นสูง คณิตศาสตร์ ความ ความเป็นเลิศ คำ คำนวณ คอมพิวเตอร์ คิด คิดเลขเร็ว คุณธรรม ค้นคว้า โครงงาน งาน จริยธรรม จริยศึกษา จีน ชาติ ชีวิต ชุมนุม ชุมชน " +
  "ซอฟต์แวร์ ฐาน ดนตรี ดวง ดาว ดิจิทัล ดื่ม ด้าน ตรี ต้าน ถิ่น ทักษะ ทักษะการ ทัศนศิลป์ ทาง ที่ ทุจริต ท้อง ท้องถิ่น ธนบุรี ธรรม ธรรมศึกษา นคร นัก นักพัฒนา นาฏศิลป์ นารี นำ น้ำ บรรพบุรุษ บุคคล บูรพา บูรพาศึกษา " +
  "ประดิษฐ์ ประยุกต์ ประวัติศาสตร์ ประเทศไทย ป้องกัน ปัญญา ปัญญาประดิษฐ์ ผู้ ผู้กล้า ผู้นำ พลศึกษา พลเมือง พลเมืองไทย พอ พอเพียง พัฒนา พิธี พิมพ์ พื้น พื้นฐาน พุทธ พูด ฟัง ภาพ ภาษา ภาษาไทย ภาษาจีน ภาษาอังกฤษ ภาษาถิ่น ภูมิปัญญา ภูมิศาสตร์ " +
  "มนุษย์ มัธยมศึกษา มัลติมีเดีย มือ ยนต์ ระบบ ระยอง ระยองศึกษา รัตนโกสินทร์ รักษ์ รุ่ง รู้ ลูก ลูกเสือ วัฒนธรรม วัฒน์ วิทยาการ วิทยาศาสตร์ วิถี วีรกรรม ว่าย ศัพท์ ศาสนา ศิลปะ ศึกษา สนทนา สรภัญญะ สร้าง สร้างสรรค์ สอง สังคม สังคมศึกษา สากล " +
  "สาธารณประโยชน์ สาม สามารถ สำคัญ สำรอง สิ่ง สิ่งแวดล้อม สืบสาน สื่อ สื่อสาร สุขภาพ สุขศึกษา สุจริต สุโขทัย สูง หนึ่ง หน้าที่ หน้าที่พลเมือง หลักสูตร หุ่น หุ่นยนต์ อภิวัฒน์ อยุธยา อรุณ อรุณรุ่ง อังกฤษ อัจฉริยภาพ อาชีพ อาเซียน อาหาร อิสระ อ่าน " +
  "เกษตร เขียน เครื่อง เตรียม เทคโนโลยี เนตร เปิด เป็น เพิ่ม เพิ่มเติม เพียง เพื่อ เมือง เรา เรียน เรียนรู้ การเรียนรู้ เรื่อง เร็ว เลข เลิศ เศรษฐกิจ เศรษฐกิจพอเพียง เสริม เสียง เสือ เอก แนะแนว และ แวดล้อม โท โลก ใช้ ใน ไทย ไวยากรณ์ การงาน การงานอาชีพ"
).split(" ").reduce((o, w) => { o[w] = true; return o; }, {});
const PP1_BREAK_BEFORE = /^(เพื่อ|และ|เตรียม|ใน|ของ|สำหรับ|เศรษฐกิจ|for |in |of |and |around |with |to |\()/i;

function pp1Em_(t) {
  let w = 0;
  for (let i = 0; i < t.length; i++) {
    const c = t.charCodeAt(i);
    if (c === 160) w += PP1_W_ASCII[0];
    else if (c >= 32 && c < 127) w += PP1_W_ASCII[c - 32];
    else if (c >= 0x0e01 && c <= 0x0e5b) w += PP1_W_THAI[c - 0x0e01];
    else w += 600;
  }
  return w / 1000;
}

// ตำแหน่งที่ตัดได้: หลังช่องว่าง และรอยต่อระหว่างคำไทยที่รู้จักทั้งสองฝั่ง (เลือกการแบ่งที่ใช้คำน้อยสุด = คำยาวสุด)
function pp1Breaks_(t) {
  const n = t.length;
  const best = [{ cost: 0, prev: -1, known: true }];
  const isThai = (ch) => ch >= "\u0e01" && ch <= "\u0e5b";
  for (let i = 0; i < n; i++) {
    if (!best[i]) continue;
    const relax = (j, cost, known) => {
      if (!best[j] || best[j].cost > best[i].cost + cost) best[j] = { cost: best[i].cost + cost, prev: i, known: known };
    };
    relax(i + 1, 10, false);
    if (isThai(t[i])) for (let j = i + 2; j <= Math.min(n, i + 20); j++) if (PP1_WORDS[t.slice(i, j)]) relax(j, 1, true);
  }
  const out = {};
  for (let j = n; j > 0; j = best[j].prev) {
    const i = best[j].prev;
    if (i > 0 && best[j].known && best[i].known) out[i] = true;
  }
  for (let i = 1; i < n; i++) if (t[i - 1] === " ") out[i] = true;
  return Object.keys(out).map(Number).sort((a, b) => a - b);
}

// คืนบรรทัดของรายวิชา 1 วิชา บรรทัดถัดไปชิดซ้าย; limit = ความกว้างช่องหน่วย em
function pp1WrapSubject_(code, name, limit) {
  const head = code + "\u00a0";
  if (pp1Em_(head + name) <= limit) return [head + name];
  const room = [limit - pp1Em_(head), limit]; // บรรทัดถัดไปชิดซ้าย ไม่เยื้อง (ผู้ใช้สั่ง 29 ธ.ค. 2569)
  const lines = [];
  let rest = name;
  while (rest) {
    const max = room[lines.length ? 1 : 0];
    if (pp1Em_(rest) <= max) {
      lines.push(rest);
      break;
    }
    const cuts = pp1Breaks_(rest).filter((i) => pp1Em_(rest.slice(0, i).trim()) <= max);
    let cut = 0;
    if (cuts.length) {
      // เลือกจุดที่ส่วนเหลือลงได้ในบรรทัดเดียวก่อน แล้วชอบจุดหน้า เพื่อ/และ/ช่องว่าง และสองบรรทัดยาวใกล้กัน
      const fits = cuts.filter((i) => pp1Em_(rest.slice(i)) <= room[1]);
      if (fits.length) {
        const score = (i) => (PP1_BREAK_BEFORE.test(rest.slice(i)) ? 0 : 0.5) + Math.abs(pp1Em_(rest.slice(0, i)) - pp1Em_(rest.slice(i))) / max;
        cut = fits.reduce((a, b) => (score(b) < score(a) ? b : a));
      } else cut = cuts[cuts.length - 1];
    } else {
      // ไม่รู้จักคำเลย: ตัดตามความกว้าง แต่ไม่แยกสระ/วรรณยุกต์ออกจากพยัญชนะ
      for (let i = 1; i < rest.length && pp1Em_(rest.slice(0, i)) <= max; i++) {
        if (!/[\u0e30-\u0e3a\u0e45-\u0e4e]/.test(rest[i]) && !/[\u0e40-\u0e44]/.test(rest[i - 1])) cut = i;
      }
      if (!cut) cut = 1;
    }
    lines.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  return lines.map((l, i) => (i ? l : head + l));
}

// ลำดับแถวของ 1 ชั้นปี
function pp1YearLines_(y, limit) {
  if (y.future) return []; // ยังไม่ได้เรียนชั้นนี้
  const out = [{ t: "ปีการศึกษา " + (y.year || "-") + " ชั้นประถมศึกษาปีที่ " + y.gradeNumber, bold: true }];
  [["รายวิชาพื้นฐาน", y.basic], ["รายวิชาเพิ่มเติม", y.extra]].forEach((g) => {
    if (!g[1].length) return;
    out.push({ t: g[0], bold: true });
    g[1].forEach((q) =>
      pp1WrapSubject_(q.subjectId, q.subjectName, limit).forEach((t, i) => out.push(i ? { t: t } : { t: t, hours: String(q.hours), grade: q.grade }))
    );
  });
  return out;
}

const PP1_FIRST_ROW = 17; // แถวแรกของตารางรายวิชา

// จำนวนแถวตารางรายวิชาอ่านจากแม่แบบ: แถวของตาราง = แถวที่ช่องชื่อวิชาขวา (AC:AL) ผสานเซลล์ไว้ ผู้ใช้แทรก/ลบแถวในตาราง
// และย้ายช่องลงนาม (นายทะเบียน/วงเล็บชื่อ) ใต้ตารางได้เอง โดยไม่กระทบโค้ด (29 ธ.ค. 2569)
// last = แถวสุดท้ายของช่อง ป.6, lastLeft = แถวสุดท้ายของช่อง ป.4-5 (ลึกกว่า 3 แถว), second = แถวเริ่มปกติของ ป.4-6
function pp1TableRows_(sh) {
  const last = sh
    .getRange(PP1_FIRST_ROW, 29, sh.getMaxRows() - PP1_FIRST_ROW + 1, 1)
    .getMergedRanges()
    .filter((m) => m.getColumn() === 29 && m.getNumColumns() === 10 && m.getNumRows() === 1)
    .reduce((a, m) => Math.max(a, m.getRow()), 0);
  const n = last - PP1_FIRST_ROW + 1;
  if (n < 30) throw new Error("แม่แบบ ปพ.1 หน้า 1 ไม่พบแถวของตารางรายวิชา (ช่องผสาน AC:AL)");
  return { last: last, lastLeft: last + 3, second: PP1_FIRST_ROW + 20 + Math.floor((n - 39) / 2) };
}

/**
 * จัดแถวทั้ง 6 ชั้นปีให้พอดีฟอร์มเดิม (ไม่เปลี่ยนจำนวน/ความสูงแถว): ใช้ช่องว่างระหว่าง ป.1-3 กับ ป.4-6 รับแถวที่เพิ่ม
 * ถ้ายังไม่พอค่อยลดขนาดอักษรทั้งตารางทีละ 0.5
 */
function pp1Layout_(years, style) {
  for (let size = style.size; size >= 6; size -= 0.5) {
    const limit = ((style.namePx - 6) / (PP1_PX_PER_PT * size)) * 0.98;
    const cols = years.map((y) => pp1YearLines_(y, limit));
    const top = Math.max(cols[0].length, cols[1].length, cols[2].length);
    const latest = Math.min(style.rows.last - cols[5].length + 1, style.rows.lastLeft - Math.max(cols[3].length, cols[4].length) + 1);
    const start = Math.min(style.rows.second, latest);
    if (start >= PP1_FIRST_ROW + top) return { size: size, cols: cols, start: start };
  }
  return null;
}

// style = { size, namePx } อ่านจากแม่แบบ: ขนาดอักษรช่อง A19 = ขนาดของรายวิชาทั้งตาราง (ไม่เกินที่ความสูงแถวรับได้), ความกว้างคอลัมน์ A-J = ช่องชื่อวิชา
function fillPp1Page1_(sh, d, style) {
  const s = d.student;
  const put = (a1, v) => sh.getRange(a1).setValue(v);
  put("F10", s.admissionDate || "-");
  put("F11", s.previousSchool || "-");
  put("F12", s.previousSchoolProvince || "-");
  put("F13", s.lastGradeLevel || "-");
  put("Z6", s.prefixName + s.firstName);
  put("Z7", s.lastName);
  put("AD8", s.studentId);
  put("AD9", s.citizenId || "-");
  put("Y10", s.birthDay);
  put("AD10", s.birthMonth);
  put("AL10", s.birthYear);
  put("Y11", s.gender);
  put("AE11", s.nationality);
  put("AM11", s.religion);
  put("AC12", s.fatherName || "-");
  put("AC13", s.motherName || "-");

  const lay = pp1Layout_(d.years, style);
  if (!lay) throw new Error(s.studentId + " มีรายวิชามากเกินช่องในแบบฟอร์ม");

  // ตารางรายวิชา เขียนครั้งเดียว (ค่า + ขนาด + ตัวหนา)
  const first = PP1_FIRST_ROW;
  const nRows = style.rows.lastLeft - first + 1;
  const vals = [];
  const sizes = [];
  const weights = [];
  for (let r = 0; r < nRows; r++) {
    vals.push(new Array(42).fill(""));
    sizes.push(new Array(42).fill(lay.size));
    weights.push(new Array(42).fill("normal"));
  }
  lay.cols.forEach((lines, i) => {
    const c = PP1_COLS[i % 3];
    lines.forEach((ln, k) => {
      const r = (i < 3 ? PP1_FIRST_ROW : lay.start) - first + k;
      vals[r][c[0]] = ln.t;
      if (ln.bold) {
        weights[r][c[0]] = "bold";
        // หัวข้อปีเป็นตัวหนา กว้างกว่าปกติราว 6% ย่อเฉพาะบรรทัดนี้ถ้าเกินช่อง
        sizes[r][c[0]] = Math.min(lay.size, Math.floor(((style.namePx - 6) / (PP1_PX_PER_PT * pp1Em_(ln.t) * 1.06)) * 2) / 2);
      }
      if (ln.hours !== undefined) {
        vals[r][c[1]] = ln.hours;
        vals[r][c[2]] = ln.grade;
      }
    });
  });
  // แถวใต้ช่อง ป.6 ด้านขวาเป็นพื้นที่ลงนาม จึงเขียนเฉพาะ 28 คอลัมน์ซ้าย
  const block = (r1, n, w) => {
    const o = r1 - first;
    const cut = (m) => m.slice(o, o + n).map((x) => x.slice(0, w));
    sh.getRange(r1, 1, n, w).setValues(cut(vals)).setFontSizes(cut(sizes)).setFontWeights(cut(weights));
  };
  block(first, style.rows.last - first + 1, 42);
  block(style.rows.last + 1, style.rows.lastLeft - style.rows.last, 28);
}

function fillPp1Page2_(sh, d, opts, style) {
  // กิจกรรมพัฒนาผู้เรียน แถว 5-17 (ป.1-3 เริ่มแถว 5, ป.4-6 เริ่มแถว 11)
  const vals = [];
  const weights = [];
  for (let r = 0; r < 13; r++) {
    vals.push(new Array(42).fill(""));
    weights.push(new Array(42).fill("normal"));
  }
  d.years.forEach((y, i) => {
    if (y.future) return;
    const c = PP1_COLS[i % 3];
    let r = i < 3 ? 0 : 6;
    vals[r][c[0]] = "ปีการศึกษา " + (y.year || "-") + " ชั้นประถมศึกษาปีที่ " + y.gradeNumber;
    weights[r][c[0]] = "bold";
    y.activities.forEach((a) => {
      r++;
      vals[r][c[0]] = a.name;
      vals[r][c[1]] = String(a.hours);
      vals[r][c[2]] = a.result;
    });
  });
  sh.getRange(5, 1, 13, 42).setValues(vals).setFontWeights(weights).setFontSize(style.activitySize);

  const put = (a1, v) => sh.getRange(a1).setValue(v);
  const judge = (v) => (!v ? "" : v === "ไม่ผ่าน" ? "ไม่ผ่าน" : "ผ่าน");
  const sum = [d.summary.subjects, d.summary.readThink, d.summary.characteristics, d.summary.activities];
  sum.forEach((v, i) => {
    // ยังไม่จบ = ไม่ตัดสินตามเกณฑ์การจบ
    put("S" + (21 + i), opts.transfer ? "-" : v);
    put("W" + (21 + i), opts.transfer ? "-" : judge(v));
  });
  put("J27", opts.approveDate);
  put("J28", opts.leaveDate);
  put("J29", opts.leaveReason);
  ["L33", "L34", "AA33", "AA34"].forEach((a) => put(a, "-")); // O-NET: รอหน้านำเข้าคะแนน
  d.groups.concat([d.overall]).forEach((g, i) => {
    put("AM" + (22 + i), g.hours ? String(g.hours / 40) : "-");
    put("AO" + (22 + i), g.gpa === null ? "-" : g.gpa.toFixed(2));
  });
  if (opts.draft) {
    sh.getRange("AC49").setValue("ฉบับร่าง").setFontColor("#c00000").setFontWeight("bold").setFontSize(12).setHorizontalAlignment("center");
    sh.getRange("AC50").setValue("ใช้เป็นหลักฐานไม่ได้").setFontColor("#c00000").setHorizontalAlignment("center");
  }
}

/**
 * body = { classId (หรือ "MOVED"), mode: "draft"|"issue", reason: "graduate"|"transfer", studentIds: [], approveDate, leaveDate (yyyy-MM-dd), numbers: { studentId: { setNo, docNo } } }
 * graduate = เฉพาะ ป.6 ใช้เกณฑ์การจบ; transfer = ป.1-6 ไม่ใช้เกณฑ์การจบ วันอนุมัติการจบเป็น "-"
 * draft = ไม่ลงทะเบียน ออกได้แม้ข้อมูลไม่ครบ; issue = ข้อมูลต้องครบ/ผ่านเกณฑ์ และต้องมีชุดที่/เลขที่
 */
function handleGeneratePp1Report(body) {
  const classId = String(body.classId || "").trim();
  const mode = body.mode === "issue" ? "issue" : "draft";
  const wanted = Array.isArray(body.studentIds) ? body.studentIds.map((x) => String(x).trim()).filter(Boolean) : [];
  if (!classId) return { status: "error", message: "กรุณาเลือกห้องเรียน" };
  if (!wanted.length) return { status: "error", message: "กรุณาเลือกนักเรียน" };
  if (wanted.length > PP1_MAX_PER_CALL) return { status: "error", message: "ออกได้ครั้งละไม่เกิน " + PP1_MAX_PER_CALL + " คน" };
  const okDate = (v) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
    if (!m) return false;
    const dt = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return dt.getUTCMonth() === +m[2] - 1 && dt.getUTCDate() === +m[3];
  };
  const reason = body.reason === undefined || body.reason === "" ? "graduate" : String(body.reason);
  if (!Object.prototype.hasOwnProperty.call(PP1_REASONS, reason)) return { status: "error", message: "กรุณาเลือกสาเหตุที่ออกจากโรงเรียน" };
  const transfer = reason === "transfer";
  const approveDate = transfer ? "" : String(body.approveDate || "").trim();
  const leaveDate = String(body.leaveDate || "").trim();
  if ((approveDate && !okDate(approveDate)) || (leaveDate && !okDate(leaveDate))) return { status: "error", message: "วันที่ไม่ถูกต้อง" };
  if (mode === "issue" && ((!approveDate && !transfer) || !leaveDate)) {
    return { status: "error", message: transfer ? "กรุณาเลือกวันที่ออกจากโรงเรียน" : "กรุณาเลือกวันอนุมัติการจบและวันที่ออกจากโรงเรียน" };
  }

  const ctx = pp1Context_();
  const moved = classId === PP1_MOVED_GROUP;
  if (moved && !transfer) return { status: "error", message: "นักเรียนที่ย้ายแล้วออกได้เฉพาะ " + PP1_REASONS.transfer };
  const cls = moved ? { GradeLevel: "ย้าย", RoomNumber: "" } : getCachedSheetData("Classes", 60).find((c) => String(c.ClassID) === classId);
  if (!cls || (!moved && (String(cls.AcademicYearID) !== ctx.currentYearId || !(transfer ? /^ป\.[1-6]$/ : /^ป\.6$/).test(String(cls.GradeLevel).trim())))) {
    return { status: "error", message: transfer ? "ไม่พบห้องนี้ในปีการศึกษาปัจจุบัน" : "ไม่พบห้อง ป.6 นี้ในปีการศึกษาปัจจุบัน" };
  }
  const classRank = (e) => (moved ? String(e.ClassID) : "");
  const enrolls = (moved ? pp1MovedEnrollments_(ctx) : getActiveEnrollments())
    .filter((e) => (moved || String(e.ClassID) === classId) && wanted.indexOf(String(e.StudentID).trim()) !== -1)
    .sort((a, b) => classRank(a).localeCompare(classRank(b)) || (Number(a.StudentNumber) || 0) - (Number(b.StudentNumber) || 0));
  if (enrolls.length !== wanted.length) return { status: "error", message: "มีนักเรียนที่เลือกไม่อยู่ในห้องนี้แล้ว กรุณารีเฟรชหน้า" };

  const numbers = body.numbers && typeof body.numbers === "object" ? body.numbers : {};
  const entries = [];
  const errors = [];
  enrolls.forEach((e) => {
    const sid = String(e.StudentID).trim();
    const d = buildPp1Data_(ctx, sid);
    if (d.error) return errors.push(sid + ": " + d.error);
    if (d.overflow.length) return errors.push(sid + ": " + d.overflow.join(", "));
    const n = numbers[sid] || {};
    const setNo = String(n.setNo || "").trim();
    const docNo = String(n.docNo || "").trim();
    if (mode === "issue") {
      const stop = transfer ? d.moveProblems : d.problems;
      if (stop.length) errors.push(sid + ": " + stop.join(", "));
      if (!/^[0-9A-Za-zก-ฮ.\-]{1,15}$/.test(setNo) || !/^\d{1,10}$/.test(docNo)) errors.push(sid + ": ชุดที่/เลขที่ไม่ถูกต้อง");
    }
    entries.push({ classId: String(e.ClassID), studentId: sid, fullName: d.student.fullName, setNo: setNo, docNo: docNo, data: d });
  });
  if (errors.length) return { status: "error", message: "ออกเอกสารไม่ได้: " + errors.slice(0, 5).join(" ; ") + (errors.length > 5 ? " (และอีก " + (errors.length - 5) + " รายการ)" : "") };

  let res = null;
  if (mode === "issue") {
    res = pp1Reserve_(entries, {
      academicYearId: ctx.currentYearId, approveDate: transfer ? "-" : approveDate, leaveReason: PP1_REASONS[reason], leaveDate: leaveDate, userId: body.userId,
    });
    if (res.error) return { status: "error", message: res.error };
  }

  const fileName =
    "ปพ1_" + (entries.length === 1 ? entries[0].studentId + "_" + entries[0].fullName.replace(/\s+/g, "") : String(cls.GradeLevel).trim() + (moved ? "" : "-" + cls.RoomNumber) + "_" + entries.length + "คน") +
    "_" + ctx.currentYear + (mode === "draft" ? "_ร่าง" : "");
  let copyFile = null;
  let ok = false;
  try {
    const folder = DriveApp.getFolderById(getPp1ReportsFolderId_());
    copyFile = DriveApp.getFileById(PP1_TEMPLATE_FILE_ID).makeCopy(fileName, folder);
    const ss = SpreadsheetApp.openById(copyFile.getId());
    const base = ss.getSheets().slice(0, 2);
    let namePx = 0;
    for (let c = 1; c <= 10; c++) namePx += base[0].getColumnWidth(c);
    const rows = pp1TableRows_(base[0]);
    let rowPx = 99;
    for (let r = PP1_FIRST_ROW; r <= rows.last; r++) rowPx = Math.min(rowPx, base[0].getRowHeight(r));
    const cap = (px) => Math.floor((px / PP1_ROW_PER_PT) * 2 + 0.001) / 2;
    const style = {
      rows: rows,
      size: Math.min(base[0].getRange("A19").getFontSize() || 9, cap(rowPx)),
      namePx: namePx,
      activitySize: Math.min(base[1].getRange("A6").getFontSize() || 9, cap(base[1].getRowHeight(6))),
    };
    const pairs = entries.map((en, i) => (i === 0 ? base : [base[0].copyTo(ss).setName("p1_" + (i + 1)), base[1].copyTo(ss).setName("p2_" + (i + 1))]));
    const opts = {
      draft: mode === "draft",
      transfer: transfer,
      leaveReason: PP1_REASONS[reason],
      approveDate: transfer ? "-" : approveDate ? pt01ThaiDate_(approveDate) : "",
      leaveDate: leaveDate ? pt01ThaiDate_(leaveDate) : "",
    };
    pairs.forEach((p, i) => {
      fillPp1Page1_(p[0], entries[i].data, style);
      fillPp1Page2_(p[1], entries[i].data, opts, style);
    });
    SpreadsheetApp.flush();
    const url =
      "https://docs.google.com/spreadsheets/d/" + copyFile.getId() +
      "/export?format=pdf&size=A4&portrait=true&scale=4&top_margin=0.3&bottom_margin=0.2&left_margin=0.24&right_margin=0.24&horizontal_alignment=CENTER&vertical_alignment=TOP&sheetnames=false&printtitle=false&pagenumbers=false&gridlines=false&fzr=false";
    const resp = UrlFetchApp.fetch(url, { headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    if (resp.getResponseCode() !== 200) return { status: "error", message: "ไม่สามารถสร้างไฟล์ PDF ได้ กรุณาลองใหม่อีกครั้ง (ยังไม่ได้ลงทะเบียนเลข)" };
    const blob = resp.getBlob().setName(fileName + ".pdf");
    const pdfFile = folder.createFile(blob);
    ok = true;
    let warning = "";
    if (mode === "issue") {
      // เลขและ PDF เรียบร้อยแล้ว ถ้าบันทึกลงข้อมูลนักเรียนพลาด ห้ามทำให้การออกล้มเหลว แจ้งเตือนแทน
      const lock = LockService.getScriptLock();
      try {
        lock.waitLock(20000);
        pp1SyncStudents_();
      } catch (err) {
        Logger.log("ปพ.1: บันทึกลงชีต Students ไม่สำเร็จ " + err);
        warning = "ออกเอกสารและลงทะเบียนเลขแล้ว แต่ยังบันทึกลงข้อมูลนักเรียนไม่สำเร็จ ระบบจะบันทึกให้เมื่อออกครั้งถัดไป";
      } finally {
        lock.releaseLock();
      }
    }
    return {
      status: "success",
      data: { warning: warning, fileName: fileName + ".pdf", driveUrl: pdfFile.getUrl(), base64: Utilities.base64Encode(blob.getBytes()), studentCount: entries.length },
    };
  } finally {
    if (res && !ok) pp1Release_(res.ids);
    if (copyFile) copyFile.setTrashed(true);
  }
}
