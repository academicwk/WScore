// =====================================================================
// W-Score ทางด่วน (ระยะ 2.3 — 18 ธ.ค. 2569)
// รันโค้ด Code.gs (รหัส.js) "ตัวจริง" ใน Node โดยให้ชีตเป็นสำเนาจาก Supabase (อ่านอย่างเดียว)
// - ตรรกะ/สิทธิ์/รูปแบบผลลัพธ์ = Code.gs ทุกตัวอักษร (ไม่ได้เขียนใหม่)
// - ข้อมูลที่ยังไม่ได้โหลด -> โยน NeedError แล้วตัวเรียก (fast.js) โหลดเพิ่มและรันใหม่
// - การเขียนใดๆ / บริการที่ไม่รองรับ -> โยน FallbackError -> หน้าเว็บกลับไปเรียก Apps Script
// =====================================================================
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");

// ทุกสัญญาณถูกจดไว้ใน CURRENT_SIGNALS ด้วย เผื่อโค้ด Code.gs มี try/catch กลืน error ไว้ (จะไม่ใช้ผลลัพธ์ที่ได้แบบนั้น)
let CURRENT_SIGNALS = null;
class NeedError extends Error {
  constructor(kind, arg) {
    super("NEED:" + kind + ":" + JSON.stringify(arg));
    this.need = { kind, arg };
    if (CURRENT_SIGNALS) CURRENT_SIGNALS.push(this);
  }
}
class FallbackError extends Error {
  constructor(reason) {
    super("FALLBACK:" + reason);
    this.fallback = reason;
    if (CURRENT_SIGNALS) CURRENT_SIGNALS.push(this);
  }
}

let COMPILED = null;
function codeScript() {
  if (COMPILED) return COMPILED;
  const file = path.join(__dirname, "..", "รหัส.js");
  const src = fs.readFileSync(file, "utf8");
  COMPILED = new vm.Script(
    src + "\n;this.__ws = { ACTION_ROLES: (typeof ACTION_ROLES !== 'undefined' ? ACTION_ROLES : null) };",
    { filename: "Code.gs" }
  );
  return COMPILED;
}

// ---------- แปลงข้อความใน Supabase กลับเป็นชนิดเดิมของชีต (ตาม _ColumnTypes) ----------
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
function restoreValue(text, types) {
  if (text === null || text === undefined) return "";
  if (text === "") return "";
  if (!types) return text;
  const hasNum = types.number, hasDate = types.date, hasBool = types.boolean, hasStr = types.string;
  if (hasDate && ISO_RE.test(text)) {
    const d = new Date(text);
    if (!isNaN(d.getTime())) return d;
  }
  if (hasBool && (text === "true" || text === "false")) return text === "true";
  if (hasNum) {
    const n = Number(text);
    if (!hasStr) return isNaN(n) ? text : n;
    if (!isNaN(n) && String(n) === text) return n;
  }
  return text;
}

function parseTypes(colTypesTable) {
  // { tbl: { col: {number:true,...} } }
  const out = {};
  if (!colTypesTable) return out;
  const ci = colTypesTable.cols;
  const iT = ci.indexOf("tbl"), iC = ci.indexOf("col"), iY = ci.indexOf("types");
  colTypesTable.rows.forEach((r) => {
    const t = r[iT], c = r[iC];
    out[t] = out[t] || {};
    const set = {};
    String(r[iY] || "").split(",").filter(Boolean).forEach((x) => (set[x] = true));
    out[t][c] = set;
  });
  return out;
}

