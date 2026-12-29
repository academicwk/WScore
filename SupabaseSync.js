// =====================================================================
// SupabaseSync.js — ระยะ 1 ของการย้ายไป Supabase (17 ธ.ค. 2569)
// ดูแผน: claude/supabase-migration-plan.md
//
// ไฟล์นี้ "อ่านชีตอย่างเดียว" ไม่เขียน/ไม่แก้ Google Sheets ใดๆ ทั้งสิ้น
// และไม่ถูกเรียกจากหน้าเว็บ (ไม่มีใน doPost) — รันด้วยมือจากหน้า Apps Script เท่านั้น
//
// ต้องตั้ง Script Properties ก่อน (Project Settings > Script Properties):
//   SUPABASE_URL         = https://bmuocbriuolgkfvevwty.supabase.co
//   SUPABASE_SECRET_KEY  = กุญแจลับจาก Supabase > Project Settings > API Keys (sb_secret_... หรือ service_role)
//
// ฟังก์ชันที่ใช้:
//   SupabaseSync_0_CheckConnection  ทดสอบการเชื่อมต่อ (อ่านอย่างเดียว)
//   SupabaseSync_1_LoadAll          คัดลอกข้อมูลทุกชีตไปแทนที่ข้อมูลใน Supabase ทั้งหมด
//   SupabaseSync_2_Verify           ตรวจเทียบจำนวนแถว + ลายนิ้วมือข้อมูล ชีต ↔ Supabase (อ่านอย่างเดียว)
//   SupabaseSync_3_StartAutoSync    เปิดซิงก์อัตโนมัติทุก 5 นาที (เวลา 06:00–20:59 น.)
//   SupabaseSync_4_StopAutoSync     ปิดซิงก์อัตโนมัติ
//   SupabaseSync_5_Status           ดูผลซิงก์รอบล่าสุด
//   SupabaseSync_Tick               งานซิงก์ 1 รอบ (ตัวตั้งเวลาเรียกเอง; กดรันเองก็ได้ ไม่มีผลเสีย)
//   SB_pushSessionCreated / SB_pushSessionDeleted  ส่ง session ไป Supabase ทันทีตอน login/logout (เรียกจาก Code.gs; ไม่โยน error เด็ดขาด)
//   SB_pushScoreChanges / SB_markDirty / SB_flushDirtyTables  ส่งคะแนน/ตารางที่เพิ่งแก้ไปทันที (ระยะ 2.4; ไม่โยน error เด็ดขาด)
// =====================================================================

