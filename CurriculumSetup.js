// =====================================================================
// CurriculumSetup.js — ขั้นที่ 1 ของ "หลักสูตรรายปี" (19 ธ.ค. 2569)
//
// สร้างชีตใหม่ "CurriculumYears" (ปีไหนเปิดสอนวิชาอะไร) แล้วใส่หลักสูตรปีเริ่มต้น
// = ทุกวิชาในชีต Subjects ตอนนี้ (ช่องชื่อ/ประเภท/กลุ่มสาระ/หน่วยกิต/ชั่วโมง/ระดับชั้น เว้นว่าง = ใช้ค่าจาก Subjects)
//
// ไม่แก้/ไม่ลบข้อมูลเดิมใดๆ ทั้งสิ้น (อ่าน Subjects, AcademicYears อย่างเดียว) และไม่ถูกเรียกจากหน้าเว็บ
// รันด้วยมือจากหน้า Apps Script เท่านั้น:
//   Curriculum_1_Preview        ดูว่าจะสร้างกี่แถว (อ่านอย่างเดียว)
//   Curriculum_2_Create         สร้างชีต + เขียนแถว + ตรวจอ่านกลับ + ส่งสำเนาไป Supabase
//                               (ถ้ามีชีต CurriculumYears อยู่แล้ว จะหยุดทันที ไม่เขียนทับ)
//   Curriculum_3_PushSupabase   ส่งชีต CurriculumYears ไป Supabase ซ้ำ (ใช้เมื่อขั้นส่งใน _2_ ไม่สำเร็จ)
// =====================================================================

const CURRICULUM_SHEET = "CurriculumYears";
const CURRICULUM_HEADERS = [
  "CurriculumID", "AcademicYearID", "SubjectID",
  "SubjectName", "SubjectType", "SubjectGroup", "Credit", "Hours", "GradeLevel",
  "OrderIndex", "UpdatedBy", "UpdatedAt",
];
const CURRICULUM_START_YEAR = "2569";
const CURRICULUM_GRADE_ORDER = ["ป.1", "ป.2", "ป.3", "ป.4", "ป.5", "ป.6"];

// สร้างรายการแถวจากชีต Subjects (อ่านอย่างเดียว) — ใช้ร่วมกันทั้ง Preview และ Create
function Curriculum_buildRows_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  const ySheet = ss.getSheetByName("AcademicYears");
  if (!ySheet) throw new Error("ไม่พบชีต AcademicYears");
  const yVals = ySheet.getDataRange().getValues();
  const yIdCol = yVals[0].indexOf("AcademicYearID");
  if (yIdCol === -1) throw new Error("ชีต AcademicYears ไม่มีคอลัมน์ AcademicYearID");
  const yRow = yVals.slice(1).find((r) => String(r[yIdCol]).trim() === CURRICULUM_START_YEAR);
  if (!yRow) throw new Error("ไม่พบปีการศึกษา " + CURRICULUM_START_YEAR + " ในชีต AcademicYears");
  const yearValue = yRow[yIdCol]; // ใช้ชนิดเดียวกับในชีต AcademicYears

  const sSheet = ss.getSheetByName("Subjects");
  if (!sSheet) throw new Error("ไม่พบชีต Subjects");
  const sVals = sSheet.getDataRange().getValues();
  const h = sVals[0].map(String);
  const idCol = h.indexOf("SubjectID");
  const lvCol = h.indexOf("GradeLevel");
  if (idCol === -1 || lvCol === -1) throw new Error("ชีต Subjects ไม่มีคอลัมน์ SubjectID/GradeLevel");

  const seen = {};
  const orderByLevel = {};
  const countByLevel = {};
  const problems = [];
  const rows = [];
  const now = Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd HH:mm:ss");

  sVals.slice(1).forEach((r, i) => {
    if (!r.some((c) => c !== "" && c !== null)) return; // ข้ามแถวว่างทั้งแถว (แบบเดียวกับ getSheetData)
    const sid = String(r[idCol]).trim();
    const lv = String(r[lvCol]).trim();
    if (!sid) { problems.push("แถว " + (i + 2) + ": รหัสวิชาว่าง"); return; }
    if (seen[sid]) { problems.push("แถว " + (i + 2) + ": รหัสวิชาซ้ำ " + sid); return; }
    seen[sid] = true;
    orderByLevel[lv] = (orderByLevel[lv] || 0) + 1;
    countByLevel[lv] = (countByLevel[lv] || 0) + 1;
    rows.push([
      CURRICULUM_START_YEAR + "-" + sid, yearValue, sid,
      "", "", "", "", "", "",
      orderByLevel[lv], "SYSTEM", now,
    ]);
  });

  return { rows: rows, countByLevel: countByLevel, problems: problems, subjectCount: Object.keys(seen).length };
}

