/**
 * W-Score : ออกเอกสาร ปพ.1 + ทะเบียนชุดที่/เลขที่ — นายทะเบียน / ผู้ช่วยนายทะเบียน (29 ธ.ค. 2569)
 * ฉบับร่าง = ออกได้ทุกคน ไม่ลงทะเบียน / ออกจริง = เลือกได้เฉพาะคนที่ข้อมูลครบและยังไม่เคยออก
 */
let pp1Data = null;
let pp1Register = null; // null = ยังโหลดไม่เสร็จ
let pp1RegisterError = "";
let pp1Checked = {}; // studentId -> true
let pp1Manual = {}; // studentId -> เลขที่ที่ผู้ใช้แก้เอง
let pp1NumberTyped = false; // ผู้ใช้พิมพ์ชุดที่/เลขที่เอง -> ไม่เติมอัตโนมัติทับ
const PP1_BATCH = 45;

const pp1El = (id) => document.getElementById(id);
function pp1Esc(v) {
  return String(v === null || v === undefined ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
const pp1IsTransfer = () => pp1El("reasonSelect").value === "transfer";
const pp1Problems = (s) => (pp1IsTransfer() ? s.moveProblems : s.problems) || [];
const pp1Notes = (s) => (pp1IsTransfer() ? s.moveNotes : s.notes) || [];
const pp1ClassName = (c) => (c.classId === "MOVED" ? "นักเรียนสถานะย้าย" : c.gradeLevel + "/" + c.roomNumber);
const pp1IsIssue = () => pp1El("modeSelect").value === "issue";
const pp1NoKey = (v) => (/^\d+$/.test(String(v).trim()) ? String(Number(v)) : String(v).trim());
const PP1_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
function pp1ShortDate(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ""));
  return m ? +m[3] + " " + PP1_MONTHS[+m[2] - 1] + " " + (+m[1] + 543) : "-";
}

document.addEventListener("DOMContentLoaded", function () {
  pp1El("tabIssue").addEventListener("click", () => pp1ShowTab("issue"));
  pp1El("tabRegister").addEventListener("click", () => pp1ShowTab("register"));
  pp1El("roomFilter").addEventListener("change", () => { pp1Checked = {}; pp1Manual = {}; pp1Render(); });
  pp1El("reasonSelect").addEventListener("change", () => { pp1Checked = {}; pp1Manual = {}; pp1RenderRooms(); pp1Render(); });
  pp1El("modeSelect").addEventListener("change", () => { pp1Checked = {}; pp1Render(); });
  pp1El("setNo").addEventListener("input", () => { pp1NumberTyped = true; pp1RenderNumbers(); });
  pp1El("startNo").addEventListener("input", () => { pp1NumberTyped = true; pp1Manual = {}; pp1RenderNumbers(); });
  pp1El("checkAll").addEventListener("change", (e) => {
    pp1Checked = {};
    if (e.target.checked) pp1Students().filter(pp1Selectable).forEach((s) => (pp1Checked[s.studentId] = true));
    pp1Render();
  });
  pp1El("studentBody").addEventListener("change", (e) => {
    const t = e.target;
    if (t.classList.contains("pp1-check")) {
      if (t.checked) pp1Checked[t.dataset.student] = true;
      else delete pp1Checked[t.dataset.student];
      pp1RenderNumbers();
    } else if (t.classList.contains("pp1-docno")) {
      if (t.value.trim()) pp1Manual[t.dataset.student] = t.value.trim();
      else delete pp1Manual[t.dataset.student];
      pp1RenderNumbers();
    }
  });
  pp1El("issueBtn").addEventListener("click", pp1Issue);
  pp1El("registerSearch").addEventListener("input", pp1RenderRegister);
  pp1El("registerBody").addEventListener("click", (e) => {
    const b = e.target.closest("[data-cancel]");
    if (b) pp1Cancel(b.dataset.cancel);
  });
  pp1ShowTab("issue");
  pp1LoadPage();
  pp1LoadRegister();
});

