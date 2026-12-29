// =====================================================================
// Pp1Report.js — ออก ปพ.1 เป็น PDF + ทะเบียนชุดที่/เลขที่ (29 ธ.ค. 2569)
// ข้อมูลรายคนคำนวณใน รหัส.js (buildPp1Data_) ไฟล์นี้ใส่ลงแม่แบบ ออก PDF และดูแลทะเบียน Pp1Issues
// แม่แบบจัดหน้าเองใน Google ชีต (2 แท็บ = 2 หน้า) โค้ดใส่ข้อมูลอย่างเดียว ห้ามแทรก/ลบแถวหรือคอลัมน์ในแม่แบบ
// =====================================================================
const PP1_TEMPLATE_FILE_ID = "1SC_uqyHyFRMG71ZueEKI38-LIt7VuD7CNlTixlQ3RW4";
const PP1_LOG_SHEET = "Pp1Issues";
const PP1_LOG_HEADERS = [
  "IssueID", "SetNo", "DocNo", "StudentID", "StudentName", "ClassID", "GradeLevel", "AcademicYearID",
  "ApproveDate", "LeaveDate", "Gpa", "Status", "IssuedBy", "IssuedAt", "CancelledBy", "CancelledAt", "CancelReason",
];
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

// ทดสอบฉบับร่างจากหน้า Apps Script (ไม่ลงทะเบียน): นักเรียน ป.6 คนแรก 2 คน
function Pp1_2_TestDraft() {
  const page = handleGetPp1PageData({}).data;
  const c = page.classes[0];
  const t = Date.now();
  const r = handleGeneratePp1Report({ classId: c.classId, mode: "draft", studentIds: c.students.slice(0, 2).map((s) => s.studentId), approveDate: "", leaveDate: "" });
  Logger.log(r.status + " " + (r.message || "") + " " + Math.round((Date.now() - t) / 1000) + " วินาที " + (r.data ? r.data.driveUrl : ""));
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
    if (col[h] === -1) throw new Error("ชีต " + PP1_LOG_SHEET + " ไม่มีคอลัมน์ " + h);
  });
  return { sheet: sheet, values: values, col: col, width: headers.length };
}

// "00012" กับ "12" คือเลขเดียวกัน
function pp1NoKey_(v) {
  const t = String(v === undefined || v === null ? "" : v).trim();
  return /^\d+$/.test(t) ? String(Number(t)) : t;
}

