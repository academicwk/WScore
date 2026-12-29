/**
 * W-Score : จัดการข้อมูลนักเรียน (สำหรับนายทะเบียน / ผู้ช่วยนายทะเบียน)
 */

let allStudents = [];
let currentFilteredStudents = [];
let currentPage = 1;
let statusFilter = ""; // "" = ทั้งหมด
const PAGE_SIZE = 50;

document.addEventListener("DOMContentLoaded", function () {
  loadStudents();

  document.getElementById("addStudentBtn").addEventListener("click", () => openStudentModal("add"));
  document.getElementById("bulkStudentBtn").addEventListener("click", openBulkModal);
  document.getElementById("bulkPaste").addEventListener("input", debounce(previewBulkPaste, 300));
  document.getElementById("bulkStatus").addEventListener("change", previewBulkPaste);
  document.getElementById("bulkConfirmBtn").addEventListener("click", confirmBulkImport);
  document.getElementById("studentForm").addEventListener("submit", handleSubmitStudent);
  document.getElementById("searchInput").addEventListener("input", debounce(handleSearch, 250));
  document.getElementById("prevPageBtn").addEventListener("click", () => goToPage(currentPage - 1));
  document.getElementById("nextPageBtn").addEventListener("click", () => goToPage(currentPage + 1));

  // คำนำหน้า -> กำหนดเพศอัตโนมัติ
  document.getElementById("f-prefixName").addEventListener("change", function () {
    updateGenderFromPrefix();
  });
});

function debounce(fn, delay) {
  let timer;
  return function (...args) {
    clearTimeout(timer);
    const context = this;
    timer = setTimeout(() => fn.apply(context, args), delay);
  };
}

function updateGenderFromPrefix() {
  const prefix = document.getElementById("f-prefixName").value;
  const genderSelect = document.getElementById("f-gender");
  genderSelect.value = prefix === "เด็กชาย" || prefix === "นาย" ? "ชาย" : "หญิง";
}

async function loadStudents() {
  const tbody = document.getElementById("studentTableBody");
  tbody.innerHTML = `<tr><td colspan="6" class="text-center text-gray-400 py-6">กำลังโหลดข้อมูล...</td></tr>`;

  try {
    const result = await callApiCached("getStudents");
    
    if (result.status !== "success") {
      tbody.innerHTML = `<tr><td colspan="6" class="text-center text-red-500 py-6">${result.message}</td></tr>`;
      return;
    }

    allStudents = result.data;
    renderStatusCards();
    applyFilters();
    renderLatestStudent(allStudents);
    renderMissingData(allStudents);
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center text-red-500 py-6">เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ</td></tr>`;
  }
}

// การ์ด "นักเรียนคนล่าสุด": เลขประจำตัวมากที่สุดของนักเรียนทั้งหมด (ทุกสถานะ) ไว้ใช้เป็นจุดเริ่มนำเข้านักเรียนใหม่
function renderLatestStudent(students) {
  const idEl = document.getElementById("latestStudentId");
  const noteEl = document.getElementById("latestStudentNote");
  if (!idEl) return;
  const list = (students || []).filter((s) => String(s.StudentID || "").trim() !== "");
  if (!list.length) {
    idEl.textContent = "-";
    noteEl.textContent = "ยังไม่มีข้อมูลนักเรียน";
    return;
  }
  const num = (s) => Number(String(s.StudentID).trim());
  const allNumeric = list.every((s) => !isNaN(num(s)));
  const latest = list.reduce((m, s) =>
    (allNumeric ? num(s) > num(m) : String(s.StudentID) > String(m.StudentID)) ? s : m
  );
  idEl.textContent = String(latest.StudentID).trim();
  noteEl.textContent = (latest.PrefixName || "") + (latest.FirstName || "") + " " + (latest.LastName || "") +
    " · นักเรียนทั้งหมด " + list.length + " คน (รวมทุกสถานะ)";
}

// การ์ด "นักเรียนที่ยังไม่มีข้อมูล" (เฉพาะสถานะกำลังศึกษา) กดแล้วเห็นรายชื่อ กดชื่อเพื่อเปิดหน้าแก้ไข
const MISSING_FIELDS = [
  { key: "BirthDate", label: "วันเกิด" },
  { key: "Religion", label: "ศาสนา" },
  { key: "FatherName", label: "ชื่อ-สกุลบิดา" },
  { key: "MotherName", label: "ชื่อ-สกุลมารดา" },
  { key: "AdmissionDate", label: "วันที่เข้าศึกษา" },
];

