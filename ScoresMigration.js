/**
 * ===== ย้ายคะแนนไปไฟล์แยกตามปีการศึกษา + ชีตแยกตามระดับชั้น (ขั้นที่ 2-3) — 17 ธ.ค. 2569 =====
 * แผนทั้งหมด: claude/scores-partition-plan.md
 *
 * หลักความปลอดภัย:
 *  - ชีต StudentScores เดิมในไฟล์หลัก "อ่านอย่างเดียว" ทุกฟังก์ชันในไฟล์นี้ (ไม่แก้ ไม่ลบ ไม่เพิ่มแท็บในไฟล์หลัก)
 *  - เขียนเฉพาะไฟล์ใหม่ WScore_Scores_<ปี> และ Script Properties (SCORE_STORES, SCORE_ID_SEQ, SCORES_FILE_<ปี>)
 *  - ระบบยังไม่ใช้ไฟล์ใหม่จนกว่าจะเปิดสวิตช์ SCORES_PARTITION_ENABLED ใน รหัส.js
 *
 * วิธีใช้ (รันจากหน้า Apps Script Editor ทีละฟังก์ชัน):
 *  1) ScoresMigration_1_Prepare  — สร้างไฟล์/ชีตตามระดับชั้น + ตารางตั้งค่า (รันซ้ำได้ ไม่สร้างซ้ำ)
 *  2) ScoresMigration_2_Copy     — คัดลอกคะแนนจากชีตเดิมไปชีตใหม่ (ล้างชีตใหม่แล้วคัดลอกใหม่ทุกครั้ง รันซ้ำได้)
 *  3) ScoresMigration_3_Verify   — ตรวจเทียบชีตเดิมกับชีตใหม่ (อ่านอย่างเดียว) ผลอยู่ในชีต "สรุปตรวจเทียบ" ของไฟล์ใหม่
 */

const SCORES_MIGRATION_YEAR = "2569";
const SCORES_MIGRATION_FOLDER_ID = "1AKjQmkHV6tlF28WC29eJQucCNm-qecfI"; // โฟลเดอร์ 00 W-Score
const SCORES_HEADERS = ["ScoreID", "StudentID", "ClassID", "SubjectID", "AcademicYearID", "Semester", "ComponentID", "SubComponentID", "Score"];
const SCORES_TEXT_COLUMNS = [1, 3, 4, 7, 8]; // ScoreID, ClassID, SubjectID, ComponentID, SubComponentID -> เก็บเป็นข้อความตรงตัว
const SCORES_UNKNOWN_GRADE = "__ไม่ทราบห้อง__";

function scoresMigrationStoreKey_(year, gradeLevel) {
  return String(year) + "-" + String(gradeLevel);
}

function scoresMigrationSheetName_(gradeLevel) {
  return gradeLevel === SCORES_UNKNOWN_GRADE ? "Scores_ไม่ทราบห้อง" : "Scores_" + String(gradeLevel);
}

function scoresMigrationReadConfigs_() {
  const raw = PropertiesService.getScriptProperties().getProperty("SCORE_STORES");
  return raw ? JSON.parse(raw) : [];
}

function scoresMigrationWriteConfigs_(configs) {
  PropertiesService.getScriptProperties().setProperty("SCORE_STORES", JSON.stringify(configs));
}

// ห้องของปีนั้น: ClassID -> GradeLevel (อ่านจากชีต Classes แบบอ่านอย่างเดียว)
function scoresMigrationClassMap_(year) {
  const map = {};
  getSheetData("Classes").forEach((c) => {
    if (String(c.AcademicYearID).trim() === String(year)) map[String(c.ClassID).trim()] = String(c.GradeLevel).trim();
  });
  return map;
}

function scoresMigrationGetFile_(year) {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty("SCORES_FILE_" + year);
  if (!id) throw new Error("ยังไม่มีไฟล์คะแนนของปี " + year + " กรุณารัน ScoresMigration_1_Prepare ก่อน");
  return SpreadsheetApp.openById(id);
}

