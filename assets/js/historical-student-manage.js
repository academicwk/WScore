/**
 * W-Score : บันทึกผลการเรียนย้อนหลังรายคน (นักเรียนย้ายมา) — 19 ธ.ค. 2569
 * เลือกนักเรียน -> กรอกทุกปีในหน้าเดียวแบบ ปพ.1 (28 ธ.ค. 2569) -> บันทึกครั้งเดียว แทนที่ผลเฉพาะปีที่แก้ไข
 * วิชาที่ตรงกับหลักสูตรของเราทุกอย่าง ระบบเก็บแบบปกติ; วิชาที่ต่าง ระบบเก็บชื่อ/ประเภท/หน่วยกิตตามโรงเรียนเดิม
 */

const HS_TYPES = ["พื้นฐาน", "เพิ่มเติม", "กิจกรรมพัฒนาผู้เรียน"];
const HS_NUMERIC = ["0", "1", "1.5", "2", "2.5", "3", "3.5", "4"];

let hsData = null; // ข้อมูลจาก getHistoricalStudentPageData
let hsStudents = [];
let hsYears = []; // เรียงจากปีเก่าไปใหม่ [{ yearId, year, grade, rows: [{subjectId, subjectName, subjectType, credit, grade}], dirty, savedCount }]
let hsUnit = "hours"; // หน่วยที่แสดง/กรอก (เก็บจริงเป็นหน่วยกิตเสมอ)
const HOURS_PER_CREDIT = 40;

const hsAnyDirty = () => hsYears.some((y) => y.dirty);

document.addEventListener("DOMContentLoaded", function () {
  const params = new URLSearchParams(window.location.search);
  try {
    if (localStorage.getItem("wscore_hist_unit") === "credit") hsUnit = "credit";
  } catch (e) {}
  loadStudent(params.get("studentId") || "");

  const search = document.getElementById("studentSearch");
  search.addEventListener("input", renderSearchResults);
  search.addEventListener("focus", renderSearchResults);
  document.addEventListener("click", function (e) {
    if (!e.target.closest("#studentSearch") && !e.target.closest("#studentResults")) {
      document.getElementById("studentResults").classList.add("hidden");
    }
  });

  document.getElementById("saveBtn").addEventListener("click", saveYears);
  document.getElementById("unitToggle").addEventListener("click", function (e) {
    const btn = e.target.closest("[data-unit]");
    if (!btn || btn.dataset.unit === hsUnit) return;
    hsUnit = btn.dataset.unit;
    try {
      localStorage.setItem("wscore_hist_unit", hsUnit);
    } catch (err) {}
    renderAll();
  });

  const cards = document.getElementById("yearCards");
  cards.addEventListener("input", onRowInput);
  cards.addEventListener("change", onCardChange);
  cards.addEventListener("keydown", onRowKeydown);
  cards.addEventListener("click", onCardClick);

  window.addEventListener("beforeunload", function (e) {
    if (hsAnyDirty()) {
      e.preventDefault();
      e.returnValue = "";
    }
  });
});