function isBlankValue(v) {
  return v === null || v === undefined || String(v).trim() === "";
}

function missingStudents(fieldKey) {
  return allStudents.filter((s) => (s.Status === "กำลังศึกษา" || s.Status === "ขาดเรียนนาน") && (isBlankValue(s[fieldKey]) || (fieldKey === "AdmissionDate" && String(s[fieldKey]).trim() === "-"))); // "-" = ไม่มีข้อมูล
}

function renderMissingData(students) {
  const box = document.getElementById("missingDataChips");
  if (!box) return;
  box.innerHTML = MISSING_FIELDS.map((f) => {
    const n = missingStudents(f.key).length;
    const cls = n
      ? "bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100"
      : "bg-green-50 border-green-300 text-green-700 cursor-default";
    return `<button type="button" ${n ? `onclick="showMissingList('${f.key}')"` : "disabled"} class="border rounded-lg px-3 py-1.5 text-sm transition ${cls}">
      ${f.label} <span class="font-bold">${n ? "ยังไม่มี " + n + " คน" : "ครบแล้ว"}</span></button>`;
  }).join("");
}

function escHtml(t) {
  return String(t == null ? "" : t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function showMissingList(fieldKey) {
  const f = MISSING_FIELDS.find((x) => x.key === fieldKey);
  const list = missingStudents(fieldKey);
  const rows = list
    .map(
      (s) => `<button type="button" data-id="${escHtml(s.StudentID)}" class="missing-item w-full flex items-center gap-3 text-left px-3 py-2 border-b border-gray-100 hover:bg-gray-50 text-sm">
        <span class="font-medium text-wsecondary w-16">${escHtml(s.StudentID)}</span>
        <span class="flex-1 text-gray-700">${escHtml(s.PrefixName)}${escHtml(s.FirstName)} ${escHtml(s.LastName)}</span>
        <span class="text-wprimary text-xs">แก้ไข</span></button>`
    )
    .join("");
  Swal.fire({
    title: "ยังไม่มี" + f.label + " " + list.length + " คน",
    html: `<div class="text-left max-h-80 overflow-y-auto border border-gray-100 rounded-lg">${rows}</div>`,
    showConfirmButton: false,
    showCloseButton: true,
    width: 520,
    didOpen: (el) => {
      el.querySelectorAll(".missing-item").forEach((b) =>
        b.addEventListener("click", () => {
          const st = allStudents.find((x) => String(x.StudentID) === b.dataset.id);
          Swal.close();
          if (st) openStudentModal("edit", st);
        })
      );
    },
  });
}

function renderStudentTable(students) {
  currentFilteredStudents = students;
  const totalPages = Math.max(1, Math.ceil(currentFilteredStudents.length / PAGE_SIZE));
  currentPage = Math.min(currentPage, totalPages);

  const tbody = document.getElementById("studentTableBody");

  if (currentFilteredStudents.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center text-gray-400 py-6">ไม่พบข้อมูลนักเรียน</td></tr>`;
    renderPaginationControls(totalPages);
    return;
  }

  const start = (currentPage - 1) * PAGE_SIZE;
  const pageItems = currentFilteredStudents.slice(start, start + PAGE_SIZE);

  tbody.innerHTML = pageItems
    .map(
      (s) => `
    <tr class="border-b border-gray-100">
      <td class="px-4 py-3 font-medium text-wsecondary">${s.StudentID}</td>
      <td class="px-4 py-3 text-gray-700">${s.PrefixName}${s.FirstName} ${s.LastName}</td>
      <td class="px-4 py-3 text-gray-600">${s.Gender}</td>
      <td class="px-4 py-3 text-gray-600">${formatDate(s.BirthDate)}</td>
      <td class="px-4 py-3 text-center">
        ${s.Status === "ขาดเรียนนาน" ? `<span class="text-xs font-medium px-2.5 py-1 rounded-full mr-1 ${statusBadgeClass("กำลังศึกษา")}">กำลังศึกษา</span>` : ""}<span class="text-xs font-medium px-2.5 py-1 rounded-full ${statusBadgeClass(s.Status)}">${s.Status}</span>
      </td>
      <td class="px-4 py-3 text-right whitespace-nowrap">
        <button onclick='openStudentModal("edit", ${JSON.stringify(s)})' class="text-wprimary hover:underline text-xs font-medium mr-3">แก้ไข</button>
        <button onclick="deleteStudent('${s.StudentID}')" class="text-red-500 hover:underline text-xs font-medium">ลบ</button>
      </td>
    </tr>`
    )
    .join("");

  renderPaginationControls(totalPages);
}

function renderPaginationControls(totalPages) {
  const total = currentFilteredStudents.length;
  const start = total === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const end = Math.min(currentPage * PAGE_SIZE, total);

  document.getElementById("paginationInfo").textContent =
    total === 0 ? "" : `แสดง ${start}-${end} จากทั้งหมด ${total} คน`;

  document.getElementById("prevPageBtn").disabled = currentPage <= 1;
  document.getElementById("nextPageBtn").disabled = currentPage >= totalPages;
}

function goToPage(page) {
  const totalPages = Math.max(1, Math.ceil(currentFilteredStudents.length / PAGE_SIZE));
  currentPage = Math.min(Math.max(1, page), totalPages);
  renderStudentTable(currentFilteredStudents);
}

function statusBadgeClass(status) {
  if (status === "กำลังศึกษา") return "bg-wprimary-light text-wprimary";
  if (status === "จบการศึกษา") return "bg-blue-50 text-blue-600";
  if (status === "ขาดเรียนนาน") return "bg-violet-50 text-violet-700";
  if (status === "ย้าย") return "bg-amber-50 text-amber-700";
  if (status === "พ้นสภาพ") return "bg-red-50 text-red-600";
  return "bg-gray-100 text-gray-500";
}

function formatDate(value) {
  if (!value) return "-";
  const date = new Date(value);
  if (isNaN(date.getTime())) return value;
  return date.toLocaleDateString("th-TH", { year: "numeric", month: "short", day: "numeric" });
}

function handleSearch() {
  currentPage = 1;
  applyFilters();
}

// กรองตามช่องค้นหา + สถานะที่เลือกจาก card
function applyFilters() {
  const keyword = document.getElementById("searchInput").value.trim().toLowerCase();
  const filtered = allStudents.filter(
    (s) =>
      (!statusFilter || statusMatches(s.Status, statusFilter)) &&
      (!keyword ||
        String(s.StudentID).toLowerCase().includes(keyword) ||
        String(s.FirstName || "").toLowerCase().includes(keyword) ||
        String(s.LastName || "").toLowerCase().includes(keyword))
  );
  renderStudentTable(filtered);
}

// card จำนวนนักเรียนแยกตามสถานะ กดเพื่อกรองตารางทันที (กดซ้ำ = ยกเลิกตัวกรอง)
const STATUS_CARDS = [
  { value: "", label: "นักเรียนในฐานข้อมูล", icon: "fa-database", color: "slate" },
  { value: "กำลังศึกษา", label: "กำลังศึกษา", icon: "fa-user-graduate", color: "green" },
  { value: "ขาดเรียนนาน", label: "ขาดเรียนนาน", icon: "fa-user-clock", color: "violet" },
  { value: "ย้าย", label: "ย้าย", icon: "fa-right-left", color: "amber" },
  { value: "พ้นสภาพ", label: "พ้นสภาพ", icon: "fa-user-xmark", color: "red" },
  { value: "จบการศึกษา", label: "จบการศึกษา", icon: "fa-award", color: "blue" },
];
const STATUS_CARD_STYLE = {
  slate: { base: "bg-slate-50 border-slate-300 text-slate-700", ring: "ring-slate-500" },
  green: { base: "bg-green-50 border-green-300 text-green-700", ring: "ring-green-500" },
  violet: { base: "bg-violet-50 border-violet-300 text-violet-700", ring: "ring-violet-500" },
  amber: { base: "bg-amber-50 border-amber-300 text-amber-700", ring: "ring-amber-500" },
  red: { base: "bg-red-50 border-red-300 text-red-700", ring: "ring-red-500" },
  blue: { base: "bg-blue-50 border-blue-300 text-blue-700", ring: "ring-blue-500" },
};

function renderStatusCards() {
  const box = document.getElementById("statusCards");
  if (!box) return;
  box.innerHTML = STATUS_CARDS.map((c) => {
    const n = c.value ? allStudents.filter((s) => statusMatches(s.Status, c.value)).length : allStudents.length;
    const sub = c.value === "กำลังศึกษา" ? allStudents.filter((s) => s.Status === "ขาดเรียนนาน").length : 0;
    const st = STATUS_CARD_STYLE[c.color];
    const active = statusFilter === c.value;
    return `<button type="button" onclick="setStatusFilter('${c.value}')"
      class="text-left border rounded-xl px-4 py-3 transition hover:shadow ${st.base} ${active ? "ring-2 " + st.ring + " shadow" : ""}">
      <div class="flex items-center justify-between text-xs font-medium"><span>${c.label}</span><i class="fa-solid ${c.icon}"></i></div>
      <div class="text-2xl font-bold mt-1">${n.toLocaleString("th-TH")} <span class="text-xs font-normal">คน</span></div>
      ${sub ? `<div class="text-[11px] mt-0.5">รวมขาดเรียนนาน ${sub} คน</div>` : ""}
    </button>`;
  }).join("");
}

// "ขาดเรียนนาน" นับว่ากำลังศึกษาด้วย (ยังมีสถานภาพ แต่ไม่มาเรียนชั่วคราว) จึงมี 2 ป้าย
function statusMatches(status, filter) {
  if (filter === "กำลังศึกษา") return status === "กำลังศึกษา" || status === "ขาดเรียนนาน";
  return status === filter;
}

function setStatusFilter(value) {
  statusFilter = statusFilter === value ? "" : value;
  currentPage = 1;
  renderStatusCards();
  applyFilters();
}

function hasNationalityColumn() {
  return allStudents.length > 0 && Object.prototype.hasOwnProperty.call(allStudents[0], "Nationality");
}

function openStudentModal(mode, data) {
  document.getElementById("studentForm").reset();
  document.getElementById("f-isEdit").value = mode === "edit" ? "1" : "0";
  document.getElementById("modalTitle").textContent = mode === "edit" ? "แก้ไขข้อมูลนักเรียน" : "เพิ่มนักเรียนใหม่";
  document.getElementById("f-studentId").disabled = mode === "edit";

  if (mode === "edit" && data) {
    document.getElementById("f-studentId").value = data.StudentID;
    document.getElementById("f-citizenId").value = data.CitizenID || "";
    document.getElementById("f-prefixName").value = data.PrefixName;
    document.getElementById("f-firstName").value = data.FirstName;
    document.getElementById("f-lastName").value = data.LastName;
    document.getElementById("f-birthDate").value = formatDateForInput(data.BirthDate);
    document.getElementById("f-religion").value = data.Religion || "";
    document.getElementById("f-nationality").value = data.Nationality || "";
    document.getElementById("f-fatherName").value = data.FatherName || "";
    document.getElementById("f-motherName").value = data.MotherName || "";
    document.getElementById("f-previousSchool").value = data.PreviousSchool || "";
    document.getElementById("f-previousSchoolProvince").value = data.PreviousSchoolProvince || "";
    document.getElementById("f-lastGradeLevel").value = data.LastGradeLevel || "";
    document.getElementById("f-status").value = data.Status;
    document.getElementById("f-admissionDate").value = formatDateForInput(data.AdmissionDate);
  } else {
    document.getElementById("f-prefixName").value = "เด็กชาย";
    document.getElementById("f-nationality").value = "ไทย";
  }

  // ช่องสัญชาติแสดงเมื่อชีตมีคอลัมน์ Nationality แล้วเท่านั้น (29 ธ.ค. 2569)
  const hasNat = hasNationalityColumn();
  document.getElementById("nationalityBox").classList.toggle("hidden", !hasNat);
  document.getElementById("personalGrid").className = "grid gap-3 " + (hasNat ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3");

  renderPp1Info(mode === "edit" ? data : null);
  updateGenderFromPrefix();

  document.getElementById("studentModal").classList.remove("hidden");
}

// ข้อมูล ปพ.1 (อ่านอย่างเดียว) แสดงเมื่อออก ปพ.1 จริงแล้ว (29 ธ.ค. 2569)
function renderPp1Info(st) {
  const show = !!(st && st.Pp1DocNo);
  document.getElementById("pp1Box").classList.toggle("hidden", !show);
  const box = document.getElementById("pp1Info");
  box.textContent = "";
  if (!show) return;
  const thaiDate = (v) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ""));
    return m ? +m[3] + "/" + +m[2] + "/" + (+m[1] + 543) : "-";
  };
  [
    ["ชุดที่", st.Pp1SetNo],
    ["เลขที่", st.Pp1DocNo],
    ["วันอนุมัติการจบ", thaiDate(st.ApproveDate)],
    ["วันที่ออกจากโรงเรียน", thaiDate(st.LeaveDate)],
    ["สาเหตุที่ออก", st.LeaveReason],
  ].forEach((r) => {
    const p = document.createElement("p");
    p.textContent = r[0] + " " + (r[1] || "-");
    box.appendChild(p);
  });
}

