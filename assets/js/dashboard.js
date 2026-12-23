/**
 * W-Score : Main Dashboard Content
 * แสดงผล Summary Cards / Progress & Charts / Quick Actions ตาม Role ปัจจุบัน
 */

document.addEventListener("DOMContentLoaded", function () {
  const userData = JSON.parse(sessionStorage.getItem("wscore_user") || "null");
  const currentRole =
    sessionStorage.getItem("wscore_current_role") || "SUBJECT_TEACHER";

  if (!userData) return;

  // นายทะเบียน/ผู้ช่วยนายทะเบียน: หน้าแรกเป็นคนละแบบ เน้นกำกับติดตามความคืบหน้าการบันทึกคะแนนของครูประจำวิชาทุกคน (อ่านอย่างเดียว)
  // แทนที่การ์ด/เมนูลัดแบบเดิมทั้งหมด จึงไม่เรียก fetchDashboardData/renderDashboard ทั่วไป — 5 ต.ค. 2569
  if (currentRole === "REGISTRAR") {
    initRegistrarProgressDashboard();
    return;
  }

  // ผู้ช่วยนายทะเบียน: ใช้ได้เฉพาะเมนู "เอกสารทางการศึกษา" จึงไม่แสดงหน้ากำกับติดตามคะแนน แสดงทางลัดไปเมนูที่ใช้ได้แทน — 20 ธ.ค. 2569
  if (currentRole === "ASSISTANT_REGISTRAR") {
    renderAssistantRegistrarHome(userData);
    return;
  }

  // ครูประจำชั้น: เรียกสรุป GPA/ร้อยละห้องขนานกับข้อมูลหน้าหลัก (ไม่ต้องรอกัน) — 23 ธ.ค. 2569
  const hrSummaryPromise =
    currentRole === "HOMEROOM_TEACHER" ? callApi("getHomeroomSummaryPageData", { userId: userData.userId }) : null;
  if (hrSummaryPromise) hrSummaryPromise.catch(() => {});

  fetchDashboardData(currentRole, userData.userId).then((data) => {
    renderDashboard(currentRole, data, hrSummaryPromise);
  });
});

async function fetchDashboardData(role, userId) {
  const result = await callApi("getDashboardData", { role, userId });
  if (result.status !== "success") {
    return { cards: [], progress: [], quickActions: [], subjects: [], loadError: result.message || true };
  }
  return result.data;
}

function progressBarHtml(label, percent) {
  return `
    <div>
      <div class="flex items-center justify-between text-xs text-gray-500 mb-1">
        <span>${label}</span><span>${percent}%</span>
      </div>
      <div class="w-full bg-gray-100 rounded-full h-2">
        <div class="bg-wprimary h-2 rounded-full" style="width:${percent}%"></div>
      </div>
    </div>`;
}

// ชุดสีสำหรับแยกแต่ละรายวิชาให้เห็นชัดในแถวความคืบหน้า (วนซ้ำได้ถ้ามีวิชาเกินจำนวนสี)
const SUBJECT_COLOR_PALETTE = [
  { border: "border-sky-300", text: "text-sky-700", bg: "bg-sky-50", bar: "bg-sky-500" },
  { border: "border-emerald-300", text: "text-emerald-700", bg: "bg-emerald-50", bar: "bg-emerald-500" },
  { border: "border-amber-300", text: "text-amber-700", bg: "bg-amber-50", bar: "bg-amber-500" },
  { border: "border-rose-300", text: "text-rose-700", bg: "bg-rose-50", bar: "bg-rose-500" },
  { border: "border-violet-300", text: "text-violet-700", bg: "bg-violet-50", bar: "bg-violet-500" },
  { border: "border-cyan-300", text: "text-cyan-700", bg: "bg-cyan-50", bar: "bg-cyan-500" },
  { border: "border-lime-300", text: "text-lime-700", bg: "bg-lime-50", bar: "bg-lime-500" },
  { border: "border-fuchsia-300", text: "text-fuchsia-700", bg: "bg-fuchsia-50", bar: "bg-fuchsia-500" },
];

// สร้างตารางสี subjectId -> สี โดยเรียงตามลำดับที่เจอครั้งแรก เพื่อให้สีของแต่ละวิชาคงที่เหมือนกันทั้ง 2 ภาคเรียน
function buildSubjectColorMap(progress) {
  const map = {};
  let nextIndex = 0;
  progress.forEach((p) => {
    const key = String(p.subjectId);
    if (!(key in map)) {
      map[key] = SUBJECT_COLOR_PALETTE[nextIndex % SUBJECT_COLOR_PALETTE.length];
      nextIndex++;
    }
  });
  return map;
}

function miniProgressBarHtml(label, percent, color) {
  return `
    <div class="flex items-center gap-1.5">
      <span class="text-[11px] text-gray-500 whitespace-nowrap">${label}</span>
      <div class="flex-1 bg-gray-100 rounded-full h-1.5">
        <div class="${color.bar} h-1.5 rounded-full" style="width:${percent}%"></div>
      </div>
      <span class="text-[11px] text-gray-500 w-8 text-right shrink-0">${percent}%</span>
    </div>`;
}

// การ์ดย่อย (chip) 1 ใบ ต่อ 1 วิชา/ห้อง แสดงเฉพาะภาคเรียนที่ระบุ
function progressChipHtml(p, componentsKey, colorMap) {
  const components = p[componentsKey];
  if (!components || components.length === 0) return "";
  const color = colorMap[String(p.subjectId)];

  const bars = components
    .map((c) => {
      const label = c.componentType === "ปลายภาค" ? "สอบปลายภาค" : c.componentName;
      return miniProgressBarHtml(label, c.percent, color);
    })
    .join("");

  // สถานะการส่งผลการเรียนแยกอิสระตามภาคเรียนที่ chip นี้กำลังแสดง (ไม่ใช่รวมทั้งปี)
  const isSubmitted = componentsKey === "semester1Components" ? p.isSubmittedSem1 : p.isSubmittedSem2;
  const submitStatusHtml = isSubmitted
    ? '<span class="text-[11px] text-green-600 font-medium whitespace-nowrap"><i class="fa-solid fa-circle-check mr-1"></i>ส่งผลการเรียนแล้ว</span>'
    : '<span class="text-[11px] text-gray-400 whitespace-nowrap"><i class="fa-regular fa-circle mr-1"></i>ยังไม่ส่งผลการเรียน</span>';

  return `
    <div class="rounded-lg border ${color.border} ${color.bg} p-2.5 w-full">
      <div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-1.5">
        <span class="text-xs font-semibold ${color.text}">${p.label}</span>
        ${submitStatusHtml}
      </div>
      <div class="space-y-1">${bars}</div>
    </div>`;
}

// คอลัมน์ความคืบหน้า 1 ภาคเรียน รวมทุกวิชา/ห้องที่สอน (ต่างวิชา = ต่างสี) วางซ้าย-ขวาคู่กับอีกภาคเรียน
function semesterProgressColumnHtml(semesterLabel, progress, componentsKey, colorMap) {
  const chips = progress.map((p) => progressChipHtml(p, componentsKey, colorMap)).join("");
  const bodyHtml = chips.trim()
    ? `<div class="flex flex-col gap-2">${chips}</div>`
    : `<div class="text-xs text-gray-400">ยังไม่ได้ตั้งค่าช่องเก็บคะแนนของภาคเรียนนี้</div>`;

  return `
    <div>
      <p class="text-xs font-semibold text-gray-400 mb-2">${semesterLabel}</p>
      ${bodyHtml}
    </div>`;
}

// ป้ายสถานะการส่งคะแนนรายภาคเรียนของรายวิชา (แสดงในรายการรายวิชาของครูประจำชั้น)
function semesterBadgeHtml(label, submitted) {
  return submitted
    ? `<span class="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-green-50 text-green-700"><i class="fa-solid fa-circle-check"></i>${label} ส่งแล้ว</span>`
    : `<span class="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-amber-50 text-amber-700"><i class="fa-solid fa-hourglass-half"></i>${label} ยังไม่ส่ง</span>`;
}