function scoresMigrationEnsureSheet_(ss, name) {
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, SCORES_HEADERS.length).setValues([SCORES_HEADERS]).setFontWeight("bold");
    sh.setFrozenRows(1);
    if (sh.getMaxColumns() > SCORES_HEADERS.length) {
      sh.deleteColumns(SCORES_HEADERS.length + 1, sh.getMaxColumns() - SCORES_HEADERS.length);
    }
    SCORES_TEXT_COLUMNS.forEach((col) => sh.getRange(1, col, sh.getMaxRows(), 1).setNumberFormat("@"));
  }
  return sh;
}

/**
 * ขั้นที่ 1: สร้างไฟล์ WScore_Scores_<ปี> (ถ้ายังไม่มี) + ชีตต่อระดับชั้นตามชีต Classes + ตารางตั้งค่า SCORE_STORES
 * รันซ้ำได้: มีอยู่แล้วจะไม่สร้างซ้ำ
 */
function ScoresMigration_1_Prepare() {
  const year = SCORES_MIGRATION_YEAR;
  const props = PropertiesService.getScriptProperties();
  let fileId = props.getProperty("SCORES_FILE_" + year);
  let ss;
  if (fileId) {
    ss = SpreadsheetApp.openById(fileId);
  } else {
    ss = SpreadsheetApp.create("WScore_Scores_" + year);
    fileId = ss.getId();
    DriveApp.getFileById(fileId).moveTo(DriveApp.getFolderById(SCORES_MIGRATION_FOLDER_ID));
    props.setProperty("SCORES_FILE_" + year, fileId);
  }

  const classMap = scoresMigrationClassMap_(year);
  const grades = {};
  Object.keys(classMap).forEach((id) => (grades[classMap[id]] = true));
  const gradeList = Object.keys(grades).sort();
  gradeList.push(SCORES_UNKNOWN_GRADE); // ที่พักแถวที่หาห้องไม่เจอ (ไม่ให้ข้อมูลตกหล่น)

  const configs = scoresMigrationReadConfigs_().filter((c) => String(c.AcademicYearID) !== String(year));
  gradeList.forEach((g) => {
    const name = scoresMigrationSheetName_(g);
    scoresMigrationEnsureSheet_(ss, name);
    configs.push({
      StoreKey: scoresMigrationStoreKey_(year, g),
      AcademicYearID: year,
      GradeLevel: g,
      SpreadsheetID: fileId,
      SheetName: name,
    });
  });
  scoresMigrationWriteConfigs_(configs);

  // ลบแท็บเริ่มต้นที่ว่างของไฟล์ใหม่ (ถ้ามี)
  ["Sheet1", "ชีต1"].forEach((n) => {
    const sh = ss.getSheetByName(n);
    if (sh && ss.getSheets().length > 1 && sh.getLastRow() === 0) ss.deleteSheet(sh);
  });

  Logger.log("ไฟล์คะแนนปี " + year + ": " + ss.getUrl());
  Logger.log("ชีต: " + gradeList.map(scoresMigrationSheetName_).join(", "));
  return { fileId: fileId, url: ss.getUrl(), sheets: gradeList.map(scoresMigrationSheetName_) };
}

/**
 * ขั้นที่ 2: คัดลอกคะแนนของปีนั้นจาก StudentScores เดิม (อ่านอย่างเดียว) ไปชีตใหม่ตามระดับชั้นของห้อง
 * ล้างข้อมูลในชีตใหม่ก่อนทุกครั้ง จึงรันซ้ำได้ (ใช้ซ้อมกลางวัน และคัดลอกรอบสุดท้ายในคืนสลับ)
 * ตั้งค่า SCORE_ID_SEQ = เลข ScoreID สูงสุดในชีตเดิม (ถ้ามากกว่าค่าเดิม)
 */