function formatDateForInput(value) {
  if (!value) return "";
  const date = new Date(value);
  if (isNaN(date.getTime())) return "";
  return date.toISOString().split("T")[0];
}

function closeStudentModal() {
  document.getElementById("studentModal").classList.add("hidden");
}

async function handleSubmitStudent(e) {
  e.preventDefault();

  const isEdit = document.getElementById("f-isEdit").value === "1";
  const payload = {
    studentId: document.getElementById("f-studentId").value.trim(),
    citizenId: document.getElementById("f-citizenId").value.trim(),
    prefixName: document.getElementById("f-prefixName").value,
    firstName: document.getElementById("f-firstName").value.trim(),
    lastName: document.getElementById("f-lastName").value.trim(),
    gender: document.getElementById("f-gender").value,
    birthDate: document.getElementById("f-birthDate").value,
    religion: document.getElementById("f-religion").value.trim(),
    nationality: hasNationalityColumn() ? document.getElementById("f-nationality").value.trim() : undefined,
    fatherName: document.getElementById("f-fatherName").value.trim(),
    motherName: document.getElementById("f-motherName").value.trim(),
    previousSchool: document.getElementById("f-previousSchool").value.trim(),
    previousSchoolProvince: document.getElementById("f-previousSchoolProvince").value.trim(),
    lastGradeLevel: document.getElementById("f-lastGradeLevel").value.trim(),
    status: document.getElementById("f-status").value,
    admissionDate: document.getElementById("f-admissionDate").value,
  };

  setStudentFormLoading(true);

  try {
    const result = await callApi(isEdit ? "updateStudent" : "addStudent", payload);

    if (result.status === "success") {
      closeStudentModal();
      clearApiCache("getStudents");
      Swal.fire({ icon: "success", title: "บันทึกสำเร็จ", confirmButtonColor: "#268244", timer: 1200, showConfirmButton: false });
      loadStudents();
    } else {
      Swal.fire({ icon: "error", title: "ไม่สำเร็จ", text: result.message, confirmButtonColor: "#268244" });
    }
  } catch (err) {
    Swal.fire({ icon: "error", title: "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ", confirmButtonColor: "#268244" });
  } finally {
    setStudentFormLoading(false);
  }
}