// ตาราง = ชีตในไฟล์หลัก; คอลัมน์เรียงตามชีต; pk = คอลัมน์ที่ใช้ระบุแถว
// หัวคอลัมน์ซ้ำในชีต: ช่องก่อนหน้าได้ชื่อ "<ชื่อ>__col<ลำดับคอลัมน์>" (ช่องหลังสุดได้ชื่อเดิม ตรงกับ getSheetData)
const SB_TABLES = {
  GradingPeriods: { cols: ["AcademicYearID", "Semester", "StartDateTime", "EndDateTime", "ManualStatus"], pk: ["AcademicYearID", "Semester"] },
  Users: { cols: ["UserID", "Username", "Password", "FullName", "Position", "ProfileImageURL", "Status", "CreatedDate", "UpdatedDate"], pk: ["UserID"] },
  Sessions: { cols: ["SessionToken", "UserID", "CreatedAt", "ExpiresAt"], pk: ["SessionToken"] },
  UserRoles: { cols: ["RoleID", "UserID", "RoleType", "IsDefaultLanding"], pk: ["RoleID"] },
  AcademicYears: { cols: ["AcademicYearID", "Year", "IsCurrent", "StartDate", "EndDate"], pk: ["AcademicYearID"] },
  Classes: { cols: ["ClassID", "GradeLevel", "RoomNumber", "AcademicYearID", "HomeroomTeacherUserID", "HomeroomTeacherUserID2", "StudentCount"], pk: ["ClassID"] },
  Subjects: { cols: ["SubjectID", "SubjectName", "SubjectType", "EvaluationType", "SubjectGroup", "SubjectSubGroup", "Credit", "Hours", "GradeLevel"], pk: ["SubjectID"] },
  ActivityResults: { cols: ["ActivityResultID", "AcademicYearID", "ClassID", "SubjectID", "StudentID", "Result", "RecordedBy", "RecordedAt"], pk: ["ActivityResultID"] },
  TeachingAssignments: { cols: ["TeachingAssignmentID", "AcademicYearID", "ClassID", "SubjectID", "TeacherUserID"], pk: ["TeachingAssignmentID"] },
  Students: { cols: ["StudentID", "CitizenID", "PrefixName", "FirstName", "LastName", "Gender", "BirthDate", "Religion", "FatherName", "MotherName", "PreviousSchool", "PreviousSchoolProvince", "LastGradeLevel", "PhotoURL", "Status", "AdmissionDate", "Nationality", "Pp1SetNo", "Pp1DocNo", "ApproveDate", "LeaveDate", "LeaveReason"], pk: ["StudentID"], optional: ["Nationality", "Pp1SetNo", "Pp1DocNo", "ApproveDate", "LeaveDate", "LeaveReason"] },
  StudentEnrollments: { cols: ["EnrollmentID", "StudentID", "ClassID", "AcademicYearID", "StudentNumber"], pk: ["EnrollmentID"] },
  SemesterSubmissions: { cols: ["SubmissionID", "SubjectID", "ClassID", "AcademicYearID", "Semester", "UserID", "Timestamp"], pk: ["SubmissionID"] },
  GradeComponents: { cols: ["ComponentID", "AcademicYearID", "SubjectID", "Semester", "ComponentType", "ComponentOrder", "ComponentName", "MaxScore"], pk: ["ComponentID"] },
  GradeSubComponents: { cols: ["SubComponentID", "ComponentID", "SubComponentName", "MaxScore", "OrderIndex"], pk: ["SubComponentID"] },
  FinalResults: { cols: ["FinalResultID", "StudentID", "SubjectID", "ClassID", "AcademicYearID", "Semester1Raw70", "Semester1Exam30", "Semester1Total100", "Semester2Raw70", "Semester2Exam30", "Semester2Total100", "YearScore100", "GradePoint", "SubmittedByUserID", "SubmittedAt"], pk: ["FinalResultID"] },
  CurriculumYears: { cols: ["CurriculumID", "AcademicYearID", "SubjectID", "SubjectName", "SubjectType", "SubjectGroup", "Credit", "Hours", "GradeLevel", "OrderIndex", "UpdatedBy", "UpdatedAt", "EvaluationType", "SubjectSubGroup"], pk: ["CurriculumID"] }, // หลักสูตรรายปี (19 ธ.ค. 2569, CurriculumSetup.js)
  HistoricalResults: { cols: ["HistoricalResultID", "StudentID", "AcademicYearID", "GradeLevel", "SubjectID", "Grade", "SubjectName", "Credit", "Source", "RecordedBy", "RecordedAt", "SubjectType"], pk: ["HistoricalResultID"] }, // ผลการเรียนย้อนหลัง (19 ธ.ค. 2569)
  YearEvaluations: { cols: ["EvaluationID", "StudentID", "AcademicYearID", "GradeLevel", "Characteristics", "ReadThinkWrite", "RecordedBy", "RecordedAt", "Activity"], pk: ["EvaluationID"] }, // คุณลักษณะฯ + อ่านคิดเขียน (25 ธ.ค. 2569)
  StudentDataChecks: { cols: ["CheckID", "StudentID", "AcademicYearID", "FirstName", "LastName", "BirthDate", "CitizenID", "FatherName", "MotherName", "Religion", "CheckedBy", "CheckedAt"], pk: ["CheckID"] }, // ตรวจสอบข้อมูลนักเรียน (28 ธ.ค. 2569)
  StudentDataRequests: { cols: ["RequestID", "StudentID", "AcademicYearID", "Field", "OldValue", "NewValue", "Status", "RequestedBy", "RequestedAt", "ReviewedBy", "ReviewedAt", "Note"], pk: ["RequestID"] }, // คำขอแก้ข้อมูลนักเรียน (28 ธ.ค. 2569)
  Pt12Results: { cols:["Pt12ResultID", "AcademicYearID", "ClassID__col3", "ClassID", "StudentID", "Semester", "ThaiScore", "MathScore", "EnglishScore", "ExperienceScore", "CommentPhysical", "CommentEmotional", "CommentSocial", "CommentIntellectual", "RecordedBy", "RecordedAt"], pk: ["AcademicYearID", "ClassID", "StudentID", "Semester"] }, // ระบุแถวแบบเดียวกับ handleSavePt12Results (Pt12ResultID ในชีตมีเลขซ้ำจากจุดบกพร่องเดิม)
};
const SB_SCORES_TABLE = "StudentScores";
const SB_SCORES_COLS = ["ScoreID", "StudentID", "ClassID", "SubjectID", "AcademicYearID", "Semester", "ComponentID", "SubComponentID", "Score"];
const SB_CHUNK_ROWS = 8000;

// ---------- การเชื่อมต่อ ----------
function SB_config_() {
  const p = PropertiesService.getScriptProperties();
  const url = String(p.getProperty("SUPABASE_URL") || "").trim().replace(/\/+$/, "");
  const key = String(p.getProperty("SUPABASE_SECRET_KEY") || "").trim();
  if (!url || !key) throw new Error("ยังไม่ได้ตั้ง Script Properties: SUPABASE_URL และ SUPABASE_SECRET_KEY");
  return { url: url, key: key };
}

function SB_headers_(key) {
  const h = { apikey: key };
  // กุญแจรูปแบบใหม่ (sb_secret_...) ส่งใน apikey อย่างเดียว; กุญแจแบบเก่า (JWT) ต้องส่ง Authorization ด้วย
  if (key.indexOf("sb_") !== 0) h.Authorization = "Bearer " + key;
  return h;
}

function SB_rpc_(name, args) {
  const cfg = SB_config_();
  const res = UrlFetchApp.fetch(cfg.url + "/rest/v1/rpc/" + name, {
    method: "post",
    contentType: "application/json",
    headers: SB_headers_(cfg.key),
    payload: JSON.stringify(args),
    muteHttpExceptions: true,
  });
  const code = res.getResponseCode();
  const text = res.getContentText();
  if (code < 200 || code >= 300) throw new Error("Supabase " + name + " ล้มเหลว (" + code + "): " + text.slice(0, 500));
  return text ? JSON.parse(text) : null;
}

