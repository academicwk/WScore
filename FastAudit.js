/**
 * FastAudit.js — "ตรวจอัตโนมัติแทนครู" (18 ธ.ค. 2569)
 *
 * เทียบผลของทางด่วน (Vercel + Supabase) กับระบบเดิม (Apps Script + Google Sheets) โดยไม่ต้องมีครูเข้าใช้งาน
 *   - สวมบทผู้ใช้ทุกบัญชีที่มีบทบาท -> เปิดทุกหน้าที่มีสิทธิ์ (หน้าหลัก บันทึกคะแนน ตัดสินผล ครูประจำชั้น นายทะเบียน ผู้บริหาร)
 *   - ฝั่งเดิม: เรียกฟังก์ชันใน Code.gs ตรงๆ (เหมือน doPost) | ฝั่งใหม่: เรียก /api/fast ด้วยบัตรผ่านชั่วคราว
 *   - เทียบผล JSON ทีละตัวอักษร -> บันทึกลงตาราง _ShadowLog ใน Supabase (role = "audit:<บทบาท>")
 *
 * ความปลอดภัย:
 *   - อ่านอย่างเดียว: ไม่เขียนชีตใดๆ — ระหว่างตรวจ handleGetGradeSetup ถูกครอบ: ถ้าวิชานั้นยังไม่มีช่องคะแนน
 *     (กรณีเดียวที่หน้าอ่านจะสร้างข้อมูลอัตโนมัติ) จะข้ามกรณีนั้นทันทีโดยไม่เขียนอะไร
 *   - บัตรผ่านชั่วคราวสร้างเฉพาะในตาราง Sessions ของ Supabase (ไม่แตะชีต Sessions) และลบทิ้งท้ายทุกรอบ
 *     (ถ้าค้าง รอบซิงก์ปกติก็ลบให้ เพราะไม่มีในชีต)
 *   - ไม่ใช้รหัสผ่านของใคร
 *
 * วิธีใช้: กดรัน FastAudit_1_Start (ทำงานต่อเองเป็นรอบๆ รอบละ ~4.5 นาที จนครบ) | ดูผล: FastAudit_2_Status | หยุด: FastAudit_3_Stop
 */

const FA_URL_DEFAULT = "https://w-score.timtaram.ac.th/api/fast";
const FA_STATE_KEY = "FAST_AUDIT_STATE";
const FA_TIME_BUDGET_MS = 3.5 * 60 * 1000; // เผื่อกรณีช้า (บางหน้าในระบบเดิมใช้ >1 นาที) ไม่ให้ชนเพดาน 6 นาที
const FA_WATCHDOG_MS = 7 * 60 * 1000; // ตั้งรอบถัดไปตั้งแต่ต้นรอบ: ถ้ารอบนี้ถูกตัดกลางคัน รอบถัดไปยังเริ่มเอง
const FA_BATCH = 8;
const FA_HANDLER = "FastAudit_Run";

function FaSkip(reason) {
  this.reason = reason;
}