function ScoresMigration_2_Copy() {
  // กันพลาด: หลังเปิดใช้ไฟล์คะแนนแยกแล้ว ห้ามคัดลอกทับ (จะลบคะแนนที่บันทึกหลังสลับ) — 17 ธ.ค. 2569
  if (SCORES_PARTITION_ENABLED) {
    throw new Error("ระบบใช้ไฟล์คะแนนแยกอยู่แล้ว ห้ามคัดลอกทับ (คะแนนที่บันทึกหลังสลับจะหาย) — ฟังก์ชันนี้ใช้ก่อนสลับเท่านั้น");
  }
  const t0 = Date.now();
  const year = SCORES_MIGRATION_YEAR;
  const ss = scoresMigrationGetFile_(year);
  const classMap = scoresMigrationClassMap_(year);

  const legacy = SS.getSheetByName("StudentScores");
  const lastRow = legacy.getLastRow();
  const headers = legacy.getRange(1, 1, 1, legacy.getLastColumn()).getValues()[0];
  const fullIdx = SCORES_HEADERS.map((h) => headers.indexOf(h));
  if (fullIdx.some((i) => i === -1)) throw new Error("หัวคอลัมน์ชีต StudentScores ไม่ครบ");
  // อ่านเฉพาะช่วงคอลัมน์ที่ใช้ (อ่านอย่างเดียว)
  const cMin = Math.min.apply(null, fullIdx);
  const cMax = Math.max.apply(null, fullIdx);
  const idx = fullIdx.map((i) => i - cMin);
  const raw = lastRow >= 2 ? legacy.getRange(2, cMin + 1, lastRow - 1, cMax - cMin + 1).getValues() : [];

  const groups = {}; // gradeLevel -> rows
  let otherYear = 0;
  let maxId = 0;
  raw.forEach((r) => {
    const row = idx.map((i) => r[i]);
    if (row.every((v) => v === "" || v === null)) return; // แถวว่างทั้งแถว
    const m = /^SCR(\d+)$/.exec(String(row[0]));
    if (m && Number(m[1]) > maxId) maxId = Number(m[1]);
    const classId = String(row[2]).trim();
    let grade = classMap[classId];
    if (!grade) {
      if (String(row[4]).trim() !== String(year)) {
        otherYear++; // ห้องไม่อยู่ในปีนี้และแถวเป็นปีอื่น -> ไม่ใช่ข้อมูลของปีนี้
        return;
      }
      grade = SCORES_UNKNOWN_GRADE;
    }
    (groups[grade] || (groups[grade] = [])).push(row);
  });

  const configs = scoresMigrationReadConfigs_().filter((c) => String(c.AcademicYearID) === String(year));
  const summary = [];
  configs.forEach((cfg) => {
    const sh = ss.getSheetByName(cfg.SheetName);
    if (!sh) throw new Error("ไม่พบชีต " + cfg.SheetName + " กรุณารัน ScoresMigration_1_Prepare");
    const rows = groups[cfg.GradeLevel] || [];
    // จำนวนแถวของชีต: หัว 1 แถว + ข้อมูล + แถวว่างสำรอง 2,000 แถว (ให้การบันทึกคะแนนต่อท้ายมีที่ว่างเสมอ)
    const needRows = rows.length + 1 + 2000;
    const maxRows = sh.getMaxRows();
    if (maxRows < needRows) sh.insertRowsAfter(maxRows, needRows - maxRows);
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, SCORES_HEADERS.length).clearContent();
    if (sh.getMaxRows() > needRows) sh.deleteRows(needRows + 1, sh.getMaxRows() - needRows);
    SCORES_TEXT_COLUMNS.forEach((col) => sh.getRange(1, col, sh.getMaxRows(), 1).setNumberFormat("@"));
    const CHUNK = 10000;
    for (let i = 0; i < rows.length; i += CHUNK) {
      const part = rows.slice(i, i + CHUNK);
      sh.getRange(2 + i, 1, part.length, SCORES_HEADERS.length).setValues(part);
    }
    summary.push([cfg.SheetName, cfg.GradeLevel, rows.length]);
  });
  SpreadsheetApp.flush();

  const props = PropertiesService.getScriptProperties();
  const curSeq = Number(props.getProperty("SCORE_ID_SEQ")) || 0;
  if (maxId > curSeq) props.setProperty("SCORE_ID_SEQ", String(maxId));

  const copied = summary.reduce((n, s) => n + s[2], 0);
  const report = [
    ["คัดลอกเมื่อ", new Date()],
    ["แถวในชีตเดิม (ไม่นับแถวว่าง)", copied + otherYear],
    ["คัดลอกแล้ว", copied],
    ["แถวของปีอื่น (ไม่คัดลอก)", otherYear],
    ["ScoreID สูงสุด / SCORE_ID_SEQ", maxId + " / " + props.getProperty("SCORE_ID_SEQ")],
    ["ใช้เวลา (วินาที)", Math.round((Date.now() - t0) / 1000)],
    ["", ""],
    ["ชีต", "ระดับชั้น", "จำนวนแถว"],
  ].concat(summary);
  scoresMigrationWriteReport_(ss, "สรุปการคัดลอก", report);
  Logger.log(JSON.stringify(report));
  return report;
}

