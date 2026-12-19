/**
 * W-Score : บันทึกผลการเรียนย้อนหลัง (สำหรับนายทะเบียน / ผู้ช่วยนายทะเบียน) — 19 ธ.ค. 2569
 * ยึดนักเรียนตามชั้นปัจจุบัน -> เลือกปีที่ผ่านมา -> กรอก/วางเกรดตามหลักสูตรของปีนั้นทั้งระดับชั้น
 * ไม่ติ๊ก "บันทึก" = ไม่แตะข้อมูลของคนนั้น; ช่องว่าง = ไม่มีผล (ลบผลเดิมของวิชานั้น)
 */

const HIST_NUMERIC = ["0", "1", "1.5", "2", "2.5", "3", "3.5", "4"];

let histData = null; // ข้อมูลจาก getHistoricalEntryPageData
let histDirty = false;

document.addEventListener("DOMContentLoaded", function () {
  loadHistorical({});

  document.getElementById("gradeSelect").addEventListener("change", async function () {
    if (!(await confirmDiscard())) {
      this.value = histData ? histData.currentGradeLevel : "";
      return;
    }
    loadHistorical({ currentGradeLevel: this.value });
  });
  document.getElementById("yearSelect").addEventListener("change", async function () {
    if (!(await confirmDiscard())) {
      this.value = histData ? histData.academicYearId : "";
      return;
    }
    loadHistorical({ currentGradeLevel: histData ? histData.currentGradeLevel : "", academicYearId: this.value });
  });
  document.getElementById("saveBtn").addEventListener("click", saveHistorical);

  window.addEventListener("beforeunload", function (e) {
    if (histDirty) {
      e.preventDefault();
      e.returnValue = "";
    }
  });
});

async function confirmDiscard() {
  if (!histDirty) return true;
  const r = await Swal.fire({
    icon: "warning",
    title: "ยังไม่ได้บันทึก",
    text: "มีข้อมูลที่แก้ไขแต่ยังไม่ได้บันทึก ต้องการเปลี่ยนหน้าโดยไม่บันทึกใช่หรือไม่",
    showCancelButton: true,
    confirmButtonText: "ไม่บันทึก",
    cancelButtonText: "กลับไปบันทึก",
    confirmButtonColor: "#dc2626",
  });
  return r.isConfirmed;
}

async function loadHistorical(params) {
  const status = document.getElementById("statusBar");
  status.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin text-wprimary"></i> กำลังโหลดข้อมูล...';
  document.getElementById("saveBtn").disabled = true;

  try {
    const result = await callApi("getHistoricalEntryPageData", params);
    if (result.status !== "success") {
      status.innerHTML = `<span class="text-red-500">${result.message}</span>`;
      return;
    }
    histData = result.data;
    histDirty = false;
    renderSelectors();
    renderGrid();
  } catch (err) {
    status.innerHTML = '<span class="text-red-500">เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ</span>';
  }
}

function renderSelectors() {
  const d = histData;
  document.getElementById("currentYearLabel").textContent = d.currentYear ? "(ปี " + d.currentYear + ")" : "";
  const gradeSelect = document.getElementById("gradeSelect");
  gradeSelect.innerHTML = d.gradeLevels.map((g) => `<option value="${g}">${g}</option>`).join("");
  gradeSelect.value = d.currentGradeLevel;

  const yearSelect = document.getElementById("yearSelect");
  yearSelect.innerHTML = d.yearOptions.length
    ? d.yearOptions.map((o) => `<option value="${o.academicYearId}">${o.year} (ตอนเรียน ${o.gradeLevel})</option>`).join("")
    : '<option value="">- ไม่มีปีย้อนหลัง -</option>';
  yearSelect.value = d.academicYearId;
}

