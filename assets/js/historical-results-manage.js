/**
 * W-Score : บันทึกผลการเรียนย้อนหลัง (สำหรับนายทะเบียน / ผู้ช่วยนายทะเบียน) — 19 ธ.ค. 2569
 * ยึดนักเรียนตามชั้นปัจจุบัน -> เลือกปีที่ผ่านมา -> กรอก/วางเกรดตามหลักสูตรของปีนั้นทั้งระดับชั้น
 * ไม่ติ๊ก "บันทึก" = ไม่แตะข้อมูลของคนนั้น; ช่องว่าง = ไม่มีผล (ลบผลเดิมของวิชานั้น)
 */

const HIST_NUMERIC = ["0", "1", "1.5", "2", "2.5", "3", "3.5", "4"];

let histData = null; // ข้อมูลจาก getHistoricalEntryPageData
let histDirty = false;
let pastedRows = new Set(); // แถวที่ได้ข้อมูลจากการ "วางจับคู่เลขประจำตัว" (สะสมหลายรอบ เช่น วางทีละห้อง)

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
  document.getElementById("pasteByIdBtn").addEventListener("click", openPasteById);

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
    pastedRows = new Set();
    renderSelectors();
    renderYearCheck();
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

// ตัวตรวจสอบรายปี: นักเรียนที่ยังไม่มีผลการเรียนบันทึกเลยในแต่ละปี (นับจากข้อมูลที่บันทึกแล้ว ไม่ใช่ที่กำลังพิมพ์)
function renderYearCheck() {
  const panel = document.getElementById("yearCheckPanel");
  const list = histData.missingByYear || [];
  const total = histData.students.length;
  panel.classList.toggle("hidden", list.length === 0 || total === 0);
  if (list.length === 0 || total === 0) {
    panel.innerHTML = "";
    return;
  }
  panel.innerHTML = `
    <h2 class="text-sm font-semibold text-wsecondary mb-3">
      <i class="fa-solid fa-magnifying-glass text-wprimary mr-1"></i>นักเรียน ${escapeHtml(histData.currentGradeLevel)} ที่ยังไม่มีผลการเรียนบันทึกเลย แยกตามปี
    </h2>
    <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
      ${list
        .map((y) => {
          const o = histData.yearOptions.find((x) => x.academicYearId === y.academicYearId) || {};
          const n = y.missing.length;
          const tone = n ? "bg-red-50 border-red-200 hover:bg-red-100" : "bg-green-50 border-green-200";
          const current = y.academicYearId === histData.academicYearId ? "ring-2 ring-wprimary/40" : "";
          return `
          <button type="button" class="year-check text-left border rounded-lg p-3 transition ${tone} ${current}" data-year="${escapeHtml(y.academicYearId)}" ${n ? "" : "disabled"}>
            <div class="text-xs text-gray-600">ปี ${escapeHtml(o.year)} (${escapeHtml(o.gradeLevel)})</div>
            ${
              n
                ? `<div class="text-red-600 font-bold text-xl">${n} <span class="text-xs font-normal text-gray-500">/ ${total} คน</span></div>
                   <div class="text-xs text-red-600">ดูรายชื่อ <i class="fa-solid fa-chevron-right text-[10px]"></i></div>`
                : `<div class="text-green-700 font-bold text-xl"><i class="fa-solid fa-circle-check"></i></div>
                   <div class="text-xs text-green-700">มีผลบันทึกแล้วทุกคน</div>`
            }
          </button>`;
        })
        .join("")}
    </div>`;
  panel.querySelectorAll(".year-check").forEach((btn) => btn.addEventListener("click", () => openYearCheck(btn.dataset.year)));
}