// ตาราง Supabase -> ค่าแบบ getValues() ของชีต (แถวหัว + แถวข้อมูล)
// "_s" (ถ้ามี) = รายชื่อคอลัมน์ในแถวนั้นที่ในชีตเป็นข้อความ -> คืนเป็นข้อความตามเดิม ไม่แปลงชนิด
function tableToValues(name, table, typesByTable) {
  const types = typesByTable[name] || {};
  const sIdx = table.cols.indexOf("_s");
  const dataCols = table.cols.filter((c, i) => i !== sIdx);
  const header = dataCols.map((c) => c.replace(/__col\d+$/, ""));
  const values = [header];
  table.rows.forEach((r) => {
    const flags = sIdx >= 0 && r[sIdx] ? String(r[sIdx]).split(",") : null;
    const out = [];
    table.cols.forEach((c, i) => {
      if (i === sIdx) return;
      out.push(flags && flags.indexOf(c) !== -1 ? (r[i] === null || r[i] === undefined ? "" : r[i]) : restoreValue(r[i], types[c]));
    });
    values.push(out);
  });
  return values;
}

// ---------- ชีตแบบอ่านอย่างเดียว ----------
function readOnly(what) {
  return () => {
    throw new FallbackError("write:" + what);
  };
}
function makeSheet(name, values) {
  const width = values.length ? values[0].length : 0;
  const cell = (r, c) => {
    const row = values[r - 1];
    if (!row) return "";
    const v = row[c - 1];
    return v === undefined || v === null ? "" : v;
  };
  const sheet = {
    getName: () => name,
    getLastRow: () => values.length,
    getLastColumn: () => width,
    getMaxRows: () => Math.max(values.length, 1000),
    getMaxColumns: () => Math.max(width, 26),
    getDataRange: () => sheet.getRange(1, 1, Math.max(values.length, 1), Math.max(width, 1)),
    getRange: (r, c, nr, nc) => {
      if (typeof r === "string") throw new FallbackError("a1-range");
      nr = nr || 1;
      nc = nc || 1;
      const range = {
        getValue: () => cell(r, c),
        getValues: () => {
          const out = [];
          for (let i = 0; i < nr; i++) {
            const row = [];
            for (let j = 0; j < nc; j++) row.push(cell(r + i, c + j));
            out.push(row);
          }
          return out;
        },
        getDisplayValues: () => range.getValues().map((row) => row.map((v) => (v instanceof Date ? v.toString() : String(v)))),
        getNumRows: () => nr,
        getNumColumns: () => nc,
        getRow: () => r,
        getColumn: () => c,
      };
      ["setValue", "setValues", "clear", "clearContent", "setNumberFormat", "setFontWeight", "insertCheckboxes", "setBackground", "setNote", "merge"].forEach(
        (m) => (range[m] = readOnly("range." + m))
      );
      return range;
    },
    createTextFinder: () => {
      throw new FallbackError("textfinder");
    },
  };
  ["appendRow", "deleteRow", "deleteRows", "insertRowsAfter", "insertRowBefore", "insertRowAfter", "deleteColumns", "setFrozenRows", "clear", "clearContents", "hideSheet", "setName"].forEach(
    (m) => (sheet[m] = readOnly("sheet." + m))
  );
  return sheet;
}