function submissionStatusHtml(classes) {
  if (!Array.isArray(classes) || classes.length === 0) return "";
  const showClass = classes.length > 1;
  return classes
    .map(
      (c) => `
        <div class="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1.5">
          ${showClass ? `<span class="text-xs text-gray-500">ห้อง ${escapeHtmlText(c.label)}</span>` : ""}
          ${semesterBadgeHtml("ภาค 1", c.sem1)}
          ${semesterBadgeHtml("ภาค 2", c.sem2)}
          ${c.teachers ? `<span class="text-xs text-gray-400"><i class="fa-solid fa-chalkboard-user mr-1"></i>${escapeHtmlText(c.teachers)}</span>` : ""}
        </div>`
    )
    .join("");
}

function escapeHtmlText(v) {
  return String(v == null ? "" : v).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

// รายการชื่อรายวิชาที่ลงทะเบียนเรียนทั้งหมดของห้อง (data.subjects) แสดงเฉพาะกรณีมีข้อมูลส่งมา (ปัจจุบันมีเฉพาะ HOMEROOM_TEACHER)
// เรียงลำดับมาจาก backend แล้ว (ตามกลุ่มสาระ) ฝั่งนี้แค่ใส่หัวข้อกลุ่มสาระคั่นเมื่อกลุ่มเปลี่ยน
function subjectListSectionHtml(subjects) {
  if (!Array.isArray(subjects) || subjects.length === 0) return "";

  let currentGroup = null;
  let rowsHtml = "";
  subjects.forEach((s) => {
    const groupLabel = s.subjectGroup || (s.subjectType === "กิจกรรมพัฒนาผู้เรียน" ? "กิจกรรมพัฒนาผู้เรียน" : "อื่นๆ");
    if (groupLabel !== currentGroup) {
      currentGroup = groupLabel;
      rowsHtml += `<p class="text-xs font-semibold text-wprimary mt-3 first:mt-0">${groupLabel}</p>`;
    }
    rowsHtml += `
      <div class="py-2 border-b border-gray-50 last:border-0">
        <div class="flex items-center justify-between gap-3">
          <span class="text-sm text-gray-700">${s.subjectId} ${s.subjectName}</span>
          <span class="text-xs text-gray-400 whitespace-nowrap">${s.subjectType}</span>
        </div>
        ${submissionStatusHtml(s.classes)}
      </div>`;
  });

  return `
    <div class="bg-white rounded-xl shadow p-5 mb-6">
      <h2 class="text-sm font-semibold text-wsecondary mb-3">
        <i class="fa-solid fa-book mr-1.5 text-wprimary"></i>รายวิชาที่ลงทะเบียนเรียน
      </h2>
      <div>${rowsHtml}</div>
    </div>`;
}

/* =========================================================================================
 * หน้าหลักครูประจำชั้น (23 ธ.ค. 2569) แบ่ง 2 ฝั่ง
 *   ซ้าย = นักเรียนในห้อง (การ์ดสรุปสถานะ/เพศ + รายชื่อ)   ขวา = รายวิชา (GPA, ร้อยละ, สัดส่วนการส่งผล + ตารางรายวิชา)
 * ข้อมูลหลักมาจาก getDashboardData (เร็ว) ส่วน GPA/ร้อยละห้องมาจาก getHomeroomSummaryPageData ที่เรียกขนานกัน
 * (ถ้ายังโหลดไม่เสร็จแสดง "กำลังคำนวณ" เฉพาะการ์ดนั้น ไม่ให้ทั้งหน้ารอ)
 * สถานะการส่งผลรายวิชา: ส่งแล้ว = ครูกดส่งผลการเรียนแล้ว / กำลังส่ง = ตั้งช่องเก็บคะแนนแล้วแต่ยังไม่กดส่ง / ยังไม่ส่ง = ยังไม่ทำอะไร
 * ===========================================================================================*/
const HR_STATE = { data: null, classId: null, summaryByClass: {} };

// สถานะการส่ง (เกณฑ์เดียวกับแดชบอร์ดนายทะเบียน): ส่งแล้ว = ครูกดส่งผลการเรียนแล้ว / กำลังส่ง = มีคะแนนที่กรอกแล้วแต่ยังไม่กดส่ง / ยังไม่ส่ง = ยังไม่เริ่มกรอก
function hrSubmitState(done, scoreStatus) {
  return done ? "done" : scoreStatus === "in_progress" || scoreStatus === "complete" ? "doing" : "none";
}

function hrPill(state) {
  if (state === "done")
    return `<span class="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full bg-green-50 text-green-700 whitespace-nowrap"><i class="fa-solid fa-paper-plane"></i>ส่งแล้ว</span>`;
  if (state === "doing")
    return `<span class="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 whitespace-nowrap"><i class="fa-solid fa-spinner"></i>กำลังส่ง</span>`;
  return `<span class="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full bg-red-50 text-red-700 whitespace-nowrap"><i class="fa-solid fa-circle-xmark"></i>ยังไม่ส่ง</span>`;
}

function hrStatusPill(status) {
  const t = String(status || "");
  let cls = "bg-gray-100 text-gray-800";
  if (t === "กำลังศึกษา") cls = "bg-green-100 text-green-900";
  else if (t === "ขาดเรียนนาน") cls = "bg-violet-100 text-violet-900";
  else if (t.indexOf("ย้าย") !== -1) cls = "bg-amber-100 text-amber-900";
  else if (t.indexOf("พ้น") !== -1) cls = "bg-rose-100 text-rose-900";
  else if (t === "จบ" || t.indexOf("จบ") !== -1) cls = "bg-sky-100 text-sky-900";
  return `<span class="inline-flex text-xs font-semibold px-2.5 py-0.5 rounded-full whitespace-nowrap ${cls}">${escapeHtmlText(t || "-")}</span>`;
}

const HR_STATUS_BAR_COLORS = { "กำลังศึกษา": "#268244", "ขาดเรียนนาน": "#7C3AED", "ย้าย": "#D97706", "พ้นสภาพ": "#E11D48", "จบ": "#0284C7" };
function hrStatusColor(status) {
  const t = String(status || "");
  const key = Object.keys(HR_STATUS_BAR_COLORS).find((k) => t === k || (k !== "กำลังศึกษา" && t.indexOf(k) !== -1));
  return key ? HR_STATUS_BAR_COLORS[key] : "#9CA3AF";
}

// แถบสัดส่วน + คำอธิบายใต้แถบ  parts = [{label, value, color}]
function hrSegmentHtml(parts) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  const bar =
    total > 0
      ? parts
          .filter((p) => p.value > 0)
          .map((p) => `<div style="width:${((p.value * 100) / total).toFixed(2)}%;background:${p.color};height:12px"></div>`)
          .join("")
      : "";
  const legend = parts
    .map(
      (p) => `
      <span class="inline-flex items-center gap-1.5 text-sm text-gray-600 whitespace-nowrap">
        <span class="inline-block w-2.5 h-2.5 rounded-sm" style="background:${p.color}"></span>${escapeHtmlText(p.label)}
        <b class="text-wsecondary">${p.value}</b>
      </span>`
    )
    .join("");
  return `
    <div class="flex rounded-full overflow-hidden bg-gray-200" style="height:12px">${bar}</div>
    <div class="flex flex-wrap gap-x-4 gap-y-1 mt-2.5">${legend}</div>`;
}

function hrCard(title, bodyHtml, extraCls) {
  return `
    <div class="bg-white rounded-xl shadow overflow-hidden flex flex-col ${extraCls || ""}">
      <div class="bg-wsecondary text-white px-4 py-2.5 text-sm font-semibold">${title}</div>
      <div class="p-4 flex flex-col gap-3 flex-1">${bodyHtml}</div>
    </div>`;
}