function setStudentFormLoading(isLoading) {
  const submitBtn = document.querySelector("#studentForm button[type='submit']");
  submitBtn.disabled = isLoading;
  submitBtn.innerHTML = isLoading
    ? '<i class="fa-solid fa-circle-notch fa-spin"></i> กำลังบันทึก...'
    : "บันทึก";
}

async function deleteStudent(studentId) {
  const confirmResult = await Swal.fire({
    icon: "warning",
    title: "ยืนยันการลบ",
    text: `ต้องการลบข้อมูลนักเรียนรหัส ${studentId} ใช่หรือไม่ ข้อมูลนี้ไม่สามารถกู้คืนได้`,
    showCancelButton: true,
    confirmButtonText: "ลบ",
    cancelButtonText: "ยกเลิก",
    confirmButtonColor: "#d33",
  });

  if (!confirmResult.isConfirmed) return;

  let result = await callApi("deleteStudent", { studentId });

  if (result.status === "confirm_required") {
    const secondConfirm = await Swal.fire({
      icon: "warning",
      title: "มีข้อมูลผูกอยู่กับนักเรียนคนนี้",
      text: result.message,
      showCancelButton: true,
      confirmButtonText: "ลบต่อไป",
      cancelButtonText: "ยกเลิก",
      confirmButtonColor: "#d33",
    });

    if (!secondConfirm.isConfirmed) return;

    result = await callApi("deleteStudent", { studentId, force: true });
  }

  if (result.status === "success") {
    clearApiCache("getStudents");
    Swal.fire({ icon: "success", title: "ลบสำเร็จ", confirmButtonColor: "#268244", timer: 1200, showConfirmButton: false });
    loadStudents();
  } else {
    Swal.fire({ icon: "error", title: "ไม่สำเร็จ", text: result.message, confirmButtonColor: "#268244" });
  }
}