// ---------- บริการของ Apps Script แบบจำลอง ----------
function makeServices(env) {
  const store = {};
  const cache = {
    get: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
    getAll: (ks) => {
      const o = {};
      ks.forEach((k) => {
        if (Object.prototype.hasOwnProperty.call(store, k)) o[k] = store[k];
      });
      return o;
    },
    put: (k, v) => {
      store[k] = String(v);
    },
    putAll: (o) => Object.keys(o).forEach((k) => (store[k] = String(o[k]))),
    remove: (k) => delete store[k],
    removeAll: (ks) => ks.forEach((k) => delete store[k]),
  };
  const mainSS = {
    getId: () => "MAIN",
    getSheetByName: (name) => {
      const t = env.tables[name];
      if (!t) throw new NeedError("table", name);
      if (!env.sheetMemo[name]) env.sheetMemo[name] = makeSheet(name, tableToValues(name, t, env.types));
      return env.sheetMemo[name];
    },
    getSheets: () => {
      throw new FallbackError("getSheets");
    },
    insertSheet: readOnly("insertSheet"),
    deleteSheet: readOnly("deleteSheet"),
  };
  const fallback = (what) => () => {
    throw new FallbackError(what);
  };
  return {
    SpreadsheetApp: {
      getActiveSpreadsheet: () => mainSS,
      openById: fallback("openById"),
      create: readOnly("create"),
      flush: () => {},
    },
    CacheService: { getScriptCache: () => cache, getUserCache: () => cache, getDocumentCache: () => cache },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: () => null,
        getProperties: () => ({}),
        setProperty: readOnly("setProperty"),
        deleteProperty: readOnly("deleteProperty"),
      }),
    },
    LockService: {
      getScriptLock: () => ({ tryLock: () => true, waitLock: () => {}, releaseLock: () => {}, hasLock: () => true }),
    },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      sleep: () => {},
      formatDate: (d, tz, fmt) => formatDate(d, tz, fmt),
      newBlob: fallback("newBlob"),
      gzip: fallback("gzip"),
      ungzip: fallback("ungzip"),
      base64Encode: (b) => Buffer.from(typeof b === "string" ? b : b).toString("base64"),
      base64Decode: (s) => Array.from(Buffer.from(s, "base64")),
      computeDigest: fallback("computeDigest"),
      DigestAlgorithm: {},
      Charset: {},
    },
    Logger: { log: () => {} },
    console: { log: () => {}, error: () => {}, warn: () => {}, info: () => {} },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: fallback("ContentService") },
    DriveApp: { getFolderById: fallback("DriveApp"), getFileById: fallback("DriveApp"), createFolder: fallback("DriveApp") },
    UrlFetchApp: { fetch: fallback("UrlFetchApp") },
    ScriptApp: { getOAuthToken: fallback("ScriptApp"), getProjectTriggers: () => [], newTrigger: fallback("ScriptApp") },
    Session: { getActiveUser: () => ({ getEmail: () => "" }), getScriptTimeZone: () => "Asia/Bangkok" },
    HtmlService: { createHtmlOutput: fallback("HtmlService") },
  };
}

