// =====================================================================
// ตรวจสอบข้อมูลนักเรียน (28 ธ.ค. 2569): สร้างชีตว่าง 2 แผ่น — รันครั้งเดียว ไม่แตะชีตอื่น
//   StudentCheck_1_Create   ตรวจว่ามีตารางใน Supabase แล้วก่อน (ไม่มี = หยุด ไม่สร้างอะไร)
//                           ชีตที่มีอยู่แล้วจะข้าม ไม่เขียนทับ
// =====================================================================
function StudentCheck_1_Create() {
  const names = ["StudentDataChecks", "StudentDataRequests"];
  names.forEach((name) => {
    try {
      SB_remoteChecksum_(name);
    } catch (e) {
      throw new Error("ยังไม่มีตาราง " + name + " ใน Supabase ให้รัน SQL ก่อน (ยังไม่ได้สร้างอะไรในชีต): " + e.message);
    }
  });
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error("ระบบกำลังบันทึกข้อมูลอื่นอยู่ กรุณาลองใหม่อีกครั้ง");
  const log = [];
  try {
    names.forEach((name) => {
      if (ss.getSheetByName(name)) {
        log.push("มีชีต " + name + " อยู่แล้ว ข้าม");
        return;
      }
      const headers = SB_TABLES[name].cols;
      const sheet = ss.insertSheet(name, ss.getNumSheets());
      sheet.getRange(1, 1, sheet.getMaxRows(), headers.length).setNumberFormat("@"); // ข้อความล้วนทุกคอลัมน์
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight("bold");
      sheet.setFrozenRows(1);
      log.push("สร้างชีต " + name + " แล้ว (" + headers.length + " คอลัมน์)");
    });
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  names.forEach((name) => {
    try {
      SB_rpc_("ws_replace", { p_table: name, p_filter_col: null, p_filter_vals: null, p_rows: SB_readMainSheet_(name).rows });
      log.push("Supabase: " + name + " พร้อม (" + SB_remoteChecksum_(name).n + " แถว)");
    } catch (e) {
      log.push("ส่ง " + name + " ไป Supabase ไม่สำเร็จ (ชีตปลอดภัย): " + e.message);
    }
  });
  Logger.log(log.join("\n"));
  return log;
}
