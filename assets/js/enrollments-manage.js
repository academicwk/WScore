/**
 * W-Score : จัดนักเรียนเข้าห้องเรียน (สำหรับนายทะเบียน / ผู้ช่วยนายทะเบียน)
 */

let allYears = [];
let allClasses = [];
let rawClassesData = [];
let currentEnrollments = [];

document.addEventListener("DOMContentLoaded", async function () {
  loadStats();
  await loadPageData();

  document.getElementById("yearFilter").addEventListener("change", () => {
    renderClassOptionsForYear();
    renderEmptyTable("กรุณาเลือกห้องเรียน");
  });
  document.getElementById("classFilter").addEventListener("change", loadEnrollments);
  document.getElementById("addEnrollmentBtn").addEventListener("click", openEnrollmentModal);
  document.getElementById("enrollmentForm").addEventListener("submit", handleSubmitEnrollment);
});

async function loadPageData() {
  const result = await callApiCached("getEnrollmentsPageData");
  if (result.status !== "success") {
    renderEmptyTable(result.message);
    return;
  }

  allYears = result.data.academicYears;
  rawClassesData = result.data.classes;

  const options = allYears.map((y) => `<option value="${y.AcademicYearID}">${y.Year}</option>`).join("");
  document.getElementById("yearFilter").innerHTML = options;

  const current = allYears.find((y) => y.IsCurrent === true || String(y.IsCurrent).toUpperCase() === "TRUE");
  if (current) document.getElementById("yearFilter").value = current.AcademicYearID;

  renderClassOptionsForYear();
}

function renderClassOptionsForYear() {
  const yearId = document.getElementById("yearFilter").value;
  allClasses = rawClassesData.filter((c) => String(c.AcademicYearID) === String(yearId));

  const options = allClasses
    .map((c) => `<option value="${c.ClassID}">${c.GradeLevel}/${c.RoomNumber}</option>`)
    .join("");

  document.getElementById("classFilter").innerHTML = `<option value="">- เลือกห้องเรียน -</option>` + options;
}

function renderEmptyTable(message) {
  document.getElementById("enrollmentTableBody").innerHTML =
    `<tr><td colspan="4" class="text-center text-gray-400 py-6">${message}</td></tr>`;
}

async function loadEnrollments() {
  const classId = document.getElementById("classFilter").value;
  if (!classId) {
    renderEmptyTable("กรุณาเลือกห้องเรียน");
    return;
  }

  renderEmptyTable("กำลังโหลดข้อมูล...");

  try {
    const result = await callApi("getEnrollmentsByClass", { classId });

    if (result.status !== "success") {
      renderEmptyTable(result.message);
      return;
    }

    currentEnrollments = result.data;
    renderEnrollmentTable(currentEnrollments);
  } catch (err) {
    renderEmptyTable("เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ");
  }
}

function renderEnrollmentTable(enrollments) {
  const tbody = document.getElementById("enrollmentTableBody");

  if (enrollments.length === 0) {
    renderEmptyTable("ยังไม่มีนักเรียนในห้องนี้");
    return;
  }

  tbody.innerHTML = enrollments
    .map(
      (en) => `
    <tr class="border-b border-gray-100">
      <td class="px-4 py-3 font-medium text-wsecondary">${en.studentNumber}</td>
      <td class="px-4 py-3 text-gray-600">${en.studentId}</td>
      <td class="px-4 py-3 text-gray-700">${en.fullName}${enrollStatusBadge(en.status)}</td>
      <td class="px-4 py-3 text-right whitespace-nowrap">
        <button onclick='openEnrollmentModal(${JSON.stringify(en)})' class="text-wprimary hover:underline text-xs font-medium mr-3">แก้ไขเลขที่</button>
        <button onclick="deleteEnrollment('${en.enrollmentId}')" class="text-red-500 hover:underline text-xs font-medium">นำออก</button>
      </td>
    </tr>`
    )
    .join("");
}

let availableStudentsMap = {};
let importedValidStudentIds = [];