function hrBig(valueHtml, unit) {
  return `<p class="text-4xl font-bold text-wsecondary leading-none">${valueHtml}${unit ? ` <span class="text-base font-medium text-gray-500">${unit}</span>` : ""}</p>`;
}

function hrPctBar(label, value) {
  const has = value !== null && value !== undefined && !isNaN(Number(value));
  const v = has ? Math.max(0, Math.min(100, Number(value))) : 0;
  return `
    <div class="flex items-center gap-3 text-sm text-gray-600">
      <span class="w-16 shrink-0">${label}</span>
      <div class="flex-1 bg-gray-200 rounded-full" style="height:12px"><div class="rounded-full" style="height:12px;width:${v}%;background:#268244"></div></div>
      <b class="w-14 text-right text-wsecondary">${has ? Number(value).toFixed(2) : "-"}</b>
    </div>`;
}

function hrSelectedStudents() {
  const all = HR_STATE.data.students || [];
  return all.filter((s) => String(s.classId) === String(HR_STATE.classId));
}

function hrSelectedSubjects() {
  // วิชา x ห้องที่เลือก (ตามลำดับที่ backend ส่งมา)
  const rows = [];
  (HR_STATE.data.subjects || []).forEach((s) => {
    const c = (s.classes || []).find((x) => String(x.classId) === String(HR_STATE.classId));
    if (c) rows.push({ subjectId: s.subjectId, subjectName: s.subjectName, teachers: c.teachers, s1: hrSubmitState(c.sem1, c.status1), s2: hrSubmitState(c.sem2, c.status2) });
  });
  return rows;
}

function hrStudentCardHtml(students) {
  // ตัวเลขใหญ่และเพศ นับเฉพาะนักเรียนที่กำลังเรียน (กำลังศึกษา + ขาดเรียนนาน) ส่วนสถานะแสดงครบทุกสถานะ แม้จำนวนเป็น 0
  const active = students.filter((s) => s.isActive);
  const male = active.filter((s) => s.gender === "ชาย").length;
  const female = active.filter((s) => s.gender === "หญิง").length;
  const other = active.length - male - female;
  const genderParts = [
    { label: "ชาย", value: male, color: "#121363" },
    { label: "หญิง", value: female, color: "#E879A9" },
  ];
  if (other > 0) genderParts.push({ label: "ไม่ระบุเพศ", value: other, color: "#9CA3AF" });

  const baseStatuses = ["กำลังศึกษา", "ขาดเรียนนาน", "ย้าย", "พ้นสภาพ", "จบ"];
  const counts = {};
  baseStatuses.forEach((k) => (counts[k] = 0));
  students.forEach((s) => {
    const k = s.status || "ไม่ระบุสถานะ";
    counts[k] = (counts[k] || 0) + 1;
  });
  const statusKeys = baseStatuses.concat(Object.keys(counts).filter((k) => baseStatuses.indexOf(k) === -1));
  const statusParts = statusKeys.map((k) => ({ label: k, value: counts[k], color: hrStatusColor(k) }));

  return hrCard(
    "นักเรียนในห้อง",
    `${hrBig(String(active.length), "คน")}
     <div>${hrSegmentHtml(genderParts)}</div>
     <div class="border-t border-gray-100 pt-3"><p class="text-xs font-semibold text-gray-500 mb-1.5">สถานะนักเรียนทั้งหมด ${students.length} คน</p>${hrSegmentHtml(statusParts)}</div>`
  );
}

function hrStudentListHtml(students) {
  const cols = "grid-template-columns:44px 84px minmax(0,1fr) 108px";
  const rows = students
    .map(
      (s) => `
      <div class="grid items-center gap-x-3 py-2 border-t border-gray-100 text-sm text-gray-600" style="${cols}">
        <span class="text-center">${s.studentNumber || "-"}</span>
        <span>${escapeHtmlText(s.studentId)}</span>
        <b class="text-wsecondary font-semibold">${escapeHtmlText(s.fullName)}</b>
        <span>${hrStatusPill(s.status)}</span>
      </div>`
    )
    .join("");
  return `
    <div class="bg-white rounded-xl shadow p-4">
      <h2 class="text-base font-bold text-wsecondary mb-2"><i class="fa-solid fa-list-ol mr-1.5 text-wprimary"></i>รายชื่อนักเรียน</h2>
      <div>
        <div class="grid gap-x-3 pb-2 border-b-2 border-wsecondary text-xs font-semibold text-gray-600" style="${cols}">
          <span class="text-center">เลขที่</span><span>เลขประจำตัว</span><span>ชื่อ-สกุล</span><span>สถานะ</span>
        </div>
        <div style="max-height:620px;overflow-y:auto">${rows || '<p class="text-sm text-gray-400 py-6 text-center">ยังไม่มีนักเรียนในห้อง</p>'}</div>
      </div>
    </div>`;
}

function hrSubjectSummaryHtml(rows) {
  const count = (key, st) => rows.filter((r) => r[key] === st).length;
  const part = (key) => [
    { label: "ส่งแล้ว", value: count(key, "done"), color: "#16A34A" },
    { label: "กำลังส่ง", value: count(key, "doing"), color: "#D97706" },
    { label: "ยังไม่ส่ง", value: count(key, "none"), color: "#DC2626" },
  ];
  return hrCard(
    "รายวิชาและการส่งผลการเรียน",
    `${hrBig(String(rows.length), "รายวิชา")}
     <div class="grid gap-4" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr))">
       <div><p class="text-xs font-semibold text-gray-500 mb-1.5">ภาคเรียนที่ 1</p>${hrSegmentHtml(part("s1"))}</div>
       <div><p class="text-xs font-semibold text-gray-500 mb-1.5">ภาคเรียนที่ 2</p>${hrSegmentHtml(part("s2"))}</div>
     </div>`,
    "md:col-span-2"
  );
}

function hrScoreCardsHtml() {
  // ช่อง GPA/ร้อยละ จะถูกเติมทีหลังเมื่อ getHomeroomSummaryPageData ตอบกลับ (id = hr-gpa-card / hr-pct-card)
  return `
    ${hrCard("GPA ห้อง", `<div id="hr-gpa-card">${hrBig('<span class="text-gray-300">...</span>', "")}<p class="text-xs text-gray-500 mt-2">กำลังคำนวณ</p></div>`)}
    ${hrCard("คะแนนเฉลี่ยร้อยละของห้อง", `<div id="hr-pct-card" class="flex flex-col gap-3"><p class="text-xs text-gray-500">กำลังคำนวณ</p></div>`)}`;
}

function hrSubjectTableHtml(rows) {
  const cols = "grid-template-columns:minmax(0,1fr) minmax(0,120px) 88px 88px";
  const body = rows
    .map(
      (r) => `
      <div class="grid items-center gap-x-3 py-2.5 border-t border-gray-100 text-sm text-gray-600" style="${cols}">
        <div class="min-w-0">
          <span class="inline-block text-[11px] leading-4 font-semibold px-1.5 rounded bg-indigo-50 text-indigo-800 mb-0.5">${escapeHtmlText(r.subjectId)}</span>
          <b class="block text-wsecondary leading-snug">${escapeHtmlText(r.subjectName)}</b>
        </div>
        <span class="min-w-0 break-words">${r.teachers ? escapeHtmlText(r.teachers) : "-"}</span>
        <span>${hrPill(r.s1)}</span>
        <span>${hrPill(r.s2)}</span>
      </div>`
    )
    .join("");
  return `
    <div class="bg-white rounded-xl shadow p-4">
      <h2 class="text-base font-bold text-wsecondary mb-2"><i class="fa-solid fa-book mr-1.5 text-wprimary"></i>รายวิชาที่ลงทะเบียน</h2>
      <div>
        <div class="grid gap-x-3 pb-2 border-b-2 border-wsecondary text-xs font-semibold text-gray-600" style="${cols}">
          <span>รายวิชา</span><span>ครูผู้สอน</span><span>ภาคเรียนที่ 1</span><span>ภาคเรียนที่ 2</span>
        </div>
        ${body || '<p class="text-sm text-gray-400 py-6 text-center">ยังไม่มีรายวิชา</p>'}
      </div>
    </div>`;
}