function escapeHtml(s) {
  return String(s === null || s === undefined ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderGrid() {
  const d = histData;
  const empty = document.getElementById("emptyPanel");
  const card = document.getElementById("gridCard");
  const status = document.getElementById("statusBar");

  if (!d.academicYearId) {
    empty.textContent = "ไม่มีปีการศึกษาย้อนหลังสำหรับชั้นนี้ (ตรวจว่าเพิ่มปีการศึกษาย้อนหลังในหน้าตั้งค่าปีการศึกษาแล้ว)";
    empty.classList.remove("hidden");
    card.classList.add("hidden");
    status.innerHTML = "";
    return;
  }
  if (d.subjects.length === 0) {
    empty.innerHTML = `ปี ${escapeHtml(yearLabel())} ยังไม่มีหลักสูตรของชั้น ${escapeHtml(d.gradeLevel)} — กรุณาไปตั้งหลักสูตรที่หน้า <a href="subjects-manage.html" class="text-wprimary underline">จัดการหลักสูตร/รายวิชา</a> ก่อน`;
    empty.classList.remove("hidden");
    card.classList.add("hidden");
    status.innerHTML = "";
    return;
  }
  if (d.students.length === 0) {
    empty.textContent = "ไม่พบนักเรียนชั้น " + d.currentGradeLevel + " ในปีปัจจุบัน";
    empty.classList.remove("hidden");
    card.classList.add("hidden");
    status.innerHTML = "";
    return;
  }
  empty.classList.add("hidden");
  card.classList.remove("hidden");

  const thBase = "px-2 py-2 border-b border-gray-200 font-semibold whitespace-nowrap";
  document.getElementById("gridHead").innerHTML = `
    <tr>
      <th class="${thBase} sticky left-0 bg-gray-50 z-30 text-center w-14">
        <label class="inline-flex flex-col items-center gap-0.5 cursor-pointer">
          <input type="checkbox" id="checkAll" class="w-4 h-4 accent-[#268244]">
          <span class="text-[10px] font-normal">บันทึก</span>
        </label>
      </th>
      <th class="${thBase} sticky left-14 bg-gray-50 z-30 text-left min-w-[220px]">ห้อง/เลขที่ ชื่อ-สกุล</th>
      ${d.subjects
        .map(
          (s) => `<th class="${thBase} text-center min-w-[64px]" title="${escapeHtml(s.subjectName)} (${escapeHtml(s.credit)} นก.)">
            <div>${escapeHtml(s.subjectId)}</div>
            <div class="text-[10px] font-normal text-gray-400 max-w-[80px] truncate mx-auto">${escapeHtml(s.subjectName)}</div>
          </th>`
        )
        .join("")}
    </tr>`;

  document.getElementById("gridBody").innerHTML = d.students
    .map((st, r) => {
      const res = d.results[st.studentId] || {};
      const custom = d.customCount[st.studentId] || 0;
      const checked = custom === 0;
      const notes = [];
      if (st.previousSchool) notes.push(`ย้ายมาจาก ${escapeHtml(st.previousSchool)}`);
      if (custom) notes.push(`มีผลรายวิชาโรงเรียนเดิม ${custom} วิชา`);
      return `
      <tr class="border-b border-gray-100 hover:bg-gray-50" data-row="${r}">
        <td class="px-2 py-1 sticky left-0 bg-white z-10 text-center">
          <input type="checkbox" class="row-check w-4 h-4 accent-[#268244]" data-row="${r}" ${checked ? "checked" : ""}>
        </td>
        <td class="px-2 py-1 sticky left-14 bg-white z-10 whitespace-nowrap">
          <span class="text-gray-400 text-xs">${escapeHtml(st.classLabel)} เลขที่ ${escapeHtml(st.studentNumber)}</span>
          <span class="text-gray-700 ml-1">${escapeHtml(st.fullName)}</span>
          ${notes.length ? `<div class="text-[10px] text-amber-600">${notes.join(" · ")}</div>` : ""}
        </td>
        ${d.subjects
          .map(
            (s, c) => `<td class="px-1 py-1 text-center">
              <input type="text" inputmode="decimal" autocomplete="off"
                class="grade-cell w-14 text-center border border-gray-200 rounded px-1 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-wprimary/30 disabled:bg-gray-100 disabled:text-gray-400"
                data-row="${r}" data-col="${c}" value="${escapeHtml(res[s.subjectId] !== undefined ? res[s.subjectId] : "")}" ${checked ? "" : "disabled"}>
            </td>`
          )
          .join("")}
      </tr>`;
    })
    .join("");

  bindGridEvents();
  validateAll();
}

function yearLabel() {
  const o = histData.yearOptions.find((x) => x.academicYearId === histData.academicYearId);
  return o ? o.year : histData.academicYearId;
}

function cellAt(r, c) {
  return document.querySelector(`.grade-cell[data-row="${r}"][data-col="${c}"]`);
}

function bindGridEvents() {
  const body = document.getElementById("gridBody");

  body.addEventListener("input", function (e) {
    if (!e.target.classList.contains("grade-cell")) return;
    histDirty = true;
    validateCell(e.target);
    updateStatus();
  });

  body.addEventListener("keydown", function (e) {
    const t = e.target;
    if (!t.classList.contains("grade-cell")) return;
    const r = Number(t.dataset.row);
    const c = Number(t.dataset.col);
    let next = null;
    if (e.key === "Enter" || e.key === "ArrowDown") next = findEnabled(r + 1, c, 1, 0);
    else if (e.key === "ArrowUp") next = findEnabled(r - 1, c, -1, 0);
    else if (e.key === "ArrowRight" && t.selectionStart === t.value.length) next = cellAt(r, c + 1);
    else if (e.key === "ArrowLeft" && t.selectionStart === 0) next = cellAt(r, c - 1);
    if (next) {
      e.preventDefault();
      next.focus();
      next.select();
    }
  });

  // วางจาก Excel: เริ่มจากช่องที่คลิก เติมไปทางขวา/ลง (ข้ามแถวที่ไม่ได้ติ๊ก)
  body.addEventListener("paste", function (e) {
    const t = e.target;
    if (!t.classList.contains("grade-cell")) return;
    const text = (e.clipboardData || window.clipboardData).getData("text");
    if (!text || (text.indexOf("\t") === -1 && text.indexOf("\n") === -1)) return; // ค่าเดียว ให้วางตามปกติ
    e.preventDefault();
    const lines = text.replace(/\r/g, "").replace(/\n+$/, "").split("\n");
    let r = Number(t.dataset.row);
    const c0 = Number(t.dataset.col);
    let filled = 0;
    lines.forEach((line) => {
      const target = findEnabled(r, c0, 1, 0);
      if (!target) return;
      const rr = Number(target.dataset.row);
      line.split("\t").forEach((v, k) => {
        const cell = cellAt(rr, c0 + k);
        if (cell && !cell.disabled) {
          cell.value = v.trim();
          validateCell(cell);
          filled++;
        }
      });
      r = rr + 1;
    });
    histDirty = true;
    updateStatus();
    Swal.fire({ toast: true, position: "top-end", icon: "info", title: `วางข้อมูลแล้ว ${filled} ช่อง`, showConfirmButton: false, timer: 2000 });
  });

  body.addEventListener("change", function (e) {
    if (!e.target.classList.contains("row-check")) return;
    setRowEnabled(Number(e.target.dataset.row), e.target.checked);
    histDirty = true;
    updateStatus();
  });

  document.getElementById("checkAll").addEventListener("change", function () {
    document.querySelectorAll(".row-check").forEach((cb) => {
      cb.checked = this.checked;
      setRowEnabled(Number(cb.dataset.row), cb.checked);
    });
    histDirty = true;
    updateStatus();
  });
}

function findEnabled(r, c, dr) {
  while (r >= 0 && r < histData.students.length) {
    const cell = cellAt(r, c);
    if (cell && !cell.disabled) return cell;
    r += dr;
  }
  return null;
}

function setRowEnabled(r, enabled) {
  document.querySelectorAll(`.grade-cell[data-row="${r}"]`).forEach((cell) => {
    cell.disabled = !enabled;
    validateCell(cell);
  });
}

function checkValue(raw, isPassFail) {
  const s = String(raw || "").trim();
  if (s === "" || s === "-") return true;
  if (isPassFail) return s === "ผ" || s === "มผ" || s === "ผ่าน" || s === "ไม่ผ่าน";
  const n = Number(s);
  return !isNaN(n) && HIST_NUMERIC.indexOf(String(n)) !== -1;
}

function validateCell(cell) {
  const sub = histData.subjects[Number(cell.dataset.col)];
  const ok = cell.disabled || checkValue(cell.value, sub.isPassFail);
  cell.classList.toggle("border-red-500", !ok);
  cell.classList.toggle("bg-red-50", !ok);
  cell.classList.toggle("border-gray-200", ok);
  cell.dataset.bad = ok ? "" : "1";
}

function validateAll() {
  document.querySelectorAll(".grade-cell").forEach(validateCell);
  updateStatus();
}

function updateStatus() {
  const checkedCount = document.querySelectorAll(".row-check:checked").length;
  const total = histData.students.length;
  const bad = document.querySelectorAll('.grade-cell[data-bad="1"]').length;
  const filledByRow = {};
  document.querySelectorAll(".grade-cell").forEach((cell) => {
    if (!cell.disabled && String(cell.value).trim() !== "") filledByRow[cell.dataset.row] = (filledByRow[cell.dataset.row] || 0) + 1;
  });
  const completeRows = Object.keys(filledByRow).filter((r) => filledByRow[r] === histData.subjects.length).length;

  const allBox = document.getElementById("checkAll");
  if (allBox) {
    allBox.checked = checkedCount === total;
    allBox.indeterminate = checkedCount > 0 && checkedCount < total;
  }

  document.getElementById("statusBar").innerHTML = `
    <span><i class="fa-solid fa-users text-wprimary mr-1"></i>เลือกบันทึก ${checkedCount}/${total} คน</span>
    <span><i class="fa-solid fa-book text-wprimary mr-1"></i>${histData.subjects.length} วิชา (ปี ${escapeHtml(yearLabel())} ชั้น ${escapeHtml(histData.gradeLevel)})</span>
    <span><i class="fa-solid fa-circle-check text-wprimary mr-1"></i>กรอกครบทุกวิชา ${completeRows} คน</span>
    ${bad ? `<span class="text-red-600 font-medium"><i class="fa-solid fa-triangle-exclamation mr-1"></i>ค่าไม่ถูกต้อง ${bad} ช่อง</span>` : ""}
    ${histDirty ? '<span class="text-amber-600"><i class="fa-solid fa-pen mr-1"></i>ยังไม่ได้บันทึก</span>' : ""}`;
  document.getElementById("saveBtn").disabled = bad > 0 || checkedCount === 0;
}

async function saveHistorical() {
  const entries = [];
  document.querySelectorAll(".row-check:checked").forEach((cb) => {
    const r = Number(cb.dataset.row);
    const grades = {};
    histData.subjects.forEach((s, c) => {
      grades[s.subjectId] = cellAt(r, c).value.trim();
    });
    entries.push({ studentId: histData.students[r].studentId, grades });
  });
  if (entries.length === 0) return;

  const confirmResult = await Swal.fire({
    icon: "question",
    title: "ยืนยันการบันทึก",
    text: `บันทึกผลการเรียนปี ${yearLabel()} (ชั้น ${histData.gradeLevel}) ของนักเรียน ${entries.length} คน ใช่หรือไม่ (นักเรียนที่ไม่ได้ติ๊กจะไม่ถูกแตะ)`,
    showCancelButton: true,
    confirmButtonText: "บันทึก",
    cancelButtonText: "ยกเลิก",
    confirmButtonColor: "#268244",
  });
  if (!confirmResult.isConfirmed) return;

  try {
    const result = await callApi("saveHistoricalResults", {
      academicYearId: histData.academicYearId,
      gradeLevel: histData.gradeLevel,
      entries,
      source: "วาง/พิมพ์",
    });
    if (result.status === "success") {
      histDirty = false;
      await Swal.fire({ icon: "success", title: "บันทึกสำเร็จ", text: result.message, confirmButtonColor: "#268244" });
      loadHistorical({ currentGradeLevel: histData.currentGradeLevel, academicYearId: histData.academicYearId });
    } else {
      Swal.fire({ icon: "error", title: "ไม่สำเร็จ", text: result.message, confirmButtonColor: "#268244" });
    }
  } catch (err) {
    Swal.fire({ icon: "error", title: "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ", confirmButtonColor: "#268244" });
  }
}
