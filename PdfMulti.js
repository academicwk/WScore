/**
 * PdfMulti.js — "แม่แบบสำเร็จรูป" สำหรับรายงาน PDF รวมทั้งห้อง (18 ธ.ค. 2569)
 *
 * ปัญหา: รายงานทั้งห้องคัดลอกแผ่นฟอร์มทีละคน (คนละ ~1.5 วินาที) ห้อง 40 คน = ~60 วินาที
 * ทางแก้: เตรียมไฟล์สำเนาของเทมเพลตเดิมที่คัดลอกแผ่นแรกไว้ล่วงหน้า
 *   - ตอนออกรายงาน: คัดลอกไฟล์นี้ 1 ครั้ง -> ลบแผ่นที่เกินจำนวนนักเรียน -> กรอกข้อมูลด้วยตัวกรอกเดิม -> Google ทำ PDF เหมือนเดิม
 *   - ทุกแผ่นคัดลอกจากแผ่นแรกของเทมเพลตเดิมด้วยคำสั่งเดียวกับวิธีเดิม (copyTo + setName เดิม) ลำดับแผ่นเหมือนเดิม
 *   - เทมเพลตเดิมถูกแก้ (วันที่แก้ไขล่าสุดเปลี่ยน) -> ไม่ใช้แม่แบบสำเร็จรูป กลับไปวิธีเดิมทันที + นัดสร้างใหม่อัตโนมัติ
 *   - มีปัญหาใดๆ -> คืน null ผู้เรียกใช้วิธีเดิม (ไม่มีทางได้ฟอร์มเก่าหรือรายงานล้ม)
 *
 * หลายขนาด (19 ธ.ค. 2569): ห้องในโรงเรียนมี 19–32 คน แต่แม่แบบเดียว 60 แผ่นต้องลบแผ่นเกิน 28–41 แผ่นทุกครั้ง (~5–6 วิ)
 *   -> เตรียมไว้หลายขนาด (PDF_MULTI_SIZES) เลือกขนาดเล็กสุดที่พอกับจำนวนนักเรียน ลบเกินไม่กี่แผ่น
 *   -> ขนาดเล็กสร้างจาก "สำเนาของขนาดใหญ่กว่าแล้วลบแผ่นท้ายออก" = แผ่นที่เหลือคือแผ่นชุดเดียวกับตอนลบระหว่างออกรายงาน (ผลเหมือนกัน)
 *   -> ขนาดใดยังไม่พร้อม/ล้าสมัย ใช้ขนาดที่ใหญ่กว่าที่พร้อมแทน (ช้ากว่านิดหน่อย) และนัดสร้างใหม่
 *
 * ฟังก์ชันที่กดรันเองได้: PdfMulti_BuildPt06 (สร้าง/สร้างใหม่), PdfMulti_Status (ดูสถานะ)
 */

const PDF_MULTI_SHEETS = 60; // ขนาดใหญ่สุด = จำนวนนักเรียนสูงสุดต่อห้องที่รายงานรองรับ
const PDF_MULTI_SIZES = [20, 26, 29, 32, 40, 60]; // เรียงจากเล็กไปใหญ่ ตัวสุดท้ายต้องเท่ากับ PDF_MULTI_SHEETS

// ขนาด 60 ใช้คีย์เดิม (ไฟล์ที่สร้างไว้ก่อนหน้ายังใช้ได้ต่อ ไม่ต้องสร้างใหม่)
function pdfMultiPropKey_(templateId, n) {
  return !n || n === PDF_MULTI_SHEETS ? "PDF_MULTI_" + templateId : "PDF_MULTI_" + templateId + "_" + n;
}