function Curriculum_summary_(b) {
  const levels = CURRICULUM_GRADE_ORDER.concat(
    Object.keys(b.countByLevel).filter((l) => CURRICULUM_GRADE_ORDER.indexOf(l) === -1)
  );
  return levels
    .filter((l) => b.countByLevel[l])
    .map((l) => l + " = " + b.countByLevel[l])
    .join(", ");
}

function Curriculum_1_Preview() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const b = Curriculum_buildRows_();
  const log = [];
  log.push("ชีต " + CURRICULUM_SHEET + (ss.getSheetByName(CURRICULUM_SHEET) ? " มีอยู่แล้ว (ขั้นสร้างจะหยุด ไม่เขียนทับ)" : " ยังไม่มี (พร้อมสร้าง)"));
  log.push("จะสร้าง " + b.rows.length + " แถว ของปี " + CURRICULUM_START_YEAR + " — " + Curriculum_summary_(b));
  log.push(b.problems.length ? "พบปัญหา " + b.problems.length + " รายการ (ขั้นสร้างจะหยุด): " + b.problems.join(" ; ") : "ไม่พบปัญหา");
  if (b.rows.length) log.push("ตัวอย่างแถวแรก: " + b.rows[0].join(" | "));
  Logger.log(log.join("\n"));
  return log;
}

function Curriculum_2_Create() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error("ระบบกำลังบันทึกข้อมูลอื่นอยู่ กรุณาลองใหม่อีกครั้ง");
  const log = [];
  try {
    if (ss.getSheetByName(CURRICULUM_SHEET)) {
      throw new Error("มีชีต " + CURRICULUM_SHEET + " อยู่แล้ว — หยุด ไม่เขียนทับ");
    }
    const b = Curriculum_buildRows_();
    if (b.problems.length) throw new Error("พบปัญหาในชีต Subjects — หยุด ไม่สร้าง: " + b.problems.join(" ; "));
    if (!b.rows.length) throw new Error("ไม่พบรายวิชาในชีต Subjects — หยุด ไม่สร้าง");

    const sheet = ss.insertSheet(CURRICULUM_SHEET, ss.getNumSheets());
    // คอลัมน์รหัส (A = CurriculumID, C = SubjectID) เป็นข้อความเสมอ กันชีตแปลงรหัสเป็นตัวเลข/วันที่
    // (B = AcademicYearID ใช้ชนิดเดียวกับชีต AcademicYears จึงไม่บังคับรูปแบบ)
    sheet.getRange(1, 1, b.rows.length + 1, 1).setNumberFormat("@");
    sheet.getRange(1, 3, b.rows.length + 1, 1).setNumberFormat("@");
    sheet.getRange(1, 1, 1, CURRICULUM_HEADERS.length).setValues([CURRICULUM_HEADERS]).setFontWeight("bold");
    sheet.getRange(2, 1, b.rows.length, CURRICULUM_HEADERS.length).setValues(b.rows);
    sheet.setFrozenRows(1);
    SpreadsheetApp.flush();

    // ตรวจอ่านกลับ: จำนวนแถว + รหัสทุกแถวต้องตรง
    const back = sheet.getRange(2, 1, b.rows.length, 3).getValues();
    const bad = back.filter((r, i) => String(r[0]) !== String(b.rows[i][0]) || String(r[2]) !== String(b.rows[i][2]));
    if (sheet.getLastRow() !== b.rows.length + 1 || bad.length) {
      throw new Error("ตรวจอ่านกลับไม่ตรง (" + bad.length + " แถว) — ชีตที่สร้างยังอยู่ ให้แจ้ง Claude ก่อนทำอะไรต่อ");
    }
    log.push("สร้างชีต " + CURRICULUM_SHEET + " แล้ว " + b.rows.length + " แถว — ตรวจอ่านกลับตรงกันทุกแถว");
    log.push("รายระดับชั้น: " + Curriculum_summary_(b));
  } finally {
    lock.releaseLock();
  }

  try {
    log.push(Curriculum_3_PushSupabase(true));
  } catch (e) {
    log.push("ส่งไป Supabase ไม่สำเร็จ (ข้อมูลในชีตปลอดภัย): " + e.message + " — ให้รัน Curriculum_3_PushSupabase อีกครั้ง");
  }
  Logger.log(log.join("\n"));
  return log;
}