// รูปแบบวันที่แบบ Java SimpleDateFormat ที่ใช้บ่อย (yyyy MM dd HH mm ss)
function formatDate(d, tz, fmt) {
  const parts = {};
  new Intl.DateTimeFormat("en-GB", {
    timeZone: tz || "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  }).formatToParts(d).forEach((p) => (parts[p.type] = p.value));
  if (parts.hour === "24") parts.hour = "00";
  return String(fmt)
    .replace(/yyyy/g, parts.year).replace(/MM/g, parts.month).replace(/dd/g, parts.day)
    .replace(/HH/g, parts.hour).replace(/mm/g, parts.minute).replace(/ss/g, parts.second)
    .replace(/(^|[^d])d(?!d)/g, (m, p) => p + String(Number(parts.day)))
    .replace(/(^|[^M])M(?!M)/g, (m, p) => p + String(Number(parts.month)))
    .replace(/(^|[^H])H(?!H)/g, (m, p) => p + String(Number(parts.hour)));
}

// ---------- รันหนึ่งคำขอ ----------
// env = { tables: {name: {v, cols, rows}}, scores: {classKey: rows} | null }
// คืน { result } หรือโยน NeedError / FallbackError
// เรียกแบบเดียวกับ switch ใน doPost ทุกตัวอักษร
const HANDLERS = {
  getDashboardData: (g, body) => g.handleGetDashboardData(body),
  getTeacherSubjectsPageData: (g, body) => g.handleGetTeacherSubjectsPageData(body.userId),
  getGradeEntryPageData: (g, body) => g.handleGetGradeEntryPageData(body),
  getGradingPeriodStatus: (g) => g.handleGetGradingPeriodStatus(),
  getHomeroomSummaryPageData: (g, body) => g.handleGetHomeroomSummaryPageData(body),
  getHomeroomStudentReportData: (g, body) => g.handleGetHomeroomStudentReportData(body),
  // ขยายรอบ 2 (18 ธ.ค. 2569): คำสั่งอ่านที่เหลือทั้งหมดที่หน้าเว็บใช้ (อาร์กิวเมนต์ตรงกับ switch ใน doPost)
  getAcademicYears: (g) => g.handleGetAcademicYears(),
  getSubjects: (g) => g.handleGetSubjects(),
  getStudents: (g) => g.handleGetStudents(),
  getClasses: (g) => g.handleGetClasses(),
  getClassesPageData: (g) => g.handleGetClassesPageData(),
  getEnrollmentsByClass: (g, body) => g.handleGetEnrollmentsByClass(body.classId),
  getEnrollmentsPageData: (g) => g.handleGetEnrollmentsPageData(),
  getEnrollmentStats: (g) => g.handleGetEnrollmentStats(),
  getAvailableStudents: (g, body) => g.handleGetAvailableStudents(body.academicYearId),
  getTeachingAssignmentsPageData: (g) => g.handleGetTeachingAssignmentsPageData(),
  getGradeSetup: (g, body) => g.handleGetGradeSetup(body),
  getFinalizePageData: (g, body) => g.handleGetFinalizePageData(body),
  getGradingPeriods: (g) => g.handleGetGradingPeriods(),
  getPt12PageData: (g, body) => g.handleGetPt12PageData(body),
  getPt06StudentReportData: (g, body) => g.handleGetPt06StudentReportData(body),
  getActivityResultsPageData: (g) => g.handleGetActivityResultsPageData(),
  getActivityResultMatrix: (g, body) => g.handleGetActivityResultMatrix(body),
  getDirectorReportData: (g, body) => g.handleGetDirectorReportData(body),
  getRegistrarTeacherProgressOverview: (g, body) => g.handleGetRegistrarTeacherProgressOverview(body),
  getTeacherProgressDetail: (g, body) => g.handleGetTeacherProgressDetail(body),
  getCurriculumPageData: (g, body) => g.handleGetCurriculumPageData(body), // หลักสูตรรายปี (19 ธ.ค. 2569)
  getHistoricalEntryPageData: (g, body) => g.handleGetHistoricalEntryPageData(body), // ผลการเรียนย้อนหลัง (19 ธ.ค. 2569)
  getHistoricalStudentPageData: (g, body) => g.handleGetHistoricalStudentPageData(body), // ผลย้อนหลังรายคน (19 ธ.ค. 2569)
  getPt01PageData: (g, body) => g.handleGetPt01PageData(body), // ออก ปถ.01 (20 ธ.ค. 2569)
  getPp1PageData: (g) => g.handleGetPp1PageData(), // ออก ปพ.1 (29 ธ.ค. 2569)
  getYearEvaluationPageData: (g) => g.handleGetYearEvaluationPageData(), // คุณลักษณะฯ/อ่านคิดเขียน (25 ธ.ค. 2569)
  getHomeroomEvaluationData: (g, body) => g.handleGetHomeroomEvaluationData(body), // ครูประจำชั้นดูผล (25 ธ.ค. 2569)
  getStudentCheckPageData: (g, body) => g.handleGetStudentCheckPageData(body), // ตรวจสอบข้อมูลนักเรียน (28 ธ.ค. 2569)
  getStudentDataRequests: (g) => g.handleGetStudentDataRequests(), // คำขอแก้ข้อมูลนักเรียน (28 ธ.ค. 2569)
  getStudentBulkFieldsData: (g) => g.handleGetStudentBulkFieldsData(), // กำหนดข้อมูลทั้งห้อง/ทั้งชั้น (28 ธ.ค. 2569)
};
// ปีการศึกษาปัจจุบัน + ภาคเรียนที่เปิด (ตรรกะเดียวกับต้น handleGetRegistrarTeacherProgressOverview) — คืน null ถ้าไม่แน่ใจ
function currentPeriodForScores(g) {
  try {
    const academicYears = g.getSheetData("AcademicYears");
    const currentYear =
      academicYears.find((y) => y.IsCurrent === true || String(y.IsCurrent).toUpperCase() === "TRUE") ||
      academicYears.slice().sort((a, b) => String(b.Year).localeCompare(String(a.Year)))[0];
    if (!currentYear) return null;
    const sem = g.getCurrentOpenSemester(currentYear.AcademicYearID);
    if (sem !== 1 && sem !== 2) return null;
    return { year: String(currentYear.AcademicYearID), sem };
  } catch (e) {
    if (e instanceof NeedError || e instanceof FallbackError) throw e;
    return null;
  }
}
const SCORE_COLS = ["ScoreID", "StudentID", "ClassID", "SubjectID", "AcademicYearID", "Semester", "ComponentID", "SubComponentID", "Score"];

function runAction(env, action, body) {
  if (!HANDLERS[action]) throw new FallbackError("action-not-supported");
  const signals = [];
  CURRENT_SIGNALS = signals;
  try {
    const result = runActionInner(env, action, body);
    if (signals.length) throw signals[0]; // มีการขอข้อมูล/ทางสำรองระหว่างรัน แม้ถูกกลืนด้วย try/catch -> ไม่ใช้ผลนี้
    return result;
  } finally {
    CURRENT_SIGNALS = null;
  }
}

function runActionInner(env, action, body) {
  const types = parseTypes(env.tables._ColumnTypes);
  const runEnv = { tables: env.tables, types, sheetMemo: {} };
  const ctx = makeServices(runEnv);
  ctx.Date = Date;
  vm.createContext(ctx);
  codeScript().runInContext(ctx, { timeout: 8000 });
  const g = ctx;

  // getCachedSheetData: จำลองผลแบบ "แคชเจอ" ของ Apps Script (ข้อมูลผ่าน JSON -> วันที่กลายเป็นข้อความ, ชีตใหญ่เก็บวันที่ไว้)
  g.getCachedSheetData = function (sheetName) {
    const data = g.getSheetData(sheetName);
    const json = JSON.stringify(data);
    if (json.length < 95000) return JSON.parse(json);
    return data.map((o) => {
      const x = {};
      Object.keys(o).forEach((k) => (x[k] = o[k] instanceof Date ? new Date(o[k].getTime()) : o[k]));
      return x;
    });
  };
  // คะแนนเฉพาะห้อง: ผู้เรียกกรองตามห้องอยู่แล้ว (ตามคำอธิบายใน Code.gs) -> คืนเฉพาะแถวของห้องที่ขอ
  g.getScoresColumnsForClasses = function (classIds, columnNames) {
    const ids = Array.from(new Set(classIds.map(String))).sort();
    const key = ids.join("|") + "#" + columnNames.join(",");
    if (!env.scores || !Object.prototype.hasOwnProperty.call(env.scores, key)) throw new NeedError("scores", { ids, cols: columnNames.slice(), key });
    return scoresTableToObjects(env.scores[key], columnNames, runEnv.types.StudentScores || {});
  };
  function scoresTableToObjects(t, columnNames, types) {
    const idx = columnNames.map((c) => {
      const i = t.cols.indexOf(c);
      if (i === -1) throw new FallbackError("score-col:" + c);
      return i;
    });
    const out = [];
    t.rows.forEach((r) => {
      const obj = {};
      let has = false;
      columnNames.forEach((c, k) => {
        const v = restoreValue(r[idx[k]], types[c]);
        obj[c] = v;
        if (v !== "" && v !== null) has = true;
      });
      if (has) out.push(obj);
    });
    return out;
  }
  // คะแนนตามเงื่อนไข (เทียบแบบข้อความ เหมือน getStudentScoresWhere) — แถวครบทุกคอลัมน์ เรียงตาม ScoreID
  g.getStudentScoresWhere = function (criteria, countOnly) {
    const crit = {};
    Object.keys(criteria || {}).forEach((k) => {
      if (SCORE_COLS.indexOf(k) === -1) throw new FallbackError("score-criteria:" + k);
      crit[k] = String(criteria[k]);
    });
    const key = "where:" + JSON.stringify(Object.keys(crit).sort().map((k) => [k, crit[k]]));
    if (!env.scores || !Object.prototype.hasOwnProperty.call(env.scores, key)) throw new NeedError("scoresWhere", { criteria: crit, key });
    const t = env.scores[key];
    if (countOnly) return t.rows.length;
    const types = runEnv.types.StudentScores || {};
    return t.rows.map((r) => {
      const obj = {};
      SCORE_COLS.forEach((c, i) => (obj[c] = restoreValue(r[i], types[c])));
      return obj;
    });
  };
  // คะแนนทั้งโรงเรียนแบบเลือกคอลัมน์ (ผู้เรียกเดียวคือหน้าความคืบหน้าครู ซึ่งกรองเฉพาะห้องในชีต Classes อยู่แล้ว)
  // -> ขอเฉพาะแถวของทุกห้องในชีต Classes (แถวคะแนนของห้องที่ไม่มีในชีต Classes ถูกผู้เรียกทิ้งอยู่แล้ว)
  const origGetSheetColumnsData = g.getSheetColumnsData;
  g.getSheetColumnsData = function (sheetName, columnNames) {
    if (sheetName !== "StudentScores") return origGetSheetColumnsData(sheetName, columnNames);
    const ids = g.getSheetData("Classes").map((c) => String(c.ClassID));
    // ผู้เรียก (handleGetRegistrarTeacherProgressOverview) กรองต่อด้วยปีการศึกษาปัจจุบัน + ภาคเรียนที่เปิดอยู่
    // -> ขอจากฐานข้อมูลเฉพาะแถวที่ปี/ภาคอาจตรง (ชุดใหญ่กว่าเสมอ ผู้เรียกกรองซ้ำแบบเดิม) หาไม่ได้ = ขอทั้งหมดเหมือนเดิม
    const period = currentPeriodForScores(g);
    if (!period) return g.getScoresColumnsForClasses(ids, columnNames);
    const sortedIds = Array.from(new Set(ids)).sort();
    const key = "period:" + period.year + "|" + period.sem + "|" + sortedIds.join("|") + "#" + columnNames.join(",");
    if (!env.scores || !Object.prototype.hasOwnProperty.call(env.scores, key)) {
      throw new NeedError("scores", { ids: sortedIds, cols: columnNames.slice(), key, year: period.year, sem: period.sem });
    }
    return scoresTableToObjects(env.scores[key], columnNames, runEnv.types.StudentScores || {});
  };
  ["getAllScoreStores", "getScoreStoresForCriteria", "openScoreStore", "getStudentScoresWhereInStore"].forEach((fn) => {
    g[fn] = () => {
      throw new FallbackError("scores:" + fn);
    };
  });

  // ด่านเดียวกับ doPost (ยกเว้น session ที่ fast.js ตรวจแล้ว)
  if (g.containsHtmlTag(body, 0)) {
    return {
      status: "error",
      message: "ข้อมูลมีอักขระที่ไม่อนุญาต (แท็ก HTML เช่น <script>) กรุณาตรวจสอบและลบออกก่อนบันทึก",
    };
  }
  const roles = g.__ws.ACTION_ROLES ? g.__ws.ACTION_ROLES[action] : null;
  if (roles && !g.hasAnyRole(body.userId, roles)) {
    return { status: "error", message: "คุณไม่มีสิทธิ์ใช้งานฟังก์ชันนี้" };
  }
  return HANDLERS[action](g, body);
}

module.exports = { runAction, NeedError, FallbackError, restoreValue, tableToValues, parseTypes, formatDate, HANDLERS };