function pdfMultiReadInfo_(props, templateId, n) {
  try {
    const raw = props.getProperty(pdfMultiPropKey_(templateId, n));
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function pdfMultiInfoValid_(info, srcUpdated, n) {
  if (!(info && info.id && info.srcUpdated === srcUpdated && info.n === n)) return false;
  try {
    return !DriveApp.getFileById(info.id).isTrashed();
  } catch (e) {
    return false;
  }
}

// แม่แบบสำเร็จรูปขนาดเล็กสุดที่พอกับ count และยังใช้ได้ หรือ null — ถ้าขนาดที่ควรใช้ยังไม่พร้อม จะนัดสร้างใหม่ให้
function pdfMultiInfo_(templateId, count) {
  const props = PropertiesService.getScriptProperties();
  const srcUpdated = DriveApp.getFileById(templateId).getLastUpdated().getTime();
  const want = count || 1;
  let needBuild = false;
  for (let i = 0; i < PDF_MULTI_SIZES.length; i++) {
    const n = PDF_MULTI_SIZES[i];
    if (n < want) continue;
    const info = pdfMultiReadInfo_(props, templateId, n);
    if (pdfMultiInfoValid_(info, srcUpdated, n)) {
      if (needBuild) pdfMultiScheduleBuild_();
      return info;
    }
    needBuild = true;
  }
  pdfMultiScheduleBuild_();
  return null;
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
    if (count < 1 || count > PDF_MULTI_SHEETS) return null;
    const info = pdfMultiInfo_(templateId, count);
    if (!info || count > info.n) return null;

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
    perfMark("pdf.trimSheets(" + info.n + "->" + count + ")", t);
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

// บันทึกข้อมูลไฟล์ใหม่ของขนาด n และทิ้งไฟล์เก่าของขนาดนั้น
function pdfMultiSaveInfo_(props, templateId, n, file, srcUpdated) {
  const key = pdfMultiPropKey_(templateId, n);
  const oldRaw = props.getProperty(key);
  props.setProperty(key, JSON.stringify({ id: file.getId(), srcUpdated: srcUpdated, n: n, builtAt: new Date().toISOString() }));
  if (oldRaw) {
    try {
      const old = JSON.parse(oldRaw);
      if (old.id && old.id !== file.getId()) DriveApp.getFileById(old.id).setTrashed(true);
    } catch (e) {}
  }
}

function pdfMultiBuild_(templateId, folderId) {
  // ห้ามใช้ ScriptLock (การบันทึกคะแนนใช้ตัวเดียวกัน จะรอนาน) -> ใช้ธงใน cache กันสร้างซ้อน
  const cache = CacheService.getScriptCache();
  if (cache.get("pdfmulti_building")) return "มีการสร้างอยู่แล้ว";
  cache.put("pdfmulti_building", "1", 600);
  try {
    const props = PropertiesService.getScriptProperties();
    const src = DriveApp.getFileById(templateId);
    const srcUpdated = src.getLastUpdated().getTime();
    const folder = DriveApp.getFolderById(folderId);
    const built = [];

    // 1) ขนาดใหญ่สุด (60): สร้างจากเทมเพลตเดิม ถ้ายังไม่มี/ล้าสมัย
    let bigInfo = pdfMultiReadInfo_(props, templateId, PDF_MULTI_SHEETS);
    if (!pdfMultiInfoValid_(bigInfo, srcUpdated, PDF_MULTI_SHEETS)) {
      const file = src.makeCopy("_แม่แบบสำเร็จรูป_ห้ามแก้ไข_" + src.getName(), folder);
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
      if (DriveApp.getFileById(templateId).getLastUpdated().getTime() !== srcUpdated) {
        file.setTrashed(true);
        CacheService.getScriptCache().remove("pdfmulti_scheduled");
        pdfMultiScheduleBuild_();
        return "เทมเพลตถูกแก้ระหว่างสร้าง นัดสร้างใหม่แล้ว";
      }
      pdfMultiSaveInfo_(props, templateId, PDF_MULTI_SHEETS, file, srcUpdated);
      bigInfo = pdfMultiReadInfo_(props, templateId, PDF_MULTI_SHEETS);
      built.push(PDF_MULTI_SHEETS);
    }

    // 2) ขนาดเล็กลงไล่จากใหญ่ไปเล็ก: คัดลอกขนาดถัดไปที่ใหญ่กว่าแล้วลบแผ่นท้าย (name_(n+1) .. name_(L))
    let parent = bigInfo;
    for (let i = PDF_MULTI_SIZES.length - 2; i >= 0; i--) {
      const n = PDF_MULTI_SIZES[i];
      const cur = pdfMultiReadInfo_(props, templateId, n);
      if (pdfMultiInfoValid_(cur, srcUpdated, n)) {
        parent = cur;
        continue;
      }
      const file = DriveApp.getFileById(parent.id).makeCopy("_แม่แบบสำเร็จรูป_" + n + "_ห้ามแก้ไข_" + src.getName(), folder);
      try {
        const ss = SpreadsheetApp.openById(file.getId());
        const all = ss.getSheets();
        const name = all[0].getName();
        const byName = {};
        all.forEach((s) => (byName[s.getName()] = s));
        for (let k = n; k < parent.n; k++) {
          const s = byName[name + "_" + (k + 1)];
          if (s) ss.deleteSheet(s);
        }
        for (let k = 1; k < n; k++) {
          if (!byName[name + "_" + (k + 1)]) throw new Error("ไม่พบแผ่น " + name + "_" + (k + 1));
        }
        SpreadsheetApp.flush();
      } catch (e) {
        file.setTrashed(true);
        throw e;
      }
      pdfMultiSaveInfo_(props, templateId, n, file, srcUpdated);
      parent = pdfMultiReadInfo_(props, templateId, n);
      built.push(n);
    }
    return built.length ? "สร้างแม่แบบสำเร็จรูปแล้ว ขนาด " + built.join(", ") + " แผ่น" : "แม่แบบสำเร็จรูปพร้อมทุกขนาดอยู่แล้ว";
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
  const props = PropertiesService.getScriptProperties();
  const srcUpdated = DriveApp.getFileById(PT06_TEMPLATE_FILE_ID).getLastUpdated().getTime();
  const lines = PDF_MULTI_SIZES.map((n) => {
    const info = pdfMultiReadInfo_(props, PT06_TEMPLATE_FILE_ID, n);
    if (!info) return n + " แผ่น: ยังไม่มี";
    return n + " แผ่น: " + (pdfMultiInfoValid_(info, srcUpdated, n) ? "ใช้ได้" : "ล้าสมัย/ถูกลบ") + " (สร้างเมื่อ " + info.builtAt + ")";
  });
  Logger.log("แม่แบบสำเร็จรูป ปถ.06\n" + lines.join("\n"));
}