function Curriculum_3_PushSupabase(quiet) {
  if (!SB_TABLES[CURRICULUM_SHEET]) throw new Error("ยังไม่ได้เพิ่ม " + CURRICULUM_SHEET + " ใน SB_TABLES");
  const data = SB_readMainSheet_(CURRICULUM_SHEET);
  const n = SB_rpc_("ws_replace", { p_table: CURRICULUM_SHEET, p_filter_col: null, p_filter_vals: null, p_rows: data.rows });
  SB_saveTypes_(CURRICULUM_SHEET, data.types);
  const local = SB_localChecksum_(SB_TABLES[CURRICULUM_SHEET].cols, data.rows);
  const remote = SB_remoteChecksum_(CURRICULUM_SHEET);
  const ok = local.n === remote.n && local.s === remote.s;
  const msg = "Supabase: ส่ง " + n + " แถว — ตรวจเทียบ " + (ok ? "ตรงกัน" : "ไม่ตรง (ชีต " + local.n + " / Supabase " + remote.n + ")");
  if (quiet !== true) Logger.log(msg);
  return msg;
}

// =====================================================================
// ขั้นที่ 2.1 (19 ธ.ค. 2569): "แต่ละปีเก็บค่าของตัวเองครบทุกช่อง"
//   - เพิ่มหัวคอลัมน์ EvaluationType, SubjectSubGroup ต่อท้ายชีต (ถ้ายังไม่มี)
//   - เติมค่าจาก Subjects ให้แถวที่ยังว่าง (SubjectName ว่าง) — แถวที่มีค่าแล้วไม่แตะ
//   ไม่แก้ชีต Subjects และไม่ลบแถวใด
//   Curriculum_4_FillPreview   ดูว่าจะเติมกี่แถว (อ่านอย่างเดียว)
//   Curriculum_5_Fill          เติมจริง + ตรวจอ่านกลับ + ส่งไป Supabase
// =====================================================================
const CURRICULUM_EXTRA_HEADERS = ["EvaluationType", "SubjectSubGroup"];
const CURRICULUM_FILL_FIELDS = ["SubjectName", "SubjectType", "SubjectGroup", "Credit", "Hours", "GradeLevel", "EvaluationType", "SubjectSubGroup"];

