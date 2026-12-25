/**
 * W-Score : สำรองข้อมูลอัตโนมัติทุกคืน (25 ธ.ค. 2569)
 *
 * โครงสร้างโฟลเดอร์ (อยู่ที่ Drive ของฉัน แยกจากโฟลเดอร์ 00 W-Score และไม่แชร์ให้ใคร)
 *   W-Score สำรองข้อมูล/
 *     2569-12/
 *       2569-12-25/
 *         WScore_Database 2569-12-25
 *         WScore_Scores_2569 2569-12-25
 *
 * - อ่าน/คัดลอกอย่างเดียว ไม่แก้ไฟล์ต้นฉบับ
 * - เก็บรายวันย้อนหลัง 30 วัน ส่วนชุดวันที่ 1 ของเดือนเก็บไว้ตลอด
 * - ของที่เกินกำหนดย้ายลงถังขยะ Drive (กู้คืนได้ 30 วัน)
 *
 * วิธีเปิดใช้ (ครั้งเดียว): ใน Apps Script Editor เลือกฟังก์ชัน Backup_Install แล้วกด Run
 */

const BACKUP_ROOT_NAME = "W-Score สำรองข้อมูล";
const BACKUP_ROOT_PROP = "BACKUP_FOLDER_ID";
const BACKUP_KEEP_DAYS = 30;
const BACKUP_HOUR = 1; // ประมาณตี 1 (เวลาไทย)
const BACKUP_DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/; // ปี พ.ศ.

/** ติดตั้ง: ตั้งเวลารันทุกคืน แล้วสำรองชุดแรกทันที (รันซ้ำได้ ไม่เกิดตัวตั้งเวลาซ้ำ) */
function Backup_Install() {
  Backup_Uninstall();
  ScriptApp.newTrigger("Backup_Daily").timeBased().everyDays(1).atHour(BACKUP_HOUR).create();
  return Backup_Daily();
}

/** ปิดการสำรองอัตโนมัติ (ไม่ลบไฟล์ที่สำรองไว้) */
function Backup_Uninstall() {
  ScriptApp.getProjectTriggers().forEach((t) => {
    if (t.getHandlerFunction() === "Backup_Daily") ScriptApp.deleteTrigger(t);
  });
}

/** สำรองข้อมูลของวันนี้ ถ้าล้มเหลวจะ throw เพื่อให้ Google ส่งอีเมลแจ้งเจ้าของสคริปต์ */
function Backup_Daily() {
  const day = backupDayName_(new Date());
  const root = backupRootFolder_();
  const month = backupChildFolder_(root, day.slice(0, 7));
  const folder = backupChildFolder_(month, day);

  const errors = [];
  const done = [];
  backupSources_().forEach((source) => {
    try {
      const file = DriveApp.getFileById(source.id);
      const name = file.getName() + " " + day;
      // รันซ้ำในวันเดียวกัน: ข้ามไฟล์ที่สำรองแล้ว
      if (!folder.getFilesByName(name).hasNext()) {
        const copy = file.makeCopy(name, folder);
        backupVerify_(source.id, copy.getId());
      }
      done.push(name);
    } catch (e) {
      errors.push(source.label + ": " + e.message);
    }
  });

  // ล้างของเก่าเฉพาะวันที่สำรองสำเร็จครบ
  if (!errors.length) backupPrune_(root, new Date());

  const result = (errors.length ? "ไม่สำเร็จ " : "สำเร็จ ") + day + " (" + done.length + " ไฟล์)" + (errors.length ? " | " + errors.join(" | ") : "");
  PropertiesService.getScriptProperties().setProperty("BACKUP_LAST_RESULT", result);
  Logger.log(result);
  Logger.log("โฟลเดอร์สำรอง: " + root.getUrl());
  if (errors.length) throw new Error("สำรองข้อมูล W-Score " + result);
  return result;
}

