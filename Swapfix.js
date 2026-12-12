// ===== แก้การมอบหมายการสอนที่สลับกัน (เวอร์ชัน 2) — วางต่อท้าย Code.gs — 29 ต.ค. 2569 =====
// อ12101 ถูกใช้ร่วมกันหลายห้อง (ป.2/2-2/5) จึงสลับโครงสร้างทั้งวิชาไม่ได้ ต้อง "ย้ายเฉพาะคะแนนของ 2 ห้อง" ไปอยู่ใต้ช่องเก็บคะแนนของอีกวิชา
// โดยจับคู่ช่อง: หน่วย/ปลายภาค เทียบจาก (ภาคเรียน, ประเภท, ลำดับ) และช่องย่อยเทียบจากลำดับ (OrderIndex) + ต้องมีคะแนนเต็มเท่ากัน
const SWAPFIX_CONFIG = {
  subjectA: "อ12102", // ตอนนี้ถูกมอบหมายให้ roomWrongA (ผิด) -> ที่ถูกคือห้อง roomWrongB
  subjectB: "อ12101", // ตอนนี้ถูกมอบหมายให้ roomWrongB (ผิด) -> ที่ถูกคือห้อง roomWrongA
  gradeLevelText: "ป.2",
  roomWrongA: 1,
  roomWrongB: 2,
};

function previewSwapTeachingFix() { return runSwapTeachingFix_(false); }
function applySwapTeachingFix() { return runSwapTeachingFix_(true); }