function Curriculum_planFill_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(CURRICULUM_SHEET);
  if (!sheet) throw new Error("ไม่พบชีต " + CURRICULUM_SHEET + " (ต้องรัน Curriculum_2_Create ก่อน)");
  const values = sheet.getDataRange().getValues();
  const headers = values[0].map((h) => String(h).trim());
  const missingHeaders = CURRICULUM_EXTRA_HEADERS.filter((h) => headers.indexOf(h) === -1);
  const fullHeaders = headers.concat(missingHeaders);

  const sVals = ss.getSheetByName("Subjects").getDataRange().getValues();
  const sh = sVals[0].map((h) => String(h).trim());
  const subjectById = {};
  sVals.slice(1).forEach((r) => {
    const id = String(r[sh.indexOf("SubjectID")]).trim();
    if (id) subjectById[id] = r;
  });

  const col = (name) => fullHeaders.indexOf(name);
  const fills = []; // { rowIndex, values: {field: value} }
  const notFound = [];
  let alreadyFull = 0;
  values.slice(1).forEach((r, i) => {
    if (!r.some((c) => c !== "" && c !== null)) return;
    const sid = String(r[col("SubjectID")]).trim();
    const name = String(r[col("SubjectName")] === undefined ? "" : r[col("SubjectName")]).trim();
    if (name !== "") { alreadyFull++; return; }
    const s = subjectById[sid];
    if (!s) { notFound.push(String(r[col("CurriculumID")])); return; }
    const v = {};
    CURRICULUM_FILL_FIELDS.forEach((f) => { v[f] = s[sh.indexOf(f)]; });
    fills.push({ rowIndex: i + 2, values: v });
  });
  return { sheet: sheet, headers: headers, missingHeaders: missingHeaders, fullHeaders: fullHeaders, fills: fills, notFound: notFound, alreadyFull: alreadyFull, dataRows: values.length - 1 };
}

function Curriculum_4_FillPreview() {
  const p = Curriculum_planFill_();
  const log = [];
  log.push("แถวในชีต " + CURRICULUM_SHEET + ": " + p.dataRows);
  log.push("หัวคอลัมน์ที่จะเพิ่มต่อท้าย: " + (p.missingHeaders.length ? p.missingHeaders.join(", ") : "ไม่มี (มีครบแล้ว)"));
  log.push("จะเติมค่า " + p.fills.length + " แถว / มีค่าอยู่แล้ว (ไม่แตะ) " + p.alreadyFull + " แถว");
  log.push(p.notFound.length ? "ไม่พบรหัสวิชาใน Subjects (ขั้นเติมจะหยุด): " + p.notFound.join(", ") : "พบรหัสวิชาใน Subjects ครบทุกแถว");
  if (p.fills.length) {
    const f = p.fills[0];
    log.push("ตัวอย่างแถว " + f.rowIndex + ": " + CURRICULUM_FILL_FIELDS.map((k) => k + "=" + f.values[k]).join(" | "));
  }
  Logger.log(log.join("\n"));
  return log;
}

function Curriculum_5_Fill() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error("ระบบกำลังบันทึกข้อมูลอื่นอยู่ กรุณาลองใหม่อีกครั้ง");
  const log = [];
  try {
    const p = Curriculum_planFill_();
    if (p.notFound.length) throw new Error("ไม่พบรหัสวิชาใน Subjects — หยุด ไม่เติม: " + p.notFound.join(", "));
    const sheet = p.sheet;
    if (p.missingHeaders.length) {
      sheet.getRange(1, p.headers.length + 1, 1, p.missingHeaders.length).setValues([p.missingHeaders]).setFontWeight("bold");
    }
    const lastRow = sheet.getLastRow();
    if (p.fills.length) {
      // อ่านทั้งตารางตามหัวคอลัมน์ใหม่ แล้วเขียนเฉพาะคอลัมน์ที่เติม (ทีละคอลัมน์ทั้งช่วง แถวที่มีค่าแล้วเขียนค่าเดิมกลับ)
      const width = p.fullHeaders.length;
      const data = sheet.getRange(2, 1, lastRow - 1, width).getValues();
      p.fills.forEach((f) => {
        CURRICULUM_FILL_FIELDS.forEach((k) => { data[f.rowIndex - 2][p.fullHeaders.indexOf(k)] = f.values[k]; });
      });
      CURRICULUM_FILL_FIELDS.forEach((k) => {
        const c = p.fullHeaders.indexOf(k);
        sheet.getRange(2, c + 1, lastRow - 1, 1).setValues(data.map((r) => [r[c]]));
      });
      SpreadsheetApp.flush();

      // ตรวจอ่านกลับ
      const back = sheet.getRange(2, 1, lastRow - 1, width).getValues();
      let bad = 0;
      p.fills.forEach((f) => {
        CURRICULUM_FILL_FIELDS.forEach((k) => {
          if (String(back[f.rowIndex - 2][p.fullHeaders.indexOf(k)]) !== String(f.values[k])) bad++;
        });
      });
      if (bad) throw new Error("ตรวจอ่านกลับไม่ตรง " + bad + " ช่อง — ให้แจ้ง Claude ก่อนทำอะไรต่อ");
    }
    log.push("เพิ่มหัวคอลัมน์: " + (p.missingHeaders.length ? p.missingHeaders.join(", ") : "ไม่มี"));
    log.push("เติมค่า " + p.fills.length + " แถว — ตรวจอ่านกลับตรงกันทุกช่อง (แถวที่มีค่าอยู่แล้ว " + p.alreadyFull + " แถว ไม่แตะ)");
  } finally {
    lock.releaseLock();
  }
  try {
    log.push(Curriculum_3_PushSupabase(true));
  } catch (e) {
    log.push("ส่งไป Supabase ไม่สำเร็จ (ข้อมูลในชีตปลอดภัย): " + e.message + " — ให้รัน Curriculum_3_PushSupabase อีกครั้ง");
  }
  Logger.log(log.join("\n"));
  return log;
}