// ---------- ฝั่งเดิม: อาร์กิวเมนต์ตรงกับ switch ใน doPost / HANDLERS ใน api/_engine.js ----------
function faGasCall_(action, b) {
  switch (action) {
    case "getDashboardData": return handleGetDashboardData(b);
    case "getTeacherSubjectsPageData": return handleGetTeacherSubjectsPageData(b.userId);
    case "getGradeEntryPageData": return handleGetGradeEntryPageData(b);
    case "getGradingPeriodStatus": return handleGetGradingPeriodStatus();
    case "getHomeroomSummaryPageData": return handleGetHomeroomSummaryPageData(b);
    case "getHomeroomStudentReportData": return handleGetHomeroomStudentReportData(b);
    case "getAcademicYears": return handleGetAcademicYears();
    case "getSubjects": return handleGetSubjects();
    case "getStudents": return handleGetStudents();
    case "getClasses": return handleGetClasses();
    case "getClassesPageData": return handleGetClassesPageData();
    case "getEnrollmentsByClass": return handleGetEnrollmentsByClass(b.classId);
    case "getEnrollmentsPageData": return handleGetEnrollmentsPageData();
    case "getAvailableStudents": return handleGetAvailableStudents(b.academicYearId);
    case "getTeachingAssignmentsPageData": return handleGetTeachingAssignmentsPageData();
    case "getGradeSetup": return handleGetGradeSetup(b);
    case "getFinalizePageData": return handleGetFinalizePageData(b);
    case "getGradingPeriods": return handleGetGradingPeriods();
    case "getPt12PageData": return handleGetPt12PageData(b);
    case "getPt06StudentReportData": return handleGetPt06StudentReportData(b);
    case "getActivityResultsPageData": return handleGetActivityResultsPageData();
    case "getActivityResultMatrix": return handleGetActivityResultMatrix(b);
    case "getDirectorReportData": return handleGetDirectorReportData(b);
    case "getRegistrarTeacherProgressOverview": return handleGetRegistrarTeacherProgressOverview(b);
    case "getTeacherProgressDetail": return handleGetTeacherProgressDetail(b);
  }
  throw new Error("FastAudit: ไม่รู้จัก " + action);
}

// เหมือน doPost: ตรวจสิทธิ์ตาม ACTION_ROLES, จับ error เป็นข้อความเดียวกัน, ผ่าน JSON เหมือนส่งออกจริง
function faGasResult_(action, body) {
  let result;
  try {
    const requiredRoles = ACTION_ROLES[action];
    if (requiredRoles && !hasAnyRole(body.userId, requiredRoles)) {
      result = { status: "error", message: "คุณไม่มีสิทธิ์ใช้งานฟังก์ชันนี้" };
    } else {
      result = faGasCall_(action, body);
    }
  } catch (err) {
    if (err instanceof FaSkip) throw err;
    result = { status: "error", message: "เกิดข้อผิดพลาดในระบบ: " + err.message };
  }
  if (result && result.perfDetail !== undefined) delete result.perfDetail;
  return JSON.parse(JSON.stringify(result));
}

