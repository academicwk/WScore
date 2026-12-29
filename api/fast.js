// W-Score ทางด่วน (ระยะ 2.3 — 18 ธ.ค. 2569): POST {action, token, ...} -> ผลลัพธ์รูปแบบเดียวกับ Apps Script
// ถ้าตอบไม่ได้อย่างมั่นใจ -> คืน {"__fallback": "เหตุผล"} ให้หน้าเว็บกลับไปเรียก Apps Script
process.env.TZ = "Asia/Bangkok";
const { runAction, NeedError, FallbackError, HANDLERS } = require("./_engine");

const MEM = { tables: {}, learned: {}, cold: true }; // อยู่ได้ตลอดอายุเครื่องที่อุ่นอยู่ (ตรวจรุ่นทุกคำขอ)

// ตารางที่แต่ละ action+บทบาทใช้ (โหลดพร้อมกันในคำขอแรก ไม่ต้องเรียนรู้ทีละตาราง) — ตารางที่ขาดยังโหลดเพิ่มได้เองเหมือนเดิม
const BASE_TABLES = ["_ColumnTypes", "UserRoles", "AcademicYears", "Students", "StudentEnrollments", "Subjects", "Classes"];
const DEFAULT_TABLES = {
  "getDashboardData|SUBJECT_TEACHER": ["TeachingAssignments", "GradeComponents", "GradeSubComponents", "SemesterSubmissions", "GradingPeriods"],
  "getDashboardData|HOMEROOM_TEACHER": ["TeachingAssignments", "SemesterSubmissions", "Users", "ActivityResults", "Pt12Results", "GradeComponents", "GradeSubComponents"],
  "getDashboardData|DIRECTOR": ["FinalResults"],
  "getDashboardData|REGISTRAR": [],
  "getDashboardData|ASSISTANT_REGISTRAR": [],
  // ขยายรอบ 2 (18 ธ.ค. 2569): ตารางที่แต่ละหน้าต้องใช้ (โหลดพร้อมกันรอบแรก ไม่ต้องวนขอเพิ่มตอนเครื่องเพิ่งตื่น)
  "getHomeroomSummaryPageData|": ["TeachingAssignments", "FinalResults", "ActivityResults", "Users", "SemesterSubmissions", "GradeComponents", "GradeSubComponents"], // + ร้อยละรายคน (18 ธ.ค. 2569)
  "getClassesPageData|": ["Users"],
  "getTeachingAssignmentsPageData|": ["Users", "TeachingAssignments"],
  "getGradingPeriods|": ["GradingPeriods"],
  "getFinalizePageData|": ["TeachingAssignments", "GradeComponents", "GradeSubComponents", "SemesterSubmissions", "GradingPeriods"],
  "getGradeSetup|": ["TeachingAssignments", "GradeComponents", "GradeSubComponents", "SemesterSubmissions", "GradingPeriods"],
  "getTeacherProgressDetail|": ["GradingPeriods", "GradeComponents", "GradeSubComponents", "TeachingAssignments", "Users"],
  "getPt12PageData|": ["Pt12Results"],
  "getPt06StudentReportData|": ["TeachingAssignments", "Users", "FinalResults", "SemesterSubmissions", "GradeComponents", "GradeSubComponents", "ActivityResults"],
  "getActivityResultMatrix|": ["ActivityResults"],
  "getDirectorReportData|": ["FinalResults", "TeachingAssignments", "SemesterSubmissions"],
  "getRegistrarTeacherProgressOverview|": ["GradingPeriods", "Users", "TeachingAssignments", "GradeComponents", "GradeSubComponents", "SemesterSubmissions"],
  "getCurriculumPageData|": ["CurriculumYears"], // หลักสูตรรายปี (19 ธ.ค. 2569)
  "getHistoricalEntryPageData|": ["CurriculumYears", "HistoricalResults"], // ผลการเรียนย้อนหลัง (19 ธ.ค. 2569)
  "getHistoricalStudentPageData|": ["CurriculumYears", "HistoricalResults"], // ผลย้อนหลังรายคน (19 ธ.ค. 2569)
  "getEnrollmentStats|": [], // สถิติจำนวนนักเรียนในห้อง (20 ธ.ค. 2569) ใช้ตารางพื้นฐาน
  "getPt01PageData|": ["CurriculumYears", "HistoricalResults", "TeachingAssignments"], // ออก ปถ.01 (20 ธ.ค. 2569)
  "getPp1PageData|": ["CurriculumYears", "HistoricalResults", "TeachingAssignments", "FinalResults", "ActivityResults", "YearEvaluations"], // ออก ปพ.1 (29 ธ.ค. 2569)
  "getYearEvaluationPageData|": ["YearEvaluations"], // คุณลักษณะฯ/อ่านคิดเขียน (25 ธ.ค. 2569)
  "getHomeroomEvaluationData|": ["YearEvaluations"],
  "getStudentCheckPageData|": ["StudentDataChecks", "StudentDataRequests"], // ตรวจสอบข้อมูลนักเรียน (28 ธ.ค. 2569)
  "getStudentDataRequests|": ["StudentDataRequests", "Users"],
  "getStudentBulkFieldsData|": [], // กำหนดข้อมูลทั้งห้อง/ทั้งชั้น (28 ธ.ค. 2569) ใช้ตารางพื้นฐาน
};

