/**
 * PdfMulti.js — "แม่แบบสำเร็จรูป" สำหรับรายงาน PDF รวมทั้งห้อง (18 ธ.ค. 2569)
 *
 * ปัญหา: รายงานทั้งห้องคัดลอกแผ่นฟอร์มทีละคน (คนละ ~1.5 วินาที) ห้อง 40 คน = ~60 วินาที
 * ทางแก้: เตรียมไฟล์สำเนาของเทมเพลตเดิมที่คัดลอกแผ่นแรกไว้ล่วงหน้าครบ PDF_MULTI_SHEETS แผ่น
 *   - ตอนออกรายงาน: คัดลอกไฟล์นี้ 1 ครั้ง -> ลบแผ่นที่เกินจำนวนนักเรียน -> กรอกข้อมูลด้วยตัวกรอกเดิม -> Google ทำ PDF เหมือนเดิม
 *   - ทุกแผ่นคัดลอกจากแผ่นแรกของเทมเพลตเดิมด้วยคำสั่งเดียวกับวิธีเดิม (copyTo + setName เดิม) ลำดับแผ่นเหมือนเดิม
 *   - เทมเพลตเดิมถูกแก้ (วันที่แก้ไขล่าสุดเปลี่ยน) -> ไม่ใช้แม่แบบสำเร็จรูป กลับไปวิธีเดิมทันที + นัดสร้างใหม่อัตโนมัติ
 *   - มีปัญหาใดๆ -> คืน null ผู้เรียกใช้วิธีเดิม (ไม่มีทางได้ฟอร์มเก่าหรือรายงานล้ม)
 *
 * ฟังก์ชันที่กดรันเองได้: PdfMulti_BuildPt06 (สร้าง/สร้างใหม่), PdfMulti_Status (ดูสถานะ)
 */

const PDF_MULTI_SHEETS = 60; // เท่ากับจำนวนนักเรียนสูงสุดต่อห้องที่รายงานรองรับ

function pdfMultiPropKey_(templateId) {
  return "PDF_MULTI_" + templateId;
}

// ข้อมูลแม่แบบสำเร็จรูปที่ยังใช้ได้ หรือ null (ไม่มี/ล้าสมัย/ถูกลบ) — กรณีล้าสมัยหรือไม่มี จะนัดสร้างใหม่ให้
function pdfMultiInfo_(templateId) {
  const props = PropertiesService.getScriptProperties();
  const raw = props.getProperty(pdfMultiPropKey_(templateId));
  let info = null;
  try {
    info = raw ? JSON.parse(raw) : null;
  } catch (e) {
    info = null;
  }
  const srcUpdated = DriveApp.getFileById(templateId).getLastUpdated().getTime();
  let ok = !!(info && info.id && info.srcUpdated === srcUpdated && info.n);
  if (ok) {
    try {
      ok = !DriveApp.getFileById(info.id).isTrashed();
    } catch (e) {
      ok = false;
    }
  }
  if (!ok) {
    pdfMultiScheduleBuild_();
    return null;
  }
  return info;
}

// นัดสร้างแม่แบบสำเร็จรูปใหม่ในอีก ~1 นาที (ครั้งเดียว ไม่ซ้อนกัน) — ไม่ทำให้คำขอของผู้ใช้ช้า
function pdfMultiScheduleBuild_() {
  try {
    const cache = CacheService.getScriptCache();
    if (cache.get("pdfmulti_scheduled")) return;
    const exists = ScriptApp.getProjectTriggers().some((t) => t.getHandlerFunction() === "PdfMulti_BuildPt06");
    if (!exists) ScriptApp.newTrigger("PdfMulti_BuildPt06").timeBased().after(60 * 1000).create();
    cache.put("pdfmulti_scheduled", "1", 900);
  } catch (e) {
    Logger.log("PdfMulti: นัดสร้างไม่สำเร็จ " + e);
  }
}

/**
 * เตรียมไฟล์รายงานจากแม่แบบสำเร็จรูป
 * คืน { copyFile, reportSs, sheets } (sheets[0] = แผ่นแรก, sheets[i] = แผ่นชื่อ "<ชื่อแผ่นแรก>_<i+1>" เหมือนวิธีเดิม)
 * หรือ null ถ้าใช้ไม่ได้ (ผู้เรียกต้องใช้วิธีเดิม)
 */