function pp1ShowTab(tab) {
  const on = "px-4 py-2 text-sm font-medium rounded-lg bg-wsecondary text-white";
  const off = "px-4 py-2 text-sm font-medium rounded-lg bg-white text-gray-600 border border-gray-300 hover:bg-gray-50";
  pp1El("tabIssue").className = tab === "issue" ? on : off;
  pp1El("tabRegister").className = tab === "register" ? on : off;
  pp1El("issueView").classList.toggle("hidden", tab !== "issue");
  pp1El("registerView").classList.toggle("hidden", tab !== "register");
}

async function pp1LoadPage() {
  const fail = (m) => (pp1El("studentBody").innerHTML = `<tr><td colspan="7" class="px-3 py-8 text-center text-red-500">${pp1Esc(m)}</td></tr>`);
  try {
    const result = await callApi("getPp1PageData", {});
    if (result.status !== "success") return fail(result.message);
    pp1Data = result.data;
    pp1El("yearBadge").textContent = "ปีการศึกษา " + pp1Data.currentYear;
    pp1RenderRooms();
    pp1Render();
  } catch (err) {
    fail("เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ");
  }
}

// จบการศึกษา = เฉพาะ ป.6, ศึกษาต่อที่อื่น = ป.1-6 และนักเรียนที่เปลี่ยนสถานะเป็นย้ายแล้ว
function pp1RenderRooms() {
  const transfer = pp1IsTransfer();
  pp1El("approveDate").classList.toggle("hidden", transfer);
  pp1El("approveDash").classList.toggle("hidden", !transfer);
  if (!pp1Data) return;
  const keep = pp1El("roomFilter").value;
  const list = pp1Data.classes.filter((c) => transfer || c.gradeLevel === "ป.6");
  pp1El("roomFilter").innerHTML = list
    .map((c) => `<option value="${pp1Esc(c.classId)}">${pp1Esc(pp1ClassName(c))} (${c.students.length} คน)</option>`)
    .join("");
  if (list.some((c) => c.classId === keep)) pp1El("roomFilter").value = keep;
}

async function pp1LoadRegister() {
  try {
    const result = await callApi("getPp1Register", {});
    pp1Register = result.status === "success" ? result.data.rows : null;
    pp1RegisterError = result.status === "success" ? "" : result.message;
  } catch (err) {
    pp1Register = null;
    pp1RegisterError = "โหลดทะเบียนไม่สำเร็จ กรุณารีเฟรชหน้า";
  }
  pp1RenderRegister();
  pp1FillNextNumber();
  if (pp1Data) pp1Render();
}

// เลขถัดไปจากทะเบียน: ชุดที่ของรายการล่าสุด + เลขที่มากสุดในชุดนั้น + 1 (นับเลขที่ยกเลิกด้วย เพราะกระดาษใช้ไปแล้ว)
function pp1NextNumber() {
  const rows = pp1Register || [];
  if (!rows.length) return null;
  const last = rows[rows.length - 1]; // ทะเบียนเก็บตามลำดับที่ออก
  const same = rows.filter((r) => pp1NoKey(r.setNo) === pp1NoKey(last.setNo) && /^\d+$/.test(r.docNo));
  if (!same.length) return null;
  const max = same.reduce((a, b) => (Number(b.docNo) > Number(a.docNo) ? b : a));
  return { setNo: last.setNo, docNo: String(Number(max.docNo) + 1).padStart(max.docNo.length, "0"), lastNo: max.docNo };
}

// กรอกเลขแรกครั้งเดียว ครั้งต่อไปเติมให้เอง; ขึ้นกระดาษชุดใหม่ผู้ใช้พิมพ์ทับได้
function pp1FillNextNumber() {
  const next = pp1NextNumber();
  if (!next || pp1NumberTyped) return;
  pp1El("setNo").value = next.setNo;
  pp1El("startNo").value = next.docNo;
}

