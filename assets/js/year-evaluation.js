/**
 * W-Score : คุณลักษณะอันพึงประสงค์ + การอ่าน คิดวิเคราะห์ และเขียน + กิจกรรมพัฒนาผู้เรียน ผ/มผ (รายปี) — 25 ธ.ค. 2569
 * body[data-mode="edit"] = นายทะเบียนบันทึก, "view" = ครูประจำชั้นดูอย่างเดียว
 * บันทึกส่งเฉพาะช่องที่ต่างจากตอนโหลด
 */
(function () {
  const EDIT = document.body.dataset.mode === "edit";
  const FIELDS = ["characteristics", "readThink", "activity"];
  const LABELS = ["คุณลักษณะอันพึงประสงค์", "อ่าน คิดวิเคราะห์ และเขียน", "กิจกรรมพัฒนาผู้เรียน"];
  const ACT = { "ผ": "ผ", "ผ่าน": "ผ", "มผ": "มผ", "ม.ผ.": "มผ", "ไม่ผ่าน": "มผ" };
  const WORDS = { "ดีเยี่ยม": "3", "ดี": "2", "ผ่าน": "1", "ไม่ผ่าน": "0" };
  const TEXT = { "3": "ดีเยี่ยม", "2": "ดี", "1": "ผ่าน", "0": "ไม่ผ่าน" };

  let data = null;
  let values = []; // ค่าปัจจุบันบนหน้าจอ [{characteristics, readThink}] เรียงตาม data.students

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const alertBox = (icon, title, text) => Swal.fire({ icon, title, text, confirmButtonColor: "#268244" });

  // คืน "0".."3" (กิจกรรม: "ผ"/"มผ"), "" (ว่าง) หรือ null (ค่าไม่ถูกต้อง)
  function normalize(v, f) {
    const s = String(v === undefined || v === null ? "" : v).trim();
    if (s === "" || s === "-") return "";
    if (f === "activity") return Object.prototype.hasOwnProperty.call(ACT, s) ? ACT[s] : null;
    if (Object.prototype.hasOwnProperty.call(WORDS, s)) return WORDS[s];
    return /^[0-3](\.0+)?$/.test(s) ? s.charAt(0) : null;
  }
  const normalizeId = (v) => {
    const s = String(v || "").replace(/\s+/g, "");
    return /^\d+$/.test(s) ? String(Number(s)) : s;
  };

  function changedEntries() {
    const out = [];
    data.students.forEach((st, i) => {
      const e = { studentId: st.studentId };
      let n = 0;
      FIELDS.forEach((f) => {
        const v = normalize(values[i][f], f);
        if (v === null || v !== st[f]) {
          e[f] = v === null ? values[i][f] : v;
          n++;
        }
      });
      if (n) out.push(e);
    });
    return out;
  }
  const badCount = () => values.reduce((n, v) => n + FIELDS.filter((f) => normalize(v[f], f) === null).length, 0);
  const isDirty = () => EDIT && data && changedEntries().length > 0;

  function visibleIndexes() {
    const g = $("gradeFilter").value;
    const c = $("roomFilter").value;
    return data.students.map((s, i) => i).filter((i) => (!g || data.students[i].gradeLevel === g) && (!c || data.students[i].classLabel === c));
  }

  function fillFilters() {
    const grades = Array.from(new Set(data.students.map((s) => s.gradeLevel)));
    $("gradeFilter").innerHTML = (grades.length > 1 ? '<option value="">ทุกระดับชั้น</option>' : "") + grades.map((g) => `<option>${esc(g)}</option>`).join("");
    fillRooms();
  }
  function fillRooms() {
    const g = $("gradeFilter").value;
    const rooms = Array.from(new Set(data.students.filter((s) => !g || s.gradeLevel === g).map((s) => s.classLabel)));
    $("roomFilter").innerHTML = (rooms.length > 1 ? '<option value="">ทุกห้อง</option>' : "") + rooms.map((r) => `<option>${esc(r)}</option>`).join("");
  }

  function cellHtml(i, f, k) {
    const v = values[i][f];
    if (!EDIT) {
      if (f === "activity") return `<td class="px-1 sm:px-3 py-2 text-center">${v === "" ? '<span class="text-gray-400">-</span>' : `<b class="${v === "มผ" ? "text-red-600" : ""}">${esc(v)}</b>`}</td>`;
      return `<td class="px-1 sm:px-3 py-2 text-center">${v === "" ? '<span class="text-gray-400">-</span>' : `<b>${esc(v)}</b> <span class="text-xs text-gray-500">${esc(TEXT[v] || "")}</span>`}</td>`;
    }
    if (f === "activity") {
      const btn = (x, on) =>
        `<button type="button" class="act-btn w-8 sm:w-11 py-1.5 text-xs sm:text-sm border ${x === "ผ" ? "rounded-l-md" : "rounded-r-md -ml-px"} ${v === x ? on : "bg-white border-gray-300 text-gray-500"}" data-i="${i}" data-v="${x}" aria-pressed="${v === x}" aria-label="กิจกรรม ${x} ${esc(data.students[i].fullName)}">${x}</button>`;
      return `<td class="px-1 sm:px-3 py-1 text-center whitespace-nowrap act-cell">${btn("ผ", "bg-wprimary border-wprimary text-white font-bold")}${btn("มผ", "bg-red-600 border-red-600 text-white font-bold")}</td>`;
    }
    return `<td class="px-1 sm:px-3 py-1 text-center"><input class="eval-cell w-11 sm:w-20 text-center border border-gray-300 rounded-md py-1.5 focus:outline-none focus:ring-2 focus:ring-wprimary/40" data-i="${i}" data-k="${k}" value="${esc(v)}" autocomplete="off" aria-label="${LABELS[k]} ${esc(data.students[i].fullName)}"></td>`;
  }

  function renderGrid() {
    $("gridBody").innerHTML = visibleIndexes()
      .map((i) => {
        const s = data.students[i];
        return `<tr class="border-b border-gray-100" data-row="${i}">
          <td class="px-1 sm:px-3 py-1 text-center text-xs whitespace-nowrap">${esc(s.classLabel)} <span class="text-gray-400">(${esc(s.studentNumber)})</span></td>
          <td class="px-3 py-1 text-center hidden sm:table-cell">${esc(s.studentId)}</td>
          <td class="px-1 sm:px-3 py-1">${esc(s.fullName)}</td>
          ${FIELDS.map((f, k) => cellHtml(i, f, k)).join("")}
        </tr>`;
      })
      .join("");
    updateStatus();
  }

  function paintRow(i) {
    const tr = $("gridBody").querySelector(`tr[data-row="${i}"]`);
    if (!tr) return;
    const empty = FIELDS.every((f) => values[i][f] === "");
    tr.classList.toggle("bg-red-50", empty);
    tr.querySelectorAll(".eval-cell").forEach((el) => {
      const f = FIELDS[Number(el.dataset.k)];
      const v = normalize(values[i][f], f);
      el.classList.toggle("border-red-500", v === null);
      el.classList.toggle("bg-red-100", v === null);
      el.classList.toggle("bg-amber-100", v !== null && v !== data.students[i][f]);
    });
    const act = tr.querySelector(".act-cell");
    if (act) {
      const v = normalize(values[i].activity, "activity");
      act.classList.toggle("bg-red-100", v === null);
      act.classList.toggle("bg-amber-100", v !== null && v !== data.students[i].activity);
    }
  }

  function updateStatus() {
    const shown = visibleIndexes();
    shown.forEach(paintRow);
    const full = shown.filter((i) => FIELDS.every((f) => values[i][f] !== "" && normalize(values[i][f], f) !== null)).length;
    const parts = [`นักเรียน <b>${shown.length}</b> คน`, `ครบทั้ง 3 รายการ <b class="text-green-700">${full}</b>`, `ยังไม่ครบ <b class="text-red-600">${shown.length - full}</b>`];
    if (EDIT) {
      const n = changedEntries().length;
      if (n) parts.push(`<span class="text-amber-700">แก้ไขยังไม่บันทึก <b>${n}</b> คน</span>`);
      if (badCount()) parts.push(`<span class="text-red-600">ค่าไม่ถูกต้อง <b>${badCount()}</b> ช่อง</span>`);
      $("saveBtn").disabled = !n;
    }
    $("statusBar").innerHTML = parts.map((p) => `<span>${p}</span>`).join("");
  }

  async function load() {
    $("statusBar").innerHTML = '<i class="fa-solid fa-circle-notch fa-spin text-wprimary"></i> กำลังโหลดข้อมูล...';
    try {
      const result = await callApi(EDIT ? "getYearEvaluationPageData" : "getHomeroomEvaluationData", {});
      if (result.status !== "success") {
        $("statusBar").innerHTML = `<span class="text-red-500">${esc(result.message)}</span>`;
        return;
      }
      const keep = data ? [$("gradeFilter").value, $("roomFilter").value] : null;
      data = result.data;
      values = data.students.map((s) => ({ characteristics: s.characteristics, readThink: s.readThink, activity: s.activity || "" }));
      data.students.forEach((s) => (s.activity = s.activity || ""));
      $("yearLabel").textContent = "ปีการศึกษา " + data.year;
      const has = data.students.length > 0;
      $("gridCard").classList.toggle("hidden", !has);
      $("emptyPanel").classList.toggle("hidden", has);
      $("emptyPanel").textContent = "ไม่พบนักเรียนระดับประถมศึกษาในปีการศึกษานี้";
      fillFilters();
      if (keep) {
        $("gradeFilter").value = keep[0];
        fillRooms();
        $("roomFilter").value = keep[1];
      }
      if (EDIT) $("pasteBtn").disabled = $("passAllBtn").disabled = !has;
      renderGrid();
    } catch (err) {
      $("statusBar").innerHTML = '<span class="text-red-500">เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ</span>';
    }
  }

  // อ่านข้อความที่คัดลอกจาก Excel -> ผลตรวจ (ยังไม่แตะตาราง)
  function parsePaste(text) {
    const rows = text.replace(/\r/g, "").split("\n").filter((l) => l.trim() !== "").map((l) => l.split("\t").map((c) => c.trim()));
    if (!rows.length) return { error: "ไม่พบข้อมูล" };
    const head = rows[0];
    const idCol = head.findIndex((h) => /เลขประจำตัว|รหัสนักเรียน|รหัสประจำตัว|^id$|studentid/i.test(h));
    const charCol = head.findIndex((h) => /คุณลักษณะ/.test(h));
    const actCol = head.findIndex((h) => /กิจกรรม/.test(h));
    const readCol = head.findIndex((h, k) => k !== charCol && k !== actCol && /อ่าน|คิด|เขียน/.test(h));
    let cols, body, offset;
    if (charCol !== -1 || readCol !== -1 || actCol !== -1) {
      if (idCol === -1) return { error: "ไม่พบคอลัมน์เลขประจำตัวในหัวตาราง" };
      cols = { id: idCol, characteristics: charCol, readThink: readCol, activity: actCol };
      body = rows.slice(1);
      offset = 2;
    } else if (idCol === -1 && /^\d+$/.test(head[0]) && (head.length === 3 || head.length === 4)) {
      cols = { id: 0, characteristics: 1, readThink: 2, activity: head.length === 4 ? 3 : -1 };
      body = rows;
      offset = 1;
    } else {
      return { error: "กรุณาคัดลอกรวมหัวตาราง: เลขประจำตัว, คุณลักษณะ, อ่านคิดเขียน, กิจกรรม" };
    }

    const indexById = {};
    data.students.forEach((s, i) => (indexById[normalizeId(s.studentId)] = i));
    const updates = {}; // index -> {field: value}
    const notFound = [];
    const invalid = [];
    const duplicated = [];
    body.forEach((r, n) => {
      const sid = normalizeId(r[cols.id]);
      if (!sid) return;
      const i = indexById[sid];
      if (i === undefined) {
        notFound.push(`แถว ${n + offset}: ${sid}`);
        return;
      }
      if (updates[i]) duplicated.push(sid);
      updates[i] = updates[i] || {};
      FIELDS.forEach((f, k) => {
        if (cols[f] === -1) return;
        const v = normalize(r[cols[f]], f);
        if (v === null) invalid.push(`แถว ${n + offset}: ${sid} ${LABELS[k]} "${r[cols[f]]}"`);
        else if (v !== "") updates[i][f] = v;
      });
    });
    const matched = Object.keys(updates);
    const overwrite = matched.filter((i) => FIELDS.some((f) => updates[i][f] !== undefined && values[i][f] !== "" && normalize(values[i][f], f) !== updates[i][f])).length;
    return { updates, matched: matched.length, overwrite, notFound, invalid, duplicated };
  }

  async function openPaste() {
    const { value: text } = await Swal.fire({
      title: "วางจาก Excel",
      html:
        '<p class="text-sm text-left text-gray-600 mb-2">คัดลอกจาก Excel <b>รวมหัวตาราง</b>: เลขประจำตัว, คุณลักษณะ, อ่านคิดเขียน, กิจกรรม (มีคอลัมน์เดียวก็ได้)</p>' +
        '<textarea id="pasteArea" class="swal2-textarea" style="height:180px;font-size:12px;margin:0;width:100%" placeholder="วางข้อมูลที่นี่ (Ctrl+V)" aria-label="ข้อมูลจาก Excel"></textarea>',
      showCancelButton: true,
      confirmButtonText: "ตรวจข้อมูล",
      cancelButtonText: "ยกเลิก",
      confirmButtonColor: "#268244",
      width: 640,
      preConfirm: () => {
        const v = $("pasteArea").value;
        if (!v.trim()) {
          Swal.showValidationMessage("กรุณาวางข้อมูล");
          return false;
        }
        return v;
      },
    });
    if (!text) return;
    const r = parsePaste(text);
    if (r.error) return alertBox("error", "อ่านข้อมูลไม่ได้", r.error);

    const list = (title, items) =>
      items.length ? `<p class="text-sm font-semibold text-red-600 mt-3">${title} ${items.length} รายการ</p><div class="text-xs text-left max-h-28 overflow-auto border rounded-lg p-2">${items.map(esc).join("<br>")}</div>` : "";
    const ok = await Swal.fire({
      icon: r.notFound.length || r.invalid.length || r.duplicated.length ? "warning" : "success",
      title: "ตรวจข้อมูลก่อนวาง",
      html:
        `<p class="text-sm">จับคู่ได้ <b>${r.matched}</b> คน · เปลี่ยนผลเดิม <b>${r.overwrite}</b> คน</p>` +
        list("ไม่พบเลขประจำตัว (ข้าม)", r.notFound) +
        list("ค่าไม่ถูกต้อง (ไม่นำลงตาราง)", r.invalid) +
        list("เลขประจำตัวซ้ำ (ใช้ค่าแถวหลังสุด)", r.duplicated),
      showCancelButton: true,
      showConfirmButton: r.matched > 0,
      confirmButtonText: `นำ ${r.matched} คนลงตาราง`,
      cancelButtonText: "ยกเลิก",
      confirmButtonColor: "#268244",
      width: 640,
    });
    if (!ok.isConfirmed) return;
    Object.keys(r.updates).forEach((i) => Object.assign(values[i], r.updates[i]));
    renderGrid();
  }

  async function save() {
    if (badCount()) return alertBox("error", "ยังบันทึกไม่ได้", "มีช่องค่าไม่ถูกต้อง (สีแดง) กรุณาแก้ก่อน");
    const entries = changedEntries();
    if (!entries.length) return;
    const cleared = entries.filter((e) => FIELDS.some((f) => e[f] === "")).length;
    const passCount = entries.filter((e) => e.activity === "ผ").length;
    const unpassCount = data.students.filter((s, i) => s.activity === "ผ" && values[i].activity !== "ผ").length;
    const notes =
      (passCount ? `\nกิจกรรม "ผ" ${passCount} คน: ระบบจะเติม "ผ" ในรายกิจกรรมที่ยังไม่มีผลด้วย` : "") +
      (unpassCount ? `\nมี ${unpassCount} คนเปลี่ยนจาก "ผ": ผลรายกิจกรรมจะไม่เปลี่ยน ให้แก้ที่หน้ากิจกรรมพัฒนาผู้เรียน` : "");
    const ok = await Swal.fire({
      icon: "question",
      title: "ยืนยันการบันทึก",
      text: `บันทึกผลปีการศึกษา ${data.year} ของนักเรียน ${entries.length} คน` + (cleared ? ` (มีการลบผลเดิม ${cleared} คน)` : "") + notes,
      customClass: { htmlContainer: "whitespace-pre-line" },
      showCancelButton: true,
      confirmButtonText: "บันทึก",
      cancelButtonText: "ยกเลิก",
      confirmButtonColor: "#268244",
    });
    if (!ok.isConfirmed) return;
    try {
      const result = await callApi("saveYearEvaluations", { academicYearId: data.academicYearId, entries });
      if (result.status !== "success") return alertBox("error", "ไม่สำเร็จ", result.message);
      // อัปเดตค่าในหน้าทันที ไม่ต้องรอสำเนาอ่านเร็ว
      data.students.forEach((s, i) => FIELDS.forEach((f) => (s[f] = values[i][f] = normalize(values[i][f], f))));
      renderGrid();
      alertBox("success", "บันทึกสำเร็จ", result.message);
    } catch (err) {
      alertBox("error", "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ", "ข้อมูลบนหน้าจอยังอยู่ กรุณาลองบันทึกอีกครั้ง");
    }
  }

  // ให้ "ผ" ทุกคนที่แสดงอยู่และยังว่าง (คนที่เลือกไว้แล้วไม่เปลี่ยน)
  async function passAll() {
    const targets = visibleIndexes().filter((i) => values[i].activity === "");
    if (!targets.length) return alertBox("info", "ไม่มีช่องว่าง", "นักเรียนที่แสดงอยู่มีผลกิจกรรมครบแล้ว");
    const ok = await Swal.fire({
      icon: "question",
      title: "ให้ ผ ทุกคน",
      text: `ใส่ "ผ" ให้นักเรียนที่แสดงอยู่และยังไม่มีผล ${targets.length} คน (ยังไม่บันทึกจนกว่าจะกดปุ่มบันทึก)`,
      showCancelButton: true,
      confirmButtonText: "ตกลง",
      cancelButtonText: "ยกเลิก",
      confirmButtonColor: "#268244",
    });
    if (!ok.isConfirmed) return;
    targets.forEach((i) => (values[i].activity = "ผ"));
    renderGrid();
  }

  function bindGrid() {
    const body = $("gridBody");
    body.addEventListener("click", (e) => {
      const b = e.target.closest(".act-btn");
      if (!b) return;
      const i = Number(b.dataset.i);
      values[i].activity = values[i].activity === b.dataset.v ? "" : b.dataset.v;
      renderGrid();
    });
    body.addEventListener("input", (e) => {
      const el = e.target.closest(".eval-cell");
      if (!el) return;
      values[el.dataset.i][FIELDS[el.dataset.k]] = el.value.trim();
      updateStatus();
    });
    body.addEventListener("change", (e) => {
      const el = e.target.closest(".eval-cell");
      if (!el) return;
      const v = normalize(el.value, FIELDS[el.dataset.k]);
      if (v !== null) el.value = values[el.dataset.i][FIELDS[el.dataset.k]] = v;
      updateStatus();
    });
    body.addEventListener("keydown", (e) => {
      const el = e.target.closest(".eval-cell");
      if (!el || !["Enter", "ArrowDown", "ArrowUp"].includes(e.key)) return;
      e.preventDefault();
      const tr = el.closest("tr");
      const next = e.key === "ArrowUp" ? tr.previousElementSibling : tr.nextElementSibling;
      const target = next && next.querySelector(`.eval-cell[data-k="${el.dataset.k}"]`);
      if (target) {
        target.focus();
        target.select();
      }
    });
    // วางหลายช่องลงตารางโดยตรง (เรียงตามแถวที่แสดงอยู่)
    body.addEventListener("paste", (e) => {
      const el = e.target.closest(".eval-cell");
      if (!el) return;
      const text = (e.clipboardData || window.clipboardData).getData("text");
      const lines = text.replace(/\r/g, "").replace(/\n+$/, "").split("\n");
      if (lines.length === 1 && lines[0].indexOf("\t") === -1) return;
      e.preventDefault();
      const shown = visibleIndexes();
      const start = shown.indexOf(Number(el.dataset.i));
      lines.forEach((line, n) => {
        const i = shown[start + n];
        if (i === undefined) return;
        line.split("\t").forEach((cell, m) => {
          const f = FIELDS[Number(el.dataset.k) + m];
          if (!f || cell.trim() === "") return;
          const v = normalize(cell, f);
          values[i][f] = v === null ? cell.trim() : v;
        });
      });
      renderGrid();
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    $("gradeFilter").addEventListener("change", () => {
      fillRooms();
      renderGrid();
    });
    $("roomFilter").addEventListener("change", renderGrid);
    if (EDIT) {
      $("saveBtn").addEventListener("click", save);
      $("pasteBtn").addEventListener("click", openPaste);
      $("passAllBtn").addEventListener("click", passAll);
      bindGrid();
      window.addEventListener("beforeunload", (e) => {
        if (isDirty()) {
          e.preventDefault();
          e.returnValue = "";
        }
      });
    }
    load();
  });
})();