function hrFillScoreCards(summaryResult) {
  const gpaEl = document.getElementById("hr-gpa-card");
  const pctEl = document.getElementById("hr-pct-card");
  if (!gpaEl || !pctEl) return;
  const avg = summaryResult && summaryResult.status === "success" && summaryResult.data ? summaryResult.data.classAverage : null;
  if (!avg) {
    gpaEl.innerHTML = `${hrBig("-", "")}<p class="text-xs text-gray-500 mt-2">ยังไม่มีข้อมูล</p>`;
    pctEl.innerHTML = `<p class="text-xs text-gray-500">ยังไม่มีข้อมูล</p>`;
    return;
  }
  const g = avg.gpax;
  gpaEl.innerHTML = `${hrBig(g === null || g === undefined ? "-" : Number(g).toFixed(2), "")}`;
  const p = avg.percent || {};
  pctEl.innerHTML = `${hrPctBar("รวมทั้งปี", p.year)}${hrPctBar("ภาคเรียน 1", p.sem1)}${hrPctBar("ภาคเรียน 2", p.sem2)}`;
}

function hrLoadSummary(classId, firstPromise) {
  const key = String(classId);
  if (HR_STATE.summaryByClass[key]) {
    hrFillScoreCards(HR_STATE.summaryByClass[key]);
    return;
  }
  const userData = JSON.parse(sessionStorage.getItem("wscore_user") || "null");
  const p = firstPromise || callApi("getHomeroomSummaryPageData", { userId: userData && userData.userId, classId: classId });
  p.then((r) => {
    // ผลของห้องอื่นที่ครูเปลี่ยนไปแล้ว ไม่เอามาทับ
    HR_STATE.summaryByClass[key] = r;
    if (String(HR_STATE.classId) === key) hrFillScoreCards(r);
  }).catch(() => {
    if (String(HR_STATE.classId) === key) hrFillScoreCards(null);
  });
}

function hrRender(container, firstSummaryPromise) {
  const data = HR_STATE.data;
  const options = Array.isArray(data.classOptions) ? data.classOptions : [];
  const students = hrSelectedStudents();
  const subjectRows = hrSelectedSubjects();
  const selectHtml =
    options.length > 1
      ? `<div class="flex items-center gap-2 mb-4 text-sm text-gray-600">ห้องที่ดูแล
           <select id="hr-class-select" class="border border-gray-300 rounded-lg px-3 py-2 bg-white font-semibold text-wsecondary">
             ${options.map((o) => `<option value="${escapeHtmlText(o.classId)}" ${String(o.classId) === String(HR_STATE.classId) ? "selected" : ""}>${escapeHtmlText(o.label)}</option>`).join("")}
           </select></div>`
      : "";

  container.innerHTML = `
    ${selectHtml}
    <div class="grid gap-4 lg:grid-cols-2">
      <div class="flex flex-col gap-4 min-w-0">
        ${hrStudentCardHtml(students)}
        ${hrStudentListHtml(students)}
      </div>
      <div class="flex flex-col gap-4 min-w-0">
        <div class="grid gap-4 md:grid-cols-2">
          ${hrScoreCardsHtml()}
          ${hrSubjectSummaryHtml(subjectRows)}
        </div>
        ${hrSubjectTableHtml(subjectRows)}
      </div>
    </div>`;

  const sel = document.getElementById("hr-class-select");
  if (sel) {
    sel.addEventListener("change", function () {
      HR_STATE.classId = sel.value;
      hrRender(container, null);
    });
  }
  hrLoadSummary(HR_STATE.classId, firstSummaryPromise);
}

function renderHomeroomDashboard(container, data, firstSummaryPromise) {
  HR_STATE.data = data;
  const options = Array.isArray(data.classOptions) ? data.classOptions : [];
  HR_STATE.classId = options.length > 0 ? options[0].classId : (data.subjects[0].classes[0] || {}).classId;
  // ผลสรุปที่เรียกล่วงหน้าเป็นของห้องแรกเท่านั้น (ห้องอื่นเรียกใหม่ตอนเลือก)
  hrRender(container, firstSummaryPromise);
}

function renderDashboard(role, data, hrSummaryPromise) {
  const container = document.getElementById("dashboard-content");

  if (role === "SUBJECT_TEACHER") {
    renderSubjectDashboard(container, data);
    return;
  }

  // ครูประจำชั้น (ประถม) ที่มีรายวิชา: ใช้หน้าตาแบบใหม่ (Dashboard + Card รายวิชา) — ที่เหลือใช้แบบเดิม
  if (role === "HOMEROOM_TEACHER" && Array.isArray(data.subjects) && data.subjects.length > 0) {
    renderHomeroomDashboard(container, data, hrSummaryPromise || null);
    return;
  }

  const cardsHtml = data.cards
    .map((c) => {
      const hasSubjectList = Array.isArray(c.subjectList) && c.subjectList.length > 0;

      const bodyHtml = hasSubjectList
        ? `
        <p class="text-xs text-gray-500 mb-1">${c.label}</p>
        <div class="space-y-1.5">
          ${c.subjectList
            .map(
              (s) => `
            <div>
              <p class="text-sm font-bold text-wsecondary leading-snug">${s.name}</p>
              <p class="text-xs text-gray-500 leading-snug">${s.classes.join(", ")}</p>
            </div>`
            )
            .join("")}
        </div>`
        : `
        <p class="text-xs text-gray-500">${c.label}</p>
        <p class="text-lg font-bold text-wsecondary">${c.value}</p>`;

      return `
    <div class="bg-white rounded-xl shadow p-5 flex ${hasSubjectList ? "items-start" : "items-center"} gap-4">
      <div class="w-12 h-12 rounded-lg bg-wprimary-light text-wprimary flex items-center justify-center text-xl shrink-0">
        <i class="fa-solid ${c.icon}"></i>
      </div>
      <div class="min-w-0">${bodyHtml}</div>
    </div>`;
    })
    .join("");

  const subjectColorMap = buildSubjectColorMap(data.progress);

  const progressSectionHtml =
    data.progress.length === 0
      ? ""
      : `
    <div class="bg-white rounded-xl shadow p-5 mb-6">
      <h2 class="text-sm font-semibold text-wsecondary mb-4">
        <i class="fa-solid fa-chart-simple mr-1.5 text-wprimary"></i>ความคืบหน้าการกรอกคะแนน
      </h2>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        ${semesterProgressColumnHtml("ภาคเรียนที่ 1", data.progress, "semester1Components", subjectColorMap)}
        ${semesterProgressColumnHtml("ภาคเรียนที่ 2", data.progress, "semester2Components", subjectColorMap)}
      </div>
    </div>`;

  const actionsHtml = data.quickActions
    .map(
      (a) => `
    <a href="${a.href}" class="flex items-center gap-3 bg-white hover:bg-wprimary-light border border-gray-200 hover:border-wprimary rounded-xl p-4 transition">
      <div class="w-10 h-10 rounded-lg bg-wprimary text-white flex items-center justify-center">
        <i class="fa-solid ${a.icon}"></i>
      </div>
      <span class="text-sm font-medium text-wsecondary">${a.label}</span>
    </a>`
    )
    .join("");

  const actionsSectionHtml =
    data.quickActions.length === 0
      ? ""
      : `
    <div>
      <h2 class="text-sm font-semibold text-wsecondary mb-3">
        <i class="fa-solid fa-bolt mr-1.5 text-wprimary"></i>เมนูลัด
      </h2>
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        ${actionsHtml}
      </div>
    </div>`;

  const subjectsSectionHtml = subjectListSectionHtml(data.subjects);

  container.innerHTML = `
    <!-- ส่วนที่ 1 : Summary Cards -->
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-${data.cards.length} gap-4 mb-6">
      ${cardsHtml}
    </div>

    <!-- รายวิชาที่ลงทะเบียนเรียน (มีเฉพาะบาง Role ที่ backend ส่ง data.subjects มา) -->
    ${subjectsSectionHtml}

    <!-- ส่วนที่ 2 : Progress & Charts -->
    ${progressSectionHtml}

    <!-- ส่วนที่ 3 : Quick Actions -->
    ${actionsSectionHtml}
  `;
}