function pp1Class() {
  return pp1Data ? pp1Data.classes.find((c) => c.classId === pp1El("roomFilter").value) : null;
}
function pp1Students() {
  const c = pp1Class();
  return c ? c.students : [];
}
function pp1Issued(studentId) {
  return (pp1Register || []).find((r) => r.studentId === studentId && r.status === "ออกแล้ว");
}
function pp1Selectable(s) {
  return !pp1IsIssue() || (!pp1Problems(s).length && !!pp1Register && !pp1Issued(s.studentId));
}

// เลขที่ของแต่ละคนที่เลือก: รันต่อจากเลขเริ่มต้นตามลำดับห้อง คงจำนวนหลักเดิม; แก้เองรายคน = คนถัดไปรันต่อจากเลขนั้น
function pp1Numbers() {
  const out = {};
  const start = pp1El("startNo").value.trim();
  let next = /^\d+$/.test(start) ? Number(start) : null;
  let width = start.length;
  pp1Students().filter((s) => pp1Checked[s.studentId]).forEach((s) => {
    const manual = pp1Manual[s.studentId];
    if (manual !== undefined) {
      out[s.studentId] = manual;
      if (/^\d+$/.test(manual)) { next = Number(manual) + 1; width = manual.length; }
    } else if (next !== null) {
      out[s.studentId] = String(next).padStart(width, "0");
      next++;
    } else out[s.studentId] = "";
  });
  return out;
}

function pp1Render() {
  if (!pp1Data) return;
  const issue = pp1IsIssue();
  document.querySelectorAll(".pp1-number").forEach((el) => el.classList.toggle("hidden", !issue));
  pp1El("modeHint").innerHTML =
    '<i class="fa-solid fa-circle-info mr-1"></i>' +
    pp1Esc(issue
      ? pp1RegisterError || (pp1Register ? pp1NumberHint() : "กำลังโหลดทะเบียน...")
      : "ฉบับร่างออกได้ทุกคนแม้ข้อมูลยังไม่ครบ ช่องที่ยังไม่มีข้อมูลจะเว้นว่าง และมีคำว่าฉบับร่างในช่องหมายเหตุ");
  const list = pp1Students();
  pp1El("studentBody").innerHTML =
    list
      .map((s) => {
        const issued = pp1Issued(s.studentId);
        const id = pp1Esc(s.studentId);
        const ready = pp1Problems(s).length
          ? pp1Problems(s).map((p) => `<span class="inline-block px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-xs mr-1 mb-0.5">${pp1Esc(p)}</span>`).join("")
          : '<span class="text-xs text-green-700 mr-1"><i class="fa-solid fa-circle-check mr-1"></i>พร้อม</span>';
        const notes = pp1Notes(s).map((p) => `<span class="inline-block px-2 py-0.5 rounded bg-gray-100 text-gray-600 text-xs mr-1 mb-0.5">${pp1Esc(p)}</span>`).join("");
        const no = issued
          ? `<span class="text-xs text-blue-700"><i class="fa-solid fa-stamp mr-1"></i>ออกแล้ว ${pp1Esc(issued.setNo)} / ${pp1Esc(issued.docNo)}</span>`
          : issue
            ? `<div class="flex items-center gap-1"><span class="pp1-set text-xs text-gray-500"></span><input type="text" inputmode="numeric" maxlength="10" aria-label="เลขที่ของ ${id}" class="pp1-docno hidden w-24 text-xs border border-gray-300 rounded px-2 py-1 focus:outline-none focus:ring-2 focus:ring-wprimary/30" data-student="${id}"></div>`
            : '<span class="text-gray-400">-</span>';
        return `<tr class="border-t hover:bg-gray-50">
          <td class="px-3 py-2 text-center"><input type="checkbox" aria-label="เลือก ${id}" class="pp1-check w-4 h-4 accent-wprimary" data-student="${id}" ${pp1Checked[s.studentId] ? "checked" : ""} ${pp1Selectable(s) ? "" : "disabled"}></td>
          <td class="px-3 py-2 text-center">${pp1El("roomFilter").value === "MOVED" ? pp1Esc(s.className) : s.studentNumber}</td>
          <td class="px-3 py-2">${id}</td>
          <td class="px-3 py-2">${pp1Esc(s.fullName)}</td>
          <td class="px-3 py-2 text-center">${pp1Esc(s.gpa || "-")}</td>
          <td class="px-3 py-2">${ready}${notes}</td>
          <td class="px-3 py-2">${no}</td>
        </tr>`;
      })
      .join("") || '<tr><td colspan="7" class="px-3 py-8 text-center text-gray-400">ไม่มีนักเรียน</td></tr>';
  pp1RenderNumbers();
}