// ---------- สร้างรายการกรณีตรวจ (เรียงแน่นอน สร้างใหม่ได้ทุกรอบ) ----------
function faBuildCases_() {
  const roles = getSheetData("UserRoles");
  const classes = getSheetData("Classes");
  const tas = getSheetData("TeachingAssignments");
  const enr = getSheetData("StudentEnrollments");
  const years = getSheetData("AcademicYears");
  const comps = getSheetData("GradeComponents");

  const cur =
    years.find((y) => y.IsCurrent === true || String(y.IsCurrent).toUpperCase() === "TRUE") ||
    years.slice().sort((a, b) => String(b.Year).localeCompare(String(a.Year)))[0];
  const yearId = cur ? String(cur.AcademicYearID) : "";
  const S = (v) => String(v === null || v === undefined ? "" : v);

  const rolesByUser = {};
  roles.forEach((r) => {
    const u = S(r.UserID);
    if (!u) return;
    (rolesByUser[u] = rolesByUser[u] || []);
    if (rolesByUser[u].indexOf(S(r.RoleType)) === -1) rolesByUser[u].push(S(r.RoleType));
  });
  const hasComps = (subjectId, sem) =>
    comps.some((c) => S(c.SubjectID) === S(subjectId) && S(c.AcademicYearID) === yearId && Number(c.Semester) === sem);
  const curClasses = classes.filter((c) => S(c.AcademicYearID) === yearId).sort((a, b) => S(a.ClassID).localeCompare(S(b.ClassID)));
  const studentsOf = (classId) =>
    enr
      .filter((e) => S(e.ClassID) === S(classId))
      .sort((a, b) => Number(a.StudentNumber) - Number(b.StudentNumber))
      .map((e) => e.StudentID);
  const grades = [""].concat(Array.from(new Set(curClasses.map((c) => S(c.GradeLevel)))).sort());

  const cases = [];
  const push = (userId, role, action, params) => cases.push({ u: userId, r: role, a: action, p: params });
  const users = Object.keys(rolesByUser).sort();
  let firstReg = null;
  let firstAsst = null;

  users.forEach((u) => {
    const rs = rolesByUser[u];
    rs.forEach((r) => push(u, r, "getDashboardData", { role: r }));

    if (rs.indexOf("SUBJECT_TEACHER") !== -1) {
      push(u, "SUBJECT_TEACHER", "getTeacherSubjectsPageData", {});
      push(u, "SUBJECT_TEACHER", "getGradingPeriodStatus", {});
      tas
        .filter((t) => S(t.TeacherUserID) === u && S(t.AcademicYearID) === yearId)
        .sort((a, b) => (S(a.ClassID) + S(a.SubjectID)).localeCompare(S(b.ClassID) + S(b.SubjectID)))
        .forEach((t) => {
          [1, 2].forEach((sem) => {
            if (!hasComps(t.SubjectID, sem)) return;
            push(u, "SUBJECT_TEACHER", "getGradeEntryPageData", { classId: S(t.ClassID), subjectId: S(t.SubjectID), academicYearId: yearId, semester: sem });
            push(u, "SUBJECT_TEACHER", "getGradeSetup", { subjectId: S(t.SubjectID), academicYearId: yearId, semester: sem });
          });
          push(u, "SUBJECT_TEACHER", "getFinalizePageData", { classId: S(t.ClassID), subjectId: S(t.SubjectID), academicYearId: yearId });
        });
    }

    if (rs.indexOf("HOMEROOM_TEACHER") !== -1) {
      curClasses
        .filter((c) => S(c.HomeroomTeacherUserID) === u || S(c.HomeroomTeacherUserID2) === u)
        .forEach((c) => {
          push(u, "HOMEROOM_TEACHER", "getHomeroomSummaryPageData", { classId: S(c.ClassID) });
          const st = studentsOf(c.ClassID);
          const pick = st.slice(0, 3).concat(st.length > 3 ? [st[st.length - 1]] : []);
          pick.forEach((sid) => push(u, "HOMEROOM_TEACHER", "getHomeroomStudentReportData", { classId: S(c.ClassID), studentId: S(sid) }));
          [1, 2].forEach((sem) => push(u, "HOMEROOM_TEACHER", "getPt12PageData", { classId: S(c.ClassID), academicYearId: yearId, semester: sem }));
        });
    }

    if (rs.indexOf("DIRECTOR") !== -1) {
      grades.forEach((g) => push(u, "DIRECTOR", "getDirectorReportData", { gradeLevel: g }));
    }
    if (rs.indexOf("REGISTRAR") !== -1 && !firstReg) firstReg = u;
    if (rs.indexOf("ASSISTANT_REGISTRAR") !== -1 && !firstAsst) firstAsst = u;
  });

  [firstReg, firstAsst].filter((x) => x).forEach((u, idx) => {
    const r = idx === 0 && u === firstReg ? "REGISTRAR" : "ASSISTANT_REGISTRAR";
    [
      "getAcademicYears", "getSubjects", "getStudents", "getClasses", "getClassesPageData",
      "getEnrollmentsPageData", "getTeachingAssignmentsPageData", "getGradingPeriods", "getActivityResultsPageData",
    ].forEach((a) => push(u, r, a, {}));
    push(u, r, "getAvailableStudents", { academicYearId: yearId });
    grades.forEach((g) => {
      push(u, r, "getActivityResultMatrix", { academicYearId: yearId, gradeLevel: g });
      push(u, r, "getRegistrarTeacherProgressOverview", { gradeLevel: g });
      push(u, r, "getDirectorReportData", { gradeLevel: g });
    });
    // ทั้งโรงเรียน: ทำครบทุกห้องเฉพาะนายทะเบียนคนแรก (ผู้ช่วยทำ 3 ห้องแรกพอ ตรรกะเดียวกัน)
    const cls = idx === 0 ? curClasses : curClasses.slice(0, 3);
    cls.forEach((c) => {
      push(u, r, "getEnrollmentsByClass", { classId: S(c.ClassID) });
      const st = studentsOf(c.ClassID);
      if (st.length) push(u, r, "getPt06StudentReportData", { classId: S(c.ClassID), studentId: S(st[0]) });
      const t = tas.find((x) => S(x.ClassID) === S(c.ClassID));
      if (t) push(u, r, "getTeacherProgressDetail", { classId: S(c.ClassID), subjectId: S(t.SubjectID) });
    });
  });

  return cases;
}