function runSwapTeachingFix_(apply) {
  const cfg = SWAPFIX_CONFIG, A = cfg.subjectA, B = cfg.subjectB;
  const log = [];
  const say = (s) => { log.push(s); Logger.log(s); };
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error("ระบบกำลังถูกใช้งาน ลองใหม่อีกครั้ง");
  try {
    const yearRows = getSheetData("AcademicYears");
    const cur =
      yearRows.find((y) => y.IsCurrent === true || String(y.IsCurrent).toUpperCase() === "TRUE") ||
      yearRows.slice().sort((a, b) => String(b.Year).localeCompare(String(a.Year)))[0];
    if (!cur) throw new Error("ไม่พบปีการศึกษาในระบบ");
    const Y = String(cur.AcademicYearID);
    const norm = (s) => String(s || "").replace(/\s/g, "");
    const classes = getSheetData("Classes").filter((c) => String(c.AcademicYearID) === Y && norm(c.GradeLevel) === norm(cfg.gradeLevelText));
    const c1 = classes.find((c) => Number(c.RoomNumber) === cfg.roomWrongA);
    const c2 = classes.find((c) => Number(c.RoomNumber) === cfg.roomWrongB);
    if (!c1 || !c2) throw new Error("ไม่พบห้องเรียน (ห้องในปีนี้: " + classes.map((c) => c.ClassID).join(", ") + ")");
    const C1 = String(c1.ClassID), C2 = String(c2.ClassID);
    say("ปี " + Y + " | " + A + " ย้ายจาก " + C1 + " -> " + C2 + " | " + B + " ย้ายจาก " + C2 + " -> " + C1);

    // --- มอบหมายสอน ---
    const taSheet = SS.getSheetByName("TeachingAssignments");
    const taV = taSheet.getDataRange().getValues(), th = taV[0];
    const ti = (n) => th.indexOf(n);
    const findTa = (subj, cls) => taV.map((r, i) => ({ r, row: i + 1 })).filter((x) => x.row > 1 &&
      String(x.r[ti("AcademicYearID")]) === Y && String(x.r[ti("SubjectID")]) === subj && String(x.r[ti("ClassID")]) === cls);
    const taA = findTa(A, C1), taB = findTa(B, C2);
    if (taA.length !== 1 || taB.length !== 1) throw new Error("ไม่พบการมอบหมายที่ผิดอย่างละ 1 แถว (A=" + taA.length + ", B=" + taB.length + ")");
    if (findTa(A, C2).length || findTa(B, C1).length) throw new Error("มีการมอบหมายที่ถูกต้องอยู่แล้วบางส่วน ตรวจสอบก่อน");
    say("ครูของ " + A + ": " + taA[0].r[ti("TeacherUserID")] + " | ครูของ " + B + ": " + taB[0].r[ti("TeacherUserID")]);

    // --- จับคู่ช่องเก็บคะแนน ---
    const gcs = getSheetData("GradeComponents").filter((c) => String(c.AcademicYearID) === Y);
    const subs = getSheetData("GradeSubComponents");
    const compKey = (c) => c.Semester + "|" + c.ComponentType + "|" + (c.ComponentOrder || "");
    const mapFor = (fromSubj, toSubj) => {
      const compMap = {}, subMap = {}, problems = [];
      gcs.filter((c) => String(c.SubjectID) === fromSubj).forEach((fc) => {
        const tc = gcs.filter((c) => String(c.SubjectID) === toSubj && compKey(c) === compKey(fc));
        if (tc.length !== 1) { problems.push(fromSubj + " " + compKey(fc) + " หาช่องคู่ใน " + toSubj + " ไม่พบ/ซ้ำ (" + tc.length + ")"); return; }
        compMap[fc.ComponentID] = tc[0].ComponentID;
        if (Number(fc.MaxScore) !== Number(tc[0].MaxScore)) problems.push(compKey(fc) + " คะแนนเต็มหน่วยไม่เท่ากัน " + fc.MaxScore + " vs " + tc[0].MaxScore);
        const fs = subs.filter((s) => String(s.ComponentID) === String(fc.ComponentID));
        const ts = subs.filter((s) => String(s.ComponentID) === String(tc[0].ComponentID));
        fs.forEach((s) => {
          const t = ts.filter((x) => Number(x.OrderIndex) === Number(s.OrderIndex));
          if (t.length !== 1) { problems.push(compKey(fc) + " ช่องย่อยลำดับ " + s.OrderIndex + " (" + s.SubComponentName + ") ไม่มีคู่ใน " + toSubj); return; }
          subMap[s.SubComponentID] = t[0].SubComponentID;
          if (Number(s.MaxScore) !== Number(t[0].MaxScore)) problems.push(compKey(fc) + " ช่องย่อยลำดับ " + s.OrderIndex + " คะแนนเต็ม " + s.MaxScore + " vs " + t[0].MaxScore);
        });
      });
      return { compMap, subMap, problems };
    };
    const mAB = mapFor(A, B), mBA = mapFor(B, A); // A->B (ห้อง C1), B->A (ห้อง C2)
    // แสดงโครงสร้างให้ดู
    [A, B].forEach((sj) => gcs.filter((c) => String(c.SubjectID) === sj).forEach((c) =>
      say("โครงสร้าง " + sj + " | ภาค " + c.Semester + " " + c.ComponentType + " " + (c.ComponentOrder || "") + " เต็ม " + c.MaxScore + " | ช่องย่อย: " +
        subs.filter((s) => String(s.ComponentID) === String(c.ComponentID)).sort((a, b) => a.OrderIndex - b.OrderIndex).map((s) => s.MaxScore).join(","))));
    // ต้องมีคู่เฉพาะช่องที่ "มีคะแนนจริงของห้องนั้น" เท่านั้นที่ต้องครบ — ตรวจตอนย้ายด้านล่าง

    // --- คะแนน ---
    const ss = SS.getSheetByName("StudentScores");
    const last = ss.getLastRow(), lc = ss.getLastColumn();
    const sh = ss.getRange(1, 1, 1, lc).getValues()[0];
    const I = (n) => { const x = sh.indexOf(n); if (x < 0) throw new Error("ไม่พบคอลัมน์ " + n); return x; };
    const iS = I("SubjectID"), iC = I("ClassID"), iY = I("AcademicYearID"), iCo = I("ComponentID"), iSub = I("SubComponentID"), iSt = I("StudentID");
    const all = last > 1 ? ss.getRange(2, 1, last - 1, lc).getValues() : [];
    const changes = []; // {idx, subj, comp, sub}
    const problems = [];
    const existingKey = {};
    all.forEach((r) => { existingKey[[r[iS], r[iC], r[iSt], r[iCo], r[iSub]].join("|")] = true; });
    let n1 = 0, n2 = 0;
    all.forEach((r, i) => {
      if (String(r[iY]) !== Y) return;
      const subj = String(r[iS]), cls = String(r[iC]);
      let m = null, newSubj = null;
      if (subj === A && cls === C1) { m = mAB; newSubj = B; n1++; }
      else if (subj === B && cls === C2) { m = mBA; newSubj = A; n2++; }
      else if ((subj === A || subj === B) && (cls === C1 || cls === C2)) { problems.push("แถว " + (i + 2) + " วิชา/ห้องไม่ตรงรูปแบบ " + subj + "/" + cls); return; }
      else return;
      const comp = m.compMap[r[iCo]];
      const sub = String(r[iSub]) === "" ? "" : m.subMap[r[iSub]];
      if (!comp || (String(r[iSub]) !== "" && !sub)) { problems.push("แถว " + (i + 2) + " หาช่องปลายทางไม่ได้ (" + r[iCo] + "/" + r[iSub] + ")"); return; }
      if (existingKey[[newSubj, cls, r[iSt], comp, sub].join("|")]) { problems.push("แถว " + (i + 2) + " มีคะแนนปลายทางอยู่แล้ว (ซ้ำ)"); return; }
      changes.push({ i, newSubj, comp, sub });
    });
    say("คะแนนที่จะย้าย: " + A + "@" + C1 + " = " + n1 + " แถว | " + B + "@" + C2 + " = " + n2 + " แถว");
    const allProblems = problems.concat(n1 && mAB.problems, n2 && mBA.problems).filter(Boolean);
    // ปัญหาของช่องโครงสร้างที่ไม่ได้ใช้ (ไม่มีคะแนน) ก็แจ้งไว้ แต่ถือว่าเป็นคำเตือนถ้าแถวคะแนนย้ายครบ
    if (allProblems.length) { allProblems.slice(0, 40).forEach((p) => say("ปัญหา: " + p)); }

    // --- ส่งผล / ผลรวม ---
    const sbSheet = SS.getSheetByName("SemesterSubmissions"), sbV = sbSheet.getDataRange().getValues(), bh = sbV[0];
    const bS = bh.indexOf("SubjectID"), bC = bh.indexOf("ClassID"), bY = bh.indexOf("AcademicYearID");
    const sbCh = [];
    sbV.forEach((r, i) => { if (i && String(r[bY]) === Y) { const s = String(r[bS]), c = String(r[bC]);
      if (s === A && c === C1) sbCh.push({ row: i + 1, neu: B }); else if (s === B && c === C2) sbCh.push({ row: i + 1, neu: A }); } });
    const frSheet = SS.getSheetByName("FinalResults"), frV = frSheet.getDataRange().getValues();
    const frCh = [];
    frV.forEach((r, i) => { if (i && String(r[4]) === Y) { const s = String(r[2]), c = String(r[3]);
      if (s === A && c === C1) frCh.push({ row: i + 1, neu: B }); else if (s === B && c === C2) frCh.push({ row: i + 1, neu: A }); } });
    say("SemesterSubmissions: " + sbCh.length + " แถว | FinalResults: " + frCh.length + " แถว | TeachingAssignments: 2 แถว");

    if (!apply) { say("— โหมดดูตัวอย่าง ยังไม่มีการแก้ข้อมูล —" + (allProblems.length ? " (มีปัญหา " + allProblems.length + " รายการ ต้องแก้ก่อนสั่งจริง)" : " (พร้อมสั่งจริงได้)")); return log; }
    if (allProblems.length) throw new Error("มีปัญหา " + allProblems.length + " รายการ ไม่ดำเนินการ (ดู log)");

    // --- เขียนจริง + เก็บร่องรอย ---
    const stamp = Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyyMMdd_HHmmss");
    const lg = SS.insertSheet("SwapLog_" + stamp);
    lg.appendRow(["Sheet", "Row", "Column", "OldValue", "NewValue"]);
    const rows = [];
    changes.forEach((c) => { const r = all[c.i]; const rn = c.i + 2;
      rows.push(["StudentScores", rn, "SubjectID", r[iS], c.newSubj], ["StudentScores", rn, "ComponentID", r[iCo], c.comp], ["StudentScores", rn, "SubComponentID", r[iSub], c.sub]); });
    sbCh.forEach((c) => rows.push(["SemesterSubmissions", c.row, "SubjectID", sbV[c.row - 1][bS], c.neu]));
    frCh.forEach((c) => rows.push(["FinalResults", c.row, "SubjectID", frV[c.row - 1][2], c.neu]));
    rows.push(["TeachingAssignments", taA[0].row, "SubjectID", A, B], ["TeachingAssignments", taB[0].row, "SubjectID", B, A]);
    lg.getRange(2, 1, rows.length, 5).setValues(rows);
    SpreadsheetApp.flush();

    const writeCol = (sheet, colIdx, changesArr, getRow, getNew) => { // อ่านทั้งคอลัมน์ -> แก้ -> เขียนกลับก้อนเดียว
      if (!changesArr.length) return;
      const rng = sheet.getRange(2, colIdx + 1, sheet.getLastRow() - 1, 1), v = rng.getValues();
      changesArr.forEach((c) => { v[getRow(c) - 2][0] = getNew(c); });
      rng.setValues(v);
    };
    writeCol(ss, iS, changes, (c) => c.i + 2, (c) => c.newSubj);
    writeCol(ss, iCo, changes, (c) => c.i + 2, (c) => c.comp);
    writeCol(ss, iSub, changes, (c) => c.i + 2, (c) => c.sub);
    writeCol(sbSheet, bS, sbCh, (c) => c.row, (c) => c.neu);
    writeCol(frSheet, 2, frCh, (c) => c.row, (c) => c.neu);
    taSheet.getRange(taA[0].row, ti("SubjectID") + 1).setValue(B);
    taSheet.getRange(taB[0].row, ti("SubjectID") + 1).setValue(A);
    SpreadsheetApp.flush();
    ["TeachingAssignments", "SemesterSubmissions"].forEach(invalidateSheetCache);
    say("เสร็จแล้ว — ร่องรอยอยู่ที่ชีต SwapLog_" + stamp);
    return log;
  } finally { lock.releaseLock(); }
}