function SB_upsert_(table, rows) {
  if (!rows.length) return;
  const cfg = SB_config_();
  const res = UrlFetchApp.fetch(cfg.url + "/rest/v1/" + encodeURIComponent(table), {
    method: "post",
    contentType: "application/json",
    headers: Object.assign({ Prefer: "resolution=merge-duplicates,return=minimal" }, SB_headers_(cfg.key)),
    payload: JSON.stringify(rows),
    muteHttpExceptions: true,
  });
  const code = res.getResponseCode();
  if (code < 200 || code >= 300) throw new Error("Supabase upsert " + table + " ล้มเหลว (" + code + "): " + res.getContentText().slice(0, 500));
}

// ---------- อ่านชีต (อ่านอย่างเดียว) ----------
// ค่าทุกช่องแปลงเป็นข้อความแบบเดียวกับที่หน้าเว็บได้รับผ่าน JSON: วันที่ -> ISO (UTC), ตัวเลข/จริงเท็จ -> ข้อความ, ว่าง -> ""
function SB_cellText_(v) {
  if (v === null || v === undefined) return "";
  if (Object.prototype.toString.call(v) === "[object Date]") return isNaN(v.getTime()) ? "" : v.toISOString();
  return String(v);
}

// ข้อความที่หน้าตาเหมือนตัวเลข/วันที่ ISO/จริงเท็จ (ถ้าไม่จดไว้ ทางด่วนจะเข้าใจผิดว่าเป็นชนิดนั้น) — 18 ธ.ค. 2569
const SB_ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
function SB_isAmbiguousText_(v) {
  if (typeof v !== "string" || v === "") return false;
  if (v === "true" || v === "false") return true;
  if (SB_ISO_RE.test(v)) return true;
  const n = Number(v);
  return !isNaN(n) && String(n) === v;
}

function SB_cellType_(v) {
  if (v === "" || v === null || v === undefined) return "";
  if (Object.prototype.toString.call(v) === "[object Date]") return "date";
  return typeof v;
}

// ชื่อหัวคอลัมน์ตามกติกาหัวซ้ำ (ดู SB_TABLES)
function SB_headerNames_(headers) {
  const lastIndex = {};
  headers.forEach((h, i) => { lastIndex[String(h)] = i; });
  return headers.map((h, i) => (lastIndex[String(h)] === i ? String(h) : String(h) + "__col" + (i + 1)));
}

// คืน { rows: [{col: text}], types: {col: Set} } — ข้ามแถวว่างทั้งแถวแบบเดียวกับ getSheetData
// withRow = true: ใส่ "_row" (เลขแถวในชีต) ให้ทางด่วนเรียงข้อมูลเหมือนชีต — 18 ธ.ค. 2569
function SB_readValues_(values, label, expectedCols, withRow) {
  if (!values.length) return { rows: [], types: {} };
  const names = SB_headerNames_(values[0]);
  const missing = expectedCols.filter((c) => names.indexOf(c) === -1);
  const extra = names.filter((c) => c !== "" && expectedCols.indexOf(c) === -1);
  if (missing.length || extra.length) {
    throw new Error("หัวคอลัมน์ของ " + label + " ไม่ตรงกับตาราง Supabase (ขาด: " + missing.join(",") + " / เกิน: " + extra.join(",") + ")");
  }
  const idx = expectedCols.map((c) => names.indexOf(c));
  const types = {};
  expectedCols.forEach((c) => { types[c] = {}; });
  const rows = [];
  for (let r = 1; r < values.length; r++) {
    const row = values[r];
    if (!row.some((cell) => cell !== "" && cell !== null)) continue;
    const obj = {};
    const textFlags = [];
    expectedCols.forEach((c, k) => {
      const v = row[idx[k]];
      obj[c] = SB_cellText_(v);
      const t = SB_cellType_(v);
      if (t) types[c][t] = true;
      if (withRow && SB_isAmbiguousText_(v)) textFlags.push(c);
    });
    if (withRow) {
      obj._row = r + 1;
      obj._s = textFlags.join(","); // คอลัมน์ที่ในชีตเป็น "ข้อความ" แม้หน้าตาเหมือนตัวเลข/วันที่
    }
    rows.push(obj);
  }
  return { rows: rows, types: types };
}

function SB_checkPk_(rows, pk, label) {
  const seen = {};
  for (let i = 0; i < rows.length; i++) {
    const k = pk.map((c) => rows[i][c]).join("\u0001");
    if (pk.some((c) => rows[i][c] === "")) throw new Error(label + ": พบแถวที่ " + pk.join("+") + " ว่าง (แถวข้อมูลลำดับที่ " + (i + 1) + ")");
    if (seen[k]) throw new Error(label + ": พบ " + pk.join("+") + " ซ้ำ = " + k.replace(/\u0001/g, "+"));
    seen[k] = true;
  }
}

function SB_readMainSheet_(table) {
  const spec = SB_TABLES[table];
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(table);
  if (!sheet) throw new Error("ไม่พบชีต " + table);
  const values = sheet.getDataRange().getValues();
  // คอลัมน์ optional: ชีตยังไม่มี = ข้าม ไม่ถือว่าหัวคอลัมน์ผิด (29 ธ.ค. 2569)
  const cols = spec.optional && values.length ? spec.cols.filter((c) => spec.optional.indexOf(c) === -1 || values[0].indexOf(c) !== -1) : spec.cols;
  const out = SB_readValues_(values, "ชีต " + table, cols, true);
  SB_checkPk_(out.rows, spec.pk, "ชีต " + table);
  return out;
}