async function openEnrollmentModal(data) {
  const classId = document.getElementById("classFilter").value;
  if (!classId) {
    Swal.fire({ icon: "warning", title: "กรุณาเลือกห้องเรียนก่อน", confirmButtonColor: "#268244" });
    return;
  }

  document.getElementById("enrollmentForm").reset();
  document.getElementById("importPreview").classList.add("hidden");
  document.getElementById("importInvalidNote").classList.add("hidden");
  importedValidStudentIds = [];

  const isEdit = !!(data && data.enrollmentId);
  document.getElementById("f-isEdit").value = isEdit ? "1" : "0";
  document.getElementById("f-enrollmentId").value = isEdit ? data.enrollmentId : "";
  document.getElementById("modalTitle").textContent = isEdit ? "แก้ไขเลขที่ในห้อง" : "เพิ่มนักเรียนเข้าห้อง (นำเข้าจากไฟล์)";

  document.getElementById("f-editWrap").classList.toggle("hidden", !isEdit);
  document.getElementById("f-importWrap").classList.toggle("hidden", isEdit);

  if (isEdit) {
    document.getElementById("f-studentId").innerHTML = `<option value="${data.studentId}">${data.studentId} - ${data.fullName}</option>`;
    document.getElementById("f-studentNumber").value = data.studentNumber;
    document.getElementById("f-studentNumber").required = true;
  } else {
    document.getElementById("f-studentNumber").required = false;

    const yearId = document.getElementById("yearFilter").value;
    const result = await callApi("getAvailableStudents", { academicYearId: yearId });
    availableStudentsMap = {};
    if (result.status === "success") {
      result.data.forEach((s) => {
        availableStudentsMap[String(s.studentId)] = s.fullName;
      });
    }

    document.getElementById("f-importFile").value = "";
    document.getElementById("downloadTemplateBtn").onclick = downloadImportTemplate;
    document.getElementById("f-importFile").onchange = handleImportFileChange;
  }

  document.getElementById("enrollmentModal").classList.remove("hidden");
}

function downloadImportTemplate() {
  const wsData = [["รหัสประจำตัวนักเรียน"], ["S0001"], ["S0002"]];
  const ws = XLSX.utils.aoa_to_sheet(wsData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "รายชื่อนักเรียน");
  XLSX.writeFile(wb, "แบบฟอร์มนำเข้านักเรียนเข้าห้อง.xlsx");
}

function handleImportFileChange(e) {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function (evt) {
    try {
      const data = new Uint8Array(evt.target.result);
      const workbook = XLSX.read(data, { type: "array" });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1 });

      const header = (rows[0] || []).map((h) => String(h).trim());
      let colIndex = header.findIndex((h) => h.indexOf("รหัสประจำตัว") !== -1);
      if (colIndex === -1) colIndex = 0;

      const rawIds = rows
        .slice(1)
        .map((r) => (r[colIndex] !== undefined ? String(r[colIndex]).trim() : ""))
        .filter((id) => id !== "");

      renderImportPreview(rawIds);
    } catch (err) {
      Swal.fire({ icon: "error", title: "ไม่สามารถอ่านไฟล์นี้ได้", text: "กรุณาตรวจสอบรูปแบบไฟล์", confirmButtonColor: "#268244" });
    }
  };
  reader.readAsArrayBuffer(file);
}

function renderImportPreview(rawIds) {
  const validIds = [];
  const invalidIds = [];

  rawIds.forEach((id) => {
    if (availableStudentsMap.hasOwnProperty(id)) {
      validIds.push(id);
    } else {
      invalidIds.push(id);
    }
  });

  validIds.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  importedValidStudentIds = validIds;

  const listEl = document.getElementById("importPreviewList");
  document.getElementById("importPreview").classList.remove("hidden");
  document.getElementById("importValidCount").textContent = validIds.length;

  if (validIds.length === 0) {
    listEl.innerHTML = `<div class="text-center text-gray-400 text-sm py-4">ไม่พบรหัสนักเรียนที่นำเข้าได้</div>`;
  } else {
    listEl.innerHTML = validIds.map((id) => `<div class="px-3 py-2">${id} - ${availableStudentsMap[id]}</div>`).join("");
  }

  const invalidNote = document.getElementById("importInvalidNote");
  if (invalidIds.length > 0) {
    invalidNote.textContent = `พบ ${invalidIds.length} รหัสที่ไม่ถูกต้อง หรือถูกจัดเข้าห้องเรียนไปแล้ว: ${invalidIds.join(", ")}`;
    invalidNote.classList.remove("hidden");
  } else {
    invalidNote.classList.add("hidden");
  }
}