// ---------- เทียบผล (หาจุดแรกที่ต่าง แบบเดียวกับหน้าเว็บ) ----------
function faDiff_(a, b, path) {
  if (a === b) return null;
  const ta = Object.prototype.toString.call(a);
  const tb = Object.prototype.toString.call(b);
  if (ta !== tb) return path + " : ชนิดต่างกัน " + ta + " / " + tb;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return path + " : จำนวน " + a.length + " / " + b.length;
    for (let i = 0; i < a.length; i++) {
      const d = faDiff_(a[i], b[i], path + "[" + i + "]");
      if (d) return d;
    }
    return null;
  }
  if (ta === "[object Object]") {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    if (ka.join("|") !== kb.join("|")) return path + " : คีย์ " + ka.join(",").slice(0, 120) + " / " + kb.join(",").slice(0, 120);
    for (let i = 0; i < ka.length; i++) {
      const d = faDiff_(a[ka[i]], b[ka[i]], path + "." + ka[i]);
      if (d) return d;
    }
    return null;
  }
  return path + " : " + String(a).slice(0, 60) + " / " + String(b).slice(0, 60);
}

// ---------- บัตรผ่านชั่วคราว (เฉพาะ Supabase) ----------
function faSessionCreate_(userId) {
  const token = "audit_" + Utilities.getUuid().replace(/-/g, "");
  const now = new Date();
  const exp = new Date(now.getTime() + 60 * 60 * 1000);
  SB_upsert_("Sessions", [{ SessionToken: token, UserID: String(userId), CreatedAt: now.toISOString(), ExpiresAt: exp.toISOString() }]);
  return token;
}
function faSessionDelete_(token) {
  try {
    SB_delete_("Sessions", "SessionToken", token);
  } catch (e) {
    Logger.log("FastAudit: ลบบัตรผ่านไม่สำเร็จ (รอบซิงก์จะลบให้) " + e);
  }
}

function faState_() {
  try {
    return JSON.parse(PropertiesService.getScriptProperties().getProperty(FA_STATE_KEY) || "null");
  } catch (e) {
    return null;
  }
}
function faSaveState_(st) {
  PropertiesService.getScriptProperties().setProperty(FA_STATE_KEY, JSON.stringify(st));
}
function faDeleteTriggers_() {
  ScriptApp.getProjectTriggers().forEach((t) => {
    if (t.getHandlerFunction() === FA_HANDLER) ScriptApp.deleteTrigger(t);
  });
}

// ---------- ฟังก์ชันที่กดรัน ----------
function FastAudit_1_Start() {
  faDeleteTriggers_();
  const n = faBuildCases_().length;
  faSaveState_({ cursor: 0, total: n, startedAt: new Date().toISOString(), eq: 0, ne: 0, fb: 0, skip: 0, err: 0, runs: 0, done: false, mismatches: [], fallbacks: {} });
  Logger.log("เริ่มตรวจ " + n + " กรณี");
  return FastAudit_Run();
}