// คะแนนทั้งหมด = ทุกชีตคะแนนแยกปี/ระดับชั้น + แถวในชีตเดิม StudentScores ที่เป็นปีที่ยังไม่มีชีตแยก
function SB_readAllScores_() {
  const rows = [];
  const types = {};
  SB_SCORES_COLS.forEach((c) => { types[c] = {}; });
  const merge = (out) => {
    out.rows.forEach((r) => rows.push(r));
    SB_SCORES_COLS.forEach((c) => Object.keys(out.types[c] || {}).forEach((t) => { types[c][t] = true; }));
  };
  const configs = getScoreStoreConfigs();
  const storeYears = {};
  const perStore = [];
  configs.forEach((cfg) => {
    storeYears[String(cfg.AcademicYearID).trim()] = true;
    const sheet = SpreadsheetApp.openById(String(cfg.SpreadsheetID).trim()).getSheetByName(String(cfg.SheetName).trim());
    if (!sheet) throw new Error("ไม่พบชีตคะแนน " + cfg.SheetName);
    const out = SB_readValues_(sheet.getDataRange().getValues(), "ชีตคะแนน " + cfg.SheetName, SB_SCORES_COLS);
    perStore.push(cfg.SheetName + "=" + out.rows.length);
    merge(out);
  });
  const legacy = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("StudentScores");
  let legacyExtra = 0;
  if (legacy) {
    const out = SB_readValues_(legacy.getDataRange().getValues(), "ชีต StudentScores (เดิม)", SB_SCORES_COLS);
    const extra = out.rows.filter((r) => !storeYears[String(r.AcademicYearID).trim()]);
    legacyExtra = extra.length;
    merge({ rows: extra, types: {} });
  }
  SB_checkPk_(rows, ["ScoreID"], "คะแนน");
  return { rows: rows, types: types, note: perStore.join(", ") + (legacyExtra ? ", ชีตเดิม(ปีที่ไม่มีชีตแยก)=" + legacyExtra : "") };
}

// ---------- ลายนิ้วมือข้อมูล (ตรงกับ ws_checksum ใน Supabase) ----------
function SB_rowHash_(cols, row) {
  const s = cols.map((c) => row[c]).join("\u0001");
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, s, Utilities.Charset.UTF_8);
  let hex = "";
  for (let i = 0; i < 8; i++) hex += ((bytes[i] + 256) % 256).toString(16).padStart(2, "0");
  return BigInt("0x" + hex.slice(0, 15));
}

function SB_localChecksum_(cols, rows) {
  let sum = BigInt(0);
  rows.forEach((r) => { sum += SB_rowHash_(cols, r); });
  return { n: rows.length, s: sum.toString() };
}

function SB_remoteChecksum_(table) {
  const res = SB_rpc_("ws_checksum", { p_table: table, p_filter_col: null, p_filter_vals: null });
  const r = Array.isArray(res) ? res[0] : res;
  return { n: Number(r.n), s: String(r.s) };
}

function SB_saveTypes_(table, types) {
  const rows = Object.keys(types).map((c) => ({ tbl: table, col: c, types: Object.keys(types[c]).sort().join(","), updated_at: new Date().toISOString() }));
  SB_upsert_("_ColumnTypes", rows);
}

// ---------- ฟังก์ชันสำหรับรันด้วยมือ ----------
function SupabaseSync_0_CheckConnection() {
  const r = SB_remoteChecksum_("GradingPeriods");
  Logger.log("เชื่อมต่อ Supabase สำเร็จ — ตาราง GradingPeriods มี " + r.n + " แถว");
}

// ตรวจรูปแบบค่าที่ตั้งไว้ โดยไม่แสดงตัวกุญแจ (แสดงแค่ความยาว/ตัวอักษรที่ผิดปกติ) + ผลตอบกลับจาก Supabase
function SupabaseSync_0b_Diagnose() {
  const p = PropertiesService.getScriptProperties();
  const rawUrl = String(p.getProperty("SUPABASE_URL") || "");
  const rawKey = String(p.getProperty("SUPABASE_SECRET_KEY") || "");
  const key = rawKey.trim();
  const odd = key.replace(/[A-Za-z0-9_\-]/g, "");
  const lines = [
    "SUPABASE_URL = [" + rawUrl + "]",
    "กุญแจ: ยาว " + key.length + " ตัว" + (rawKey.length !== key.length ? " (มีช่องว่าง/ขึ้นบรรทัดหัวท้าย " + (rawKey.length - key.length) + " ตัว — ระบบตัดให้แล้ว)" : ""),
    "ขึ้นต้นด้วย sb_secret_ : " + (key.indexOf("sb_secret_") === 0 ? "ใช่" : "ไม่ใช่ (ขึ้นต้นด้วย " + key.slice(0, 4) + "...)"),
    "ตัวอักษรผิดปกติในกุญแจ: " + (odd ? odd.length + " ตัว (รหัส " + odd.split("").map((c) => c.charCodeAt(0)).join(",") + ")" : "ไม่มี"),
  ];
  try {
    const cfg = SB_config_();
    const res = UrlFetchApp.fetch(cfg.url + "/rest/v1/rpc/ws_cols", {
      method: "post", contentType: "application/json", headers: SB_headers_(cfg.key),
      payload: JSON.stringify({ p_table: "GradingPeriods" }), muteHttpExceptions: true,
    });
    const h = res.getAllHeaders();
    lines.push("Supabase ตอบ: " + res.getResponseCode() + " " + (h["sb-error-code"] || "") + " " + res.getContentText().slice(0, 200));
  } catch (e) {
    lines.push("เรียก Supabase ไม่ได้: " + e.message);
  }
  Logger.log(lines.join("\n"));
}