// =====================================================================
// ขั้นที่ 3.1 (19 ธ.ค. 2569): สร้างชีตว่าง "HistoricalResults" (ผลการเรียนย้อนหลัง)
//   Historical_1_Create   สร้างชีต + หัวคอลัมน์ (ถ้ามีชีตอยู่แล้ว จะหยุดทันที ไม่เขียนทับ) + ส่งตารางว่างไป Supabase
//   ไม่แตะชีตอื่นใด
// =====================================================================
function Historical_1_Create() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const name = "HistoricalResults";
  const headers = ["HistoricalResultID", "StudentID", "AcademicYearID", "GradeLevel", "SubjectID", "Grade", "SubjectName", "Credit", "Source", "RecordedBy", "RecordedAt"];
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error("ระบบกำลังบันทึกข้อมูลอื่นอยู่ กรุณาลองใหม่อีกครั้ง");
  const log = [];
  try {
    if (ss.getSheetByName(name)) throw new Error("มีชีต " + name + " อยู่แล้ว — หยุด ไม่เขียนทับ");
    const sheet = ss.insertSheet(name, ss.getNumSheets());
    sheet.getRange(1, 1, sheet.getMaxRows(), 1).setNumberFormat("@"); // HistoricalResultID เป็นข้อความเสมอ
    sheet.getRange(1, 5, sheet.getMaxRows(), 1).setNumberFormat("@"); // SubjectID เป็นข้อความเสมอ
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight("bold");
    sheet.setFrozenRows(1);
    SpreadsheetApp.flush();
    const back = sheet.getRange(1, 1, 1, headers.length).getValues()[0].map(String);
    if (back.join("|") !== headers.join("|")) throw new Error("ตรวจหัวคอลัมน์ไม่ตรง — ให้แจ้ง Claude");
    log.push("สร้างชีต " + name + " แล้ว (" + headers.length + " คอลัมน์, ยังไม่มีข้อมูล)");
  } finally {
    lock.releaseLock();
  }
  try {
    const data = SB_readMainSheet_(name);
    SB_rpc_("ws_replace", { p_table: name, p_filter_col: null, p_filter_vals: null, p_rows: data.rows });
    const remote = SB_remoteChecksum_(name);
    log.push("Supabase: ตาราง " + name + " พร้อม (" + remote.n + " แถว)");
  } catch (e) {
    log.push("ส่งไป Supabase ไม่สำเร็จ (ชีตปลอดภัย): " + e.message);
  }
  Logger.log(log.join("\n"));
  return log;
}

