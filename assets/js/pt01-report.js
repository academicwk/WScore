/**
 * W-Score : ออกเอกสาร ปถ.01 (ปพ.7) ใบรับรองผลการเรียน — นายทะเบียน / ผู้ช่วยนายทะเบียน (20 ธ.ค. 2569)
 * เลือกระดับชั้น -> ห้อง (หรือทั้งระดับชั้น) -> ติ๊กนักเรียน -> ออก PDF
 * ทั้งระดับชั้น = ออกทีละห้องต่อกัน (ไฟล์ละห้อง) เลขที่รันต่อเนื่องจากฝั่งเซิร์ฟเวอร์
 */

let pt01Data = null;
const PT01_DIRECTOR_DEFAULT = "นายธนพงศ์ สุขะ";
// ข้อความสถานภาพเริ่มต้นของแต่ละประเภท (ต้องตรงกับ pt01DefaultStatusText_ ใน รหัส.js)
const pt01Edited = {}; // studentId -> true เมื่อผู้ใช้แก้ข้อความรายคนเอง

function pt01DefaultStatusText(docType, gradeLevel, year) {
  const g = "กำลังศึกษาชั้นประถมศึกษาปีที่ " + String(gradeLevel).replace("ป.", "");
  if (docType === "status") return g + " ปีการศึกษา " + year + " มีสถานภาพเป็นนักเรียนของโรงเรียนนี้จริง";
  if (docType === "conduct") return g + " เป็นผู้มีความประพฤติเรียบร้อย ไม่เคยถูกลงโทษทางวินัย";
  return g + " มีความประพฤติเรียบร้อย โดยมีผลการเรียนดังนี้";
}

// ข้อความตั้งต้นของนักเรียน 1 คน: ช่องรวมด้านบน (ถ้าผู้ใช้พิมพ์เอง) > ค่าเริ่มต้นตามประเภท
function pt01BaseStatusText(gradeLevel) {
  const docType = document.getElementById("docTypeSelect").value;
  const typed = document.getElementById("statusTextDefault").dataset.touched === "1" ? document.getElementById("statusTextDefault").value.trim() : "";
  return typed || pt01DefaultStatusText(docType, gradeLevel, pt01Data ? pt01Data.currentYear : "");
}

// เปลี่ยนประเภท -> อัปเดตช่องรวม + ช่องรายคนที่ผู้ใช้ยังไม่ได้แก้เอง
function pt01ApplyDocType() {
  const docType = document.getElementById("docTypeSelect").value;
  const box = document.getElementById("statusTextDefault");
  const grade = document.getElementById("gradeFilter").value || "ป.6";
  if (box.dataset.touched !== "1") box.value = pt01DefaultStatusText(docType, grade, pt01Data ? pt01Data.currentYear : "");
  document.querySelectorAll(".pt01-status").forEach((inp) => {
    if (!pt01Edited[inp.dataset.student]) inp.value = pt01BaseStatusText(inp.dataset.grade);
  });
}