function SupabaseSync_1_LoadAll() {
  const t0 = Date.now();
  const log = [];
  // อ่านทุกชีตให้ครบและผ่านการตรวจก่อน แล้วจึงเริ่มส่ง (ถ้าชีตใดผิดรูปแบบ จะไม่ส่งอะไรเลย)
  const data = {};
  Object.keys(SB_TABLES).forEach((t) => { data[t] = SB_readMainSheet_(t); });
  const scores = SB_readAllScores_();
  log.push("อ่านชีตครบ " + Math.round((Date.now() - t0) / 1000) + " วินาที");

  Object.keys(SB_TABLES).forEach((t) => {
    const n = SB_rpc_("ws_replace", { p_table: t, p_filter_col: null, p_filter_vals: null, p_rows: data[t].rows });
    SB_saveTypes_(t, data[t].types);
    log.push(t + ": " + n + " แถว");
  });

  // คะแนน: ชุดแรกล้างตารางแล้วใส่, ชุดถัดไปใส่เพิ่ม (กรองด้วย ScoreID ว่าง = ไม่ลบอะไร)
  let total = 0;
  for (let i = 0; i < scores.rows.length || i === 0; i += SB_CHUNK_ROWS) {
    const chunk = scores.rows.slice(i, i + SB_CHUNK_ROWS);
    const first = i === 0;
    total += SB_rpc_("ws_replace", {
      p_table: SB_SCORES_TABLE,
      p_filter_col: first ? null : "ScoreID",
      p_filter_vals: first ? null : [],
      p_rows: chunk,
    });
    if (!scores.rows.length) break;
  }
  SB_saveTypes_(SB_SCORES_TABLE, scores.types);
  log.push(SB_SCORES_TABLE + ": " + total + " แถว (" + scores.note + ")");
  log.push("เสร็จใน " + Math.round((Date.now() - t0) / 1000) + " วินาที — ต่อไปให้รัน SupabaseSync_2_Verify");
  Logger.log(log.join("\n"));
  return log;
}

function SupabaseSync_2_Verify() {
  const t0 = Date.now();
  const lines = [];
  let allOk = true;
  const check = (table, cols, rows) => {
    const local = SB_localChecksum_(cols, rows);
    const remote = SB_remoteChecksum_(table);
    const ok = local.n === remote.n && local.s === remote.s;
    if (!ok) allOk = false;
    lines.push((ok ? "ตรงกัน   " : "ไม่ตรง!! ") + table + " — ชีต " + local.n + " แถว / Supabase " + remote.n + " แถว" + (ok || local.n !== remote.n ? "" : " (จำนวนเท่ากันแต่ค่าบางช่องต่างกัน)"));
  };
  Object.keys(SB_TABLES).forEach((t) => check(t, SB_TABLES[t].cols, SB_readMainSheet_(t).rows));
  check(SB_SCORES_TABLE, SB_SCORES_COLS, SB_readAllScores_().rows);
  lines.unshift(allOk ? "ผล: ตรงกันทั้งหมด" : "ผล: พบตารางที่ไม่ตรง (ดูบรรทัดที่ขึ้นต้นด้วย ไม่ตรง!!)");
  lines.push("ใช้เวลา " + Math.round((Date.now() - t0) / 1000) + " วินาที");
  Logger.log(lines.join("\n"));
  return { ok: allOk, lines: lines };
}

// =====================================================================
// ซิงก์อัตโนมัติ (18 ธ.ค. 2569) — อ่านชีตอย่างเดียว เหมือนส่วนบน
// ทุกรอบ: อ่านทุกชีต -> เทียบลายนิ้วมือกับรอบก่อน -> ส่งเฉพาะชีตที่เปลี่ยนไป ws_merge
// (ws_merge ฝั่ง Supabase เขียนเฉพาะแถวที่เพิ่ม/แก้/ลบจริง แถวที่ไม่เปลี่ยนไม่ถูกเขียน)
// ไม่ใช้ script lock (ไม่แย่งคิวกับครูที่กำลังบันทึก) — ถ้าอ่านตอนครูบันทึกค้างครึ่งทาง รอบถัดไปจะเห็นว่าเปลี่ยนและซิงก์ใหม่เอง
// =====================================================================
const SB_TICK_HANDLER = "SupabaseSync_Tick";
const SB_TICK_MINUTES = 5;
const SB_TICK_HOUR_FROM = 6; // 06:00
const SB_TICK_HOUR_TO = 20; // ถึง 20:59
const SB_STATE_KEY = "SB_SYNC_STATE";
const SB_LAST_KEY = "SB_SYNC_LAST";