// =====================================================================
// ขั้นที่ 3.3 (19 ธ.ค. 2569): เพิ่มคอลัมน์ "SubjectType" ต่อท้ายชีต HistoricalResults
//   (เก็บประเภทวิชาของโรงเรียนเดิม สำหรับผลรายคนของนักเรียนย้ายมา) — เพิ่มหัวคอลัมน์อย่างเดียว ไม่แตะข้อมูล
//   ถ้ามีคอลัมน์นี้อยู่แล้ว จะไม่ทำอะไร
// =====================================================================
function Historical_2_AddSubjectType() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("HistoricalResults");
  if (!sheet) throw new Error("ไม่พบชีต HistoricalResults (ต้องรัน Historical_1_Create ก่อน)");
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error("ระบบกำลังบันทึกข้อมูลอื่นอยู่ กรุณาลองใหม่อีกครั้ง");
  const log = [];
  try {
    const lastCol = sheet.getLastColumn();
    const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map((h) => String(h).trim());
    if (headers.indexOf("SubjectType") !== -1) {
      log.push("มีคอลัมน์ SubjectType อยู่แล้ว — ไม่ทำอะไร");
    } else {
      sheet.getRange(1, lastCol + 1).setValue("SubjectType").setFontWeight("bold");
      SpreadsheetApp.flush();
      log.push("เพิ่มคอลัมน์ SubjectType ต่อท้ายแล้ว (คอลัมน์ที่ " + (lastCol + 1) + ") — ข้อมูลเดิม " + Math.max(0, sheet.getLastRow() - 1) + " แถวไม่ถูกแตะ");
    }
  } finally {
    lock.releaseLock();
  }
  try {
    const data = SB_readMainSheet_("HistoricalResults");
    const n = SB_rpc_("ws_replace", { p_table: "HistoricalResults", p_filter_col: null, p_filter_vals: null, p_rows: data.rows });
    SB_saveTypes_("HistoricalResults", data.types);
    log.push("Supabase: ส่ง " + n + " แถว");
  } catch (e) {
    log.push("ส่งไป Supabase ไม่สำเร็จ (ชีตปลอดภัย): " + e.message);
  }
  Logger.log(log.join("\n"));
  return log;
}

// =====================================================================
// ปถ.01 (20 ธ.ค. 2569): สร้างชีต "Pt01Issues" ทะเบียนคุมเลขที่ใบรับรองผลการเรียน
//   สร้างชีตใหม่ว่างๆ อย่างเดียว ไม่แตะชีตอื่น — ถ้ามีอยู่แล้วจะหยุด ไม่เขียนทับ
//   (ไม่ต้องส่งไป Supabase: ใช้ตอนออกเอกสารผ่าน Apps Script เท่านั้น)
// =====================================================================
function Pt01_1_CreateLog() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const name = "Pt01Issues";
  const headers = ["IssueID", "DocNo", "IssueYear", "StudentID", "StudentName", "ClassID", "GradeLevel", "IssueDate", "RegistrarName", "DirectorName", "Mode", "IssuedBy", "IssuedAt", "Status"];
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error("ระบบกำลังบันทึกข้อมูลอื่นอยู่ กรุณาลองใหม่อีกครั้ง");
  try {
    if (ss.getSheetByName(name)) {
      Logger.log("มีชีต " + name + " อยู่แล้ว — ไม่ทำอะไร");
      return;
    }
    const sheet = ss.insertSheet(name, ss.getNumSheets());
    sheet.getRange(1, 1, sheet.getMaxRows(), headers.length).setNumberFormat("@");
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight("bold");
    sheet.setFrozenRows(1);
    SpreadsheetApp.flush();
    const back = sheet.getRange(1, 1, 1, headers.length).getValues()[0].map(String);
    if (back.join("|") !== headers.join("|")) throw new Error("ตรวจหัวคอลัมน์ไม่ตรง — ให้แจ้ง Claude");
    Logger.log("สร้างชีต " + name + " แล้ว (" + headers.length + " คอลัมน์, ยังไม่มีข้อมูล)");
  } finally {
    lock.releaseLock();
  }
}