/* =========================================================================================
 * หน้าหลักครูประจำวิชา (23 ธ.ค. 2569) : การ์ดสถานะ 4 ใบ + รายการวิชา/ห้อง เรียงงานค้างก่อน
 * ข้อมูลมาจาก getDashboardData ครั้งเดียว การกรอง/สลับภาค/กางรายหน่วย ทำในเบราว์เซอร์
 * การ์ด: กำหนดช่องเก็บคะแนน / กำลังบันทึก / บันทึกครบแล้ว / ส่งคะแนนแล้ว ; ป้ายสถานะในตารางใช้ชุดเดียวกับหน้านายทะเบียน
 * ===========================================================================================*/
const ST_STATE = { data: null, semester: 1, filter: null, open: null };

const ST_STATUS = {
  setup: { label: "กำหนดช่องเก็บคะแนน", unit: "รายวิชา", head: "bg-yellow-500", headText: "text-wsecondary", bar: "bg-yellow-500" },
  doing: { label: "กำลังบันทึก", unit: "ช่อง", head: "bg-amber-800", bar: "bg-amber-600" },
  empty: { label: "ช่องที่ยังว่าง", unit: "ช่อง", head: "bg-red-700", bar: "bg-red-600" },
  ready: { label: "บันทึกครบแล้ว", unit: "ห้อง", head: "bg-blue-700", bar: "bg-blue-600" },
  done: { label: "ส่งคะแนนแล้ว", unit: "ห้อง", head: "bg-green-800", bar: "bg-wprimary" },
};

// แถวที่ตรงกับการ์ดแต่ละใบ (ใช้ตอนกดการ์ดเพื่อกรองตาราง)
function stMatch(r, card) {
  if (card === "setup") return r.setup;
  if (card === "done") return r.submitted;
  if (card === "empty") return r.filled < r.required;
  return !r.submitted && r.score === (card === "doing" ? "in_progress" : "complete");
}

// ตัวเลขบนการ์ด: "กำหนดช่อง" = รายวิชาที่ตั้งช่องครบทุกหน่วยแล้ว / "กำลังบันทึก" = ช่องคะแนนที่ใส่คะแนนแล้วรวมกัน
// "ช่องที่ยังว่าง" = ช่องคะแนนที่ยังไม่มีคะแนน
// "บันทึกครบแล้ว" และ "ส่งคะแนนแล้ว" = จำนวนห้อง นับ 1 ต่อ 1 วิชาต่อ 1 ห้อง
function stCardCount(rows, card) {
  if (card === "doing") return rows.reduce((a, r) => a + r.filled, 0);
  if (card === "empty") return rows.reduce((a, r) => a + (r.required - r.filled), 0);
  if (card !== "setup") return rows.filter((r) => stMatch(r, card)).length;
  const bySubject = {};
  rows.forEach((r) => {
    const id = String(r.p.subjectId);
    bySubject[id] = bySubject[id] !== false && r.setup;
  });
  return Object.values(bySubject).filter(Boolean).length;
}

// จำนวนเต็มของแต่ละการ์ด (หน่วยเดียวกับตัวเลขบนการ์ด): รายวิชาทั้งหมด / ช่องคะแนนที่ต้องบันทึกทั้งหมด / วิชา-ห้องทั้งหมด
function stCardTotal(rows, card) {
  if (card === "doing" || card === "empty") return rows.reduce((a, r) => a + r.required, 0);
  if (card !== "setup") return rows.length;
  return new Set(rows.map((r) => String(r.p.subjectId))).size;
}

// แปลง 1 วิชา/ห้อง ของภาคที่เลือก ให้เป็นสถานะ + จำนวนช่อง
function stRow(p, semester) {
  const parts = (semester === 1 ? p.semester1Components : p.semester2Components) || [];
  const filled = parts.reduce((a, c) => a + (c.filled || 0), 0);
  const required = parts.reduce((a, c) => a + (c.required || 0), 0);
  const submitted = semester === 1 ? p.isSubmittedSem1 : p.isSubmittedSem2;
  // ตั้งช่องครบ = มีหน่วยอย่างน้อย 1 หน่วย และทุกหน่วยมีช่องเก็บคะแนนแล้ว
  const units = parts.filter((c) => c.componentType !== "ปลายภาค");
  const setup = units.length > 0 && units.every((c) => c.required > 0);
  // เกณฑ์สถานะเดียวกับหน้านายทะเบียน: ยังไม่เริ่ม / กำลังบันทึก / ครบแล้ว
  const score = required === 0 || filled === 0 ? "not_started" : filled >= required ? "complete" : "in_progress";
  // เรียงงานค้างก่อน: ยังตั้งช่องไม่ครบ > ยังไม่เริ่ม > กำลังบันทึก > ครบแล้ว > ส่งคะแนนแล้ว
  const order = submitted ? 4 : !setup ? 0 : score === "not_started" ? 1 : score === "in_progress" ? 2 : 3;
  return {
    p,
    parts,
    filled,
    required,
    submitted,
    setup,
    score,
    order,
    percent: required ? Math.floor((filled * 100) / required) : 0,
    key: p.subjectId + "|" + p.classId,
  };
}

function stPartHtml(c) {
  const name = c.componentType === "ปลายภาค" ? "สอบปลายภาค" : c.componentName;
  const percent = c.required ? Math.floor((c.filled * 100) / c.required) : 0;
  return `
    <div class="bg-white border border-gray-200 rounded-lg px-3 py-2.5">
      <div class="flex justify-between gap-2 text-sm">
        <span class="font-semibold text-gray-700">${escapeHtmlText(name)}</span>
        <span class="text-gray-600 whitespace-nowrap">${c.required ? c.filled + "/" + c.required : "ยังไม่มีช่องย่อย"}</span>
      </div>
      <div class="h-1.5 bg-gray-200 rounded-full overflow-hidden mt-1.5">
        <div class="h-1.5 ${percent >= 100 ? "bg-wprimary" : "bg-amber-600"}" style="width:${percent}%"></div>
      </div>
    </div>`;
}

function stRowHtml(row, index) {
  const open = ST_STATE.open === row.key;
  const missing = !row.required
    ? "ยังไม่มีช่องคะแนน"
    : row.filled >= row.required
    ? "กรอกครบทุกช่อง"
    : "ยังขาด " + (row.required - row.filled) + " ช่อง";
  return `
    <div class="border-b border-gray-200 last:border-0">
      <div class="flex flex-wrap items-center gap-x-5 gap-y-3 px-4 py-3.5">
        <div class="min-w-0" style="flex:1 1 230px">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-xs font-semibold rounded-md px-2 py-0.5 bg-indigo-50 text-indigo-800">${escapeHtmlText(row.p.subjectId)}</span>
            <span class="text-sm font-bold text-wsecondary">${escapeHtmlText(row.p.className)}</span>
            <span class="text-xs text-gray-600">${row.p.studentCount} คน</span>
          </div>
          <p class="font-semibold text-gray-800">${escapeHtmlText(row.p.subjectName)}</p>
        </div>
        <div style="flex:2 1 240px">
          <div class="flex justify-between gap-2 text-xs text-gray-600 mb-1.5">
            <span>${missing}</span>
            <span class="font-bold text-wsecondary">${row.required ? row.percent + "%" : "-"}</span>
          </div>
          <div class="h-2.5 bg-gray-200 rounded-full overflow-hidden">
            <div class="h-2.5 ${registrarProgressBarColor(row.score)}" style="width:${row.percent}%"></div>
          </div>
        </div>
        <div style="flex:0 0 170px">
          <div>${registrarStatusBadgeHtml(row.score)}</div>
          <div class="mt-1.5">${registrarSubmitBadgeHtml(row.submitted)}</div>
        </div>
        <div class="flex gap-2">
          <button type="button" data-st-toggle="${index}" aria-expanded="${open}" class="min-h-[44px] min-w-[104px] px-3 rounded-lg text-sm font-semibold border border-gray-300 bg-white text-gray-700 hover:bg-gray-50">${open ? "ซ่อน" : "ดูรายหน่วย"}</button>
        </div>
      </div>
      ${
        open
          ? `<div class="bg-gray-50 px-4 pt-3 pb-4 grid gap-2.5" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr))">${
              row.parts.length ? row.parts.map(stPartHtml).join("") : '<p class="text-sm text-gray-600">ยังไม่ได้ตั้งค่าช่องเก็บคะแนนของภาคเรียนนี้</p>'
            }</div>`
          : ""
      }
    </div>`;
}