async function openYearCheck(academicYearId) {
  const y = histData.missingByYear.find((x) => x.academicYearId === academicYearId);
  const o = histData.yearOptions.find((x) => x.academicYearId === academicYearId);
  if (!y || !o) return;
  const byId = {};
  histData.students.forEach((s) => (byId[s.studentId] = s));
  const rows = y.missing
    .map((m, i) => {
      const s = byId[m.studentId];
      const notes = [];
      if (m.admittedLater) notes.push(`เข้าเรียนที่นี่ปี ${escapeHtml(m.admittedLater)}`);
      if (s.previousSchool) notes.push(`ย้ายมาจาก ${escapeHtml(s.previousSchool)}`);
      if (m.activityOnly) notes.push("มีเฉพาะผล ผ/มผ ยังไม่มีเกรดรายวิชา");
      return `
      <tr class="border-b border-gray-100">
        <td class="py-2 pr-2 text-gray-400 align-top">${i + 1}</td>
        <td class="py-2 pr-2 whitespace-nowrap align-top">${escapeHtml(s.classLabel)} เลขที่ ${escapeHtml(s.studentNumber)}</td>
        <td class="py-2 align-top">
          <a href="historical-student-manage.html?studentId=${encodeURIComponent(s.studentId)}" class="text-wprimary hover:underline">${escapeHtml(s.fullName)}</a>
          <span class="text-gray-400 text-xs">(${escapeHtml(s.studentId)})</span>
          ${notes.length ? `<div class="text-xs text-amber-700">${notes.join(" · ")}</div>` : ""}
        </td>
      </tr>`;
    })
    .join("");
  const isCurrent = academicYearId === histData.academicYearId;
  const r = await Swal.fire({
    title: `ยังไม่มีผลการเรียน ปี ${escapeHtml(o.year)} (${escapeHtml(o.gradeLevel)})`,
    html: `
      <p class="text-sm text-gray-500 mb-2">${y.missing.length} คน จาก ${histData.students.length} คน — กดชื่อเพื่อบันทึกรายคน</p>
      <div class="max-h-[50vh] overflow-y-auto text-left"><table class="w-full text-sm"><tbody>${rows}</tbody></table></div>`,
    width: 640,
    showConfirmButton: !isCurrent,
    confirmButtonText: `เปิดตารางปี ${escapeHtml(o.year)}`,
    showCancelButton: true,
    cancelButtonText: "ปิด",
    confirmButtonColor: "#268244",
  });
  if (!r.isConfirmed || !(await confirmDiscard())) return;
  loadHistorical({ currentGradeLevel: histData.currentGradeLevel, academicYearId });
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
          <a href="historical-student-manage.html?studentId=${encodeURIComponent(st.studentId)}" class="text-gray-700 ml-1 hover:text-wprimary hover:underline" title="บันทึกรายคน">${escapeHtml(st.fullName)}</a>
          <span class="text-gray-400 text-[10px] ml-1">(${escapeHtml(st.studentId)})</span>
          ${notes.length ? `<div class="text-[10px] text-amber-600">${notes.join(" · ")}</div>` : ""}
          <div class="missing-note hidden text-[10px] font-medium text-red-600"></div>
        </td>
        ${d.subjects
          .map(
            (s, c) => `<td class="px-1 py-1 text-center">
              <input type="text" inputmode="decimal" autocomplete="off"
                class="grade-cell w-14 text-center border border-gray-200 rounded px-1 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-wprimary/30 disabled:bg-gray-100 disabled:text-gray-400"
                data-row="${r}" data-col="${c}" value="${escapeHtml(res[s.subjectId] !== undefined ? res[s.subjectId] : s.isPassFail ? "ผ" : "")}" ${checked ? "" : "disabled"}>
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
  const startedByRow = {}; // นับเฉพาะวิชาที่ไม่ใช่กิจกรรม (กิจกรรมใส่ "ผ" รอไว้ให้อัตโนมัติ)
  document.querySelectorAll(".grade-cell").forEach((cell) => {
    if (!cell.disabled && String(cell.value).trim() !== "") {
      const r = cell.dataset.row;
      filledByRow[r] = (filledByRow[r] || 0) + 1;
      if (!histData.subjects[Number(cell.dataset.col)].isPassFail) startedByRow[r] = (startedByRow[r] || 0) + 1;
    }
  });
  const completeRows = Object.keys(filledByRow).filter((r) => filledByRow[r] === histData.subjects.length).length;

  // ไฮไลต์ช่องว่าง เฉพาะแถวที่เริ่มกรอกแล้ว (มีอย่างน้อย 1 วิชา) — ช่วยสังเกตว่าเว้นว่างเพราะไม่ได้เรียน หรือลืมกรอก
  let partialRows = 0;
  const partialSeen = {};
  document.querySelectorAll(".grade-cell").forEach((cell) => {
    const r = cell.dataset.row;
    const isBlank = String(cell.value).trim() === "";
    const mark = !cell.disabled && isBlank && (startedByRow[r] || 0) > 0;
    cell.classList.toggle("bg-amber-100", mark);
    cell.classList.toggle("border-amber-400", mark);
    if (mark && !partialSeen[r]) {
      partialSeen[r] = true;
      partialRows++;
    }
  });

  // แถบสีแดงทั้งแถว: เฉพาะนักเรียนที่ไม่มีวิชาใดมีคะแนนเลย (ไม่นับกิจกรรมที่ใส่ "ผ" รอไว้) — แถวที่กรอกบางวิชาแล้วไม่แดง (ช่องว่างขึ้นสีเหลืองอำพันแทน) (นับทุกแถว รวมแถวที่ไม่ได้ติ๊กบันทึก)
  const blankByRow = {};
  document.querySelectorAll(".grade-cell").forEach((cell) => {
    if (String(cell.value).trim() === "") blankByRow[cell.dataset.row] = (blankByRow[cell.dataset.row] || 0) + 1;
  });
  const subjectTotal = histData.subjects.length;
  let incompleteRows = 0;
  document.querySelectorAll("#gridBody tr").forEach((tr) => {
    const miss = blankByRow[tr.dataset.row] || 0;
    const isMissing = (startedByRow[tr.dataset.row] || 0) === 0;
    if (isMissing) incompleteRows++;
    tr.classList.toggle("bg-red-50", isMissing);
    const cells = tr.querySelectorAll("td");
    [cells[0], cells[1]].forEach((td) => {
      if (!td) return;
      td.classList.toggle("bg-red-100", isMissing);
      td.classList.toggle("bg-white", !isMissing);
    });
    if (cells[0]) {
      cells[0].classList.toggle("border-l-4", isMissing);
      cells[0].classList.toggle("border-red-500", isMissing);
    }
    const note = tr.querySelector(".missing-note");
    if (note) {
      note.classList.toggle("hidden", !isMissing);
      note.textContent = "ไม่มีวิชาใดมีคะแนนเลย";
    }
  });

  const allBox = document.getElementById("checkAll");
  if (allBox) {
    allBox.checked = checkedCount === total;
    allBox.indeterminate = checkedCount > 0 && checkedCount < total;
  }

  document.getElementById("statusBar").innerHTML = `
    <span><i class="fa-solid fa-users text-wprimary mr-1"></i>เลือกบันทึก ${checkedCount}/${total} คน</span>
    <span><i class="fa-solid fa-book text-wprimary mr-1"></i>${histData.subjects.length} วิชา (ปี ${escapeHtml(yearLabel())} ชั้น ${escapeHtml(histData.gradeLevel)})</span>
    <span><i class="fa-solid fa-circle-check text-wprimary mr-1"></i>กรอกครบทุกวิชา ${completeRows} คน</span>
    ${partialRows ? `<span class="text-amber-700"><span class="inline-block w-3 h-3 align-middle rounded-sm bg-amber-100 border border-amber-400 mr-1"></span>มีช่องเว้นว่าง ${partialRows} คน (ไม่ได้เรียน หรือยังไม่กรอก?)</span>` : ""}
    ${incompleteRows ? `<span class="text-red-600 font-medium"><span class="inline-block w-3 h-3 align-middle rounded-sm bg-red-100 border border-red-500 mr-1"></span>ไม่มีวิชาใดมีคะแนนเลย ${incompleteRows} คน (แถบสีแดง)</span>` : ""}
    ${bad ? `<span class="text-red-600 font-medium"><i class="fa-solid fa-triangle-exclamation mr-1"></i>ค่าไม่ถูกต้อง ${bad} ช่อง</span>` : ""}
    ${histDirty ? '<span class="text-amber-600"><i class="fa-solid fa-pen mr-1"></i>ยังไม่ได้บันทึก</span>' : ""}`;
  document.getElementById("saveBtn").disabled = bad > 0 || checkedCount === 0;
  document.getElementById("pasteByIdBtn").disabled = !(histData && histData.subjects.length && histData.students.length);
}

// ===== วางจาก Excel แบบจับคู่ด้วยเลขประจำตัวนักเรียน (ข้อมูลจากระบบอื่นที่ลำดับไม่ตรงห้อง/เลขที่ปัจจุบัน) =====
function normalizeId(v) {
  const s = String(v === null || v === undefined ? "" : v).trim().replace(/\s+/g, "");
  return /^\d+$/.test(s) ? String(Number(s)) : s; // 016864 = 16864
}

async function openPasteById() {
  const { value: text } = await Swal.fire({
    title: "วางจาก Excel (จับคู่เลขประจำตัว)",
    html:
      '<p class="text-sm text-left text-gray-600 mb-2">คัดลอกตารางจาก Excel ทั้งช่วง <b>รวมแถวหัวตาราง</b> แล้ววางในช่องด้านล่าง</p>' +
      '<ul class="text-xs text-left text-gray-500 list-disc ml-5 mb-2">' +
      "<li>ต้องมีคอลัมน์เลขประจำตัวนักเรียน (หัวคอลัมน์มีคำว่า เลขประจำตัว / รหัสนักเรียน / ID หรือเป็นคอลัมน์แรก)</li>" +
      "<li>หัวคอลัมน์เกรดเป็นรหัสวิชา เช่น ท15101 (คอลัมน์อื่น เช่น ชื่อ จะถูกข้าม)</li>" +
      "<li>ไม่มีแถวหัวตาราง: คอลัมน์แรก = เลขประจำตัว, ถัดไปเรียงตามวิชาในตารางนี้</li></ul>" +
      '<textarea id="pasteArea" class="swal2-textarea" style="height:180px;font-size:12px" placeholder="วางข้อมูลที่นี่ (Ctrl+V)"></textarea>',
    showCancelButton: true,
    confirmButtonText: "ตรวจและเติมลงตาราง",
    cancelButtonText: "ยกเลิก",
    confirmButtonColor: "#268244",
    width: 640,
    preConfirm: () => {
      const v = document.getElementById("pasteArea").value;
      if (!v.trim()) {
        Swal.showValidationMessage("กรุณาวางข้อมูล");
        return false;
      }
      return v;
    },
  });
  if (!text) return;
  applyPasteById(text);
}

function applyPasteById(text) {
  const d = histData;
  const rows = text.replace(/\r/g, "").split("\n").filter((l) => l.trim() !== "").map((l) => l.split("\t"));
  if (rows.length === 0) return;

  const subjectIndex = {};
  d.subjects.forEach((s, c) => (subjectIndex[String(s.subjectId).trim()] = c));
  const head = rows[0].map((h) => String(h).trim());
  const headerSubjectCols = head.map((h) => (subjectIndex[h] !== undefined ? subjectIndex[h] : -1));
  const hasHeader = headerSubjectCols.some((c) => c !== -1);

  let idCol = 0;
  let colMap; // คอลัมน์ในข้อมูล -> index วิชาในตาราง (-1 = ข้าม)
  let unknownHeaders = [];
  let dataRows;
  if (hasHeader) {
    const idx = head.findIndex((h) => /เลขประจำตัว|รหัสนักเรียน|รหัสประจำตัว|^id$|studentid/i.test(h));
    idCol = idx !== -1 ? idx : 0;
    colMap = headerSubjectCols.map((c, k) => (k === idCol ? -1 : c));
    unknownHeaders = head.filter((h, k) => k !== idCol && headerSubjectCols[k] === -1 && /\d{3,}/.test(h));
    dataRows = rows.slice(1);
  } else {
    colMap = rows[0].map((v, k) => (k === 0 ? -1 : k - 1 < d.subjects.length ? k - 1 : -1));
    dataRows = rows;
  }
  const coveredSubjects = new Set(colMap.filter((c) => c !== -1));
  const missingSubjects = d.subjects.filter((s, c) => !coveredSubjects.has(c)).map((s) => s.subjectId);

  const rowByStudent = {};
  d.students.forEach((st, r) => (rowByStudent[normalizeId(st.studentId)] = r));

  const matched = new Set();
  const notFound = [];
  const duplicated = [];
  let filled = 0;
  dataRows.forEach((cols) => {
    const sid = normalizeId(cols[idCol]);
    if (!sid) return;
    const r = rowByStudent[sid];
    if (r === undefined) {
      notFound.push(String(cols[idCol]).trim());
      return;
    }
    if (matched.has(r)) duplicated.push(String(cols[idCol]).trim());
    matched.add(r);
    pastedRows.add(r);
    const cb = document.querySelector(`.row-check[data-row="${r}"]`);
    if (cb && !cb.checked) {
      cb.checked = true;
      setRowEnabled(r, true);
    }
    cols.forEach((v, k) => {
      const c = colMap[k];
      if (c === -1 || c === undefined) return;
      const cell = cellAt(r, c);
      if (!cell) return;
      cell.value = String(v).trim();
      validateCell(cell);
      filled++;
    });
  });

  // นักเรียนในชั้นที่ไม่มีในข้อมูลที่วาง (ทุกรอบรวมกัน) -> เอาติ๊กออก (ข้อมูลเดิมของคนนั้นจะไม่ถูกแตะ)
  let unticked = 0;
  d.students.forEach((st, r) => {
    if (pastedRows.has(r)) return;
    const cb = document.querySelector(`.row-check[data-row="${r}"]`);
    if (cb && cb.checked) {
      cb.checked = false;
      setRowEnabled(r, false);
      unticked++;
    }
  });

  histDirty = true;
  updateStatus();

  const lines = [];
  lines.push(`<li>จับคู่ได้ <b>${matched.size}</b> คน เติม ${filled} ช่อง</li>`);
  if (!hasHeader) lines.push('<li class="text-amber-600">ไม่พบแถวหัวตารางที่เป็นรหัสวิชา — ใช้ลำดับคอลัมน์ตามตารางนี้ กรุณาตรวจให้ตรงวิชา</li>');
  const notPasted = d.students.length - pastedRows.size;
  if (notPasted > 0) lines.push(`<li>นักเรียนในชั้นที่ยังไม่มีในข้อมูลที่วาง ${notPasted} คน — ไม่ติ๊กไว้ (ข้อมูลเดิมไม่ถูกแตะ) วางเพิ่มทีละชุดได้ เช่น ทีละห้อง</li>`);
  if (notFound.length)
    lines.push(`<li class="text-amber-600">เลขประจำตัวที่ไม่พบในชั้นนี้ ${notFound.length} รายการ: ${escapeHtml(notFound.slice(0, 15).join(", "))}${notFound.length > 15 ? " ..." : ""}</li>`);
  if (duplicated.length) lines.push(`<li class="text-red-600">เลขประจำตัวซ้ำในข้อมูล: ${escapeHtml(duplicated.join(", "))} (ใช้แถวหลังสุด)</li>`);
  if (unknownHeaders.length) lines.push(`<li class="text-amber-600">รหัสวิชาที่ไม่อยู่ในหลักสูตรปีนี้ (ข้าม): ${escapeHtml(unknownHeaders.join(", "))}</li>`);
  if (missingSubjects.length && hasHeader) lines.push(`<li>วิชาในหลักสูตรที่ไม่มีในข้อมูล (คงค่าเดิม): ${escapeHtml(missingSubjects.join(", "))}</li>`);
  const bad = document.querySelectorAll('.grade-cell[data-bad="1"]').length;
  if (bad) lines.push(`<li class="text-red-600">ค่าไม่ถูกต้อง ${bad} ช่อง (สีแดง) — แก้ก่อนบันทึก</li>`);

  Swal.fire({
    icon: notFound.length || bad || duplicated.length ? "warning" : "success",
    title: "เติมข้อมูลลงตารางแล้ว (ยังไม่ได้บันทึก)",
    html: `<ul class="text-sm text-left list-disc ml-5 space-y-1">${lines.join("")}</ul><p class="text-xs text-gray-500 mt-3">ตรวจในตาราง แล้วกด "บันทึกทั้งระดับชั้น"</p>`,
    confirmButtonColor: "#268244",
    width: 640,
  });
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