// =====================================================================
// คุณลักษณะฯ + อ่าน คิดวิเคราะห์ เขียน (25 ธ.ค. 2569): สร้างชีตว่าง "YearEvaluations"
//   YearEval_1_Create   สร้างชีต + หัวคอลัมน์ (ถ้ามีอยู่แล้วจะหยุด ไม่เขียนทับ) + ส่งตารางว่างไป Supabase
//   ไม่แตะชีตอื่นใด
// =====================================================================
function YearEval_1_Create() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const name = "YearEvaluations";
  const headers = ["EvaluationID", "StudentID", "AcademicYearID", "GradeLevel", "Characteristics", "ReadThinkWrite", "RecordedBy", "RecordedAt", "Activity"];
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error("ระบบกำลังบันทึกข้อมูลอื่นอยู่ กรุณาลองใหม่อีกครั้ง");
  const log = [];
  try {
    if (ss.getSheetByName(name)) throw new Error("มีชีต " + name + " อยู่แล้ว — หยุด ไม่เขียนทับ");
    const sheet = ss.insertSheet(name, ss.getNumSheets());
    sheet.getRange(1, 1, sheet.getMaxRows(), 1).setNumberFormat("@"); // EvaluationID เป็นข้อความเสมอ
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight("bold");
    sheet.setFrozenRows(1);
    SpreadsheetApp.flush();
    const back = sheet.getRange(1, 1, 1, headers.length).getValues()[0].map(String);
    if (back.join("|") !== headers.join("|")) throw new Error("ตรวจหัวคอลัมน์ไม่ตรง — ให้แจ้ง Claude");
    log.push("สร้างชีต " + name + " แล้ว (" + headers.length + " คอลัมน์, ยังไม่มีข้อมูล)");
  } finally {
    lock.releaseLock();
  }
  try {
    const data = SB_readMainSheet_(name);
    SB_rpc_("ws_replace", { p_table: name, p_filter_col: null, p_filter_vals: null, p_rows: data.rows });
    const remote = SB_remoteChecksum_(name);
    log.push("Supabase: ตาราง " + name + " พร้อม (" + remote.n + " แถว)");
  } catch (e) {
    log.push("ส่งไป Supabase ไม่สำเร็จ (ชีตปลอดภัย): " + e.message);
  }
  Logger.log(log.join("\n"));
  return log;
}

// เพิ่มคอลัมน์ Activity (กิจกรรมพัฒนาผู้เรียน ผ/มผ) ต่อท้ายชีต YearEvaluations — รันครั้งเดียว ไม่แตะข้อมูลเดิม (25 ธ.ค. 2569)
function YearEval_2_AddActivityColumn() {
  const name = "YearEvaluations";
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error("ระบบกำลังบันทึกข้อมูลอื่นอยู่ กรุณาลองใหม่อีกครั้ง");
  const log = [];
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
    if (!sheet) throw new Error("ไม่พบชีต " + name);
    const last = sheet.getLastColumn();
    const headers = sheet.getRange(1, 1, 1, last).getValues()[0].map((h) => String(h).trim());
    if (headers.indexOf("Activity") !== -1) {
      log.push("มีคอลัมน์ Activity อยู่แล้ว ไม่เปลี่ยนแปลงชีต");
    } else {
      if (sheet.getMaxColumns() <= last) sheet.insertColumnAfter(last);
      sheet.getRange(1, last + 1, sheet.getMaxRows(), 1).setNumberFormat("@");
      sheet.getRange(1, last + 1).setValue("Activity").setFontWeight("bold");
      SpreadsheetApp.flush();
      log.push("เพิ่มคอลัมน์ Activity แล้ว");
    }
  } finally {
    lock.releaseLock();
  }
  invalidateSheetCache(name);
  try {
    const data = SB_readMainSheet_(name);
    SB_rpc_("ws_replace", { p_table: name, p_filter_col: null, p_filter_vals: null, p_rows: data.rows });
    log.push("Supabase: ตาราง " + name + " พร้อม (" + SB_remoteChecksum_(name).n + " แถว)");
  } catch (e) {
    log.push("ส่งไป Supabase ไม่สำเร็จ (ชีตปลอดภัย): " + e.message);
  }
  Logger.log(log.join("\n"));
  return log;
}