// ===== เพิ่มนักเรียนหลายคนจากการวางข้อมูล Excel =====
const BULK_PREFIX_MAP = {
  "เด็กชาย": "เด็กชาย", "ด.ช.": "เด็กชาย", "ดช.": "เด็กชาย", "ด.ช": "เด็กชาย",
  "เด็กหญิง": "เด็กหญิง", "ด.ญ.": "เด็กหญิง", "ดญ.": "เด็กหญิง", "ด.ญ": "เด็กหญิง",
  "นาย": "นาย",
  "นางสาว": "นางสาว", "น.ส.": "นางสาว", "นส.": "นางสาว", "น.ส": "นางสาว",
};
const BULK_TH_MONTHS = ["มกราคม","กุมภาพันธ์","มีนาคม","เมษายน","พฤษภาคม","มิถุนายน","กรกฎาคม","สิงหาคม","กันยายน","ตุลาคม","พฤศจิกายน","ธันวาคม"];
let bulkRows = [];

function openBulkModal() {
  document.getElementById("bulkPaste").value = "";
  previewBulkPaste();
  document.getElementById("bulkModal").classList.remove("hidden");
}

function closeBulkModal() {
  document.getElementById("bulkModal").classList.add("hidden");
}

// แปลงวันที่ที่วางมา -> "yyyy-mm-dd" ; คืน "" ถ้าว่าง ; คืน null ถ้าอ่านไม่ได้
function bulkParseDate(raw) {
  const t = String(raw || "").trim();
  if (!t) return "";
  let d, m, y;
  let r;
  if ((r = t.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/))) { y = +r[1]; m = +r[2]; d = +r[3]; }
  else if ((r = t.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})$/))) { d = +r[1]; m = +r[2]; y = +r[3]; }
  else if ((r = t.match(/^(\d{1,2})\s+(\S+)\s+(?:พ\.ศ\.\s*)?(\d{4})$/))) {
    d = +r[1]; y = +r[3];
    const mi = BULK_TH_MONTHS.findIndex((n) => n === r[2] || n.replace(/\./g, "").slice(0, 3) === r[2].replace(/\./g, "").slice(0, 3));
    if (mi < 0) return null;
    m = mi + 1;
  } else return null;
  if (y > 2400) y -= 543; // ปี พ.ศ. -> ค.ศ.
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return y + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0");
}

