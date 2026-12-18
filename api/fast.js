// W-Score ทางด่วน (ระยะ 2.3 — 18 ธ.ค. 2569): POST {action, token, ...} -> ผลลัพธ์รูปแบบเดียวกับ Apps Script
// ถ้าตอบไม่ได้อย่างมั่นใจ -> คืน {"__fallback": "เหตุผล"} ให้หน้าเว็บกลับไปเรียก Apps Script
process.env.TZ = "Asia/Bangkok";
const { runAction, NeedError, FallbackError, HANDLERS } = require("./_engine");

const SCORE_COLS = ["ScoreID", "StudentID", "ClassID", "SubjectID", "AcademicYearID", "Semester", "ComponentID", "SubComponentID", "Score"];
const MEM = { tables: {}, learned: {} }; // อยู่ได้ตลอดอายุเครื่องที่อุ่นอยู่ (ตรวจรุ่นทุกคำขอ)

// ตารางที่แต่ละ action+บทบาทใช้ (โหลดพร้อมกันในคำขอแรก ไม่ต้องเรียนรู้ทีละตาราง) — ตารางที่ขาดยังโหลดเพิ่มได้เองเหมือนเดิม
const BASE_TABLES = ["_ColumnTypes", "UserRoles", "AcademicYears", "Students", "StudentEnrollments", "Subjects", "Classes"];
const DEFAULT_TABLES = {
  "getDashboardData|SUBJECT_TEACHER": ["TeachingAssignments", "GradeComponents", "GradeSubComponents", "SemesterSubmissions"],
  "getDashboardData|HOMEROOM_TEACHER": ["TeachingAssignments", "SemesterSubmissions", "Users", "ActivityResults", "Pt12Results"],
  "getDashboardData|DIRECTOR": ["FinalResults"],
  "getDashboardData|REGISTRAR": [],
  "getDashboardData|ASSISTANT_REGISTRAR": [],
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
    if (x.rows) MEM.tables[t] = { v: x.v, cols: x.cols, rows: x.rows };
    else if (!MEM.tables[t] || MEM.tables[t].v !== x.v) throw new FallbackError("version-race:" + t);
    fresh[t] = MEM.tables[t];
  });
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
  res.setHeader("Cache-Control", "no-store");
  const send = (obj, note) => {
    res.setHeader("X-WS-Fast", note + ";" + (Date.now() - t0) + "ms");
    res.status(200).json(obj);
  };
  const fallback = (reason) => send({ __fallback: reason }, "fallback:" + reason);
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });

  const body = parseBody(req);
  const action = String(body.action || "");
  if (!HANDLERS[action]) return fallback("action-not-supported");

  try {
    const learnedKey = action + "|" + String(body.role || "");
    const needTables = new Set(BASE_TABLES.concat(DEFAULT_TABLES[learnedKey] || [], MEM.learned[learnedKey] || []));
    const fresh = {};
    const [sess] = await Promise.all([
      rpc("ws_session", { p_token: String(body.token || "") }),
      refresh(Array.from(needTables), fresh),
    ]);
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
        MEM.learned[learnedKey] = Array.from(needTables);
        return send(result, "ok");
      } catch (e) {
        if (e instanceof NeedError) {
          if (e.need.kind === "table") {
            needTables.add(e.need.arg);
            await refresh(Array.from(needTables), fresh);
          } else if (e.need.kind === "scores") {
            const ids = e.need.arg;
            const r = await rpc("ws_scores_for_classes", { p_class_ids: ids });
            scores[ids.join("|")] = { v: r.v, cols: SCORE_COLS, rows: r.rows || [] };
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