function handleGetPp1Register() {
  const log = pp1OpenLog_();
  if (!log) return { status: "error", message: "ยังไม่ได้สร้างชีตทะเบียน " + PP1_LOG_SHEET };
  const rows = log.values
    .slice(1)
    .filter((r) => String(r[log.col.IssueID]).trim())
    .map((r) => {
      const g = (h) => sdcText_(r[log.col[h]]);
      return {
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
    return { status: "success", message: "ยกเลิกเลขนี้ในทะเบียนแล้ว" };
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
      set("ClassID", meta.classId);
      set("GradeLevel", meta.gradeLevel);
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

// style = { size, namePx } อ่านจากแม่แบบ: ขนาดอักษรช่อง A19 = ขนาดของรายวิชาทั้งตาราง, ความกว้างคอลัมน์ A-J = ช่องชื่อวิชา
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

  // ตารางรายวิชา แถว 17-58 เขียนครั้งเดียว (ค่า + ขนาด + ตัวหนา)
  const first = 17;
  const nRows = 42;
  const vals = [];
  const sizes = [];
  const weights = [];
  for (let r = 0; r < nRows; r++) {
    vals.push(new Array(42).fill(""));
    sizes.push(new Array(42).fill(style.size));
    weights.push(new Array(42).fill("normal"));
  }
  d.years.forEach((y, i) => {
    const c = PP1_COLS[i % 3];
    let r = (i < 3 ? 17 : 37) - first;
    const head = (t) => {
      vals[r][c[0]] = t;
      weights[r][c[0]] = "bold";
      r++;
    };
    head("ปีการศึกษา " + (y.year || "-") + " ชั้นประถมศึกษาปีที่ " + y.gradeNumber);
    [["รายวิชาพื้นฐาน", y.basic], ["รายวิชาเพิ่มเติม", y.extra]].forEach((g) => {
      if (!g[1].length) return;
      head(g[0]);
      g[1].forEach((q) => {
        const t = q.subjectId + " " + q.subjectName;
        vals[r][c[0]] = t;
        sizes[r][c[0]] = pt01FitSize_(t, style.namePx, style.size, Math.min(6, style.size));
        vals[r][c[1]] = String(q.hours);
        vals[r][c[2]] = q.grade;
        r++;
      });
    });
  });
  // แถว 56-58 ช่องขวาเป็นพื้นที่ลงนาม จึงเขียนเฉพาะ 28 คอลัมน์ซ้าย
  const block = (r1, n, w) => {
    const o = r1 - first;
    const cut = (m) => m.slice(o, o + n).map((x) => x.slice(0, w));
    sh.getRange(r1, 1, n, w).setValues(cut(vals)).setFontSizes(cut(sizes)).setFontWeights(cut(weights));
  };
  block(17, 39, 42);
  block(56, 3, 28);
}

function fillPp1Page2_(sh, d, opts) {
  // กิจกรรมพัฒนาผู้เรียน แถว 5-17 (ป.1-3 เริ่มแถว 5, ป.4-6 เริ่มแถว 11)
  const vals = [];
  const weights = [];
  for (let r = 0; r < 13; r++) {
    vals.push(new Array(42).fill(""));
    weights.push(new Array(42).fill("normal"));
  }
  d.years.forEach((y, i) => {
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
  sh.getRange(5, 1, 13, 42).setValues(vals).setFontWeights(weights);

  const put = (a1, v) => sh.getRange(a1).setValue(v);
  const judge = (v) => (!v ? "" : v === "ไม่ผ่าน" ? "ไม่ผ่าน" : "ผ่าน");
  const sum = [d.summary.subjects, d.summary.readThink, d.summary.characteristics, d.summary.activities];
  sum.forEach((v, i) => {
    put("S" + (21 + i), v);
    put("W" + (21 + i), judge(v));
  });
  put("J27", opts.approveDate);
  put("J28", opts.leaveDate);
  put("J29", opts.approveDate ? "จบการศึกษาระดับประถมศึกษา" : "");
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
 * body = { classId, mode: "draft"|"issue", studentIds: [], approveDate, leaveDate (yyyy-MM-dd), numbers: { studentId: { setNo, docNo } } }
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
  const approveDate = String(body.approveDate || "").trim();
  const leaveDate = String(body.leaveDate || "").trim();
  if ((approveDate && !okDate(approveDate)) || (leaveDate && !okDate(leaveDate))) return { status: "error", message: "วันที่ไม่ถูกต้อง" };
  if (mode === "issue" && (!approveDate || !leaveDate)) return { status: "error", message: "กรุณาเลือกวันอนุมัติการจบและวันออกจากโรงเรียน" };

  const ctx = pp1Context_();
  const cls = getCachedSheetData("Classes", 60).find((c) => String(c.ClassID) === classId);
  if (!cls || String(cls.AcademicYearID) !== ctx.currentYearId || String(cls.GradeLevel).trim() !== "ป.6") {
    return { status: "error", message: "ไม่พบห้อง ป.6 นี้ในปีการศึกษาปัจจุบัน" };
  }
  const enrolls = getActiveEnrollments()
    .filter((e) => String(e.ClassID) === classId && wanted.indexOf(String(e.StudentID).trim()) !== -1)
    .sort((a, b) => (Number(a.StudentNumber) || 0) - (Number(b.StudentNumber) || 0));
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
      if (d.problems.length) errors.push(sid + ": " + d.problems.join(", "));
      if (!/^[0-9A-Za-zก-ฮ.\-]{1,15}$/.test(setNo) || !/^\d{1,10}$/.test(docNo)) errors.push(sid + ": ชุดที่/เลขที่ไม่ถูกต้อง");
    }
    entries.push({ studentId: sid, fullName: d.student.fullName, setNo: setNo, docNo: docNo, data: d });
  });
  if (errors.length) return { status: "error", message: "ออกเอกสารไม่ได้: " + errors.slice(0, 5).join(" ; ") + (errors.length > 5 ? " (และอีก " + (errors.length - 5) + " รายการ)" : "") };

  let res = null;
  if (mode === "issue") {
    res = pp1Reserve_(entries, {
      classId: classId, gradeLevel: "ป.6", academicYearId: ctx.currentYearId, approveDate: approveDate, leaveDate: leaveDate, userId: body.userId,
    });
    if (res.error) return { status: "error", message: res.error };
  }

  const fileName =
    "ปพ1_" + (entries.length === 1 ? entries[0].studentId + "_" + entries[0].fullName.replace(/\s+/g, "") : "ป.6-" + cls.RoomNumber + "_" + entries.length + "คน") +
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
    const style = { size: base[0].getRange("A19").getFontSize() || 9, namePx: namePx };
    const pairs = entries.map((en, i) => (i === 0 ? base : [base[0].copyTo(ss).setName("p1_" + (i + 1)), base[1].copyTo(ss).setName("p2_" + (i + 1))]));
    const opts = {
      draft: mode === "draft",
      approveDate: approveDate ? pt01ThaiDate_(approveDate) : "",
      leaveDate: leaveDate ? pt01ThaiDate_(leaveDate) : "",
    };
    pairs.forEach((p, i) => {
      fillPp1Page1_(p[0], entries[i].data, style);
      fillPp1Page2_(p[1], entries[i].data, opts);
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
    return {
      status: "success",
      data: { fileName: fileName + ".pdf", driveUrl: pdfFile.getUrl(), base64: Utilities.base64Encode(blob.getBytes()), studentCount: entries.length },
    };
  } finally {
    if (res && !ok) pp1Release_(res.ids);
    if (copyFile) copyFile.setTrashed(true);
  }
}