function closeEnrollmentModal() {
  document.getElementById("enrollmentModal").classList.add("hidden");
}

async function handleSubmitEnrollment(e) {
  e.preventDefault();

  const isEdit = document.getElementById("f-isEdit").value === "1";
  const classId = document.getElementById("classFilter").value;
  const yearId = document.getElementById("yearFilter").value;

  const submitBtn = document.querySelector("#enrollmentForm button[type='submit']");
  submitBtn.disabled = true;
  submitBtn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> กำลังบันทึก...';

  try {
    let result;

    if (isEdit) {
      const payload = {
        enrollmentId: document.getElementById("f-enrollmentId").value,
        studentNumber: document.getElementById("f-studentNumber").value,
      };
      result = await callApi("updateEnrollmentNumber", payload);
    } else {
      if (importedValidStudentIds.length === 0) {
        Swal.fire({ icon: "warning", title: "กรุณาอัพโหลดไฟล์รายชื่อนักเรียนก่อน", confirmButtonColor: "#268244" });
        submitBtn.disabled = false;
        submitBtn.innerHTML = "บันทึก";
        return;
      }
      result = await callApi("addEnrollmentsBulk", { studentIds: importedValidStudentIds, classId, academicYearId: yearId });
    }

    if (result.status === "success") {
      closeEnrollmentModal();
      clearApiCache("getClassesPageData");
      Swal.fire({ icon: "success", title: "บันทึกสำเร็จ", confirmButtonColor: "#268244", timer: 1200, showConfirmButton: false });
      loadEnrollments();
      loadStats();
    } else {
      Swal.fire({ icon: "error", title: "ไม่สำเร็จ", text: result.message, confirmButtonColor: "#268244" });
    }
  } catch (err) {
    Swal.fire({ icon: "error", title: "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ", confirmButtonColor: "#268244" });
  } finally {
    submitBtn.disabled = false;
    submitBtn.innerHTML = "บันทึก";
  }
}

async function deleteEnrollment(enrollmentId) {
  const confirmResult = await Swal.fire({
    icon: "warning",
    title: "ยืนยันการนำออก",
    text: "ต้องการนำนักเรียนออกจากห้องนี้ใช่หรือไม่",
    showCancelButton: true,
    confirmButtonText: "นำออก",
    cancelButtonText: "ยกเลิก",
    confirmButtonColor: "#d33",
  });

  if (!confirmResult.isConfirmed) return;

  const result = await callApi("deleteEnrollment", { enrollmentId });

  if (result.status === "success") {
    clearApiCache("getClassesPageData");
    Swal.fire({ icon: "success", title: "นำออกสำเร็จ", confirmButtonColor: "#268244", timer: 1200, showConfirmButton: false });
    loadEnrollments();
    loadStats();
  } else {
    Swal.fire({ icon: "error", title: "ไม่สำเร็จ", text: result.message, confirmButtonColor: "#268244" });
  }
}


// ===== Dashboard จำนวนนักเรียนปีการศึกษาปัจจุบัน (ระดับ > สายชั้น > ห้อง) =====
// ป้ายสถานะหลังชื่อนักเรียน (ทุกสถานะ; ขาดเรียนนานแสดง 2 ป้าย กำลังศึกษา + ขาดเรียนนาน)
function enrollStatusBadge(status) {
  const st = String(status || "").trim();
  if (!st) return "";
  const studying = `<span class="ml-2 text-[11px] font-medium px-2 py-0.5 rounded-full bg-green-100 text-green-700">กำลังศึกษา</span>`;
  if (st === "กำลังศึกษา") return studying;
  const cls = { "ขาดเรียนนาน": "bg-violet-100 text-violet-700", "ย้าย": "bg-amber-100 text-amber-700", "พ้นสภาพ": "bg-red-100 text-red-700", "จบการศึกษา": "bg-blue-100 text-blue-700" }[st] || "bg-gray-100 text-gray-600";
  // ขาดเรียนนาน นับว่ากำลังศึกษาด้วย -> แสดง 2 ป้าย
  return (st === "ขาดเรียนนาน" ? studying : "") + `<span class="ml-2 text-[11px] font-medium px-2 py-0.5 rounded-full ${cls}">${st.replace(/[&<>"']/g, "")}</span>`;
}