/** ไฟล์ที่ต้องสำรอง: ฐานข้อมูลหลัก + ไฟล์คะแนนรายปีทุกไฟล์ */
function backupSources_() {
  const sources = [{ id: SpreadsheetApp.getActiveSpreadsheet().getId(), label: "ฐานข้อมูลหลัก" }];
  const raw = PropertiesService.getScriptProperties().getProperty("SCORE_STORES");
  (raw ? JSON.parse(raw) : []).forEach((c) => {
    const id = String((c && c.SpreadsheetID) || "").trim();
    if (id && !sources.some((s) => s.id === id)) sources.push({ id: id, label: "ไฟล์คะแนนปี " + c.AcademicYearID });
  });
  return sources;
}

/** ตรวจว่าสำเนามีชีตครบและมีแถวไม่น้อยกว่าที่ควร (เผื่อ 0 แถวผิดปกติ) */
function backupVerify_(sourceId, copyId) {
  const src = SpreadsheetApp.openById(sourceId).getSheets();
  const dst = SpreadsheetApp.openById(copyId);
  src.forEach((sheet) => {
    const other = dst.getSheetByName(sheet.getName());
    if (!other) throw new Error("สำเนาไม่มีชีต " + sheet.getName());
    if (sheet.getLastRow() > 1 && other.getLastRow() <= 1) throw new Error("สำเนาชีต " + sheet.getName() + " ว่าง");
  });
}

function backupRootFolder_() {
  const props = PropertiesService.getScriptProperties();
  const saved = props.getProperty(BACKUP_ROOT_PROP);
  let folder = null;
  if (saved) {
    try {
      folder = DriveApp.getFolderById(saved);
      if (folder.isTrashed()) folder = null;
    } catch (e) {
      folder = null;
    }
  }
  if (!folder) {
    folder = DriveApp.createFolder(BACKUP_ROOT_NAME);
    folder.setDescription("สำรองข้อมูล W-Score อัตโนมัติ มีข้อมูลส่วนบุคคลและรหัสผ่าน ห้ามแชร์");
    props.setProperty(BACKUP_ROOT_PROP, folder.getId());
  }
  // ข้อมูลสำรองต้องไม่ถูกเปิดด้วยลิงก์
  if (folder.getSharingAccess() !== DriveApp.Access.PRIVATE) {
    throw new Error("โฟลเดอร์ '" + BACKUP_ROOT_NAME + "' ถูกแชร์อยู่ กรุณาตั้งการเข้าถึงเป็น 'จำกัด' ก่อน");
  }
  return folder;
}

function backupChildFolder_(parent, name) {
  const found = parent.getFoldersByName(name);
  return found.hasNext() ? found.next() : parent.createFolder(name);
}

/** ชื่อโฟลเดอร์วัน เช่น 2569-12-25 (ปี พ.ศ.) */
function backupDayName_(date) {
  const parts = Utilities.formatDate(date, "Asia/Bangkok", "yyyy-MM-dd").split("-");
  return Number(parts[0]) + 543 + "-" + parts[1] + "-" + parts[2];
}

/** ย้ายชุดรายวันที่เก่ากว่า 30 วันลงถังขยะ ยกเว้นวันที่ 1 ของเดือน แตะเฉพาะโฟลเดอร์ชื่อรูปแบบวันที่ */
function backupPrune_(root, now) {
  const limit = backupDayName_(new Date(now.getTime() - BACKUP_KEEP_DAYS * 24 * 60 * 60 * 1000));
  const months = root.getFolders();
  while (months.hasNext()) {
    const month = months.next();
    if (!/^\d{4}-\d{2}$/.test(month.getName())) continue;
    const days = month.getFolders();
    while (days.hasNext()) {
      const day = days.next();
      const m = BACKUP_DAY_PATTERN.exec(day.getName());
      if (!m || m[3] === "01") continue;
      if (day.getName() < limit) day.setTrashed(true);
    }
  }
}