function pp1NumberHint() {
  const next = pp1NextNumber();
  return (next
    ? "เลขล่าสุดในทะเบียน ชุดที่ " + next.setNo + " เลขที่ " + next.lastNo + " ระบบเติมเลขถัดไปให้แล้ว ถ้าขึ้นกระดาษชุดใหม่ให้พิมพ์ทับ"
    : "กรอกชุดที่และเลขที่ของกระดาษแผ่นแรกครั้งเดียว ระบบรันเลขต่อให้ทุกคนตามเลขที่ในห้อง และรันต่อให้ในห้องถัดไป") +
    " (เลือกได้เฉพาะคนที่ข้อมูลครบและยังไม่เคยออก)";
}

function pp1RenderNumbers() {
  const nums = pp1Numbers();
  const setNo = pp1El("setNo").value.trim();
  document.querySelectorAll(".pp1-docno").forEach((inp) => {
    const on = !!pp1Checked[inp.dataset.student];
    inp.classList.toggle("hidden", !on);
    inp.previousElementSibling.textContent = on ? (setNo || "?") + " /" : "";
    if (on) inp.value = nums[inp.dataset.student] || "";
  });
  const all = pp1Students();
  const n = all.filter((s) => pp1Checked[s.studentId]).length;
  const can = all.filter(pp1Selectable).length;
  const ready = all.filter((s) => !pp1Problems(s).length).length;
  pp1El("summaryText").innerHTML = `เลือก <b>${n}</b> จาก ${all.length} คน <span class="text-gray-500">(ข้อมูลครบ ${ready} คน)</span>`;
  pp1El("checkAll").checked = can > 0 && n === can;
  pp1El("checkAll").disabled = can === 0;
  pp1El("issueBtn").disabled = n === 0;
  pp1El("issueBtnText").textContent = (pp1IsIssue() ? "ออกจริง " : "ออกฉบับร่าง ") + n + " คน";
}

function pp1Warn(title, text) {
  return Swal.fire({ icon: "warning", title: title, text: text || "", confirmButtonColor: "#268244" });
}