function previewBulkPaste() {
  const text = document.getElementById("bulkPaste").value;
  const status = document.getElementById("bulkStatus").value;
  const existing = {};
  allStudents.forEach((s) => (existing[String(s.StudentID).trim()] = true));
  const seen = {};
  bulkRows = [];

  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  lines.forEach((line, i) => {
    const c = line.split("\t").map((x) => String(x).trim());
    const get = (n) => (c[n] === undefined ? "" : c[n]);
    // ข้ามแถวหัวตาราง (เลขประจำตัวไม่ใช่ตัวเลข และมีคำว่า เลข/รหัส)
    if (i === 0 && /เลข|รหัส|ประจำตัว/.test(get(0)) && !/^\d+$/.test(get(0))) return;

    const errors = [];
    const studentId = get(0).replace(/\s+/g, "");
    const prefixName = BULK_PREFIX_MAP[get(2).replace(/\s+/g, "")] || "";
    const firstName = get(3);
    const lastName = get(4);
    const citizenRaw = get(1).replace(/[\s-]/g, "");
    const birth = bulkParseDate(get(5));
    const admission = bulkParseDate(get(12));

    if (!studentId) errors.push("ไม่มีเลขประจำตัว");
    else if (existing[studentId]) errors.push("เลขประจำตัวมีในระบบแล้ว");
    else if (seen[studentId]) errors.push("เลขประจำตัวซ้ำกันในที่วาง");
    if (!prefixName) errors.push("คำนำหน้าไม่ถูกต้อง");
    if (!firstName) errors.push("ไม่มีชื่อ");
    if (!lastName) errors.push("ไม่มีนามสกุล");
    if (citizenRaw && !/^\d{13}$/.test(citizenRaw)) errors.push("เลขบัตรฯ ไม่ครบ 13 หลัก");
    if (birth === null) errors.push("วันเกิดอ่านไม่ได้");
    if (admission === null) errors.push("วันที่เข้าศึกษาอ่านไม่ได้");
    if (studentId && !seen[studentId]) seen[studentId] = true;

    bulkRows.push({
      lineNo: i + 1,
      errors,
      data: {
        studentId, citizenId: citizenRaw, prefixName, firstName, lastName,
        birthDate: birth || "", religion: get(6), fatherName: get(7), motherName: get(8),
        previousSchool: get(9), previousSchoolProvince: get(10), lastGradeLevel: get(11),
        admissionDate: admission || "", status,
      },
    });
  });
  renderBulkPreview();
}