let statsData = null;
let unenrolledList = [];
const STATS_GRADE_ORDER = ["อนุบาล 1", "อนุบาล 2", "อนุบาล 3", "ป.1", "ป.2", "ป.3", "ป.4", "ป.5", "ป.6"];

function statsLevelOf(gradeLevel) {
  return String(gradeLevel).indexOf("อนุบาล") === 0 ? "ปฐมวัย" : "ประถมศึกษา";
}

function statsSum(rows) {
  return rows.reduce((a, r) => ({ total: a.total + r.total, male: a.male + r.male, female: a.female + r.female }), { total: 0, male: 0, female: 0 });
}

async function loadStats() {
  const body = document.getElementById("statsBody");
  try {
    const result = await callApi("getEnrollmentStats");
    if (result.status !== "success") {
      body.innerHTML = `<tr><td colspan="5" class="text-center text-red-500 py-4">${result.message}</td></tr>`;
      return;
    }
    statsData = result.data;
    renderStats(result.data);
    loadUnenrolled();
  } catch (err) {
    body.innerHTML = '<tr><td colspan="5" class="text-center text-red-500 py-4">เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ</td></tr>';
  }
}

function renderStats(data) {
  document.getElementById("statsYear").textContent = "ปี " + data.year;
  const classes = data.classes.slice().sort((a, b) => {
    const ga = STATS_GRADE_ORDER.indexOf(a.gradeLevel), gb = STATS_GRADE_ORDER.indexOf(b.gradeLevel);
    return ga - gb || Number(a.roomNumber) - Number(b.roomNumber);
  });
  const all = statsSum(classes);
  const levels = ["ปฐมวัย", "ประถมศึกษา"].map((name) => ({ name, rows: classes.filter((c) => statsLevelOf(c.gradeLevel) === name) }));

  const tile = (label, v, cls) => `<div class="border rounded-xl px-4 py-3 ${cls}">
      <div class="text-xs font-medium">${label}</div>
      <div class="text-2xl font-bold mt-1">${v.total.toLocaleString("th-TH")} <span class="text-xs font-normal">คน</span></div>
      <div class="text-xs mt-1">ชาย ${v.male.toLocaleString("th-TH")} · หญิง ${v.female.toLocaleString("th-TH")}</div>
    </div>`;
  document.getElementById("statsTiles").innerHTML =
    tile("รวมทั้งโรงเรียน", all, "bg-slate-50 border-slate-300 text-slate-700") +
    tile("ระดับปฐมวัย", statsSum(levels[0].rows), "bg-amber-50 border-amber-300 text-amber-700") +
    tile("ระดับประถมศึกษา", statsSum(levels[1].rows), "bg-green-50 border-green-300 text-green-700") +
    `<div class="border rounded-xl px-4 py-3 bg-blue-50 border-blue-300 text-blue-700">
      <div class="text-xs font-medium">สัดส่วนเพศ</div>
      <div class="text-sm mt-2"><span class="text-blue-700 font-bold">ชาย ${all.male}</span> · <span class="text-pink-600 font-bold">หญิง ${all.female}</span></div>
      <div class="text-xs mt-1">${classes.length} ห้องเรียน</div>
    </div>`;

  const num = (v, cls = "") => `<td class="px-3 py-1.5 text-right ${cls}">${v}</td>`;
  const row = (label, v, rooms, style, indent) => `<tr class="${style}">
      <td class="px-3 py-1.5" style="padding-left:${indent}px">${label}</td>
      <td class="px-3 py-1.5 text-center">${rooms === null ? "" : rooms}</td>
      ${num(v.total, "font-semibold")}${num(v.male, "text-blue-600")}${num(v.female, "text-pink-600")}</tr>`;

  let html = "";
  levels.forEach((lv) => {
    if (!lv.rows.length) return;
    const color = lv.name === "ปฐมวัย" ? "bg-amber-50 text-amber-800" : "bg-green-50 text-green-800";
    html += row("ระดับ" + lv.name, statsSum(lv.rows), lv.rows.length, color + " font-bold border-t border-gray-200", 12);
    STATS_GRADE_ORDER.forEach((g) => {
      const rows = lv.rows.filter((c) => c.gradeLevel === g);
      if (!rows.length) return;
      html += row(g, statsSum(rows), rows.length, "bg-gray-50 font-medium border-t border-gray-100", 28);
      rows.forEach((c) => {
        html += row("ห้อง " + escHtmlStats(c.gradeLevel + "/" + c.roomNumber), c, null, "border-t border-gray-100 text-gray-600", 48);
      });
    });
  });
  html += row("รวมทั้งหมด", all, classes.length, "bg-slate-100 font-bold border-t-2 border-gray-300", 12);
  document.getElementById("statsBody").innerHTML = classes.length ? html : '<tr><td colspan="5" class="text-center text-gray-400 py-4">ยังไม่มีห้องเรียนในปีนี้</td></tr>';
}