function SB_md5Hex_(s) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, s, Utilities.Charset.UTF_8);
  return bytes.map((b) => ((b + 256) % 256).toString(16).padStart(2, "0")).join("");
}

function SB_rowsFingerprint_(cols, rows) {
  // รวม "_row" (ถ้ามี) ด้วย: แถวสลับตำแหน่งในชีตก็ต้องซิงก์ลำดับใหม่ — 18 ธ.ค. 2569
  return SB_md5Hex_(JSON.stringify(rows.map((r) => cols.map((c) => r[c]).concat(r._row === undefined ? [] : [r._row, r._s]))));
}

function SupabaseSync_Tick(force) {
  const manual = force === true || (force && force.manual === true);
  const hour = Number(Utilities.formatDate(new Date(), "Asia/Bangkok", "H"));
  if (!manual && (hour < SB_TICK_HOUR_FROM || hour > SB_TICK_HOUR_TO)) return "นอกเวลาซิงก์";

  const cache = CacheService.getScriptCache();
  if (cache.get("sb_tick_running")) return "รอบก่อนยังทำงานอยู่";
  cache.put("sb_tick_running", "1", 280);

  const t0 = Date.now();
  const props = PropertiesService.getScriptProperties();
  let state = {};
  try { state = JSON.parse(props.getProperty(SB_STATE_KEY) || "{}"); } catch (e) { state = {}; }
  state.h = state.h || {};
  state.c = state.c || {};
  const changed = [];
  const errors = [];

  try {
    // ชีตในไฟล์หลัก (ส่งทั้งตาราง)
    Object.keys(SB_TABLES).forEach((t) => {
      try {
        const rows = SB_readMainSheet_(t).rows;
        const fp = SB_rowsFingerprint_(SB_TABLES[t].cols, rows);
        if (state.h[t] === fp) return;
        const r = SB_rpc_("ws_merge", { p_table: t, p_filter_col: null, p_filter_vals: null, p_rows: rows });
        state.h[t] = fp;
        changed.push(t + " (แก้/เพิ่ม " + r.upserted + ", ลบ " + r.deleted + ")");
      } catch (e) {
        errors.push(t + ": " + e.message);
      }
    });

    // คะแนน: ทีละชีตปี/ระดับชั้น (ขอบเขต = ห้องที่อยู่ในชีตนี้ทั้งรอบนี้และรอบก่อน)
    getScoreStoreConfigs().forEach((cfg) => {
      const key = String(cfg.StoreKey).trim();
      try {
        const sheet = SpreadsheetApp.openById(String(cfg.SpreadsheetID).trim()).getSheetByName(String(cfg.SheetName).trim());
        if (!sheet) throw new Error("ไม่พบชีต " + cfg.SheetName);
        const rows = SB_readValues_(sheet.getDataRange().getValues(), "ชีตคะแนน " + cfg.SheetName, SB_SCORES_COLS).rows;
        SB_checkPk_(rows, ["ScoreID"], "ชีตคะแนน " + cfg.SheetName);
        const fp = SB_rowsFingerprint_(SB_SCORES_COLS, rows);
        if (state.h["S:" + key] === fp) return;
        const classSet = {};
        rows.forEach((r) => { classSet[r.ClassID] = true; });
        const nowClasses = Object.keys(classSet);
        const scope = nowClasses.concat((state.c[key] || []).filter((c) => !classSet[c]));
        if (!scope.length && !rows.length) { state.h["S:" + key] = fp; state.c[key] = []; return; }
        const r = SB_rpc_("ws_merge", { p_table: SB_SCORES_TABLE, p_filter_col: "ClassID", p_filter_vals: scope, p_rows: rows });
        state.h["S:" + key] = fp;
        state.c[key] = nowClasses;
        changed.push(cfg.SheetName + " (แก้/เพิ่ม " + r.upserted + ", ลบ " + r.deleted + ")");
      } catch (e) {
        errors.push(String(cfg.SheetName) + ": " + e.message);
      }
    });

    props.setProperty(SB_STATE_KEY, JSON.stringify(state));
  } finally {
    cache.remove("sb_tick_running");
  }

  const when = Utilities.formatDate(new Date(), "Asia/Bangkok", "d/M/yyyy HH:mm:ss");
  const summary = when + " | " + Math.round((Date.now() - t0) / 1000) + " วิ | " +
    (changed.length ? "ซิงก์: " + changed.join(", ") : "ไม่มีอะไรเปลี่ยน") +
    (errors.length ? " | ผิดพลาด: " + errors.join(" ; ") : "");
  props.setProperty(SB_LAST_KEY, summary.slice(0, 8000));
  if (errors.length) console.error("SupabaseSync_Tick: " + summary);
  Logger.log(summary);
  return summary;
}

function SupabaseSync_3_StartAutoSync() {
  SB_config_(); // ตรวจว่าตั้งค่ากุญแจแล้ว
  SupabaseSync_4_StopAutoSync(true);
  ScriptApp.newTrigger(SB_TICK_HANDLER).timeBased().everyMinutes(SB_TICK_MINUTES).create();
  Logger.log("เปิดซิงก์อัตโนมัติแล้ว: ทุก " + SB_TICK_MINUTES + " นาที เวลา " + SB_TICK_HOUR_FROM + ":00–" + SB_TICK_HOUR_TO + ":59 น.\nกำลังซิงก์รอบแรกทันที...");
  Logger.log(SupabaseSync_Tick(true));
}