/**
 * ขั้นที่ 3: ตรวจเทียบ (อ่านอย่างเดียวทั้งชีตเดิมและชีตใหม่)
 * เทียบต่อกลุ่ม ห้อง|วิชา|ปี|ภาค: จำนวนแถว, ผลรวมคะแนน และข้อมูลทุกช่องของทุกแถว (ทั้ง 9 คอลัมน์ แบบข้อความ)
 * ผลอยู่ในชีต "สรุปตรวจเทียบ" ของไฟล์ใหม่ — บรรทัดแรกบอก "ตรงกันทั้งหมด" หรือจำนวนกลุ่มที่ไม่ตรง
 */
function ScoresMigration_3_Verify() {
  const t0 = Date.now();
  const year = SCORES_MIGRATION_YEAR;
  const ss = scoresMigrationGetFile_(year);
  const classMap = scoresMigrationClassMap_(year);

  const collect = (values, headerRow, target, filterYear) => {
    const idx = SCORES_HEADERS.map((h) => headerRow.indexOf(h));
    if (idx.some((i) => i === -1)) throw new Error("หัวคอลัมน์ไม่ครบ");
    values.forEach((r) => {
      const row = idx.map((i) => r[i]);
      if (row.every((v) => v === "" || v === null)) return;
      if (filterYear && !classMap[String(row[2]).trim()] && String(row[4]).trim() !== String(year)) return;
      const key = [row[2], row[3], row[4], row[5]].map((v) => String(v).trim()).join("|");
      const g = target[key] || (target[key] = { n: 0, sum: 0, rows: [] });
      g.n++;
      g.sum += Number(row[8]) || 0;
      g.rows.push(row.map((v) => String(v)).join("\u0001"));
    });
  };

  const legacy = SS.getSheetByName("StudentScores");
  const lastRow = legacy.getLastRow();
  const lHeaders = legacy.getRange(1, 1, 1, legacy.getLastColumn()).getValues()[0];
  const lIdx = SCORES_HEADERS.map((h) => lHeaders.indexOf(h));
  if (lIdx.some((i) => i === -1)) throw new Error("หัวคอลัมน์ชีต StudentScores ไม่ครบ");
  const lMin = Math.min.apply(null, lIdx);
  const lMax = Math.max.apply(null, lIdx);
  const legacyBlock = lastRow >= 2 ? legacy.getRange(2, lMin + 1, lastRow - 1, lMax - lMin + 1).getValues() : [];
  const before = {};
  collect(legacyBlock, lHeaders.slice(lMin, lMax + 1), before, true);

  const after = {};
  const configs = scoresMigrationReadConfigs_().filter((c) => String(c.AcademicYearID) === String(year));
  configs.forEach((cfg) => {
    const sh = ss.getSheetByName(cfg.SheetName);
    if (!sh || sh.getLastRow() < 1) return;
    const all = sh.getRange(1, 1, sh.getLastRow(), SCORES_HEADERS.length).getValues();
    collect(all.slice(1), all[0], after, false);
  });

  const keys = {};
  Object.keys(before).forEach((k) => (keys[k] = true));
  Object.keys(after).forEach((k) => (keys[k] = true));
  const diffs = [];
  let totalBefore = 0;
  let totalAfter = 0;
  Object.keys(keys)
    .sort()
    .forEach((k) => {
      const b = before[k] || { n: 0, sum: 0, rows: [] };
      const a = after[k] || { n: 0, sum: 0, rows: [] };
      totalBefore += b.n;
      totalAfter += a.n;
      const sameRows = b.n === a.n && b.rows.slice().sort().join("\n") === a.rows.slice().sort().join("\n");
      if (!sameRows || Math.abs(b.sum - a.sum) > 1e-9) {
        diffs.push([k, b.n, a.n, b.sum, a.sum, sameRows ? "ข้อมูลแถวตรง" : "ข้อมูลแถวไม่ตรง"]);
      }
    });

  const report = [
    [diffs.length === 0 ? "ผล: ตรงกันทั้งหมด" : "ผล: ไม่ตรง " + diffs.length + " กลุ่ม", new Date()],
    ["จำนวนกลุ่ม (ห้อง|วิชา|ปี|ภาค)", Object.keys(keys).length],
    ["แถวชีตเดิม / ชีตใหม่", totalBefore + " / " + totalAfter],
    ["ใช้เวลา (วินาที)", Math.round((Date.now() - t0) / 1000)],
    ["", ""],
    ["กลุ่มที่ไม่ตรง", "แถวเดิม", "แถวใหม่", "ผลรวมเดิม", "ผลรวมใหม่", "หมายเหตุ"],
  ].concat(diffs.slice(0, 500));
  scoresMigrationWriteReport_(ss, "สรุปตรวจเทียบ", report);
  Logger.log(report[0][0] + " | " + report[2][0] + ": " + report[2][1]);
  return report;
}

