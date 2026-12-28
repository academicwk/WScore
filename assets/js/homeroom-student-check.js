/**
 * W-Score : ตรวจสอบข้อมูลนักเรียน (ครูประจำชั้น) — 28 ธ.ค. 2569
 * กด "ถูกต้อง" หรือ "แก้ไข" รายหัวข้อ แล้วบันทึกครั้งเดียวต่อคน; การแก้ไขเป็นคำขอ รอนายทะเบียนอนุมัติ
 */
(function () {
  const FIELDS = [
    { key: "firstName", label: "ชื่อตัว", short: "ชื่อ" },
    { key: "lastName", label: "ชื่อสกุล", short: "สกุล" },
    { key: "birthDate", label: "วันเดือนปีเกิด", short: "วันเกิด" },
    { key: "citizenId", label: "เลขประจำตัวประชาชน", short: "เลข ปชช." },
    { key: "fatherName", label: "คำนำหน้า ชื่อสกุลบิดา", short: "บิดา", hint: "เช่น นายสมชาย ใจดี (ไม่มีข้อมูลให้ใส่ -)" },
    { key: "motherName", label: "คำนำหน้า ชื่อสกุลมารดา", short: "มารดา", hint: "เช่น นางสมหญิง ใจดี (ไม่มีข้อมูลให้ใส่ -)" },
    { key: "religion", label: "ศาสนา", short: "ศาสนา" },
  ];
  const STATUS = {
    "": { text: "ยังไม่ตรวจ", icon: "fa-regular fa-circle", color: "text-gray-300", chip: "bg-gray-100 text-gray-500" },
    "ถูกต้อง": { text: "ถูกต้อง", icon: "fa-solid fa-circle-check", color: "text-green-600", chip: "bg-green-100 text-green-800" },
    "รออนุมัติ": { text: "รออนุมัติ", icon: "fa-solid fa-clock", color: "text-amber-500", chip: "bg-amber-100 text-amber-800" },
    "ไม่อนุมัติ": { text: "ไม่อนุมัติ", icon: "fa-solid fa-circle-xmark", color: "text-red-600", chip: "bg-red-100 text-red-700" },
  };
  const MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];

  let students = [];
  let current = null; // นักเรียนที่เปิดอยู่
  let draft = {}; // { field: { action: "ok"|"edit", value } }
  let saving = false;

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s === undefined || s === null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const st = (s) => STATUS[s] || STATUS[""];
  const alertBox = (icon, title, text) => Swal.fire({ icon, title, text, confirmButtonColor: "#268244" });

  function show(field, v) {
    if (!v) return "";
    if (field === "birthDate") {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
      return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${Number(m[1]) + 543}` : v;
    }
    if (field === "citizenId" && /^\d{13}$/.test(v)) return v.replace(/^(\d)(\d{4})(\d{5})(\d{2})(\d)$/, "$1-$2-$3-$4-$5");
    return v;
  }
  // เลขตรวจสอบหลักที่ 13 (เตือนเท่านั้น ไม่ห้ามบันทึก)
  function citizenLooksWrong(v) {
    if (!/^\d{13}$/.test(v)) return false;
    let sum = 0;
    for (let i = 0; i < 12; i++) sum += Number(v[i]) * (13 - i);
    return (11 - (sum % 11)) % 10 !== Number(v[12]);
  }
  const fullName = (s) => s.prefixName + s.values.firstName + " " + s.values.lastName;
  const visible = () => students.filter((s) => !$("roomFilter").value || s.classId === $("roomFilter").value);

  // ---------- ตาราง ----------
  function renderTable() {
    const list = visible();
    $("tableHead").innerHTML =
      '<th class="px-2 sm:px-3 py-2 w-12">เลขที่</th><th class="px-3 py-2 hidden sm:table-cell">เลขประจำตัว</th><th class="px-2 sm:px-3 py-2 text-left">ชื่อ - สกุล</th>' +
      FIELDS.map((f) => `<th class="px-1 py-2 hidden lg:table-cell font-medium" title="${f.label}">${f.short}</th>`).join("") +
      '<th class="px-2 sm:px-3 py-2"><span class="sr-only">ตรวจสอบ</span></th>';
    $("tableBody").innerHTML = list
      .map(
        (s) => `<tr class="border-b border-gray-100 hover:bg-gray-50">
        <td class="px-2 sm:px-3 py-2 text-center align-top lg:align-middle">${esc(s.studentNumber)}</td>
        <td class="px-3 py-2 text-center hidden sm:table-cell align-top lg:align-middle">${esc(s.studentId)}</td>
        <td class="px-2 sm:px-3 py-2">
          <div>${esc(fullName(s))}</div>
          <div class="sm:hidden text-xs text-gray-400">${esc(s.studentId)}</div>
          <div class="lg:hidden flex flex-wrap gap-1 mt-1">${FIELDS.map((f) => `<span class="inline-flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded ${st(s.status[f.key]).chip}"><i class="${st(s.status[f.key]).icon}" title="${st(s.status[f.key]).text}"></i>${f.short}</span>`).join("")}</div>
        </td>
        ${FIELDS.map((f) => `<td class="px-1 py-2 text-center hidden lg:table-cell"><i class="${st(s.status[f.key]).icon} ${st(s.status[f.key]).color} text-lg" title="${f.label}: ${st(s.status[f.key]).text}" aria-label="${st(s.status[f.key]).text}"></i></td>`).join("")}
        <td class="px-2 sm:px-3 py-2 text-right align-top lg:align-middle"><button type="button" class="open-btn whitespace-nowrap px-3 py-1.5 text-xs font-medium rounded-lg bg-wprimary hover:bg-wprimary-dark text-white" data-id="${esc(s.studentId)}">ตรวจสอบ</button></td>
      </tr>`
      )
      .join("");
    const done = list.filter((s) => FIELDS.every((f) => s.status[f.key] === "ถูกต้อง")).length;
    const count = (k) => list.reduce((n, s) => n + FIELDS.filter((f) => s.status[f.key] === k).length, 0);
    const parts = [`นักเรียน <b>${list.length}</b> คน`, `ถูกต้องครบทุกหัวข้อ <b class="text-green-700">${done}</b> คน`];
    if (count("รออนุมัติ")) parts.push(`รออนุมัติ <b class="text-amber-700">${count("รออนุมัติ")}</b> หัวข้อ`);
    if (count("ไม่อนุมัติ")) parts.push(`ไม่อนุมัติ <b class="text-red-600">${count("ไม่อนุมัติ")}</b> หัวข้อ`);
    $("statusBar").innerHTML = parts.map((p) => `<span>${p}</span>`).join("");
  }

  async function load() {
    $("statusBar").innerHTML = '<i class="fa-solid fa-circle-notch fa-spin text-wprimary"></i> กำลังโหลดข้อมูล...';
    try {
      const r = await callApi("getStudentCheckPageData", {});
      if (r.status !== "success") {
        $("statusBar").innerHTML = `<span class="text-red-600">${esc(r.message)}</span>`;
        return;
      }
      students = r.data.students;
      $("yearLabel").textContent = "| ปีการศึกษา " + r.data.year;
      const rooms = {};
      students.forEach((s) => (rooms[s.classId] = s.classLabel));
      const ids = Object.keys(rooms);
      $("roomFilter").innerHTML = ids.map((id) => `<option value="${esc(id)}">${esc(rooms[id])}</option>`).join("");
      $("roomBox").classList.toggle("hidden", ids.length < 2);
      $("tableCard").classList.toggle("hidden", !students.length);
      $("emptyPanel").classList.toggle("hidden", !!students.length);
      $("emptyPanel").textContent = "ไม่พบนักเรียนในห้องที่ท่านเป็นครูประจำชั้น";
      $("legend").innerHTML = Object.keys(STATUS).map((k) => `<span><i class="${STATUS[k].icon} ${STATUS[k].color} mr-1"></i>${STATUS[k].text}</span>`).join("");
      renderTable();
    } catch (err) {
      $("statusBar").innerHTML = '<span class="text-red-600">เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ กรุณาโหลดหน้าใหม่</span>';
    }
  }

  // ---------- หน้าต่างตรวจสอบ ----------
  function editorHtml(f) {
    const cls = "border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-wprimary/40";
    const v = draft[f.key].value;
    if (f.key === "birthDate") {
      const [y, m, d] = v.split("-");
      const opt = (val, text, sel) => `<option value="${val}" ${String(val) === String(sel) ? "selected" : ""}>${text}</option>`;
      const now = new Date().getFullYear();
      const years = [];
      for (let k = now; k >= now - 25; k--) years.push(k);
      return `<div class="flex flex-wrap gap-2" data-date="1">
        <select class="${cls}" data-part="d" aria-label="วัน">${opt("", "วัน", d || "")}${Array.from({ length: 31 }, (_, i) => opt(String(i + 1).padStart(2, "0"), i + 1, d)).join("")}</select>
        <select class="${cls}" data-part="m" aria-label="เดือน">${opt("", "เดือน", m || "")}${MONTHS.map((t, i) => opt(String(i + 1).padStart(2, "0"), t, m)).join("")}</select>
        <select class="${cls}" data-part="y" aria-label="ปี พ.ศ.">${opt("", "ปี พ.ศ.", y || "")}${years.map((k) => opt(k, k + 543, y)).join("")}</select>
      </div>`;
    }
    const extra = f.key === "citizenId" ? 'inputmode="numeric" maxlength="17"' : f.key === "religion" ? 'list="religionList" maxlength="60"' : 'maxlength="120"';
    return `<input type="text" class="${cls} w-full" data-input="1" value="${esc(v)}" ${extra} autocomplete="off" aria-label="${f.label}">${f.hint ? `<p class="text-xs text-gray-400 mt-1">${f.hint}</p>` : ""}`;
  }

  function rowHtml(f) {
    const value = current.values[f.key];
    const d = draft[f.key];
    const s = current.status[f.key];
    const req = current.requests[f.key];
    const on = (a) => d && d.action === a;
    let info = "";
    if (!d && s === "รออนุมัติ" && req) info = `<p class="text-xs text-amber-700 mt-1"><i class="fa-solid fa-clock mr-1"></i>รออนุมัติ แก้เป็น: <b>${esc(show(f.key, req.newValue))}</b></p>`;
    if (!d && s === "ไม่อนุมัติ") info = `<p class="text-xs text-red-600 mt-1"><i class="fa-solid fa-circle-xmark mr-1"></i>ไม่อนุมัติ${req ? ` (ขอแก้เป็น: ${esc(show(f.key, req.newValue))}) เหตุผล: ${esc(req.note)}` : ""}</p>`;
    const okOn = on("ok") || (!d && s === "ถูกต้อง");
    return `<div class="py-3" data-field="${f.key}">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <p class="text-xs text-gray-500">${f.label}</p>
          <p class="font-medium text-gray-800 break-words">${value ? esc(show(f.key, value)) : '<span class="text-red-500 font-normal">ไม่มีข้อมูล</span>'}</p>
          ${info}
        </div>
        <div class="flex shrink-0 text-xs sm:text-sm">
          <button type="button" data-act="ok" ${value ? "" : "disabled"} aria-pressed="${okOn}" class="px-2.5 sm:px-3 py-1.5 border rounded-l-lg disabled:opacity-40 ${okOn ? "bg-wprimary border-wprimary text-white" : "bg-white border-gray-300 text-gray-600 hover:bg-gray-50"}"><i class="fa-solid fa-check mr-1"></i>ถูกต้อง</button>
          <button type="button" data-act="edit" aria-pressed="${on("edit")}" class="px-2.5 sm:px-3 py-1.5 border -ml-px rounded-r-lg ${on("edit") ? "bg-amber-500 border-amber-500 text-white" : "bg-white border-gray-300 text-gray-600 hover:bg-gray-50"}"><i class="fa-solid fa-pen mr-1"></i>แก้ไข</button>
        </div>
      </div>
      ${on("edit") ? `<div class="mt-2">${editorHtml(f)}</div>` : ""}
    </div>`;
  }
  function renderModal() {
    $("modalBody").innerHTML = FIELDS.map(rowHtml).join("");
    updateModalStatus();
  }
  function updateModalStatus() {
    const n = Object.keys(draft).length;
    $("modalSave").disabled = !n || saving;
    $("modalStatus").textContent = n ? "ยังไม่บันทึก " + n + " หัวข้อ" : "";
  }
  function openModal(id) {
    current = students.find((s) => s.studentId === id);
    if (!current) return;
    draft = {};
    $("modalName").textContent = fullName(current);
    $("modalSub").textContent = `${current.classLabel} เลขที่ ${current.studentNumber} | เลขประจำตัว ${current.studentId}`;
    renderModal();
    $("modalBody").scrollTop = 0;
    $("checkModal").classList.remove("hidden");
    document.body.style.overflow = "hidden";
  }
  async function closeModal() {
    if (saving) return;
    if (Object.keys(draft).length) {
      const r = await Swal.fire({ icon: "question", title: "ยังไม่ได้บันทึก", text: "ปิดโดยไม่บันทึกใช่หรือไม่", showCancelButton: true, confirmButtonText: "ปิดไม่บันทึก", cancelButtonText: "กลับไปบันทึก", confirmButtonColor: "#d33" });
      if (!r.isConfirmed) return;
    }
    hideModal();
  }
  function hideModal() {
    $("checkModal").classList.add("hidden");
    document.body.style.overflow = "";
    current = null;
    draft = {};
  }

  async function save() {
    if (!current || saving) return;
    const problems = [];
    let warnId = false;
    const items = Object.keys(draft).map((k) => {
      const f = FIELDS.find((x) => x.key === k);
      const item = { field: k, action: draft[k].action, seen: current.values[k] };
      if (item.action === "edit") {
        let v = draft[k].value.replace(/\s+/g, " ").trim();
        if (k === "citizenId") v = v.replace(/[\s-]/g, "").toUpperCase();
        if (k === "birthDate" ? !/^\d{4}-\d{2}-\d{2}$/.test(v) : !v) problems.push("กรุณากรอก" + f.label);
        else if (k === "citizenId" && !/^(\d{13}|G\d{12})$/.test(v)) problems.push("เลขประจำตัวประชาชนต้องมี 13 หลัก");
        else if (v === current.values[k]) problems.push(f.label + " เหมือนข้อมูลเดิม ให้กดถูกต้อง");
        if (k === "citizenId" && citizenLooksWrong(v)) warnId = true;
        item.value = v;
      }
      return item;
    });
    if (problems.length) return alertBox("warning", "ยังบันทึกไม่ได้", problems.join(", "));
    if (warnId) {
      const r = await Swal.fire({ icon: "warning", title: "ตรวจเลขประจำตัวประชาชนอีกครั้ง", text: "เลขที่กรอกไม่ตรงตามสูตรตรวจสอบ อาจพิมพ์ผิด", showCancelButton: true, confirmButtonText: "ยืนยันว่าถูกต้อง", cancelButtonText: "กลับไปแก้", confirmButtonColor: "#268244" });
      if (!r.isConfirmed) return;
    }
    saving = true;
    updateModalStatus();
    const target = current;
    try {
      const r = await callApi("saveStudentCheck", { studentId: target.studentId, items });
      if (r.status !== "success") {
        alertBox("error", "บันทึกไม่สำเร็จ", r.message);
        return;
      }
      target.values = r.data.values;
      target.status = r.data.status;
      target.requests = r.data.requests;
      hideModal();
      renderTable();
      Swal.fire({ icon: "success", title: r.message, timer: 1800, showConfirmButton: false });
    } catch (err) {
      alertBox("error", "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ", "กรุณาลองบันทึกอีกครั้ง");
    } finally {
      saving = false;
      updateModalStatus();
    }
  }

  function readInput(e) {
    const row = e.target.closest("[data-field]");
    if (!row || !draft[row.dataset.field]) return;
    const box = e.target.closest("[data-date]");
    if (box) {
      const p = (k) => box.querySelector(`[data-part="${k}"]`).value;
      draft.birthDate.value = [p("y"), p("m"), p("d")].join("-");
    } else if (e.target.dataset.input) draft[row.dataset.field].value = e.target.value;
  }

  document.addEventListener("DOMContentLoaded", () => {
    $("roomFilter").addEventListener("change", renderTable);
    $("tableBody").addEventListener("click", (e) => {
      const b = e.target.closest(".open-btn");
      if (b) openModal(b.dataset.id);
    });
    $("modalBody").addEventListener("click", (e) => {
      const b = e.target.closest("[data-act]");
      if (!b || saving) return;
      const k = b.closest("[data-field]").dataset.field;
      const act = b.dataset.act;
      if (draft[k] && draft[k].action === act) delete draft[k]; // กดซ้ำ = ยกเลิก
      else if (act === "ok") {
        if (current.status[k] === "ถูกต้อง") delete draft[k];
        else draft[k] = { action: "ok" };
      } else {
        const req = current.requests[k];
        draft[k] = { action: "edit", value: req ? req.newValue : current.values[k] };
      }
      renderModal();
      if (draft[k] && act === "edit") {
        const el = $("modalBody").querySelector(`[data-field="${k}"] input, [data-field="${k}"] select`);
        if (el) el.focus();
      }
    });
    $("modalBody").addEventListener("input", readInput);
    $("modalBody").addEventListener("change", readInput);
    $("modalSave").addEventListener("click", save);
    $("modalClose").addEventListener("click", closeModal);
    $("modalCancel").addEventListener("click", closeModal);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && current && !Swal.isVisible()) closeModal();
    });
    load();
  });
})();