function SupabaseSync_4_StopAutoSync(quiet) {
  let n = 0;
  ScriptApp.getProjectTriggers().forEach((t) => {
    if (t.getHandlerFunction() === SB_TICK_HANDLER) { ScriptApp.deleteTrigger(t); n++; }
  });
  if (quiet !== true) Logger.log(n ? "ปิดซิงก์อัตโนมัติแล้ว" : "ซิงก์อัตโนมัติไม่ได้เปิดอยู่");
}

function SupabaseSync_5_Status() {
  const on = ScriptApp.getProjectTriggers().some((t) => t.getHandlerFunction() === SB_TICK_HANDLER);
  Logger.log("ซิงก์อัตโนมัติ: " + (on ? "เปิดอยู่" : "ปิดอยู่") + "\nรอบล่าสุด: " +
    (PropertiesService.getScriptProperties().getProperty(SB_LAST_KEY) || "ยังไม่เคยซิงก์"));
}

// =====================================================================
// ส่งทันที (ระยะ 2.2 — 18 ธ.ค. 2569)
// เรียกจาก Code.gs หลังเขียนชีตสำเร็จแล้ว — ฟังก์ชันกลุ่มนี้ "ไม่โยน error ไม่ว่ากรณีใด"
// ถ้าส่งไม่สำเร็จ: ตั้งธง sb_down 5 นาที (ระหว่างนั้นข้ามการส่ง ไม่ให้คำขอของครูรอ Supabase ซ้ำๆ)
// ข้อมูลที่ส่งไม่สำเร็จจะถูกซิงก์ทุก 5 นาทีเก็บตกให้เอง
// =====================================================================
const SB_DOWN_KEY = "sb_down";

// ธงต่อคำขอ (18 ธ.ค. 2569): การส่งทันทีในคำขอนี้ล้มเหลว/ถูกข้าม -> สำเนา Supabase อาจตามไม่ทัน
// doPost แนบ _sbStale: true ในผลลัพธ์ -> หน้าเว็บของผู้บันทึกพักทางด่วนชั่วคราว (อ่านจาก Apps Script แทน)
// และนัดซิงก์ตามเก็บ (SupabaseSync_CatchUp) ให้ทันทีโดยไม่ขึ้นกับช่วงเวลา 06:00–20:59
var SB_STALE = false;
function SB_wasStale() {
  return SB_STALE === true;
}
function SB_markStale_() {
  SB_STALE = true;
  SB_scheduleCatchUp_();
}

const SB_CATCHUP_HANDLER = "SupabaseSync_CatchUp";
const SB_CATCHUP_MAX_RETRY = 6; // ซิงก์ตามเก็บไม่สำเร็จ นัดซ้ำได้สูงสุด 6 ครั้ง (~1 ชั่วโมง) แล้วรอรอบปกติ

function SB_scheduleCatchUp_() {
  try {
    const cache = CacheService.getScriptCache();
    if (cache.get("sb_catchup_scheduled")) return;
    cache.put("sb_catchup_scheduled", "1", 1200);
    const exists = ScriptApp.getProjectTriggers().some((t) => t.getHandlerFunction() === SB_CATCHUP_HANDLER);
    // 6 นาที = หลังธง sb_down (5 นาที) หมดอายุ
    if (!exists) ScriptApp.newTrigger(SB_CATCHUP_HANDLER).timeBased().after(6 * 60 * 1000).create();
  } catch (e) {
    try { console.error("SupabaseSync schedule catch-up: " + (e && e.message)); } catch (e2) {}
  }
}

// ถูกนัดรันอัตโนมัติหลังส่งทันทีล้มเหลว (กดรันเองได้)
function SupabaseSync_CatchUp() {
  const cache = CacheService.getScriptCache();
  try {
    ScriptApp.getProjectTriggers().forEach((t) => {
      if (t.getHandlerFunction() === SB_CATCHUP_HANDLER) ScriptApp.deleteTrigger(t);
    });
  } catch (e) {}
  cache.remove("sb_catchup_scheduled");
  const summary = String(SupabaseSync_Tick(true));
  const failed = summary.indexOf("ผิดพลาด") !== -1 || summary.indexOf("รอบก่อนยังทำงานอยู่") !== -1;
  if (failed) {
    const n = Number(cache.get("sb_catchup_retry") || 0) + 1;
    if (n <= SB_CATCHUP_MAX_RETRY) {
      cache.put("sb_catchup_retry", String(n), 21600);
      SB_scheduleCatchUp_();
    }
  } else {
    cache.remove("sb_catchup_retry");
  }
  Logger.log("ซิงก์ตามเก็บ: " + summary);
  return summary;
}

function SB_tryPush_(label, fn) {
  try {
    const p = PropertiesService.getScriptProperties();
    if (!p.getProperty("SUPABASE_URL") || !p.getProperty("SUPABASE_SECRET_KEY")) return false;
    if (CacheService.getScriptCache().get(SB_DOWN_KEY)) {
      SB_markStale_();
      return false;
    }
    fn();
    return true;
  } catch (e) {
    try { CacheService.getScriptCache().put(SB_DOWN_KEY, "1", 300); } catch (e2) {}
    try { console.error("SupabaseSync push " + label + ": " + (e && e.message)); } catch (e3) {}
    SB_markStale_();
    return false;
  }
}

