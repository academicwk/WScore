/**
 * W-Score : บันทึกผลการเรียนย้อนหลังรายคน (นักเรียนย้ายมา) — 19 ธ.ค. 2569
 * เลือกนักเรียน -> เลือกปี/ชั้น -> แก้รายวิชา (รหัส ชื่อ ประเภท หน่วยกิต ผล) -> บันทึกแทนที่ผลทั้งปีของคนนั้น
 * วิชาที่ตรงกับหลักสูตรของเราทุกอย่าง ระบบเก็บแบบปกติ; วิชาที่ต่าง ระบบเก็บชื่อ/ประเภท/หน่วยกิตตามโรงเรียนเดิม
 */

const HS_TYPES = ["พื้นฐาน", "เพิ่มเติม", "กิจกรรมพัฒนาผู้เรียน"];
const HS_NUMERIC = ["0", "1", "1.5", "2", "2.5", "3", "3.5", "4"];

let hsData = null; // ข้อมูลจาก getHistoricalStudentPageData
let hsStudents = [];
let hsRows = []; // [{subjectId, subjectName, subjectType, credit, grade, source}]
let hsDirty = false;

document.addEventListener("DOMContentLoaded", function () {
  const params = new URLSearchParams(window.location.search);
  loadStudent(params.get("studentId") || "");

  const search = document.getElementById("studentSearch");
  search.addEventListener("input", renderSearchResults);
  search.addEventListener("focus", renderSearchResults);
  document.addEventListener("click", function (e) {
    if (!e.target.closest("#studentSearch") && !e.target.closest("#studentResults")) {
      document.getElementById("studentResults").classList.add("hidden");
    }
  });

  document.getElementById("yearSelect").addEventListener("change", async function () {
    if (!(await hsConfirmDiscard())) {
      this.value = this.dataset.prev || "";
      return;
    }
    const opt = hsData.yearOptions.find((o) => o.academicYearId === this.value);
    loadRowsForYear(this.value, opt ? opt.gradeLevel : "");
  });
  document.getElementById("gradeSelect").addEventListener("change", function () {
    hsDirty = true;
    renderRows();
  });
  document.getElementById("copyOursBtn").addEventListener("click", copyOurs);
  document.getElementById("addRowBtn").addEventListener("click", function () {
    hsRows.push({ subjectId: "", subjectName: "", subjectType: "พื้นฐาน", credit: "", grade: "", source: "" });
    hsDirty = true;
    renderRows();
    const inputs = document.querySelectorAll('#rowsBody input[data-f="subjectId"]');
    if (inputs.length) inputs[inputs.length - 1].focus();
  });
  document.getElementById("saveBtn").addEventListener("click", saveYear);

  document.getElementById("rowsBody").addEventListener("input", onRowInput);
  document.getElementById("rowsBody").addEventListener("change", onRowInput);
  document.getElementById("rowsBody").addEventListener("click", function (e) {
    const btn = e.target.closest("[data-del]");
    if (!btn) return;
    hsRows.splice(Number(btn.dataset.del), 1);
    hsDirty = true;
    renderRows();
  });

  window.addEventListener("beforeunload", function (e) {
    if (hsDirty) {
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
  if (!hsDirty) return true;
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

async function loadStudent(studentId, keepYearId) {
  try {
    const result = await callApi("getHistoricalStudentPageData", { studentId: studentId });
    if (result.status !== "success") {
      Swal.fire({ icon: "error", title: "โหลดข้อมูลไม่สำเร็จ", text: result.message, confirmButtonColor: "#268244" });
      return;
    }
    hsData = result.data;
    hsStudents = hsData.students || [];
    hsDirty = false;
    renderStudentInfo();
    if (!hsData.student) {
      document.getElementById("editorCard").classList.add("hidden");
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.set("studentId", hsData.student.studentId);
    window.history.replaceState(null, "", url.toString());

    const yearSelect = document.getElementById("yearSelect");
    yearSelect.innerHTML = hsData.yearOptions
      .map((o) => {
        const n = hsData.results.filter((r) => r.academicYearId === o.academicYearId).length;
        return `<option value="${o.academicYearId}">${o.year} (ตอนเรียน ${o.gradeLevel})${n ? " — มีผล " + n + " วิชา" : ""}</option>`;
      })
      .join("");
    document.getElementById("editorCard").classList.toggle("hidden", hsData.yearOptions.length === 0);
    if (hsData.yearOptions.length === 0) return;
    const opt = hsData.yearOptions.find((o) => o.academicYearId === keepYearId) || hsData.yearOptions[0];
    loadRowsForYear(opt.academicYearId, opt.gradeLevel);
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

function loadRowsForYear(yearId, gradeLevel) {
  const yearSelect = document.getElementById("yearSelect");
  yearSelect.value = yearId;
  yearSelect.dataset.prev = yearId;
  const existing = hsData.results.filter((r) => r.academicYearId === yearId);
  const grade = existing.length ? existing[0].gradeLevel : gradeLevel;
  document.getElementById("gradeSelect").value = grade;
  const ours = {};
  oursFor(yearId, grade).forEach((s) => (ours[s.subjectId] = s));
  hsRows = existing.map((r) => {
    const o = ours[r.subjectId] || {};
    return {
      subjectId: r.subjectId,
      subjectName: r.subjectName || o.subjectName || "",
      subjectType: r.subjectType || o.subjectType || "พื้นฐาน",
      credit: r.subjectName ? r.credit : o.credit !== undefined ? o.credit : r.credit,
      grade: r.grade,
      source: r.source,
    };
  });
  hsDirty = false;
  renderRows();
}

async function copyOurs() {
  const yearId = document.getElementById("yearSelect").value;
  const grade = document.getElementById("gradeSelect").value;
  const list = oursFor(yearId, grade);
  if (list.length === 0) {
    Swal.fire({ icon: "info", title: "ยังไม่มีหลักสูตร", text: `ปีนี้ยังไม่มีหลักสูตรของชั้น ${grade} ในระบบ — เพิ่มวิชาเองได้ด้วยปุ่ม "เพิ่มวิชา"`, confirmButtonColor: "#268244" });
    return;
  }
  if (hsRows.length) {
    const r = await Swal.fire({
      icon: "question",
      title: "คัดลอกรายวิชาจากหลักสูตรของเรา",
      text: "รายการที่มีอยู่จะถูกแทนที่ด้วยรายวิชาตามหลักสูตร (ผลการเรียนของวิชาที่รหัสตรงกันจะคงไว้) ต้องการทำต่อหรือไม่",
      showCancelButton: true,
      confirmButtonText: "คัดลอก",
      cancelButtonText: "ยกเลิก",
      confirmButtonColor: "#268244",
    });
    if (!r.isConfirmed) return;
  }
  const oldGrade = {};
  hsRows.forEach((x) => (oldGrade[x.subjectId] = x.grade));
  hsRows = list.map((s) => ({
    subjectId: s.subjectId,
    subjectName: s.subjectName,
    subjectType: s.subjectType,
    credit: s.credit,
    grade: oldGrade[s.subjectId] || (s.subjectType === "กิจกรรมพัฒนาผู้เรียน" ? "ผ" : ""),
    source: "",
  }));
  hsDirty = true;
  renderRows();
}

function rowStatus(row, ours) {
  const o = ours[String(row.subjectId).trim()];
  if (!o) return { label: "วิชาโรงเรียนเดิม", cls: "text-amber-700 bg-amber-50" };
  const same = o.subjectName === String(row.subjectName).trim() && o.subjectType === row.subjectType && Number(o.credit) === Number(row.credit || 0);
  return same ? { label: "ตรงหลักสูตรเรา", cls: "text-wprimary bg-wprimary-light/60" } : { label: "ต่างจากหลักสูตร", cls: "text-amber-700 bg-amber-50" };
}

function gradeOk(row) {
  const s = String(row.grade || "").trim();
  if (s === "") return false;
  if (row.subjectType === "กิจกรรมพัฒนาผู้เรียน") return ["ผ", "มผ", "ผ่าน", "ไม่ผ่าน"].indexOf(s) !== -1;
  const n = Number(s);
  return !isNaN(n) && HS_NUMERIC.indexOf(String(n)) !== -1;
}

function renderRows() {
  const yearId = document.getElementById("yearSelect").value;
  const grade = document.getElementById("gradeSelect").value;
  const ours = {};
  oursFor(yearId, grade).forEach((s) => (ours[s.subjectId] = s));
  const inputCls = "w-full border border-gray-200 rounded px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-wprimary/30";

  const body = document.getElementById("rowsBody");
  if (hsRows.length === 0) {
    body.innerHTML = `<tr><td colspan="7" class="text-center text-gray-400 py-6 text-sm">ยังไม่มีผลการเรียนของปีนี้ — กด "คัดลอกรายวิชาจากหลักสูตรของเรา" หรือ "เพิ่มวิชา"</td></tr>`;
  } else {
    body.innerHTML = hsRows
      .map((r, i) => {
        const st = rowStatus(r, ours);
        const bad = !gradeOk(r);
        return `<tr class="border-b border-gray-100">
          <td class="px-2 py-1"><input data-i="${i}" data-f="subjectId" value="${esc(r.subjectId)}" class="${inputCls}"></td>
          <td class="px-2 py-1"><input data-i="${i}" data-f="subjectName" value="${esc(r.subjectName)}" class="${inputCls}"></td>
          <td class="px-2 py-1"><select data-i="${i}" data-f="subjectType" class="${inputCls}">
            ${HS_TYPES.map((t) => `<option ${t === r.subjectType ? "selected" : ""}>${t}</option>`).join("")}
          </select></td>
          <td class="px-2 py-1"><input data-i="${i}" data-f="credit" inputmode="decimal" value="${esc(r.credit)}" class="${inputCls} text-center"></td>
          <td class="px-2 py-1"><input data-i="${i}" data-f="grade" value="${esc(r.grade)}" class="${inputCls} text-center ${bad ? "border-red-500 bg-red-50" : ""}"></td>
          <td class="px-2 py-1 text-center"><span class="text-[11px] px-2 py-0.5 rounded-full ${st.cls}">${st.label}</span></td>
          <td class="px-2 py-1 text-center"><button type="button" data-del="${i}" class="text-red-500 hover:text-red-700" title="ลบแถว"><i class="fa-solid fa-trash-can"></i></button></td>
        </tr>`;
      })
      .join("");
  }
  updateHint();
}

function onRowInput(e) {
  const t = e.target;
  if (t.dataset.i === undefined) return;
  const i = Number(t.dataset.i);
  hsRows[i][t.dataset.f] = t.value;
  hsDirty = true;
  if (t.dataset.f === "subjectType" && t.value === "กิจกรรมพัฒนาผู้เรียน" && !String(hsRows[i].grade || "").trim()) {
    hsRows[i].grade = "ผ"; // กิจกรรมใส่ "ผ" รอไว้
    const gi = t.closest("tr").querySelector('input[data-f="grade"]');
    if (gi) gi.value = "ผ";
  }
  if (e.type === "change" || t.dataset.f === "grade") {
    // อัปเดตสถานะ/สีของแถวนั้นโดยไม่วาดใหม่ทั้งตาราง (กันเคอร์เซอร์หลุด)
    const tr = t.closest("tr");
    const yearId = document.getElementById("yearSelect").value;
    const grade = document.getElementById("gradeSelect").value;
    const ours = {};
    oursFor(yearId, grade).forEach((s) => (ours[s.subjectId] = s));
    const st = rowStatus(hsRows[i], ours);
    const badge = tr.querySelector("td:nth-child(6) span");
    badge.className = "text-[11px] px-2 py-0.5 rounded-full " + st.cls;
    badge.textContent = st.label;
    const gi = tr.querySelector('input[data-f="grade"]');
    const bad = !gradeOk(hsRows[i]);
    gi.classList.toggle("border-red-500", bad);
    gi.classList.toggle("bg-red-50", bad);
  }
  updateHint();
}

function updateHint() {
  const bad = hsRows.filter((r) => !gradeOk(r)).length;
  const custom = hsRows.filter((r) => r.subjectId && !(oursFor(document.getElementById("yearSelect").value, document.getElementById("gradeSelect").value).some((o) => o.subjectId === String(r.subjectId).trim()))).length;
  document.getElementById("rowsHint").innerHTML =
    `${hsRows.length} วิชา` +
    (custom ? ` · วิชาโรงเรียนเดิม ${custom} วิชา` : "") +
    (bad ? ` · <span class="text-red-600">ผลการเรียนยังไม่ครบ/ไม่ถูกต้อง ${bad} แถว (0, 1, 1.5, 2, 2.5, 3, 3.5, 4 / กิจกรรม: ผ, มผ)</span>` : "") +
    (hsDirty ? ' · <span class="text-amber-600">ยังไม่ได้บันทึก</span>' : "") +
    '<br>การบันทึกจะ "แทนที่" ผลทั้งหมดของนักเรียนคนนี้ในปีนี้ด้วยรายการในตาราง (ปีอื่นไม่ถูกแตะ)';
}

async function saveYear() {
  const st = hsData && hsData.student;
  if (!st) return;
  const yearId = document.getElementById("yearSelect").value;
  const grade = document.getElementById("gradeSelect").value;
  const opt = hsData.yearOptions.find((o) => o.academicYearId === yearId);
  const badRows = hsRows.filter((r) => !gradeOk(r) || !String(r.subjectId).trim() || !String(r.subjectName).trim()).length;
  if (badRows) {
    Swal.fire({ icon: "warning", title: "ข้อมูลยังไม่ครบ", text: `มี ${badRows} แถวที่รหัส/ชื่อวิชา หรือผลการเรียนยังไม่ครบหรือไม่ถูกต้อง (ช่องสีแดง) — แก้ไขหรือลบแถวก่อนบันทึก`, confirmButtonColor: "#268244" });
    return;
  }
  const confirm = await Swal.fire({
    icon: "question",
    title: "ยืนยันการบันทึก",
    text:
      hsRows.length === 0
        ? `ไม่มีรายวิชาในตาราง — ผลการเรียนปี ${opt ? opt.year : yearId} ของ ${st.fullName} จะถูกลบทั้งหมด ต้องการทำต่อหรือไม่`
        : `บันทึกผลปี ${opt ? opt.year : yearId} (ชั้น ${grade}) ของ ${st.fullName} จำนวน ${hsRows.length} วิชา แทนที่ผลเดิมของปีนี้ใช่หรือไม่`,
    showCancelButton: true,
    confirmButtonText: "บันทึก",
    cancelButtonText: "ยกเลิก",
    confirmButtonColor: hsRows.length === 0 ? "#dc2626" : "#268244",
  });
  if (!confirm.isConfirmed) return;

  const result = await callApi("saveHistoricalStudentResults", {
    studentId: st.studentId,
    academicYearId: yearId,
    gradeLevel: grade,
    rows: hsRows.map((r) => ({
      subjectId: String(r.subjectId).trim(),
      subjectName: String(r.subjectName).trim(),
      subjectType: r.subjectType,
      credit: String(r.credit).trim(),
      grade: String(r.grade).trim(),
    })),
  });
  if (result.status === "success") {
    hsDirty = false;
    await Swal.fire({ icon: "success", title: "บันทึกสำเร็จ", text: result.message, confirmButtonColor: "#268244" });
    loadStudent(st.studentId, yearId);
  } else {
    Swal.fire({ icon: "error", title: "ไม่สำเร็จ", text: result.message, confirmButtonColor: "#268244" });
  }
}