function escHtmlStats(t) {
  return String(t == null ? "" : t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}


// ===== นักเรียนที่ยังไม่จัดเข้าห้อง (สถานะกำลังศึกษา ปีปัจจุบัน) =====
async function loadUnenrolled() {
  const box = document.getElementById("unenrolledCard");
  if (!statsData) return;
  try {
    const result = await callApi("getAvailableStudents", { academicYearId: statsData.academicYearId });
    if (result.status !== "success") {
      box.classList.add("hidden"); // เช่น ผู้ช่วยนายทะเบียนไม่มีสิทธิ์จัดห้อง -> ไม่แสดงการ์ดนี้
      return;
    }
    unenrolledList = (result.data || []).slice().sort((a, b) => String(a.studentId).localeCompare(String(b.studentId), undefined, { numeric: true }));
    const n = unenrolledList.length;
    box.classList.remove("hidden");
    box.innerHTML = n
      ? `<button type="button" onclick="openUnenrolledModal()" class="w-full text-left bg-amber-50 border border-amber-300 text-amber-800 hover:bg-amber-100 rounded-xl px-4 py-3 transition flex items-center justify-between">
           <span><i class="fa-solid fa-user-clock mr-2"></i>นักเรียนที่ยังไม่จัดเข้าห้อง <span class="text-2xl font-bold ml-2">${n.toLocaleString("th-TH")}</span> คน</span>
           <span class="text-xs">กดเพื่อดูรายชื่อและจัดเข้าห้อง <i class="fa-solid fa-chevron-right ml-1"></i></span></button>`
      : `<div class="bg-green-50 border border-green-300 text-green-700 rounded-xl px-4 py-3"><i class="fa-solid fa-circle-check mr-2"></i>จัดนักเรียนเข้าห้องครบทุกคนแล้ว (สถานะกำลังศึกษา)</div>`;
  } catch (err) {
    box.classList.add("hidden");
  }
}

function openUnenrolledModal() {
  if (!unenrolledList.length || !statsData) return;
  const classes = statsData.classes.slice().sort((a, b) => {
    const ga = STATS_GRADE_ORDER.indexOf(a.gradeLevel), gb = STATS_GRADE_ORDER.indexOf(b.gradeLevel);
    return ga - gb || Number(a.roomNumber) - Number(b.roomNumber);
  });
  const roomOpts = (selected) =>
    '<option value="">- เลือกห้อง -</option>' +
    classes
      .map((c) => `<option value="${escHtmlStats(c.classId)}" ${selected === c.classId ? "selected" : ""}>${escHtmlStats(c.gradeLevel + "/" + c.roomNumber)} (มี ${c.total} คน)</option>`)
      .join("");
  const rows = unenrolledList
    .map(
      (s) => `<tr class="border-t border-gray-100">
        <td class="px-2 py-1.5 text-center"><input type="checkbox" class="un-check w-4 h-4" data-id="${escHtmlStats(s.studentId)}" checked></td>
        <td class="px-2 py-1.5 font-medium">${escHtmlStats(s.studentId)}</td>
        <td class="px-2 py-1.5 text-left">${escHtmlStats(s.fullName)}${enrollStatusBadge(s.status)}</td>
        <td class="px-2 py-1.5"><select class="un-room border border-gray-300 rounded px-2 py-1 text-sm" data-id="${escHtmlStats(s.studentId)}">${roomOpts("")}</select></td></tr>`
    )
    .join("");
  Swal.fire({
    title: "นักเรียนที่ยังไม่จัดเข้าห้อง " + unenrolledList.length + " คน",
    width: 760,
    showCancelButton: true,
    confirmButtonText: "จัดเข้าห้อง",
    cancelButtonText: "ปิด",
    confirmButtonColor: "#268244",
    html: `<div class="text-left text-sm">
      <div class="flex flex-wrap items-center gap-2 mb-2">
        <label class="text-gray-600">กำหนดห้องให้ทุกคนที่ติ๊ก:</label>
        <select id="unBulkRoom" class="border border-gray-300 rounded px-2 py-1 text-sm">${roomOpts("")}</select>
        <span class="text-xs text-gray-400">เลขที่เรียงต่อท้ายห้อง ตามเลขประจำตัวนักเรียน</span>
      </div>
      <div class="max-h-96 overflow-y-auto border border-gray-100 rounded-lg">
        <table class="w-full"><thead class="bg-gray-50 text-gray-500 text-xs sticky top-0"><tr>
          <th class="px-2 py-2 w-10"><input type="checkbox" id="unCheckAll" class="w-4 h-4" checked></th>
          <th class="px-2 py-2 text-left">เลขประจำตัว</th><th class="px-2 py-2 text-left">ชื่อ-นามสกุล</th><th class="px-2 py-2 text-left">ห้อง</th></tr></thead>
        <tbody>${rows}</tbody></table>
      </div></div>`,
    didOpen: (el) => {
      el.querySelector("#unCheckAll").addEventListener("change", (e) =>
        el.querySelectorAll(".un-check").forEach((c) => (c.checked = e.target.checked))
      );
      el.querySelector("#unBulkRoom").addEventListener("change", (e) => {
        if (!e.target.value) return;
        el.querySelectorAll(".un-check").forEach((c) => {
          if (c.checked) el.querySelector('.un-room[data-id="' + c.dataset.id + '"]').value = e.target.value;
        });
      });
    },
    preConfirm: () => {
      const el = Swal.getHtmlContainer();
      const byClass = {};
      let missingRoom = 0;
      el.querySelectorAll(".un-check").forEach((c) => {
        if (!c.checked) return;
        const room = el.querySelector('.un-room[data-id="' + c.dataset.id + '"]').value;
        if (!room) { missingRoom++; return; }
        (byClass[room] = byClass[room] || []).push(c.dataset.id);
      });
      const total = Object.keys(byClass).reduce((n, k) => n + byClass[k].length, 0);
      if (!total) { Swal.showValidationMessage("ติ๊กนักเรียนและเลือกห้องอย่างน้อย 1 คน"); return false; }
      if (missingRoom) { Swal.showValidationMessage("มี " + missingRoom + " คนที่ติ๊กไว้แต่ยังไม่ได้เลือกห้อง"); return false; }
      return byClass;
    },
  }).then(async (r) => {
    if (r.isConfirmed) await submitUnenrolled(r.value);
  });
}

async function submitUnenrolled(byClass) {
  Swal.fire({ title: "กำลังบันทึก...", allowOutsideClick: false, showConfirmButton: false, didOpen: () => Swal.showLoading() });
  let done = 0;
  const failed = [];
  for (const classId of Object.keys(byClass)) {
    try {
      const res = await callApi("addEnrollmentsBulk", { studentIds: byClass[classId], classId, academicYearId: statsData.academicYearId });
      if (res.status === "success") done += byClass[classId].length;
      else failed.push(res.message);
    } catch (err) {
      failed.push("เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ");
    }
  }
  clearApiCache("getClassesPageData");
  await Swal.fire({
    icon: failed.length ? (done ? "warning" : "error") : "success",
    title: "จัดเข้าห้องสำเร็จ " + done + " คน",
    text: failed.length ? "มีบางห้องไม่สำเร็จ: " + failed.join(", ") : "",
    confirmButtonColor: "#268244",
  });
  loadStats();
  if (document.getElementById("classFilter").value) loadEnrollments();
}