function FastAudit_3_Stop() {
  faDeleteTriggers_();
  const st = faState_();
  if (st) {
    st.stopped = true;
    faSaveState_(st);
  }
  Logger.log("หยุดแล้ว");
}

function FastAudit_2_Status() {
  const st = faState_();
  if (!st) return Logger.log("ยังไม่เคยตรวจ");
  const msg =
    (st.done ? "ตรวจครบแล้ว" : st.stopped ? "หยุดไว้" : "กำลังตรวจ") +
    " | " + st.cursor + "/" + st.total + " กรณี (" + st.runs + " รอบ)" +
    " | ตรงกัน " + st.eq + " | ไม่ตรง " + st.ne + " | ทางด่วนส่งกลับระบบเดิม " + st.fb + " | ข้าม " + st.skip + " | ผิดพลาด " + st.err +
    (Object.keys(st.fallbacks || {}).length ? "\nเหตุส่งกลับ: " + JSON.stringify(st.fallbacks) : "") +
    (st.mismatches && st.mismatches.length ? "\nไม่ตรง (ตัวอย่าง):\n" + st.mismatches.join("\n") : "") +
    (st.lastError ? "\nผิดพลาดล่าสุด: " + st.lastError : "");
  Logger.log(msg);
  return msg;
}

function FastAudit_Run() {
  faDeleteTriggers_();
  const st = faState_();
  if (!st || st.done || st.stopped) return "ไม่มีงานค้าง";
  const t0 = Date.now();
  // ตั้งรอบถัดไปไว้ก่อน (กันรอบนี้ถูก Google ตัดเพราะเกิน 6 นาที แล้วงานหยุดเงียบ)
  ScriptApp.newTrigger(FA_HANDLER).timeBased().after(FA_WATCHDOG_MS).create();
  st.runs++;
  st.skipIdx = st.skipIdx || [];
  st.killCount = st.killCount || {};
  // รอบก่อนถูกตัดระหว่างทำกรณีใด: ครั้งแรกลองใหม่, ถูกตัดซ้ำที่เดิม -> ข้ามกรณีนั้น (นับเป็นผิดพลาด)
  if (st.inFlight !== null && st.inFlight !== undefined) {
    const k = String(st.inFlight);
    st.killCount[k] = (st.killCount[k] || 0) + 1;
    if (st.killCount[k] >= 2 && st.skipIdx.indexOf(st.inFlight) === -1) {
      st.skipIdx.push(st.inFlight);
      st.err++;
      st.lastError = "กรณีที่ " + st.inFlight + " ทำให้รอบเกินเวลา 2 ครั้ง -> ข้าม";
    }
    st.inFlight = null;
  }
  // ลบบัตรผ่านที่ค้างจากรอบที่ถูกตัด
  (st.tokens || []).forEach((tk) => faSessionDelete_(tk));
  st.tokens = [];
  faSaveState_(st);
  const url = PropertiesService.getScriptProperties().getProperty("FAST_AUDIT_URL") || FA_URL_DEFAULT;
  const cases = faBuildCases_();
  st.total = cases.length;

  // ครอบ handleGetGradeSetup: วิชาที่ยังไม่มีช่องคะแนน = จะสร้างข้อมูลอัตโนมัติ -> ข้าม (ไม่เขียนชีต)
  const origSetup = handleGetGradeSetup;
  handleGetGradeSetup = function (body) {
    const sem = Number(body.semester);
    const exists = getCachedSheetData("GradeComponents", 1800).some(
      (c) => String(c.SubjectID) === String(body.subjectId) && String(c.AcademicYearID) === String(body.academicYearId) && Number(c.Semester) === sem
    );
    if (!exists) throw new FaSkip("ยังไม่มีช่องคะแนน");
    return origSetup(body);
  };

  const tokens = {};
  const tokenFor = (u) => {
    if (!tokens[u]) {
      tokens[u] = faSessionCreate_(u);
      st.tokens.push(tokens[u]);
      faSaveState_(st);
    }
    return tokens[u];
  };
  try {
    while (st.cursor < cases.length && Date.now() - t0 < FA_TIME_BUDGET_MS) {
      const items = [];
      let i = st.cursor;
      while (i < cases.length && items.length < FA_BATCH && Date.now() - t0 < FA_TIME_BUDGET_MS) {
        if (st.skipIdx.indexOf(i) !== -1) {
          i++;
          continue;
        }
        const c = cases[i];
        st.inFlight = i;
        faSaveState_(st);
        const body = Object.assign({}, c.p, { userId: c.u });
        const tg = Date.now();
        try {
          const gas = faGasResult_(c.a, body);
          items.push({ c: c, gas: gas, msGas: Date.now() - tg });
        } catch (e) {
          if (e instanceof FaSkip) st.skip++;
          else {
            st.err++;
            st.lastError = c.a + " " + c.u + ": " + e;
          }
        }
        i++;
      }
      st.inFlight = null;
      const reqs = items.map((it) => ({
        url: url,
        method: "post",
        contentType: "text/plain;charset=utf-8",
        payload: JSON.stringify(Object.assign({ action: it.c.a, token: tokenFor(it.c.u) }, it.c.p)),
        muteHttpExceptions: true,
      }));
      const resps = reqs.length ? UrlFetchApp.fetchAll(reqs) : [];
      const logRows = [];
      items.forEach((it, i) => {
        const res = resps[i];
        let fast = null;
        try {
          fast = res.getResponseCode() === 200 ? JSON.parse(res.getContentText()) : { __fallback: "http-" + res.getResponseCode() };
        } catch (e) {
          fast = { __fallback: "bad-json" };
        }
        const timing = String((res.getHeaders() || {})["X-WS-Fast"] || (res.getHeaders() || {})["x-ws-fast"] || "");
        const msFast = Number((timing.match(/(\d+)ms/) || [])[1] || 0);
        let equal = false;
        let diff = "";
        if (fast && fast.__fallback) {
          st.fb++;
          st.fallbacks[fast.__fallback] = (st.fallbacks[fast.__fallback] || 0) + 1;
          diff = "fallback:" + fast.__fallback;
        } else {
          const d = faDiff_(it.gas, fast, "$");
          equal = d === null;
          if (equal) st.eq++;
          else {
            st.ne++;
            if (st.mismatches.length < 15) st.mismatches.push(it.c.a + " " + it.c.u + " " + JSON.stringify(it.c.p).slice(0, 120) + " -> " + d.slice(0, 200));
          }
          diff = equal ? "timing " + timing : d;
        }
        logRows.push({ action: it.c.a, user_id: it.c.u, role: "audit:" + it.c.r, equal: equal, ms_fast: msFast, ms_gas: it.msGas, diff: String(diff).slice(0, 1000) });
      });
      try {
        SB_upsert_("_ShadowLog", logRows);
      } catch (e) {
        st.lastError = "บันทึกผลลง _ShadowLog ไม่สำเร็จ: " + e;
      }
      st.cursor = i;
      faSaveState_(st);
    }
  } finally {
    handleGetGradeSetup = origSetup;
    Object.keys(tokens).forEach((u) => faSessionDelete_(tokens[u]));
    st.tokens = [];
  }

  faDeleteTriggers_(); // จบรอบปกติ: ยกเลิกตัวกันตาย แล้วตั้งรอบถัดไปในอีก 1 นาที
  if (st.cursor >= cases.length) {
    st.done = true;
    st.finishedAt = new Date().toISOString();
    faSaveState_(st);
  } else {
    faSaveState_(st);
    ScriptApp.newTrigger(FA_HANDLER).timeBased().after(60 * 1000).create();
  }
  return FastAudit_2_Status();
}