function pp1Download(base64, fileName) {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

async function pp1Issue() {
  const cls = pp1Class();
  const picked = pp1Students().filter((s) => pp1Checked[s.studentId]);
  if (!cls || !picked.length) return;
  if (picked.length > PP1_BATCH) return pp1Warn("ออกได้ครั้งละไม่เกิน " + PP1_BATCH + " คน");
  const issue = pp1IsIssue();
  const transfer = pp1IsTransfer();
  const approveDate = transfer ? "" : pp1El("approveDate").value;
  const leaveDate = pp1El("leaveDate").value;
  const setNo = pp1El("setNo").value.trim();
  const nums = pp1Numbers();
  const numbers = {};
  if (issue) {
    if ((!transfer && !approveDate) || !leaveDate) return pp1Warn("กรุณาเลือกวันที่", transfer ? "ต้องระบุวันที่ออกจากโรงเรียน" : "ต้องระบุวันอนุมัติการจบและวันที่ออกจากโรงเรียน");
    if (!setNo) return pp1Warn("กรุณากรอกชุดที่", "ดูจากกระดาษ ปพ.1 แผ่นแรก");
    const seen = {};
    (pp1Register || []).forEach((r) => (seen[pp1NoKey(r.setNo) + "|" + pp1NoKey(r.docNo)] = r.studentName));
    for (const s of picked) {
      const no = nums[s.studentId];
      if (!/^\d+$/.test(no || "")) return pp1Warn("เลขที่ไม่ถูกต้อง", s.studentId + " " + s.fullName);
      const k = pp1NoKey(setNo) + "|" + pp1NoKey(no);
      if (seen[k]) return pp1Warn("เลขที่ " + no + " ซ้ำ", "ใช้กับ " + seen[k] + " แล้ว");
      seen[k] = s.fullName;
      numbers[s.studentId] = { setNo: setNo, docNo: no };
    }
    const f = nums[picked[0].studentId];
    const l = nums[picked[picked.length - 1].studentId];
    const ok = await Swal.fire({
      icon: "question",
      title: "ออก ปพ.1 จริง " + picked.length + " คน",
      html: `<div class="text-sm text-left"><p>สาเหตุที่ออก <b>${pp1Esc(pp1El("reasonSelect").selectedOptions[0].textContent)}</b></p><p>ห้อง <b>${pp1Esc(pp1ClassName(cls))}</b></p><p>ชุดที่ <b>${pp1Esc(setNo)}</b> เลขที่ <b>${pp1Esc(f)}${l !== f ? " ถึง " + pp1Esc(l) : ""}</b></p><p>วันอนุมัติการจบ ${pp1Esc(pp1ShortDate(approveDate))}</p><p>วันที่ออกจากโรงเรียน ${pp1Esc(pp1ShortDate(leaveDate))}</p><p class="mt-2 text-amber-700">ข้อมูลจะถูกบันทึกในทะเบียนและข้อมูลนักเรียน เลขใช้ซ้ำไม่ได้แม้ยกเลิกภายหลัง</p></div>`,
      showCancelButton: true,
      confirmButtonText: "ออกเอกสาร",
      cancelButtonText: "ยกเลิก",
      confirmButtonColor: "#268244",
    });
    if (!ok.isConfirmed) return;
  }
  Swal.fire({ title: "กำลังสร้างเอกสาร...", text: picked.length + " คน อาจใช้เวลาสักครู่", allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  let result;
  try {
    result = await callApi("generatePp1Report", {
      classId: cls.classId,
      mode: issue ? "issue" : "draft",
      reason: transfer ? "transfer" : "graduate",
      studentIds: picked.map((s) => s.studentId),
      approveDate: approveDate,
      leaveDate: leaveDate,
      numbers: numbers,
    });
  } catch (err) {
    result = { status: "error", message: issue ? "การเชื่อมต่อขาดหาย กรุณาเปิดแท็บทะเบียนตรวจก่อนว่าเลขถูกบันทึกแล้วหรือไม่" : "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ" };
  }
  if (result.status !== "success") {
    if (issue) pp1LoadRegister();
    return Swal.fire({ icon: "error", title: "ออกเอกสารไม่สำเร็จ", text: result.message, confirmButtonColor: "#268244" });
  }
  pp1Download(result.data.base64, result.data.fileName);
  if (issue) {
    pp1Checked = {};
    pp1Manual = {};
    pp1El("startNo").value = "";
    pp1NumberTyped = false;
    pp1LoadRegister();
  }
  if (result.data.warning) return pp1Warn("ออกเอกสารแล้ว", result.data.warning);
  Swal.fire({ icon: "success", title: "ออกเอกสารสำเร็จ " + picked.length + " คน", text: "พิมพ์ที่ขนาด 100% (Actual size) กระดาษ A4 หน้า-หลัง", confirmButtonColor: "#268244" });
}

function pp1RenderRegister() {
  const body = pp1El("registerBody");
  const msg = (t, c) => (body.innerHTML = `<tr><td colspan="9" class="px-3 py-8 text-center ${c || "text-gray-400"}">${pp1Esc(t)}</td></tr>`);
  if (pp1RegisterError) return msg(pp1RegisterError, "text-red-500");
  if (!pp1Register) return msg("กำลังโหลดทะเบียน...");
  const q = pp1El("registerSearch").value.trim().toLowerCase();
  const rows = pp1Register
    .filter((r) => !q || [r.setNo, r.docNo, r.studentId, r.studentName].join(" ").toLowerCase().indexOf(q) !== -1)
    .sort((a, b) => a.setNo.localeCompare(b.setNo, "th", { numeric: true }) || a.docNo.localeCompare(b.docNo, "th", { numeric: true }));
  const active = pp1Register.filter((r) => r.status === "ออกแล้ว").length;
  pp1El("registerSummary").innerHTML = `ออกแล้ว <b>${active}</b> ฉบับ ยกเลิก <b>${pp1Register.length - active}</b> ฉบับ`;
  if (!rows.length) return msg(q ? "ไม่พบรายการที่ค้นหา" : "ยังไม่มีรายการในทะเบียน");
  body.innerHTML = rows
    .map((r) => {
      const ok = r.status === "ออกแล้ว";
      return `<tr class="border-t hover:bg-gray-50 ${ok ? "" : "text-gray-400"}">
        <td class="px-3 py-2">${pp1Esc(r.setNo)}</td>
        <td class="px-3 py-2">${pp1Esc(r.docNo)}</td>
        <td class="px-3 py-2">${pp1Esc(r.studentId)}</td>
        <td class="px-3 py-2">${pp1Esc(r.studentName)}</td>
        <td class="px-3 py-2">${pp1Esc(r.leaveReason || "-")}</td>
        <td class="px-3 py-2">${pp1Esc(pp1ShortDate(r.approveDate))}</td>
        <td class="px-3 py-2">${pp1Esc(pp1ShortDate(r.leaveDate))}</td>
        <td class="px-3 py-2">${ok ? '<span class="px-2 py-0.5 rounded bg-green-100 text-green-700 text-xs">ออกแล้ว</span>' : `<span class="px-2 py-0.5 rounded bg-gray-100 text-gray-600 text-xs">ยกเลิก</span> <span class="text-xs">${pp1Esc(r.cancelReason)}</span>`}</td>
        <td class="px-3 py-2 text-right">${ok ? `<button data-cancel="${pp1Esc(r.issueId)}" class="text-xs text-red-600 hover:underline whitespace-nowrap"><i class="fa-solid fa-ban mr-1"></i>ยกเลิกเลขนี้</button>` : ""}</td>
      </tr>`;
    })
    .join("");
}

async function pp1Cancel(issueId) {
  const r = (pp1Register || []).find((x) => x.issueId === issueId);
  if (!r) return;
  const ask = await Swal.fire({
    icon: "warning",
    title: "ยกเลิกชุดที่ " + r.setNo + " เลขที่ " + r.docNo,
    text: r.studentName + " จะออกใหม่ได้ด้วยเลขอื่น เลขนี้ใช้ซ้ำไม่ได้",
    input: "text",
    inputPlaceholder: "เหตุผล เช่น กระดาษชำรุด พิมพ์เอียง",
    inputValidator: (v) => (v && v.trim() ? undefined : "กรุณาระบุเหตุผล"),
    showCancelButton: true,
    confirmButtonText: "ยกเลิกเลขนี้",
    cancelButtonText: "ปิด",
    confirmButtonColor: "#d33",
  });
  if (!ask.isConfirmed) return;
  let result;
  try {
    result = await callApi("cancelPp1Issue", { issueId: issueId, reason: ask.value.trim() });
  } catch (err) {
    result = { status: "error", message: "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ" };
  }
  Swal.fire({ icon: result.status === "success" ? "success" : "error", title: result.status === "success" ? "ยกเลิกแล้ว" : "ไม่สำเร็จ", text: result.message, confirmButtonColor: "#268244" });
  pp1LoadRegister();
}