function scoresMigrationWriteReport_(ss, name, rows) {
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name, 0);
  sh.clear();
  const width = rows.reduce((w, r) => Math.max(w, r.length), 1);
  const padded = rows.map((r) => {
    const x = r.slice();
    while (x.length < width) x.push("");
    return x;
  });
  sh.getRange(1, 1, padded.length, width).setValues(padded);
}

/**
 * ===== ทางถอย (ขั้นที่ 5) — 17 ธ.ค. 2569 =====
 * ใช้เมื่อเปิดสวิตช์แล้วพบปัญหา และต้องการกลับไปใช้ชีต StudentScores เดิม โดยไม่ให้คะแนนที่บันทึกหลังสลับหาย
 * ลำดับที่ถูกต้อง: (1) ปิดการบันทึกคะแนน (2) ปิดสวิตช์ SCORES_PARTITION_ENABLED = false แล้ว deploy (3) รันฟังก์ชันนี้
 *  (4) รัน ScoresMigration_3_Verify ต้องได้ "ตรงกันทั้งหมด" (5) เปิดการบันทึก
 * ทำอะไร:
 *  - สำรองชีต StudentScores เดิม (เฉพาะ 9 คอลัมน์) ไว้ในไฟล์คะแนนของปี เป็นชีต "Backup_StudentScores_<วันเวลา>" ก่อน
 *  - เขียนชีต StudentScores เดิมใหม่ = แถวของปีอื่นที่ไม่ได้ย้าย (คงไว้ตามเดิม) + แถวทั้งหมดจากชีตคะแนนแยกของปีนี้
 *  - ล้างแคช/สารบัญของชีตเดิม
 * ไม่แตะไฟล์คะแนนแยก (อ่านอย่างเดียว) ยกเว้นการเพิ่มชีตสำรอง
 */