function SB_delete_(table, col, value) {
  const cfg = SB_config_();
  const res = UrlFetchApp.fetch(cfg.url + "/rest/v1/" + encodeURIComponent(table) + "?" + encodeURIComponent(col) + "=eq." + encodeURIComponent(value), {
    method: "delete",
    headers: Object.assign({ Prefer: "return=minimal" }, SB_headers_(cfg.key)),
    muteHttpExceptions: true,
  });
  const code = res.getResponseCode();
  if (code < 200 || code >= 300) throw new Error("Supabase delete " + table + " ล้มเหลว (" + code + "): " + res.getContentText().slice(0, 300));
}

function SB_pushSessionCreated(token, userId, createdIso, expiresIso) {
  return SB_tryPush_("session+", () =>
    SB_upsert_("Sessions", [{ SessionToken: String(token), UserID: String(userId), CreatedAt: String(createdIso), ExpiresAt: String(expiresIso) }])
  );
}

function SB_pushSessionDeleted(token) {
  return SB_tryPush_("session-", () => SB_delete_("Sessions", "SessionToken", String(token)));
}

// =====================================================================
// ส่งทันทีหลังบันทึก (ระยะ 2.4 — 18 ธ.ค. 2569)
// - คะแนน: handleSaveStudentScores ส่งเฉพาะแถวที่แก้/เพิ่ม/ลบ (หลังปล่อย script lock แล้ว)
// - ตารางอื่น: invalidateSheetCache(ชื่อชีต) จดไว้ -> ท้าย doPost ส่งทั้งตาราง (ws_merge เขียนเฉพาะแถวที่เปลี่ยน)
// ไม่โยน error ไม่ว่ากรณีใด; ส่งไม่สำเร็จ -> ซิงก์ทุก 5 นาทีเก็บตก
// =====================================================================
var SB_DIRTY = null;

function SB_markDirty(sheetName) {
  try {
    if (!Object.prototype.hasOwnProperty.call(SB_TABLES, sheetName)) return;
    if (!SB_DIRTY) SB_DIRTY = {};
    SB_DIRTY[sheetName] = true;
  } catch (e) {}
}

// คำสั่งบันทึกที่เขียนชีตโดยไม่ผ่าน invalidateSheetCache -> ส่งตารางเหล่านี้ไปทันทีเมื่อบันทึกสำเร็จ (18 ธ.ค. 2569)
// (ซ้ำกับที่ markDirty แล้วก็ไม่เป็นไร ส่งครั้งเดียว และ ws_merge ไม่เขียนแถวที่ไม่เปลี่ยน)
const SB_ACTION_TABLES = {
  addSubject: ["Subjects"],
  addSubjectsBulk: ["Subjects"],
  updateSubject: ["Subjects"],
  deleteSubject: ["Subjects"],
  savePt12Results: ["Pt12Results"],
  setGradingPeriod: ["GradingPeriods"],
  setGradingPeriodManualStatus: ["GradingPeriods"],
  submitFinalResults: ["FinalResults", "SemesterSubmissions"],
  withdrawFinalResults: ["FinalResults", "SemesterSubmissions"],
};

// action/result มาจาก doPost (ไม่ส่งมาก็ได้ = ส่งเฉพาะตารางที่ markDirty ไว้ เหมือนเดิม)
function SB_flushDirtyTables(action, result) {
  let names = [];
  try {
    names = SB_DIRTY ? Object.keys(SB_DIRTY) : [];
    SB_DIRTY = null;
    const extra = action && Object.prototype.hasOwnProperty.call(SB_ACTION_TABLES, action) ? SB_ACTION_TABLES[action] : null;
    if (extra && !(result && result.status === "error")) {
      extra.forEach((t) => {
        if (names.indexOf(t) === -1) names.push(t);
      });
    }
  } catch (e) {
    return;
  }
  names.forEach((t) => {
    let rows = null;
    try {
      rows = SB_readMainSheet_(t).rows; // อ่านชีตไม่ผ่าน (เช่นหัวคอลัมน์ผิด) = ปัญหาข้อมูล ไม่ใช่ Supabase ล่ม -> ข้ามตารางนี้
    } catch (e) {
      try { console.error("SupabaseSync flush read " + t + ": " + (e && e.message)); } catch (e2) {}
      SB_markStale_();
      return;
    }
    SB_tryPush_("table:" + t, () => SB_rpc_("ws_merge", { p_table: t, p_filter_col: null, p_filter_vals: null, p_rows: rows }));
  });
}

// upsertRows: แถวคะแนนตามลำดับ SB_SCORES_COLS (ค่าแบบในชีต), deleteIds: ScoreID ที่ลบ
function SB_pushScoreChanges(upsertRows, deleteIds) {
  try {
    upsertRows = upsertRows || [];
    deleteIds = deleteIds || [];
    if (!upsertRows.length && !deleteIds.length) return true;
  } catch (e) {
    return false;
  }
  return SB_tryPush_("scores", () => {
    const ups = upsertRows.map((r) => {
      const o = {};
      SB_SCORES_COLS.forEach((c, i) => (o[c] = SB_cellText_(r[i])));
      return o;
    });
    SB_rpc_("ws_score_apply", { p_upserts: ups, p_deletes: deleteIds.map((x) => String(x)) });
  });
}