function stRender(container) {
  const data = ST_STATE.data;
  const sem = ST_STATE.semester;
  const rows = data.progress.map((p) => stRow(p, sem));
  const shown = rows
    .filter((r) => !ST_STATE.filter || stMatch(r, ST_STATE.filter))
    .sort(
      (a, b) =>
        a.order - b.order ||
        String(a.p.className).localeCompare(String(b.p.className), "th", { numeric: true }) ||
        String(a.p.subjectId).localeCompare(String(b.p.subjectId), "th", { numeric: true })
    );
  const sumFilled = rows.reduce((a, r) => a + r.filled, 0);
  const sumRequired = rows.reduce((a, r) => a + r.required, 0);
  const subjectCount = new Set(data.progress.map((p) => String(p.subjectId))).size;
  const classCount = new Set(data.progress.map((p) => String(p.classId))).size;

  const tab = (n) =>
    `<button type="button" data-st-sem="${n}" aria-pressed="${sem === n}" class="min-h-[44px] px-4 rounded-lg text-sm font-semibold border border-wsecondary ${sem === n ? "bg-wsecondary text-white" : "bg-white text-wsecondary"}">ภาคเรียนที่ ${n}${(data.openSemesters || []).indexOf(n) !== -1 ? " · เปิดบันทึก" : ""}</button>`;

  const cards = Object.keys(ST_STATUS)
    .map((k) => {
      const st = ST_STATUS[k];
      const count = stCardCount(rows, k);
      const total = stCardTotal(rows, k);
      const width = total ? Math.min(100, (count * 100) / total) : 0;
      return `
      <button type="button" data-st-filter="${k}" aria-pressed="${ST_STATE.filter === k}" class="flex flex-col text-left ${k === "done" ? "col-span-2 lg:col-span-1" : ""} bg-white rounded-xl shadow overflow-hidden border-2 ${ST_STATE.filter === k ? "border-wsecondary" : "border-transparent"}">
        <span class="${st.head} ${st.headText || "text-white"} px-4 py-2 text-sm font-semibold">${st.label}</span>
        <span class="flex items-baseline gap-x-1 px-3 pt-3 whitespace-nowrap">
          <span class="${total >= 10000 ? "text-2xl" : "text-3xl"} font-bold text-wsecondary leading-none">${count.toLocaleString()}</span>
          <span class="text-xs text-gray-500">/${total.toLocaleString()}</span>
          <span class="text-xs text-gray-600">${st.unit}</span>
        </span>
        <span class="block mx-3 mt-2.5 mb-3.5 h-2 bg-gray-200 rounded-full overflow-hidden">
          <span class="block h-2 ${st.bar}" style="width:${width.toFixed(2)}%"></span>
        </span>
      </button>`;
    })
    .join("");

  container.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
      <div>
        <h1 class="text-2xl font-bold text-wsecondary">Dashboard ครูประจำวิชา</h1>
        <p class="text-sm text-gray-600">ปีการศึกษา ${escapeHtmlText(data.academicYearLabel)} · ${subjectCount} รายวิชา · ${classCount} ห้อง · นักเรียน ${data.studentCount} คน</p>
      </div>
      <div class="flex flex-wrap gap-2">${tab(1)}${tab(2)}</div>
    </div>
    <div class="grid grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 gap-3 mb-4">
      <div class="col-span-2 lg:col-span-1 flex flex-col justify-between gap-2 bg-wsecondary text-white rounded-xl shadow px-4 py-3">
        <span class="text-lg font-bold">ความคืบหน้า</span>
        <span class="text-6xl font-bold leading-none">${sumRequired ? Math.floor((sumFilled * 100) / sumRequired) + "%" : "-"}</span>
        <div class="h-3 rounded-full overflow-hidden" style="background:rgba(255,255,255,.22)">
          <div class="h-3 bg-green-400" style="width:${sumRequired ? Math.min(100, (sumFilled * 100) / sumRequired).toFixed(2) : 0}%"></div>
        </div>
      </div>
      ${cards}
    </div>
    <div class="bg-white rounded-xl shadow overflow-hidden">
      <div class="flex flex-wrap justify-between gap-2 bg-wsecondary text-white px-4 py-2.5 text-sm font-semibold">
        <span>${ST_STATE.filter ? "รายวิชาที่สอน · " + ST_STATUS[ST_STATE.filter].label : "รายวิชาที่สอน · เรียงงานค้างก่อน"}</span>
      </div>
      ${shown.length ? shown.map(stRowHtml).join("") : '<p class="px-4 py-6 text-center text-gray-600">ไม่มีรายการในสถานะนี้</p>'}
    </div>`;

  container.querySelectorAll("[data-st-sem]").forEach((b) =>
    b.addEventListener("click", () => {
      Object.assign(ST_STATE, { semester: Number(b.dataset.stSem), filter: null, open: null });
      stRender(container);
    })
  );
  container.querySelectorAll("[data-st-filter]").forEach((b) =>
    b.addEventListener("click", () => {
      ST_STATE.filter = ST_STATE.filter === b.dataset.stFilter ? null : b.dataset.stFilter;
      stRender(container);
    })
  );
  container.querySelectorAll("[data-st-toggle]").forEach((b) =>
    b.addEventListener("click", () => {
      const key = shown[Number(b.dataset.stToggle)].key;
      ST_STATE.open = ST_STATE.open === key ? null : key;
      stRender(container);
    })
  );
}

function renderSubjectDashboard(container, data) {
  if (data.loadError || !data.progress || !data.progress.length) {
    container.innerHTML = `<div class="bg-white rounded-xl shadow p-10 text-center text-gray-600">${
      data.loadError ? "โหลดข้อมูลไม่สำเร็จ กรุณารีเฟรชหน้าอีกครั้ง" : "ยังไม่มีรายวิชาที่สอนในปีการศึกษานี้"
    }</div>`;
    return;
  }
  // ภาคที่แสดงครั้งแรก = ภาคที่เปิดบันทึก ถ้าไม่มี ใช้ภาค 2 เมื่อเริ่มกรอกแล้ว ไม่เช่นนั้นภาค 1
  const startedSem2 = data.progress.some((p) => (p.semester2Components || []).some((c) => c.filled > 0));
  Object.assign(ST_STATE, { data, semester: (data.openSemesters || []).length === 1 ? data.openSemesters[0] : startedSem2 ? 2 : 1, filter: null, open: null });
  stRender(container);
}

/* =========================================================================================
 * หน้าแรกนายทะเบียน/ผู้ช่วยนายทะเบียน : กำกับติดตามความคืบหน้าการบันทึกคะแนนของครูประจำวิชาทุกคน (อ่านอย่างเดียว) — 5 ต.ค. 2569
 * เรียก getRegistrarTeacherProgressOverview ครั้งแรก (ไม่ cache เพราะเป็นข้อมูลเฝ้าติดตามที่ต้องอัพเดทล่าสุดเสมอ)
 * การกรองระดับชั้น/สถานะ/ค้นหา ทำที่ฝั่ง browser ทั้งหมดจาก rows ที่ดึงมาครั้งเดียว เพื่อความเร็ว ไม่ยิง API ซ้ำ
 * ===========================================================================================*/

let registrarProgressRows = [];
let registrarProgressStatusFilter = "ALL";

async function initRegistrarProgressDashboard() {
  const container = document.getElementById("dashboard-content");
  container.innerHTML = `
    <div class="flex items-center justify-center py-20 text-gray-400">
      <i class="fa-solid fa-circle-notch fa-spin text-2xl mr-2"></i>กำลังโหลดข้อมูล...
    </div>`;

  const result = await callApi("getRegistrarTeacherProgressOverview", {});

  if (result.status !== "success") {
    container.innerHTML = `
      <div class="bg-white rounded-xl shadow p-8 text-center text-gray-400">
        <i class="fa-solid fa-triangle-exclamation text-2xl mb-2"></i>
        <p>${result.message || "ไม่สามารถดึงข้อมูลได้ กรุณาลองใหม่อีกครั้ง"}</p>
      </div>`;
    return;
  }

  renderRegistrarProgressDashboard(result.data);
}

function registrarStatusBadgeHtml(status) {
  const map = {
    complete: '<span class="inline-flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-full bg-green-50 text-green-600"><i class="fa-solid fa-circle-check"></i>ครบแล้ว</span>',
    in_progress: '<span class="inline-flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-full bg-amber-50 text-amber-600"><i class="fa-solid fa-spinner"></i>กำลังบันทึก</span>',
    not_started: '<span class="inline-flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-full bg-red-50 text-red-600"><i class="fa-solid fa-circle-xmark"></i>ยังไม่เริ่ม</span>',
  };
  return map[status] || "";
}
// ป้ายบอกว่าครูกด "ส่งผลการเรียน" ของภาคเรียนที่เปิดอยู่แล้วหรือยัง (แยกจากความครบของคะแนนที่กรอก)
function registrarSubmitBadgeHtml(submitted) {
  return submitted
    ? '<span class="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-green-50 text-green-700"><i class="fa-solid fa-paper-plane"></i>ส่งคะแนนแล้ว</span>'
    : '<span class="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-amber-50 text-amber-700"><i class="fa-solid fa-hourglass-half"></i>รอการส่ง</span>';
}

function registrarProgressBarColor(status) {
  if (status === "complete") return "bg-green-500";
  if (status === "in_progress") return "bg-amber-500";
  return "bg-red-400";
}

function renderRegistrarProgressDashboard(data) {
  const container = document.getElementById("dashboard-content");

  if (data.noOpenSemester) {
    container.innerHTML = `
      <div class="bg-white rounded-xl shadow p-10 text-center text-gray-400">
        <i class="fa-solid fa-calendar-xmark text-3xl mb-3"></i>
        <p>ขณะนี้ไม่มีภาคเรียนใดเปิดให้บันทึกคะแนนอยู่ จึงไม่มีข้อมูลให้ติดตาม</p>
      </div>`;
    return;
  }

  registrarProgressRows = data.rows || [];

  const cards = data.cards || { totalCombos: 0, completeCombos: 0, inProgressCombos: 0, notStartedCombos: 0, overallPercent: 0 };
  const gradeLevelOptionsHtml = (data.gradeLevelOptions || [])
    .map((g) => `<option value="${g}">${g}</option>`)
    .join("");

  container.innerHTML = `
    <!-- การ์ดสรุป -->
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 mb-6">
      <div class="bg-white rounded-xl shadow p-5">
        <p class="text-xs text-gray-500">ปีการศึกษา / ภาคเรียนที่เปิดอยู่</p>
        <p class="text-lg font-bold text-wsecondary">${data.academicYearLabel} / ${data.currentSemester}</p>
      </div>
      <div class="bg-white rounded-xl shadow p-5">
        <p class="text-xs text-gray-500">รายวิชา x ห้องเรียนทั้งหมด</p>
        <p class="text-lg font-bold text-wsecondary">${cards.totalCombos}</p>
      </div>
      <div class="bg-white rounded-xl shadow p-5">
        <p class="text-xs text-gray-500"><i class="fa-solid fa-circle-check text-green-500 mr-1"></i>บันทึกครบแล้ว</p>
        <p class="text-lg font-bold text-green-600">${cards.completeCombos}</p>
      </div>
      <div class="bg-white rounded-xl shadow p-5">
        <p class="text-xs text-gray-500"><i class="fa-solid fa-spinner text-amber-500 mr-1"></i>กำลังบันทึก</p>
        <p class="text-lg font-bold text-amber-600">${cards.inProgressCombos}</p>
      </div>
      <div class="bg-white rounded-xl shadow p-5">
        <p class="text-xs text-gray-500"><i class="fa-solid fa-circle-xmark text-red-500 mr-1"></i>ยังไม่เริ่มบันทึก</p>
        <p class="text-lg font-bold text-red-600">${cards.notStartedCombos}</p>
      </div>
    </div>

    <!-- ความคืบหน้ารวมทั้งโรงเรียน -->
    <div class="bg-white rounded-xl shadow p-5 mb-6">
      <div class="flex items-center justify-between text-xs text-gray-500 mb-1">
        <span>ความคืบหน้าการบันทึกคะแนนรวมทั้งโรงเรียน (ภาคเรียนที่ ${data.currentSemester})</span>
        <span class="font-semibold">${cards.overallPercent}%</span>
      </div>
      <div class="w-full bg-gray-100 rounded-full h-2.5">
        <div class="bg-wprimary h-2.5 rounded-full" style="width:${cards.overallPercent}%"></div>
      </div>
    </div>

    <!-- ตัวกรอง -->
    <div class="bg-white rounded-xl shadow p-4 mb-4 flex flex-wrap items-center gap-3">
      <div class="flex items-center gap-2">
        <label class="text-xs text-gray-500 whitespace-nowrap">ระดับชั้น</label>
        <select id="rpGradeLevelFilter" class="text-sm border border-gray-300 rounded-lg px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-wprimary/30">
          <option value="">ทุกระดับชั้น</option>
          ${gradeLevelOptionsHtml}
        </select>
      </div>
      <div class="flex items-center gap-2">
        <label class="text-xs text-gray-500 whitespace-nowrap">สถานะ</label>
        <select id="rpStatusFilter" class="text-sm border border-gray-300 rounded-lg px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-wprimary/30">
          <option value="ALL">ทุกสถานะ</option>
          <option value="not_started">ยังไม่เริ่มบันทึก</option>
          <option value="in_progress">กำลังบันทึก</option>
          <option value="complete">ครบแล้ว</option>
        </select>
      </div>
      <div class="flex items-center gap-2 flex-1 min-w-[180px]">
        <i class="fa-solid fa-magnifying-glass text-gray-400 text-sm"></i>
        <input id="rpSearchBox" type="text" placeholder="ค้นหารายวิชา, ห้องเรียน หรือชื่อครูผู้สอน" class="text-sm border border-gray-300 rounded-lg px-2 py-1.5 w-full focus:outline-none focus:ring-2 focus:ring-wprimary/30">
      </div>
    </div>

    <!-- ตารางความคืบหน้ารายวิชา x ห้องเรียน -->
    <div class="bg-white rounded-xl shadow overflow-hidden">
      <div class="overflow-x-auto">
        <table class="w-full text-sm">
          <thead class="bg-gray-50 text-gray-500 text-xs">
            <tr>
              <th class="text-left px-4 py-3 font-medium">รายวิชา</th>
              <th class="text-left px-4 py-3 font-medium">ห้องเรียน</th>
              <th class="text-left px-4 py-3 font-medium">ครูผู้สอน</th>
              <th class="text-left px-4 py-3 font-medium w-48">ความคืบหน้า</th>
              <th class="text-left px-4 py-3 font-medium">สถานะ</th>
              <th class="text-center px-4 py-3 font-medium">รายละเอียด</th>
            </tr>
          </thead>
          <tbody id="rpTableBody"></tbody>
        </table>
      </div>
      <p id="rpEmptyMessage" class="hidden text-center text-gray-400 text-sm py-10">ไม่พบข้อมูลตามเงื่อนไขที่กรอง</p>
    </div>
  `;

  document.getElementById("rpGradeLevelFilter").addEventListener("change", applyRegistrarProgressFilters);
  document.getElementById("rpStatusFilter").addEventListener("change", applyRegistrarProgressFilters);
  document.getElementById("rpSearchBox").addEventListener("input", applyRegistrarProgressFilters);

  renderRegistrarProgressTable(registrarProgressRows);
}

function applyRegistrarProgressFilters() {
  const gradeLevel = document.getElementById("rpGradeLevelFilter").value;
  const status = document.getElementById("rpStatusFilter").value;
  const keyword = document.getElementById("rpSearchBox").value.trim().toLowerCase();

  const filtered = registrarProgressRows.filter((r) => {
    if (gradeLevel && String(r.gradeLevel) !== String(gradeLevel)) return false;
    if (status !== "ALL" && r.status !== status) return false;
    if (keyword) {
      const haystack = `${r.subjectName} ${r.className} ${r.teacherNames}`.toLowerCase();
      if (haystack.indexOf(keyword) === -1) return false;
    }
    return true;
  });

  renderRegistrarProgressTable(filtered);
}

function renderRegistrarProgressTable(rows) {
  const tbody = document.getElementById("rpTableBody");
  const emptyMessage = document.getElementById("rpEmptyMessage");

  if (rows.length === 0) {
    tbody.innerHTML = "";
    emptyMessage.classList.remove("hidden");
    return;
  }
  emptyMessage.classList.add("hidden");

  tbody.innerHTML = rows
    .map(
      (r) => `
    <tr class="border-t border-gray-50 hover:bg-gray-50/60">
      <td class="px-4 py-3 text-gray-700 whitespace-nowrap">${r.subjectId} ${r.subjectName}</td>
      <td class="px-4 py-3 text-gray-700 whitespace-nowrap">${r.className}</td>
      <td class="px-4 py-3 text-gray-500">${r.teacherNames}</td>
      <td class="px-4 py-3">
        <div class="flex items-center gap-2">
          <div class="flex-1 bg-gray-100 rounded-full h-2">
            <div class="${registrarProgressBarColor(r.status)} h-2 rounded-full" style="width:${r.percent}%"></div>
          </div>
          <span class="text-xs text-gray-500 w-20 text-right whitespace-nowrap">${r.completeCount}/${r.totalStudents} คน</span>
        </div>
        <div class="mt-1.5">${registrarSubmitBadgeHtml(r.submitted)}</div>
      </td>
      <td class="px-4 py-3">${registrarStatusBadgeHtml(r.status)}</td>
      <td class="px-4 py-3 text-center">
        <button class="text-wprimary hover:text-wsecondary text-sm font-medium" onclick="showTeacherProgressDetail('${r.subjectId}', '${r.classId}')">
          <i class="fa-solid fa-magnifying-glass-chart mr-1"></i>ดูรายละเอียด
        </button>
      </td>
    </tr>`
    )
    .join("");
}

async function showTeacherProgressDetail(subjectId, classId) {
  Swal.fire({
    title: "กำลังโหลดข้อมูล...",
    didOpen: () => Swal.showLoading(),
    allowOutsideClick: false,
    showConfirmButton: false,
  });

  const result = await callApi("getTeacherProgressDetail", { subjectId, classId });

  if (result.status !== "success") {
    Swal.fire({ icon: "error", title: "ไม่สามารถดึงข้อมูลได้", text: result.message || "", confirmButtonColor: "#40BD68" });
    return;
  }

  const data = result.data;

  if (data.notSetUp) {
    Swal.fire({
      icon: "info",
      title: `${data.subjectLabel} / ${data.className}`,
      text: "วิชา/ห้องนี้ยังไม่มีการตั้งค่าช่องเก็บคะแนนของภาคเรียนนี้ ครูผู้สอนยังไม่ได้เริ่มกำหนดช่องเก็บคะแนน",
      confirmButtonColor: "#40BD68",
    });
    return;
  }

  const bodyHtml =
    data.missingStudents.length === 0
      ? '<p class="text-sm text-green-600 text-center py-6"><i class="fa-solid fa-circle-check mr-1"></i>นักเรียนทุกคนมีคะแนนครบทุกช่องแล้ว</p>'
      : `
      <div class="max-h-96 overflow-y-auto text-left">
        <table class="w-full text-xs">
          <thead class="text-gray-500">
            <tr><th class="text-left py-1.5 pr-2">เลขที่</th><th class="text-left py-1.5 pr-2">ชื่อ-สกุล</th><th class="text-left py-1.5">ยังขาดคะแนน</th></tr>
          </thead>
          <tbody>
            ${data.missingStudents
              .map(
                (s) => `
              <tr class="border-t border-gray-100">
                <td class="py-1.5 pr-2 align-top">${s.studentNumber}</td>
                <td class="py-1.5 pr-2 align-top whitespace-nowrap">${s.fullName}</td>
                <td class="py-1.5 align-top">
                  ${s.missingComponents
                    .map((c) => `<span class="inline-block bg-red-50 text-red-600 rounded px-1.5 py-0.5 mr-1 mb-1">${c.componentName} (${c.recorded}/${c.expected})</span>`)
                    .join("")}
                </td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>`;

  Swal.fire({
    title: `${data.subjectLabel} / ${data.className}`,
    html: `
      <p class="text-xs text-gray-500 mb-3">บันทึกครบแล้ว ${data.completeCount}/${data.totalStudents} คน (ภาคเรียนที่ ${data.currentSemester})</p>
      ${bodyHtml}
    `,
    width: 560,
    confirmButtonText: "ปิด",
    confirmButtonColor: "#40BD68",
  });
}


/* ===========================================================================================
 * หน้าแรกผู้ช่วยนายทะเบียน : แสดงทางลัดไปเมนูในกลุ่ม "เอกสารทางการศึกษา" (ดึงจาก MENU_CONFIG ไม่ต้องเรียก API) — 20 ธ.ค. 2569
 * ===========================================================================================*/
function renderAssistantRegistrarHome(userData) {
  const container = document.getElementById("dashboard-content");
  const esc = (t) => String(t == null ? "" : t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const items = MENU_CONFIG.filter((m) => m.roles.includes("ASSISTANT_REGISTRAR"));
  const cards = items
    .map(
      (m) => `
      <a href="${esc(m.href)}" class="flex items-center gap-3 bg-white rounded-xl shadow-sm border border-gray-100 p-4 hover:shadow-md hover:border-wprimary/40 transition">
        <span class="w-11 h-11 rounded-lg bg-wprimary-light text-wprimary flex items-center justify-center shrink-0">
          <i class="fa-solid ${esc(m.icon)} text-lg"></i>
        </span>
        <span class="text-sm font-semibold text-gray-700">${esc(m.label)}</span>
      </a>`
    )
    .join("");
  container.innerHTML = `
    <div class="max-w-3xl">
      <h1 class="text-lg font-bold text-wsecondary mb-1">สวัสดี ${esc(userData.fullName || userData.username)}</h1>
      <p class="text-sm text-gray-500 mb-4">บทบาทผู้ช่วยนายทะเบียนใช้งานได้เฉพาะเมนู เอกสารทางการศึกษา</p>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">${cards}</div>
    </div>`;
}