function renderBulkPreview() {
  const body = document.getElementById("bulkPreviewBody");
  const ok = bulkRows.filter((r) => !r.errors.length).length;
  const bad = bulkRows.length - ok;
  body.innerHTML = bulkRows.length
    ? bulkRows
        .map((r) => {
          const d = r.data;
          const res = r.errors.length
            ? `<span class="text-red-600">${r.errors.map(escHtml).join(", ")}</span>`
            : '<span class="text-green-700"><i class="fa-solid fa-circle-check mr-1"></i>พร้อม</span>';
          return `<tr class="border-t border-gray-100 ${r.errors.length ? "bg-red-50" : ""}">
            <td class="px-2 py-1 text-gray-400">${r.lineNo}</td>
            <td class="px-2 py-1 font-medium">${escHtml(d.studentId)}</td>
            <td class="px-2 py-1">${escHtml(d.prefixName)}${escHtml(d.firstName)} ${escHtml(d.lastName)}</td>
            <td class="px-2 py-1">${escHtml(d.citizenId)}</td>
            <td class="px-2 py-1">${escHtml(d.birthDate)}</td>
            <td class="px-2 py-1">${escHtml(d.religion)}</td>
            <td class="px-2 py-1">${escHtml(d.admissionDate)}</td>
            <td class="px-2 py-1">${res}</td></tr>`;
        })
        .join("")
    : '<tr><td colspan="8" class="px-3 py-6 text-center text-gray-400">ยังไม่มีข้อมูล วางข้อมูลจาก Excel ในช่องด้านบน</td></tr>';
  document.getElementById("bulkSummary").innerHTML = bulkRows.length
    ? `<span class="text-green-700 font-medium">พร้อมนำเข้า ${ok} คน</span>` +
      (bad ? ` · <span class="text-red-600 font-medium">มีปัญหา ${bad} แถว (จะไม่ถูกนำเข้า แก้ใน Excel แล้ววางใหม่)</span>` : "")
    : "";
  const btn = document.getElementById("bulkConfirmBtn");
  btn.disabled = ok === 0;
  btn.textContent = ok ? "นำเข้า " + ok + " คน" : "นำเข้า";
}

async function confirmBulkImport() {
  const rows = bulkRows.filter((r) => !r.errors.length).map((r) => r.data);
  if (!rows.length) return;
  const bad = bulkRows.length - rows.length;
  const c = await Swal.fire({
    icon: "question",
    title: "นำเข้านักเรียน " + rows.length + " คน?",
    text: bad ? "แถวที่มีปัญหา " + bad + " แถวจะไม่ถูกนำเข้า" : "",
    showCancelButton: true,
    confirmButtonText: "นำเข้า",
    cancelButtonText: "ยกเลิก",
    confirmButtonColor: "#268244",
  });
  if (!c.isConfirmed) return;
  const btn = document.getElementById("bulkConfirmBtn");
  btn.disabled = true;
  try {
    const result = await callApi("addStudentsBulk", { students: rows });
    if (result.status === "success") {
      closeBulkModal();
      clearApiCache("getStudents");
      Swal.fire({ icon: "success", title: result.message, confirmButtonColor: "#268244" });
      loadStudents();
    } else {
      Swal.fire({ icon: "error", title: "ไม่สำเร็จ", text: result.message, confirmButtonColor: "#268244" });
      btn.disabled = false;
    }
  } catch (err) {
    Swal.fire({ icon: "error", title: "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ", confirmButtonColor: "#268244" });
    btn.disabled = false;
  }
}