function pt01Esc(v) {
  return String(v === null || v === undefined ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function pt01Store(key, value) {
  try {
    if (value === undefined) return localStorage.getItem(key) || "";
    localStorage.setItem(key, value);
  } catch (e) {
    return "";
  }
  return "";
}

document.addEventListener("DOMContentLoaded", async function () {
  document.getElementById("registrarName").value = pt01Store("pt01_registrar");
  document.getElementById("directorName").value = pt01Store("pt01_director") || PT01_DIRECTOR_DEFAULT;
  document.getElementById("registrarName").addEventListener("change", (e) => pt01Store("pt01_registrar", e.target.value.trim()));
  document.getElementById("directorName").addEventListener("change", (e) => pt01Store("pt01_director", e.target.value.trim()));
  document.getElementById("gradeFilter").addEventListener("change", () => {
    renderRoomOptions();
    pt01ApplyDocType();
    renderStudents();
  });
  document.getElementById("roomFilter").addEventListener("change", renderStudents);
  document.getElementById("modeSelect").addEventListener("change", renderModeHint);
  document.getElementById("docTypeSelect").addEventListener("change", pt01ApplyDocType);
  document.getElementById("statusTextDefault").addEventListener("input", (e) => {
    e.target.dataset.touched = "1";
    pt01ApplyDocType();
  });
  document.getElementById("checkAll").addEventListener("change", (e) => {
    document.querySelectorAll(".pt01-check").forEach((cb) => (cb.checked = e.target.checked));
    updateSummary();
  });
  document.getElementById("issueBtn").addEventListener("click", issueSelected);
  renderModeHint();
  await loadPt01Data();
});

async function loadPt01Data() {
  try {
    const result = await callApi("getPt01PageData", {});
    if (result.status !== "success") {
      document.getElementById("studentBody").innerHTML = `<tr><td colspan="7" class="px-3 py-8 text-center text-red-500">${pt01Esc(result.message)}</td></tr>`;
      return;
    }
    pt01Data = result.data;
    document.getElementById("yearBadge").textContent = "ปีการศึกษาปัจจุบัน " + pt01Data.currentYear;
    if (!document.getElementById("issueDate").value) document.getElementById("issueDate").value = pt01Data.today;
    const grades = Array.from(new Set(pt01Data.classes.map((c) => c.gradeLevel)));
    const gradeSel = document.getElementById("gradeFilter");
    gradeSel.innerHTML = grades.map((g) => `<option value="${pt01Esc(g)}">${pt01Esc(g)}</option>`).join("");
    if (grades.indexOf("ป.6") !== -1) gradeSel.value = "ป.6";
    renderRoomOptions();
    pt01ApplyDocType();
    renderStudents();
  } catch (err) {
    document.getElementById("studentBody").innerHTML = `<tr><td colspan="7" class="px-3 py-8 text-center text-red-500">เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ</td></tr>`;
  }
}

function classesOfGrade() {
  const g = document.getElementById("gradeFilter").value;
  return pt01Data ? pt01Data.classes.filter((c) => c.gradeLevel === g) : [];
}

function renderRoomOptions() {
  const rooms = classesOfGrade();
  document.getElementById("roomFilter").innerHTML =
    `<option value="__all">ทั้งระดับชั้น (${rooms.length} ห้อง)</option>` +
    rooms.map((c) => `<option value="${pt01Esc(c.classId)}">${pt01Esc(c.gradeLevel + "/" + c.roomNumber)} (${c.students.length} คน)</option>`).join("");
}

function visibleClasses() {
  const room = document.getElementById("roomFilter").value;
  const rooms = classesOfGrade();
  return room === "__all" ? rooms : rooms.filter((c) => c.classId === room);
}

function renderModeHint() {
  const mode = document.getElementById("modeSelect").value;
  const hint = {
    new: "ระบบจะออกเลขที่ใหม่ให้แต่ละคน ต่อจากเลขล่าสุดของปี พ.ศ. ที่ออกเอกสาร และบันทึกในทะเบียนคุม",
    reprint: "ใช้เลขที่เดิมที่เคยออกให้นักเรียนคนนั้นในปี พ.ศ. เดียวกัน (คนที่ยังไม่เคยออก จะได้เลขใหม่)",
    draft: "สำหรับตรวจทานก่อนออกจริง เลขที่จะเว้นว่าง และไม่บันทึกในทะเบียนคุม",
  }[mode];
  document.getElementById("modeHint").innerHTML = '<i class="fa-solid fa-circle-info mr-1"></i>' + hint;
}

function renderStudents() {
  const list = visibleClasses();
  const body = document.getElementById("studentBody");
  const showRoomHead = list.length > 1;
  let html = "";
  list.forEach((c) => {
    if (showRoomHead) html += `<tr class="bg-gray-100"><td colspan="7" class="px-3 py-1.5 text-xs font-semibold text-gray-700">ห้อง ${pt01Esc(c.gradeLevel + "/" + c.roomNumber)} (${c.students.length} คน)</td></tr>`;
    c.students.forEach((s) => {
      const issues = [];
      if (s.missingYears.length) issues.push(`<span class="inline-block px-2 py-0.5 rounded bg-amber-100 text-amber-700 text-xs mr-1 mb-0.5">ยังไม่มีผล ${pt01Esc(s.missingYears.join(", "))}</span>`);
      if (s.missingInfo.length) issues.push(`<span class="inline-block px-2 py-0.5 rounded bg-red-100 text-red-700 text-xs mr-1 mb-0.5">ขาด ${pt01Esc(s.missingInfo.join(", "))}</span>`);
      const ok = issues.length === 0;
      html += `<tr class="border-t hover:bg-gray-50">
        <td class="px-3 py-2 text-center"><input type="checkbox" class="pt01-check w-4 h-4 accent-wprimary" data-class="${pt01Esc(c.classId)}" data-student="${pt01Esc(s.studentId)}" ${ok ? "checked" : ""}></td>
        <td class="px-3 py-2 text-center">${s.studentNumber}</td>
        <td class="px-3 py-2">${pt01Esc(s.studentId)}</td>
        <td class="px-3 py-2">${pt01Esc(s.fullName)}</td>
        <td class="px-3 py-2 text-center">${pt01Esc(s.overallGpa || "-")}</td>
        <td class="px-3 py-2">${ok ? '<span class="text-xs text-green-700"><i class="fa-solid fa-circle-check mr-1"></i>พร้อม</span>' : issues.join("")}</td>
        <td class="px-3 py-2"><input type="text" class="pt01-status w-full text-xs border border-gray-300 rounded px-2 py-1 focus:outline-none focus:ring-2 focus:ring-wprimary/30" data-student="${pt01Esc(s.studentId)}" data-grade="${pt01Esc(c.gradeLevel)}" value="${pt01Esc(pt01Edited[s.studentId] || pt01BaseStatusText(c.gradeLevel))}"></td>
      </tr>`;
    });
  });
  if (!html) html = `<tr><td colspan="7" class="px-3 py-8 text-center text-gray-400">ไม่มีนักเรียน</td></tr>`;
  body.innerHTML = html;
  document.querySelectorAll(".pt01-check").forEach((cb) => cb.addEventListener("change", updateSummary));
  document.querySelectorAll(".pt01-status").forEach((inp) =>
    inp.addEventListener("input", (e) => (pt01Edited[e.target.dataset.student] = e.target.value))
  );
  updateSummary();
}

function selectedByClass() {
  const order = visibleClasses().map((c) => c.classId);
  const map = {};
  document.querySelectorAll(".pt01-check:checked").forEach((cb) => {
    (map[cb.dataset.class] = map[cb.dataset.class] || []).push(cb.dataset.student);
  });
  return order.filter((id) => map[id]).map((id) => ({ cls: pt01Data.classes.find((c) => c.classId === id), studentIds: map[id] }));
}

function updateSummary() {
  const all = document.querySelectorAll(".pt01-check").length;
  const groups = selectedByClass();
  const n = groups.reduce((a, g) => a + g.studentIds.length, 0);
  const notReady = document.querySelectorAll(".pt01-check:not(:checked)").length;
  document.getElementById("summaryText").innerHTML =
    `เลือก <b>${n}</b> จาก ${all} คน` + (groups.length > 1 ? ` (${groups.length} ห้อง = ${groups.length} ไฟล์)` : "") + (notReady ? ` <span class="text-gray-400">· ไม่ได้เลือก ${notReady} คน</span>` : "");
  document.getElementById("checkAll").checked = all > 0 && n === all;
  document.getElementById("issueBtn").disabled = n === 0;
  document.getElementById("issueBtnText").textContent = n === 1 ? "ออกเอกสาร 1 คน" : `ออกเอกสาร ${n} คน`;
}

function pt01DownloadPdf(base64, fileName) {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

async function issueSelected() {
  const registrarName = document.getElementById("registrarName").value.trim();
  const directorName = document.getElementById("directorName").value.trim();
  const issueDate = document.getElementById("issueDate").value;
  const mode = document.getElementById("modeSelect").value;
  const docType = document.getElementById("docTypeSelect").value;
  const statusTexts = {};
  document.querySelectorAll(".pt01-status").forEach((inp) => {
    const v = inp.value.trim();
    if (v) statusTexts[inp.dataset.student] = v;
  });
  if (!registrarName || !directorName) {
    Swal.fire({ icon: "warning", title: "กรุณากรอกชื่อผู้ลงนาม", text: "ต้องระบุชื่อนายทะเบียนและผู้อำนวยการ", confirmButtonColor: "#268244" });
    return;
  }
  if (!issueDate) {
    Swal.fire({ icon: "warning", title: "กรุณาเลือกวันที่ออกเอกสาร", confirmButtonColor: "#268244" });
    return;
  }
  const groups = selectedByClass();
  const total = groups.reduce((a, g) => a + g.studentIds.length, 0);
  if (!total) return;

  // คนที่เลือกแต่ข้อมูลยังไม่ครบ -> เตือนก่อน
  const warnList = [];
  groups.forEach((g) =>
    g.cls.students
      .filter((s) => g.studentIds.indexOf(s.studentId) !== -1 && (s.missingYears.length || s.missingInfo.length))
      .forEach((s) => warnList.push(s.studentId + " " + s.fullName))
  );
  const beYear = Number(issueDate.slice(0, 4)) + 543;
  const modeText = { new: "ออกเลขที่ใหม่ (/" + beYear + ")", reprint: "พิมพ์ซ้ำด้วยเลขเดิม (/" + beYear + ")", draft: "ฉบับร่าง ไม่ใช้เลขที่" }[mode];
  const confirm = await Swal.fire({
    icon: warnList.length ? "warning" : "question",
    title: "ออกเอกสาร ปถ.01 " + total + " คน",
    html:
      `<div class="text-sm text-left">` +
      `<p>${groups.length > 1 ? "ทั้งระดับชั้น " + groups.length + " ห้อง (ดาวน์โหลดไฟล์ละห้อง)" : "ห้อง " + pt01Esc(groups[0].cls.gradeLevel + "/" + groups[0].cls.roomNumber)}</p>` +
      `<p>ประเภท: <b>${pt01Esc(document.getElementById("docTypeSelect").selectedOptions[0].textContent)}</b></p>` +
      `<p>เลขที่: <b>${pt01Esc(modeText)}</b></p>` +
      `<p>ผู้ลงนาม: ${pt01Esc(registrarName)} / ${pt01Esc(directorName)}</p>` +
      (warnList.length
        ? `<p class="mt-2 text-amber-700">มี ${warnList.length} คนที่ข้อมูลยังไม่ครบ (ช่องนั้นจะว่าง): ${pt01Esc(warnList.slice(0, 5).join(", "))}${warnList.length > 5 ? " ..." : ""}</p>`
        : "") +
      `</div>`,
    showCancelButton: true,
    confirmButtonText: "ออกเอกสาร",
    cancelButtonText: "ยกเลิก",
    confirmButtonColor: "#268244",
  });
  if (!confirm.isConfirmed) return;

  const done = [];
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    const label = g.cls.gradeLevel + "/" + g.cls.roomNumber;
    Swal.fire({
      title: groups.length > 1 ? `กำลังสร้างห้อง ${label} (${i + 1}/${groups.length})` : "กำลังสร้างเอกสาร...",
      text: g.studentIds.length + " คน อาจใช้เวลาสักครู่",
      allowOutsideClick: false,
      didOpen: () => Swal.showLoading(),
    });
    let result;
    try {
      result = await callApi("generatePt01Report", {
        classId: g.cls.classId,
        studentIds: g.studentIds,
        mode: mode,
        docType: docType,
        statusTexts: statusTexts,
        issueDate: issueDate,
        registrarName: registrarName,
        directorName: directorName,
      });
    } catch (err) {
      result = { status: "error", message: "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ" };
    }
    if (result.status !== "success") {
      Swal.fire({
        icon: "error",
        title: "ห้อง " + label + " ไม่สำเร็จ",
        html: pt01Esc(result.message) + (done.length ? "<br><br>ห้องที่ออกแล้ว: " + pt01Esc(done.join(", ")) : ""),
        confirmButtonColor: "#268244",
      });
      return;
    }
    pt01DownloadPdf(result.data.base64, result.data.fileName);
    done.push(label + (result.data.firstNo ? " (เลขที่ " + result.data.firstNo + (result.data.lastNo !== result.data.firstNo ? "-" + result.data.lastNo : "") + "/" + result.data.issueYear + ")" : ""));
  }
  Swal.fire({
    icon: "success",
    title: "ออกเอกสารสำเร็จ " + total + " คน",
    html: `<div class="text-sm">${done.map(pt01Esc).join("<br>")}</div>`,
    confirmButtonColor: "#268244",
  });
}