function esc(s) {
  return String(s === null || s === undefined ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function hsConfirmDiscard() {
  if (!hsAnyDirty()) return true;
  const r = await Swal.fire({
    icon: "warning",
    title: "ยังไม่ได้บันทึก",
    text: "มีข้อมูลที่แก้ไขแต่ยังไม่ได้บันทึก ต้องการเปลี่ยนโดยไม่บันทึกใช่หรือไม่",
    showCancelButton: true,
    confirmButtonText: "ไม่บันทึก",
    cancelButtonText: "กลับไปบันทึก",
    confirmButtonColor: "#dc2626",
  });
  return r.isConfirmed;
}

// keepYears = ปีที่ยังแก้ค้างอยู่ (บันทึกเฉพาะบางปี) ให้คงไว้หลังโหลดใหม่
async function loadStudent(studentId, keepYears) {
  try {
    const result = await callApi("getHistoricalStudentPageData", { studentId: studentId });
    if (result.status !== "success") {
      Swal.fire({ icon: "error", title: "โหลดข้อมูลไม่สำเร็จ", text: result.message, confirmButtonColor: "#268244" });
      return;
    }
    hsData = result.data;
    hsStudents = hsData.students || [];
    hsYears = [];
    renderStudentInfo();
    if (!hsData.student) {
      document.getElementById("editorCard").classList.add("hidden");
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.set("studentId", hsData.student.studentId);
    window.history.replaceState(null, "", url.toString());

    const kept = {};
    (keepYears || []).forEach((y) => (kept[y.yearId] = y));
    hsYears = hsData.yearOptions
      .map((o) => kept[o.academicYearId] || buildYear(o))
      .sort((a, b) => Number(a.year) - Number(b.year));
    document.getElementById("editorCard").classList.toggle("hidden", hsYears.length === 0);
    renderAll();
  } catch (err) {
    Swal.fire({ icon: "error", title: "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ", confirmButtonColor: "#268244" });
  }
}

function renderSearchResults() {
  const q = document.getElementById("studentSearch").value.trim().toLowerCase();
  const box = document.getElementById("studentResults");
  const list = hsStudents
    .filter((s) => {
      if (!q) return !!s.previousSchool; // ยังไม่พิมพ์: แสดงนักเรียนที่มีโรงเรียนเดิมก่อน
      return (
        s.fullName.toLowerCase().indexOf(q) !== -1 ||
        s.studentId.indexOf(q) !== -1 ||
        s.classLabel.toLowerCase().indexOf(q) !== -1
      );
    })
    .slice(0, 50);
  if (list.length === 0) {
    box.innerHTML = `<div class="px-3 py-2 text-sm text-gray-400">${q ? "ไม่พบนักเรียน" : "พิมพ์ชื่อ เลขประจำตัว หรือชั้น"}</div>`;
  } else {
    box.innerHTML =
      (!q ? '<div class="px-3 py-1 text-[11px] text-gray-400 bg-gray-50">นักเรียนที่มีข้อมูลโรงเรียนเดิม</div>' : "") +
      list
        .map(
          (s) => `<button type="button" data-sid="${esc(s.studentId)}" class="w-full text-left px-3 py-2 text-sm hover:bg-wprimary-light/50 border-b border-gray-50">
            <span class="text-gray-400 text-xs">${esc(s.classLabel)} เลขที่ ${esc(s.studentNumber)}</span>
            <span class="ml-1 text-gray-700">${esc(s.fullName)}</span>
            <span class="text-gray-400 text-[11px]">(${esc(s.studentId)})</span>
            ${s.previousSchool ? `<span class="block text-[11px] text-amber-600">ย้ายมาจาก ${esc(s.previousSchool)}</span>` : ""}
          </button>`
        )
        .join("");
  }
  box.classList.remove("hidden");
  box.querySelectorAll("[data-sid]").forEach((b) =>
    b.addEventListener("click", async function () {
      box.classList.add("hidden");
      if (!(await hsConfirmDiscard())) return;
      document.getElementById("studentSearch").value = "";
      loadStudent(this.dataset.sid);
    })
  );
}

function renderStudentInfo() {
  const el = document.getElementById("studentInfo");
  const st = hsData && hsData.student;
  if (!st) {
    el.classList.add("hidden");
    return;
  }
  el.classList.remove("hidden");
  const prev = st.previousSchool
    ? `ย้ายมาจาก <b>${esc(st.previousSchool)}</b>${st.previousSchoolProvince ? " จ." + esc(st.previousSchoolProvince) : ""}`
    : '<span class="text-gray-400">ไม่มีข้อมูลโรงเรียนเดิม (แก้ได้ที่หน้าข้อมูลนักเรียน)</span>';
  el.innerHTML = `
    <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm bg-wprimary-light/40 border border-wprimary/20 rounded-lg px-3 py-2">
      <span class="font-semibold text-wsecondary"><i class="fa-solid fa-user text-wprimary mr-1"></i>${esc(st.fullName)}</span>
      <span class="text-gray-600">${esc(st.classLabel)} เลขที่ ${esc(st.studentNumber)} (ปี ${esc(hsData.currentYear)})</span>
      <span class="text-gray-500">เลขประจำตัว ${esc(st.studentId)}</span>
      <span class="text-xs">${prev}</span>
    </div>`;
}

function oursFor(yearId, gradeLevel) {
  return ((hsData.curriculum || {})[yearId] || {})[gradeLevel] || [];
}

function oursMap(y) {
  const m = {};
  oursFor(y.yearId, y.grade).forEach((s) => (m[s.subjectId] = s));
  return m;
}

function buildYear(o) {
  const existing = hsData.results.filter((r) => r.academicYearId === o.academicYearId);
  const y = {
    yearId: o.academicYearId,
    year: o.year,
    grade: existing.length ? existing[0].gradeLevel : o.gradeLevel,
    rows: [],
    dirty: false,
    savedCount: existing.length,
  };
  const ours = oursMap(y);
  y.rows = existing.map((r) => {
    const c = ours[r.subjectId] || {};
    return {
      subjectId: r.subjectId,
      subjectName: r.subjectName || c.subjectName || "",
      subjectType: r.subjectType || c.subjectType || "พื้นฐาน",
      credit: String(r.subjectName ? r.credit : c.credit !== undefined ? c.credit : r.credit),
      grade: r.grade,
    };
  });
  return y;
}

// ---------- เวลาเรียน: เก็บเป็นหน่วยกิต แสดง/กรอกตามหน่วยที่เลือก ----------
function creditToText(credit) {
  const s = String(credit === null || credit === undefined ? "" : credit).trim();
  if (s === "" || isNaN(Number(s))) return s;
  return hsUnit === "hours" ? String(Math.round(Number(s) * HOURS_PER_CREDIT * 100) / 100) : s;
}
function textToCredit(text) {
  const s = String(text || "").trim();
  if (s === "" || isNaN(Number(s))) return s;
  return hsUnit === "hours" ? String(Math.round((Number(s) / HOURS_PER_CREDIT) * 10000) / 10000) : s;
}
function creditOk(row) {
  const s = String(row.credit || "").trim();
  if (row.subjectType === "กิจกรรมพัฒนาผู้เรียน" && s === "") return true;
  return s !== "" && !isNaN(Number(s)) && Number(s) >= 0;
}
// ค่าที่น่าจะเลือกหน่วยผิด: เกิน 10 หน่วยกิต หรือต่ำกว่า 10 ชั่วโมง (เตือนอย่างเดียว ไม่ห้าม)
function creditOdd(row) {
  const n = Number(row.credit);
  return String(row.credit || "").trim() !== "" && n > 0 && (n > 10 || n < 0.25);
}

function rowIsBlank(row) {
  const g = String(row.grade || "").trim();
  const blankGrade = g === "" || (row.subjectType === "กิจกรรมพัฒนาผู้เรียน" && g === "ผ");
  return !String(row.subjectId || "").trim() && !String(row.subjectName || "").trim() && !String(row.credit || "").trim() && blankGrade;
}

function gradeOk(row) {
  const s = String(row.grade || "").trim();
  if (s === "") return false;
  if (row.subjectType === "กิจกรรมพัฒนาผู้เรียน") return ["ผ", "มผ", "ผ่าน", "ไม่ผ่าน"].indexOf(s) !== -1;
  const n = Number(s);
  return !isNaN(n) && HS_NUMERIC.indexOf(String(n)) !== -1;
}

// ช่องที่ยังไม่ครบ/ไม่ถูกต้องของแถว
function rowProblems(row, y) {
  if (rowIsBlank(row)) return [];
  const bad = [];
  const id = String(row.subjectId || "").trim();
  if (!id && row.subjectType !== "กิจกรรมพัฒนาผู้เรียน") bad.push("subjectId");
  if (id && y.rows.filter((r) => String(r.subjectId || "").trim() === id).length > 1) bad.push("subjectId");
  if (!String(row.subjectName || "").trim()) bad.push("subjectName");
  if (!creditOk(row)) bad.push("credit");
  if (!gradeOk(row)) bad.push("grade");
  return bad;
}

function sameAsOurs(row, ours) {
  const o = ours[String(row.subjectId).trim()];
  return !!o && o.subjectName === String(row.subjectName).trim() && o.subjectType === row.subjectType && Number(o.credit) === Number(row.credit || 0);
}

// ---------- แสดงผล ----------
function renderAll() {
  document.querySelectorAll("#unitToggle [data-unit]").forEach((b) => {
    const on = b.dataset.unit === hsUnit;
    b.className = "px-3 py-1.5 text-sm " + (on ? "bg-wprimary text-white" : "bg-white text-gray-600 hover:bg-gray-50");
    b.setAttribute("aria-pressed", String(on));
  });
  document.getElementById("yearCards").innerHTML = hsYears
    .map((y, yi) => `<section class="bg-white rounded-xl shadow p-3 sm:p-4" data-card="${yi}"></section>`)
    .join("");
  hsYears.forEach((y, yi) => renderCard(yi));
  updateHint();
}

function renderCard(yi) {
  const y = hsYears[yi];
  const inputCls = "min-w-0 border border-gray-200 rounded px-1.5 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-wprimary/30";
  const unitLabel = hsUnit === "hours" ? "ชั่วโมง" : "หน่วยกิต";
  document.querySelector(`[data-card="${yi}"]`).innerHTML = `
    <div class="flex flex-wrap items-center gap-2 mb-2">
      <h2 class="text-sm font-bold text-wsecondary">ปี ${esc(y.year)}</h2>
      <select data-y="${yi}" data-grade-level aria-label="ชั้นที่เรียนในปี ${esc(y.year)}" class="text-sm border border-gray-300 rounded-lg px-2 py-1">
        ${["ป.1", "ป.2", "ป.3", "ป.4", "ป.5", "ป.6"].map((g) => `<option ${g === y.grade ? "selected" : ""}>${g}</option>`).join("")}
      </select>
      <span data-card-status class="text-xs"></span>
      <button type="button" data-copy="${yi}" class="ml-auto text-xs text-wprimary border border-wprimary rounded-lg px-2 py-1 hover:bg-wprimary-light">
        <i class="fa-solid fa-copy mr-1"></i>ใช้รายวิชาหลักสูตรเรา
      </button>
    </div>
    <div class="flex gap-1 text-[11px] text-gray-500 pl-2 pr-7">
      <span class="w-20 shrink-0">รหัส</span><span class="flex-1">ชื่อวิชา</span>
      <span class="w-14 shrink-0 text-center">${unitLabel}</span><span class="w-12 shrink-0 text-center">ผล</span>
    </div>
    ${HS_TYPES.map(
      (t, ti) => `
      <div class="mt-2">
        <div class="flex items-center justify-between bg-gray-50 rounded px-2 py-1">
          <span class="text-xs font-semibold text-gray-700">${t === "กิจกรรมพัฒนาผู้เรียน" ? t : "รายวิชา" + t}</span>
          <button type="button" data-add="${yi}" data-type="${ti}" class="text-xs text-wprimary hover:underline"><i class="fa-solid fa-plus mr-1"></i>เพิ่ม</button>
        </div>
        ${y.rows
          .map((r, i) =>
            r.subjectType !== t
              ? ""
              : `<div class="flex items-center gap-1 mt-1 pl-1 border-l-4 border-transparent" data-line="${yi}-${i}">
              <input data-y="${yi}" data-i="${i}" data-f="subjectId" value="${esc(r.subjectId)}" autocomplete="off" aria-label="รหัสวิชา" class="${inputCls} w-20 shrink-0">
              <input data-y="${yi}" data-i="${i}" data-f="subjectName" value="${esc(r.subjectName)}" autocomplete="off" aria-label="ชื่อวิชา" class="${inputCls} flex-1">
              <input data-y="${yi}" data-i="${i}" data-f="credit" value="${esc(creditToText(r.credit))}" inputmode="decimal" autocomplete="off" aria-label="${unitLabel}" class="${inputCls} w-14 shrink-0 text-center">
              <input data-y="${yi}" data-i="${i}" data-f="grade" value="${esc(r.grade)}" autocomplete="off" aria-label="ผลการเรียน" class="${inputCls} w-12 shrink-0 text-center">
              <button type="button" data-del="${i}" data-y="${yi}" tabindex="-1" title="ลบแถว" aria-label="ลบแถว" class="w-6 shrink-0 text-red-500 hover:text-red-700"><i class="fa-solid fa-trash-can text-xs"></i></button>
            </div>`
          )
          .join("")}
      </div>`
    ).join("")}`;
  refreshCard(yi);
}

// อัปเดตสี/สถานะโดยไม่วาดช่องใหม่ (กันเคอร์เซอร์หลุด)
function refreshCard(yi) {
  const y = hsYears[yi];
  const ours = oursMap(y);
  let bad = 0;
  y.rows.forEach((r, i) => {
    const line = document.querySelector(`[data-line="${yi}-${i}"]`);
    if (!line) return;
    const problems = rowProblems(r, y);
    if (problems.length) bad++;
    const custom = !rowIsBlank(r) && !sameAsOurs(r, ours);
    line.classList.toggle("border-amber-400", custom);
    line.classList.toggle("border-transparent", !custom);
    line.querySelectorAll("input").forEach((el) => {
      const isBad = problems.indexOf(el.dataset.f) !== -1;
      const odd = !isBad && el.dataset.f === "credit" && creditOdd(r);
      el.classList.toggle("border-red-500", isBad);
      el.classList.toggle("bg-red-50", isBad);
      el.classList.toggle("border-amber-400", odd);
      el.classList.toggle("bg-amber-100", odd);
      el.classList.toggle("border-gray-200", !isBad && !odd);
    });
  });
  const n = y.rows.filter((r) => !rowIsBlank(r)).length;
  const el = document.querySelector(`[data-card="${yi}"] [data-card-status]`);
  el.innerHTML =
    (n ? `<span class="text-gray-500">${n} วิชา</span>` : '<span class="text-red-600">ยังไม่มีผล</span>') +
    (bad ? ` · <span class="text-red-600">ยังไม่ครบ ${bad} แถว</span>` : "") +
    (y.dirty ? ' · <span class="text-amber-600">ยังไม่ได้บันทึก</span>' : "");
}

function updateHint() {
  const dirty = hsYears.filter((y) => y.dirty);
  const odd = hsYears.some((y) => y.rows.some(creditOdd));
  document.getElementById("saveBtn").disabled = dirty.length === 0;
  document.getElementById("rowsHint").innerHTML =
    (dirty.length ? `<span class="text-amber-600">แก้ไขแล้วยังไม่ได้บันทึก: ปี ${dirty.map((y) => esc(y.year)).join(", ")}</span>` : "ยังไม่มีการแก้ไข") +
    (odd ? '<br><span class="text-amber-700">มีเวลาเรียนที่สูงหรือต่ำผิดปกติ (ช่องสีเหลือง) ตรวจว่าเลือกชั่วโมง/หน่วยกิตถูกหรือไม่</span>' : "");
}

function markDirty(yi) {
  hsYears[yi].dirty = true;
  refreshCard(yi);
  updateHint();
}

// ---------- การกรอก ----------
function onRowInput(e) {
  const t = e.target;
  if (t.dataset.f === undefined) return;
  const yi = Number(t.dataset.y);
  const row = hsYears[yi].rows[Number(t.dataset.i)];
  row[t.dataset.f] = t.dataset.f === "credit" ? textToCredit(t.value) : t.value;
  markDirty(yi);
}

function onCardChange(e) {
  const t = e.target;
  if (t.dataset.gradeLevel === undefined) return;
  const yi = Number(t.dataset.y);
  hsYears[yi].grade = t.value;
  markDirty(yi);
}

function onCardClick(e) {
  const add = e.target.closest("[data-add]");
  if (add) return addRow(Number(add.dataset.add), HS_TYPES[Number(add.dataset.type)]);
  const del = e.target.closest("[data-del]");
  if (del) {
    const yi = Number(del.dataset.y);
    hsYears[yi].rows.splice(Number(del.dataset.del), 1);
    renderCard(yi);
    markDirty(yi);
    return;
  }
  const copy = e.target.closest("[data-copy]");
  if (copy) copyOurs(Number(copy.dataset.copy));
}

function focusCell(yi, i, field) {
  const el = document.querySelector(`input[data-y="${yi}"][data-i="${i}"][data-f="${field}"]`);
  if (el) {
    el.focus();
    el.select();
  }
}

function addRow(yi, type) {
  const y = hsYears[yi];
  // มีแถวว่างของกลุ่มนี้อยู่แล้ว ใช้แถวนั้น
  let i = y.rows.findIndex((r) => r.subjectType === type && rowIsBlank(r));
  if (i === -1) {
    y.rows.push({ subjectId: "", subjectName: "", subjectType: type, credit: "", grade: type === "กิจกรรมพัฒนาผู้เรียน" ? "ผ" : "" });
    i = y.rows.length - 1;
    renderCard(yi);
  }
  focusCell(yi, i, "subjectId");
}

// Enter = ช่องถัดไป; จบแถวสุดท้ายของกลุ่ม = ขึ้นแถวใหม่; รหัสว่างในแถวว่าง = ไปกลุ่ม/ปีถัดไป
function onRowKeydown(e) {
  const t = e.target;
  if (e.key !== "Enter" || e.isComposing || t.dataset.f === undefined) return;
  e.preventDefault();
  const yi = Number(t.dataset.y);
  const i = Number(t.dataset.i);
  const y = hsYears[yi];
  const row = y.rows[i];
  const type = row.subjectType;

  if (t.dataset.f === "subjectId" && rowIsBlank(row) && type !== "กิจกรรมพัฒนาผู้เรียน") return nextGroup(yi, i);
  if (t.dataset.f === "subjectName" && rowIsBlank(row)) return nextGroup(yi, i);
  const order = ["subjectId", "subjectName", "credit", "grade"];
  const k = order.indexOf(t.dataset.f);
  if (k < 3) return focusCell(yi, i, order[k + 1]);

  const next = y.rows.findIndex((r, j) => j > i && r.subjectType === type);
  if (next !== -1) return focusCell(yi, next, String(y.rows[next].subjectName || "").trim() ? "grade" : "subjectId");
  addRow(yi, type);
}

function nextGroup(yi, blankIndex) {
  const type = hsYears[yi].rows[blankIndex].subjectType;
  hsYears[yi].rows.splice(blankIndex, 1);
  renderCard(yi);
  const ti = HS_TYPES.indexOf(type);
  if (ti < HS_TYPES.length - 1) return addRow(yi, HS_TYPES[ti + 1]);
  if (yi < hsYears.length - 1) return addRow(yi + 1, HS_TYPES[0]);
  document.getElementById("saveBtn").focus();
}

async function copyOurs(yi) {
  const y = hsYears[yi];
  const list = oursFor(y.yearId, y.grade);
  if (list.length === 0) {
    Swal.fire({ icon: "info", title: "ยังไม่มีหลักสูตร", text: `ปี ${y.year} ยังไม่มีหลักสูตรของชั้น ${y.grade} ในระบบ — เพิ่มวิชาเองได้ด้วยปุ่ม "เพิ่ม"`, confirmButtonColor: "#268244" });
    return;
  }
  if (y.rows.some((r) => !rowIsBlank(r))) {
    const r = await Swal.fire({
      icon: "question",
      title: "ใช้รายวิชาหลักสูตรเรา",
      text: `รายการของปี ${y.year} จะถูกแทนที่ด้วยรายวิชาตามหลักสูตร (ผลการเรียนของวิชาที่รหัสตรงกันจะคงไว้) ต้องการทำต่อหรือไม่`,
      showCancelButton: true,
      confirmButtonText: "ใช้หลักสูตรเรา",
      cancelButtonText: "ยกเลิก",
      confirmButtonColor: "#268244",
    });
    if (!r.isConfirmed) return;
  }
  const oldGrade = {};
  y.rows.forEach((x) => (oldGrade[x.subjectId] = x.grade));
  y.rows = list.map((s) => ({
    subjectId: s.subjectId,
    subjectName: s.subjectName,
    subjectType: s.subjectType,
    credit: String(s.credit),
    grade: oldGrade[s.subjectId] || (s.subjectType === "กิจกรรมพัฒนาผู้เรียน" ? "ผ" : ""),
  }));
  renderCard(yi);
  markDirty(yi);
  const first = y.rows.findIndex((r) => !String(r.grade).trim());
  if (first !== -1) focusCell(yi, first, "grade");
}

// ---------- บันทึก ----------
// กิจกรรมที่ ปพ.1 ไม่มีรหัส -> ตั้งรหัสภายในให้ (ก-1, ก-2, ...) ไม่ซ้ำในปีเดียวกัน
function rowsForSave(y) {
  const rows = y.rows.filter((r) => !rowIsBlank(r));
  const used = {};
  rows.forEach((r) => (used[String(r.subjectId || "").trim()] = true));
  let n = 1;
  return rows.map((r) => {
    let id = String(r.subjectId || "").trim();
    if (!id) {
      while (used["ก-" + n]) n++;
      id = "ก-" + n;
      used[id] = true;
    }
    return {
      subjectId: id,
      subjectName: String(r.subjectName).trim(),
      subjectType: r.subjectType,
      credit: String(r.credit || "").trim(),
      grade: String(r.grade).trim(),
    };
  });
}

async function saveYears() {
  const st = hsData && hsData.student;
  if (!st) return;
  const dirty = hsYears.filter((y) => y.dirty);
  const bad = dirty.filter((y) => y.rows.some((r) => rowProblems(r, y).length));
  // ไม่มีวิชาและไม่เคยมีผล = ไม่มีอะไรให้บันทึก
  const ready = dirty.filter((y) => bad.indexOf(y) === -1 && (rowsForSave(y).length > 0 || y.savedCount > 0));
  const badText = bad.map((y) => `ปี ${esc(y.year)}`).join(", ");
  if (ready.length === 0) {
    Swal.fire({
      icon: "warning",
      title: bad.length ? "ข้อมูลยังไม่ครบ" : "ยังไม่มีข้อมูลให้บันทึก",
      text: bad.length ? `${badText} มีช่องที่ยังไม่ครบ ไม่ถูกต้อง หรือรหัสวิชาซ้ำ (ช่องสีแดง) — แก้ไขหรือลบแถวก่อนบันทึก` : "กรอกรายวิชาอย่างน้อย 1 วิชาก่อน",
      confirmButtonColor: "#268244",
    });
    return;
  }
  const hasDelete = ready.some((y) => rowsForSave(y).length === 0);
  const confirm = await Swal.fire({
    icon: hasDelete ? "warning" : "question",
    title: "ยืนยันการบันทึก",
    html: `
      <p class="text-sm mb-2">${esc(st.fullName)}</p>
      <ul class="text-sm text-left list-disc ml-6 space-y-1">
        ${ready
          .map((y) => {
            const n = rowsForSave(y).length;
            return n
              ? `<li>ปี ${esc(y.year)} (${esc(y.grade)}) ${n} วิชา${y.savedCount ? ` — แทนที่ผลเดิม ${y.savedCount} วิชา` : ""}</li>`
              : `<li class="text-red-600">ปี ${esc(y.year)} — ลบผลเดิมทั้งหมด ${y.savedCount} วิชา</li>`;
          })
          .join("")}
      </ul>
      ${bad.length ? `<p class="text-sm text-amber-700 mt-3">${badText} ยังไม่ครบ จะยังไม่บันทึก แต่ข้อมูลที่กรอกไว้ยังอยู่ในหน้านี้</p>` : ""}`,
    showCancelButton: true,
    confirmButtonText: "บันทึก",
    cancelButtonText: "ยกเลิก",
    confirmButtonColor: hasDelete ? "#dc2626" : "#268244",
  });
  if (!confirm.isConfirmed) return;

  try {
    const result = await callApi("saveHistoricalStudentResults", {
      studentId: st.studentId,
      years: ready.map((y) => ({ academicYearId: y.yearId, gradeLevel: y.grade, rows: rowsForSave(y) })),
    });
    if (result.status !== "success") {
      Swal.fire({ icon: "error", title: "ไม่สำเร็จ", text: result.message, confirmButtonColor: "#268244" });
      return;
    }
    ready.forEach((y) => (y.dirty = false));
    await Swal.fire({ icon: "success", title: "บันทึกสำเร็จ", text: result.message, confirmButtonColor: "#268244" });
    loadStudent(st.studentId, bad);
  } catch (err) {
    Swal.fire({ icon: "error", title: "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ", text: "ข้อมูลที่กรอกยังอยู่ในหน้านี้ กรุณาลองบันทึกอีกครั้ง", confirmButtonColor: "#268244" });
  }
}