// ===== เพิ่มคอลัมน์สัญชาติในชีต Students (29 ธ.ค. 2569) =====
function studentsNationalityPlan_(sheet) {
  const values = sheet.getDataRange().getValues();
  const headers = values[0].map((h) => String(h).trim());
  const cId = headers.indexOf("StudentID");
  const cCit = headers.indexOf("CitizenID");
  const cNat = headers.indexOf("Nationality");
  if (cId === -1 || cCit === -1) throw new Error("ไม่พบคอลัมน์ StudentID/CitizenID");
  const out = { headers: headers, natIndex: cNat, column: [], thai: 0, review: [], kept: 0 };
  for (let r = 1; r < values.length; r++) {
    const cur = cNat === -1 ? "" : String(values[r][cNat]).trim();
    let v = cur;
    if (String(values[r][cId]).trim() === "") v = cur;
    else if (cur) out.kept++;
    else {
      v = studentDefaultNationality_(values[r][cCit]);
      if (v) out.thai++;
      else out.review.push(String(values[r][cId]));
    }
    out.column.push([v]);
  }
  return out;
}

// อ่านอย่างเดียว: ดูก่อนว่าจะเติมอะไรบ้าง
function Students_1_PreviewNationality() {
  const p = studentsNationalityPlan_(SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Students"));
  const msg = [
    p.natIndex === -1 ? "ยังไม่มีคอลัมน์ Nationality (จะเพิ่มต่อท้ายคอลัมน์ " + p.headers[p.headers.length - 1] + ")" : "มีคอลัมน์ Nationality แล้ว",
    "จะเติม ไทย (เลขบัตรขึ้นต้น 1-5): " + p.thai + " คน",
    "เว้นว่างให้ตรวจเอง: " + p.review.length + " คน",
    "เลขประจำตัวที่ต้องตรวจ: " + p.review.join(", "),
    "มีค่าอยู่แล้ว ไม่แตะ: " + p.kept + " คน",
    "ยังไม่มีการแก้ไขข้อมูลใดๆ",
  ];
  Logger.log(msg.join("\n"));
  return msg;
}

// เขียนเฉพาะคอลัมน์ Nationality คอลัมน์อื่นไม่ถูกแตะ รันซ้ำได้ (ค่าที่กรอกแล้วไม่ถูกทับ)
function Students_2_AddNationality() {
  // ตาราง Supabase ต้องมีคอลัมน์ก่อน ไม่งั้นหยุดโดยไม่แตะชีต
  if (JSON.stringify(SB_rpc_("ws_cols", { p_table: "Students" })).indexOf("Nationality") === -1) {
    throw new Error("ตาราง Students ใน Supabase ยังไม่มีคอลัมน์ Nationality ให้เพิ่มก่อน (ยังไม่ได้แก้ชีต)");
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error("ระบบกำลังบันทึกข้อมูลอื่นอยู่ กรุณาลองใหม่อีกครั้ง");
  const log = [];
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Students");
    const p = studentsNationalityPlan_(sheet);
    let col = p.natIndex + 1;
    if (!col) {
      const last = sheet.getLastColumn();
      if (last !== 16 || p.headers[15] !== "AdmissionDate") throw new Error("โครงสร้างชีต Students ไม่ตรงกับที่คาด (ยังไม่ได้แก้ชีต)");
      if (sheet.getMaxColumns() <= last) sheet.insertColumnAfter(last);
      col = last + 1;
      sheet.getRange(1, col, sheet.getMaxRows(), 1).setNumberFormat("@");
    }
    // หัวคอลัมน์ + ค่าทั้งหมดเขียนครั้งเดียว ไม่มีช่วงที่เขียนค้างครึ่งทาง
    sheet.getRange(1, col, p.column.length + 1, 1).setValues([["Nationality"]].concat(p.column));
    SpreadsheetApp.flush();
    log.push("เติม ไทย " + p.thai + " คน, เว้นว่างให้ตรวจ " + p.review.length + " คน, ค่าเดิมคงไว้ " + p.kept + " คน");
    if (p.review.length) log.push("เลขประจำตัวที่ต้องตรวจ: " + p.review.join(", "));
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