function ScoresMigration_9_Rollback() {
  if (SCORES_PARTITION_ENABLED) {
    throw new Error("กรุณาปิดสวิตช์ SCORES_PARTITION_ENABLED และ deploy ก่อน แล้วจึงรันฟังก์ชันนี้ (กันคะแนนใหม่เข้าไฟล์แยกระหว่างถอย)");
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error("มีการบันทึกข้อมูลอยู่ กรุณาลองใหม่");
  try {
    const t0 = Date.now();
    const year = SCORES_MIGRATION_YEAR;
    const ss = scoresMigrationGetFile_(year);
    const classMap = scoresMigrationClassMap_(year);

    // 1) อ่านชีตเดิม (9 คอลัมน์ตามหัว) แยกแถวที่ "ไม่ใช่ของปีนี้" ไว้คงเดิม
    const legacy = SS.getSheetByName("StudentScores");
    const lastRow = legacy.getLastRow();
    const lastCol = legacy.getLastColumn();
    const headers = legacy.getRange(1, 1, 1, lastCol).getValues()[0];
    const idx = SCORES_HEADERS.map((h) => headers.indexOf(h));
    if (idx.some((i) => i === -1)) throw new Error("หัวคอลัมน์ชีต StudentScores ไม่ครบ");
    const legacyAll = lastRow >= 2 ? legacy.getRange(2, 1, lastRow - 1, lastCol).getValues() : [];
    const keepOtherYear = [];
    const legacyNine = [];
    legacyAll.forEach((r) => {
      const row = idx.map((i) => r[i]);
      if (row.every((v) => v === "" || v === null)) return;
      legacyNine.push(row);
      if (!classMap[String(row[2]).trim()] && String(row[4]).trim() !== String(year)) keepOtherYear.push(r);
    });

    // 2) สำรองชีตเดิมไว้ในไฟล์คะแนนของปี
    const stamp = Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyyMMdd_HHmmss");
    const backup = ss.insertSheet("Backup_StudentScores_" + stamp);
    const needBackupRows = legacyNine.length + 1;
    if (backup.getMaxRows() < needBackupRows) backup.insertRowsAfter(backup.getMaxRows(), needBackupRows - backup.getMaxRows());
    SCORES_TEXT_COLUMNS.forEach((col) => backup.getRange(1, col, backup.getMaxRows(), 1).setNumberFormat("@"));
    backup.getRange(1, 1, 1, SCORES_HEADERS.length).setValues([SCORES_HEADERS]);
    for (let i = 0; i < legacyNine.length; i += 10000) {
      const part = legacyNine.slice(i, i + 10000);
      backup.getRange(2 + i, 1, part.length, SCORES_HEADERS.length).setValues(part);
    }

    // 3) รวมแถวจากชีตคะแนนแยกของปีนี้ (อ่านอย่างเดียว) แปลงเป็นลำดับคอลัมน์ของชีตเดิม
    const fromStores = [];
    const configs = scoresMigrationReadConfigs_().filter((c) => String(c.AcademicYearID) === String(year));
    configs.forEach((cfg) => {
      const sh = ss.getSheetByName(cfg.SheetName);
      if (!sh || sh.getLastRow() < 2) return;
      const vals = sh.getRange(2, 1, sh.getLastRow() - 1, SCORES_HEADERS.length).getValues();
      vals.forEach((v) => {
        if (v.every((x) => x === "" || x === null)) return;
        const full = new Array(lastCol).fill("");
        idx.forEach((colPos, k) => (full[colPos] = v[k]));
        fromStores.push(full);
      });
    });

    // 4) เขียนชีตเดิมใหม่: แถวปีอื่นที่คงไว้ + แถวจากชีตแยก
    const finalRows = keepOtherYear.concat(fromStores);
    const needRows = finalRows.length + 1;
    if (legacy.getMaxRows() < needRows) legacy.insertRowsAfter(legacy.getMaxRows(), needRows - legacy.getMaxRows());
    if (lastRow >= 2) legacy.getRange(2, 1, lastRow - 1, lastCol).clearContent();
    for (let i = 0; i < finalRows.length; i += 10000) {
      const part = finalRows.slice(i, i + 10000);
      legacy.getRange(2 + i, 1, part.length, lastCol).setValues(part);
    }
    SpreadsheetApp.flush();
    bumpScoresVersion(""); // สารบัญ/แคชของชีตเดิมใช้ไม่ได้แล้ว

    const report = [
      ["ถอยกลับเมื่อ", new Date()],
      ["สำรองชีตเดิมไว้ที่ชีต", backup.getName()],
      ["แถวเดิมก่อนถอย", legacyNine.length],
      ["แถวปีอื่นที่คงไว้", keepOtherYear.length],
      ["แถวจากชีตคะแนนแยก", fromStores.length],
      ["แถวในชีตเดิมหลังถอย", finalRows.length],
      ["ใช้เวลา (วินาที)", Math.round((Date.now() - t0) / 1000)],
      ["ขั้นต่อไป", "รัน ScoresMigration_3_Verify ต้องได้ ตรงกันทั้งหมด"],
    ];
    scoresMigrationWriteReport_(ss, "สรุปการถอยกลับ", report);
    Logger.log(JSON.stringify(report));
    return report;
  } finally {
    lock.releaseLock();
  }
}

/**
 * ===== ทดลองวัด (อ่านอย่างเดียว) — 17 ธ.ค. 2569 =====
 * เทียบเวลาอ่านชีตเล็กจากไฟล์หลักจริง กับไฟล์ทดลองที่เหมือนกันแต่ไม่มีชีต StudentScores เก่า
 * ไม่เขียนอะไรลงไฟล์หลัก — ผลเขียนลงชีต "ผลวัดขนาดไฟล์" ในไฟล์ทดลองเท่านั้น
 */
const SCORES_PROBE_COPY_ID = "1OfuRWCU_E9wGUA4w_QVB4N01jKwA3mT-pvJqCl0Eysk";

function ScoresMigration_8_ProbeFileSize() {
  const mainId = SS.getId();
  const files = [
    { label: "ไฟล์หลักจริง (มีชีตคะแนนเก่า)", id: mainId },
    { label: "ไฟล์ทดลอง (ไม่มีชีตคะแนนเก่า)", id: SCORES_PROBE_COPY_ID },
  ];
  const sheetsToRead = ["Classes", "AcademicYears", "Subjects", "TeachingAssignments", "GradingPeriods", "SemesterSubmissions", "ActivityResults", "UserRoles"];
  const opened = {};
  const rows = [["รายการ", files[0].label, files[1].label]];

  // เปิดไฟล์ (สลับลำดับ)
  const openTimes = {};
  [files[1], files[0]].forEach((f) => {
    const t = Date.now();
    opened[f.id] = SpreadsheetApp.openById(f.id);
    opened[f.id].getSheets().length; // บังคับให้โหลดข้อมูลไฟล์
    openTimes[f.id] = Date.now() - t;
  });
  rows.push(["เปิดไฟล์ (ms)", openTimes[files[0].id], openTimes[files[1].id]]);

  // อ่านชีตละ 1 ครั้งต่อไฟล์ สลับว่าไฟล์ไหนอ่านก่อนในแต่ละชีต
  let sum0 = 0;
  let sum1 = 0;
  sheetsToRead.forEach((name, i) => {
    const order = i % 2 === 0 ? [files[0], files[1]] : [files[1], files[0]];
    const res = {};
    order.forEach((f) => {
      const sh = opened[f.id].getSheetByName(name);
      const t = Date.now();
      if (sh) sh.getDataRange().getValues();
      res[f.id] = sh ? Date.now() - t : "ไม่มีชีต";
    });
    if (typeof res[files[0].id] === "number") sum0 += res[files[0].id];
    if (typeof res[files[1].id] === "number") sum1 += res[files[1].id];
    rows.push(["อ่าน " + name + " (ms)", res[files[0].id], res[files[1].id]]);
  });
  rows.push(["รวมเวลาอ่าน (ms)", sum0, sum1]);
  rows.push(["วัดเมื่อ", new Date(), ""]);

  const out = opened[SCORES_PROBE_COPY_ID];
  let sh = out.getSheetByName("ผลวัดขนาดไฟล์");
  if (!sh) sh = out.insertSheet("ผลวัดขนาดไฟล์", 0);
  const startRow = sh.getLastRow() + 2;
  sh.getRange(startRow, 1, rows.length, 3).setValues(rows);
  Logger.log(JSON.stringify(rows));
  return rows;
}
