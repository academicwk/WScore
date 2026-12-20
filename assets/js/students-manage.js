/**
 * W-Score : จัดการข้อมูลนักเรียน (สำหรับนายทะเบียน / ผู้ช่วยนายทะเบียน)
 */

let allStudents = [];
let currentFilteredStudents = [];
let currentPage = 1;
const PAGE_SIZE = 50;

document.addEventListener("DOMContentLoaded", function () {
  loadStudents();

  document.getElementById("addStudentBtn").addEventListener("click", () => openStudentModal("add"));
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
    renderStudentTable(allStudents);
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
  return allStudents.filter((s) => s.Status === "กำลังศึกษา" && isBlankValue(s[fieldKey]));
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
        <span class="text-xs font-medium px-2.5 py-1 rounded-full ${statusBadgeClass(s.Status)}">${s.Status}</span>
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
  return "bg-gray-100 text-gray-500";
}

function formatDate(value) {
  if (!value) return "-";
  const date = new Date(value);
  if (isNaN(date.getTime())) return value;
  return date.toLocaleDateString("th-TH", { year: "numeric", month: "short", day: "numeric" });
}

function handleSearch() {
  const keyword = this.value.trim().toLowerCase();
  currentPage = 1;
  const filtered = allStudents.filter(
    (s) =>
      String(s.StudentID).toLowerCase().includes(keyword) ||
      String(s.FirstName || "").toLowerCase().includes(keyword) ||
      String(s.LastName || "").toLowerCase().includes(keyword)
  );
  renderStudentTable(filtered);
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
    document.getElementById("f-fatherName").value = data.FatherName || "";
    document.getElementById("f-motherName").value = data.MotherName || "";
    document.getElementById("f-previousSchool").value = data.PreviousSchool || "";
    document.getElementById("f-previousSchoolProvince").value = data.PreviousSchoolProvince || "";
    document.getElementById("f-lastGradeLevel").value = data.LastGradeLevel || "";
    document.getElementById("f-status").value = data.Status;
    document.getElementById("f-admissionDate").value = formatDateForInput(data.AdmissionDate);
  } else {
    document.getElementById("f-prefixName").value = "เด็กชาย";
  }

  updateGenderFromPrefix();

  document.getElementById("studentModal").classList.remove("hidden");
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