function pdfMultiPrepare_(templateId, fileName, folder, count) {
  let copyFile = null;
  try {
    const info = pdfMultiInfo_(templateId);
    if (!info || count < 1 || count > info.n) return null;

    let t = Date.now();
    copyFile = DriveApp.getFileById(info.id).makeCopy(fileName, folder);
    perfMark("pdf.copyFile", t);

    t = Date.now();
    const reportSs = SpreadsheetApp.openById(copyFile.getId());
    perfMark("pdf.open", t);

    t = Date.now();
    const all = reportSs.getSheets();
    const first = all[0];
    const name = first.getName();
    const byName = {};
    all.forEach((s) => (byName[s.getName()] = s));
    const sheets = [first];
    for (let i = 1; i < count; i++) {
      const s = byName[name + "_" + (i + 1)];
      if (!s) throw new Error("ไม่พบแผ่น " + name + "_" + (i + 1));
      sheets.push(s);
    }
    for (let i = count; i < info.n; i++) {
      const s = byName[name + "_" + (i + 1)];
      if (s) reportSs.deleteSheet(s);
    }
    perfMark("pdf.trimSheets", t);
    perfMark("pdf.mode.multi", Date.now());
    return { copyFile: copyFile, reportSs: reportSs, sheets: sheets };
  } catch (e) {
    Logger.log("PdfMulti: ใช้แม่แบบสำเร็จรูปไม่ได้ กลับไปวิธีเดิม — " + e);
    if (copyFile) {
      try {
        copyFile.setTrashed(true);
      } catch (e2) {}
    }
    return null;
  }
}

function pdfMultiBuild_(templateId, folderId) {
  // ห้ามใช้ ScriptLock (การบันทึกคะแนนใช้ตัวเดียวกัน จะรอนาน) -> ใช้ธงใน cache กันสร้างซ้อน
  const cache = CacheService.getScriptCache();
  if (cache.get("pdfmulti_building")) return "มีการสร้างอยู่แล้ว";
  cache.put("pdfmulti_building", "1", 600);
  try {
    const src = DriveApp.getFileById(templateId);
    const srcUpdated = src.getLastUpdated().getTime();
    const file = src.makeCopy("_แม่แบบสำเร็จรูป_ห้ามแก้ไข_" + src.getName(), DriveApp.getFolderById(folderId));
    try {
      const ss = SpreadsheetApp.openById(file.getId());
      const first = ss.getSheets()[0];
      const name = first.getName();
      for (let i = 1; i < PDF_MULTI_SHEETS; i++) {
        first.copyTo(ss).setName(name + "_" + (i + 1));
      }
      SpreadsheetApp.flush();
    } catch (e) {
      file.setTrashed(true);
      throw e;
    }
    // เทมเพลตถูกแก้ระหว่างสร้าง -> ทิ้ง แล้วนัดใหม่
    if (DriveApp.getFileById(templateId).getLastUpdated().getTime() !== srcUpdated) {
      file.setTrashed(true);
      CacheService.getScriptCache().remove("pdfmulti_scheduled");
      pdfMultiScheduleBuild_();
      return "เทมเพลตถูกแก้ระหว่างสร้าง นัดสร้างใหม่แล้ว";
    }
    const props = PropertiesService.getScriptProperties();
    const key = pdfMultiPropKey_(templateId);
    const oldRaw = props.getProperty(key);
    props.setProperty(key, JSON.stringify({ id: file.getId(), srcUpdated: srcUpdated, n: PDF_MULTI_SHEETS, builtAt: new Date().toISOString() }));
    if (oldRaw) {
      try {
        const old = JSON.parse(oldRaw);
        if (old.id && old.id !== file.getId()) DriveApp.getFileById(old.id).setTrashed(true);
      } catch (e) {}
    }
    return "สร้างแม่แบบสำเร็จรูปแล้ว " + PDF_MULTI_SHEETS + " แผ่น: " + file.getUrl();
  } finally {
    cache.remove("pdfmulti_building");
  }
}

// กดรันเองได้ / ถูกนัดรันอัตโนมัติเมื่อเทมเพลต ปถ.06 ถูกแก้
function PdfMulti_BuildPt06() {
  try {
    ScriptApp.getProjectTriggers().forEach((t) => {
      if (t.getHandlerFunction() === "PdfMulti_BuildPt06") ScriptApp.deleteTrigger(t);
    });
  } catch (e) {}
  CacheService.getScriptCache().remove("pdfmulti_scheduled");
  const t0 = Date.now();
  const msg = pdfMultiBuild_(PT06_TEMPLATE_FILE_ID, getPt06ReportsFolderId());
  Logger.log(msg + " (" + Math.round((Date.now() - t0) / 1000) + " วินาที)");
  return msg;
}

function PdfMulti_Status() {
  const raw = PropertiesService.getScriptProperties().getProperty(pdfMultiPropKey_(PT06_TEMPLATE_FILE_ID));
  const srcUpdated = DriveApp.getFileById(PT06_TEMPLATE_FILE_ID).getLastUpdated().getTime();
  const info = raw ? JSON.parse(raw) : null;
  Logger.log(
    info
      ? "แม่แบบสำเร็จรูป ปถ.06: " + info.id + " สร้างเมื่อ " + info.builtAt + (info.srcUpdated === srcUpdated ? " — ใช้ได้" : " — ล้าสมัย (เทมเพลตถูกแก้)")
      : "ยังไม่มีแม่แบบสำเร็จรูป ปถ.06"
  );
}