function cfg() {
  const url = String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = String(process.env.SUPABASE_SECRET_KEY || "").trim();
  if (!url || !key) throw new FallbackError("no-config");
  return { url, key };
}

async function rpc(name, args) {
  const c = cfg();
  const r = await fetch(c.url + "/rest/v1/rpc/" + name, {
    method: "POST",
    headers: { apikey: c.key, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  const text = await r.text();
  if (!r.ok) throw new FallbackError("db:" + name + ":" + r.status);
  return text ? JSON.parse(text) : null;
}

// โหลด/ตรวจรุ่นตาราง -> คืนชุดตารางที่สดสำหรับคำขอนี้
async function refresh(names, fresh) {
  const known = {};
  names.forEach((t) => {
    if (MEM.tables[t]) known[t] = MEM.tables[t].v;
  });
  const res = await rpc("ws_fetch", { p_tables: names, p_known: known });
  names.forEach((t) => {
    const x = res[t];
    if (!x) throw new FallbackError("missing-table:" + t);
    if (x.rows) {
      MEM.tables[t] = { v: x.v, cols: x.cols, rows: x.rows };
      MEM.fetchedTables = (MEM.fetchedTables || 0) + 1;
    }
    else if (!MEM.tables[t] || MEM.tables[t].v !== x.v) throw new FallbackError("version-race:" + t);
    fresh[t] = MEM.tables[t];
  });
}

// หน้าหลักครูประจำวิชานับคะแนนเฉพาะช่องคะแนนของวิชาที่ตนสอน -> ดึงเฉพาะช่องคะแนนของวิชาเหล่านั้น (ลดข้อมูลมาก ผลเท่าเดิม)
// คืน null (ไม่กรอง) ถ้าข้อมูลไม่พอ
function dashboardComponentScope(fresh, userId, classIds) {
  const ta = fresh.TeachingAssignments, gc = fresh.GradeComponents;
  if (!ta || !gc) return null;
  const iT = ta.cols.indexOf("TeacherUserID"), iC = ta.cols.indexOf("ClassID"), iS = ta.cols.indexOf("SubjectID");
  const gS = gc.cols.indexOf("SubjectID"), gI = gc.cols.indexOf("ComponentID");
  if (iT < 0 || iC < 0 || iS < 0 || gS < 0 || gI < 0) return null;
  const want = new Set(classIds.map(String));
  const subjects = new Set();
  ta.rows.forEach((r) => {
    if (String(r[iT]) === userId && want.has(String(r[iC]))) subjects.add(String(r[iS]));
  });
  const comps = [];
  gc.rows.forEach((r) => {
    if (subjects.has(String(r[gS]))) comps.push(String(r[gI]));
  });
  return comps;
}

function parseBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  try {
    return JSON.parse(String(req.body || "{}"));
  } catch (e) {
    return {};
  }
}

module.exports = async function handler(req, res) {
  const t0 = Date.now();
  const marks = [];
  let tm = t0;
  const mark = (label) => {
    const now = Date.now();
    marks.push(label + "=" + (now - tm));
    tm = now;
  };
  res.setHeader("Cache-Control", "no-store");
  const send = (obj, note) => {
    res.setHeader("X-WS-Fast", note + ";" + (Date.now() - t0) + "ms;" + marks.join(",") + (MEM.cold ? ";cold" : ""));
    MEM.cold = false;
    res.status(200).json(obj);
  };
  const fallback = (reason) => send({ __fallback: reason }, "fallback:" + reason);
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });

  const body = parseBody(req);
  const action = String(body.action || "");
  if (!HANDLERS[action]) return fallback("action-not-supported");

  try {
    const learnedKey = action + "|" + String(body.role || "");
    const needTables = new Set(BASE_TABLES.concat(DEFAULT_TABLES[learnedKey] || DEFAULT_TABLES[action + "|"] || [], MEM.learned[learnedKey] || []));
    const fresh = {};
    const [sess] = await Promise.all([
      rpc("ws_session", { p_token: String(body.token || "") }),
      refresh(Array.from(needTables), fresh),
    ]);
    mark("db1(" + (MEM.fetchedTables || 0) + "t)");
    MEM.fetchedTables = 0;
    // ไม่พบ session ในสำเนา -> ไม่ตัดสินเอง ให้ Apps Script ตัดสิน (ครูจะไม่ถูกเด้งออกเพราะระบบใหม่)
    if (!sess || !sess.userId) return fallback("no-session");
    const exp = new Date(sess.expiresAt).getTime();
    if (isNaN(exp) || Date.now() > exp) return fallback("session-expired");

    const scores = {};
    for (let attempt = 0; attempt < 30; attempt++) {
      const reqBody = JSON.parse(JSON.stringify(body));
      reqBody.userId = String(sess.userId);
      delete reqBody.token;
      try {
        const result = runAction({ tables: fresh, scores }, action, reqBody);
        mark("run");
        MEM.learned[learnedKey] = Array.from(needTables);
        return send(result, "ok");
      } catch (e) {
        if (e instanceof NeedError) {
          mark("run-need");
          if (e.need.kind === "table") {
            needTables.add(e.need.arg);
            await refresh(Array.from(needTables), fresh);
          } else if (e.need.kind === "scores") {
            const { ids, cols, key } = e.need.arg;
            if (e.need.arg.year !== undefined) {
              const r = await rpc("ws_scores_period", { p_class_ids: ids, p_year: e.need.arg.year, p_sem: e.need.arg.sem, p_cols: cols });
              scores[key] = { v: r.v, cols: r.cols, rows: r.rows || [] };
              mark("period" + (r.rows ? r.rows.length : 0));
              continue;
            }
            // กรองช่องคะแนนตามวิชาที่ครูสอน เฉพาะหน้าหลักครูประจำวิชา (หน้าหลักครูประจำชั้นต้องการทุกช่องของห้อง)
            const comps = action === "getDashboardData" && String(body.role || "") === "SUBJECT_TEACHER" ? dashboardComponentScope(fresh, String(sess.userId), ids) : null;
            const r = await rpc("ws_scores_filtered", { p_class_ids: ids, p_component_ids: comps, p_cols: cols });
            scores[key] = { v: r.v, cols: r.cols, rows: r.rows || [] };
            mark("scores" + (r.rows ? r.rows.length : 0));
          } else if (e.need.kind === "scoresWhere") {
            const { criteria, key } = e.need.arg;
            const r = await rpc("ws_scores_where", { p_criteria: criteria });
            scores[key] = { v: r.v, rows: r.rows || [] };
            mark("where" + (r.rows ? r.rows.length : 0));
          } else {
            return fallback("need:" + e.need.kind);
          }
          continue;
        }
        if (e instanceof FallbackError) return fallback(e.fallback);
        return fallback("error:" + String((e && e.message) || e).slice(0, 120));
      }
    }
    return fallback("too-many-needs");
  } catch (e) {
    if (e instanceof FallbackError) return fallback(e.fallback);
    return fallback("error:" + String((e && e.message) || e).slice(0, 120));
  }
};
module.exports._mem = MEM; // สำหรับทดสอบ
