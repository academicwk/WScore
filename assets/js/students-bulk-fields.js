/**
 * W-Score : แก้ไขข้อมูลนักเรียนรายคนพร้อมกันทั้งห้อง/ทั้งชั้นในตารางเดียว (หน้าจัดการข้อมูลนักเรียน) — 29 ธ.ค. 2569
 * 4 ช่อง: วันที่เข้าศึกษา, โรงเรียนเดิม, จังหวัดโรงเรียนเดิม, ชั้นเรียนสุดท้าย — แต่ละคนใส่ค่าต่างกันได้ บันทึกครั้งเดียว
 * ช่องที่ว่าง/ไม่ใส่ = "-" (บันทึกให้คนที่แสดงอยู่และคนที่แก้); ส่งไปบันทึกเฉพาะช่องที่เปลี่ยน; สลับห้อง/ชั้นได้โดยค่าที่แก้ค้างไว้ไม่หาย
 */
const BF_FIELDS = [
  { key: "admissionDate", label: "วันที่เข้าศึกษา", list: "" },
  { key: "previousSchool", label: "โรงเรียนเดิม", list: "" },
  { key: "previousSchoolProvince", label: "จังหวัด", list: "bf-provinces" },
  { key: "lastGradeLevel", label: "ชั้นเรียนสุดท้าย", list: "bf-grades" },
];
const BF_GRADES = ["อนุบาล 1", "อนุบาล 2", "อนุบาล 3"].concat([1, 2, 3, 4, 5, 6].map((n) => "ประถมศึกษาปีที่ " + n));
const BF_MONTHS = ["มค", "กพ", "มีค", "เมย", "พค", "มิย", "กค", "สค", "กย", "ตค", "พย", "ธค"];
const BF_PROVINCES =
  "กรุงเทพมหานคร,กระบี่,กาญจนบุรี,กาฬสินธุ์,กำแพงเพชร,ขอนแก่น,จันทบุรี,ฉะเชิงเทรา,ชลบุรี,ชัยนาท,ชัยภูมิ,ชุมพร,เชียงราย,เชียงใหม่,ตรัง,ตราด,ตาก,นครนายก,นครปฐม,นครพนม,นครราชสีมา,นครศรีธรรมราช,นครสวรรค์,นนทบุรี,นราธิวาส,น่าน,บึงกาฬ,บุรีรัมย์,ปทุมธานี,ประจวบคีรีขันธ์,ปราจีนบุรี,ปัตตานี,พระนครศรีอยุธยา,พะเยา,พังงา,พัทลุง,พิจิตร,พิษณุโลก,เพชรบุรี,เพชรบูรณ์,แพร่,ภูเก็ต,มหาสารคาม,มุกดาหาร,แม่ฮ่องสอน,ยโสธร,ยะลา,ร้อยเอ็ด,ระนอง,ระยอง,ราชบุรี,ลพบุรี,ลำปาง,ลำพูน,เลย,ศรีสะเกษ,สกลนคร,สงขลา,สตูล,สมุทรปราการ,สมุทรสงคราม,สมุทรสาคร,สระแก้ว,สระบุรี,สิงห์บุรี,สุโขทัย,สุพรรณบุรี,สุราษฎร์ธานี,สุรินทร์,หนองคาย,หนองบัวลำภู,อ่างทอง,อำนาจเจริญ,อุดรธานี,อุตรดิตถ์,อุทัยธานี,อุบลราชธานี".split(",");

let bfData = null; // { year, classes, students }
let bfEdits = {}; // studentId -> { ช่อง: ข้อความที่พิมพ์ } เก็บเฉพาะช่องที่ต่างจากค่าเดิม
let bfSaving = false;

document.addEventListener("DOMContentLoaded", function () {
  document.getElementById("bulkFieldsBtn").addEventListener("click", openBulkFields);
  const options = (list) => list.map((v) => `<option value="${v}"></option>`).join("");
  document.getElementById("bf-provinces").innerHTML = options(BF_PROVINCES);
  document.getElementById("bf-grades").innerHTML = options(BF_GRADES);
  document.getElementById("bf-grade").addEventListener("change", function () {
    bfRenderRooms();
    bfRender();
  });
  document.getElementById("bf-room").addEventListener("change", bfRender);
  document.getElementById("bf-save").addEventListener("click", bfSave);
  document.querySelectorAll("[data-bf-fill]").forEach((b) => b.addEventListener("click", () => bfFillBlank(b.dataset.bfFill)));

  document.querySelectorAll("[data-bf-dash]").forEach((b) => b.addEventListener("click", () => bfDashAll(b.dataset.bfDash)));

  const body = document.getElementById("bf-body");
  body.addEventListener("input", function (e) {
    if (e.target.dataset.f) bfSet(e.target, e.target.value);
  });
  // ออกจากช่อง: จัดรูปให้เป็นมาตรฐาน (วันที่ / ชื่อชั้นแบบย่อ)
  body.addEventListener("change", function (e) {
    if (e.target.dataset.f) bfTidy(e.target);
  });
  // "-" เป็นค่าเริ่มต้น: เข้าช่องแล้วล้างให้พิมพ์ได้เลย ออกจากช่องโดยไม่ใส่ = กลับเป็น "-"
  body.addEventListener("focusin", function (e) {
    if (e.target.dataset.f && e.target.value === "-") e.target.value = "";
  });
  body.addEventListener("focusout", function (e) {
    if (e.target.dataset.f && e.target.value.trim() === "") e.target.value = "-";
  });
  body.addEventListener("keydown", bfKeydown);
  body.addEventListener("paste", bfPaste);

  window.addEventListener("beforeunload", function (e) {
    if (bfEditCount()) {
      e.preventDefault();
      e.returnValue = "";
    }
  });
});

const bfEditCount = () => Object.keys(bfEdits).length;

async function openBulkFields() {
  document.getElementById("bulkFieldsModal").classList.remove("hidden");
  bfEdits = {};
  await bfLoad();
}

async function closeBulkFields() {
  if (bfSaving) return;
  if (bfEditCount()) {
    const r = await Swal.fire({
      icon: "warning",
      title: "ยังไม่ได้บันทึก",
      text: `แก้ไขไว้ ${bfEditCount()} คน ต้องการปิดโดยไม่บันทึกใช่หรือไม่`,
      showCancelButton: true,
      confirmButtonText: "ปิดโดยไม่บันทึก",
      cancelButtonText: "กลับไปแก้ต่อ",
      confirmButtonColor: "#dc2626",
    });
    if (!r.isConfirmed) return;
  }
  bfEdits = {};
  document.getElementById("bulkFieldsModal").classList.add("hidden");
}

function bfMessage(html) {
  document.getElementById("bf-body").innerHTML = `<tr><td colspan="5" class="text-center py-6 text-sm">${html}</td></tr>`;
}

// โหลดค่าล่าสุดทุกครั้ง (ไม่ใช้แคชในเบราว์เซอร์) เพื่อให้ค่าเดิมที่เห็นตรงกับในระบบ
async function bfLoad() {
  const grade = document.getElementById("bf-grade").value;
  const room = document.getElementById("bf-room").value;
  bfData = null;
  document.getElementById("bf-save").disabled = true;
  document.getElementById("bf-summary").textContent = "";
  bfMessage('<span class="text-gray-400">กำลังโหลดข้อมูล...</span>');
  try {
    const result = await callApi("getStudentBulkFieldsData");
    if (result.status !== "success") {
      bfMessage(`<span class="text-red-500">${escHtml(result.message)}</span>`);
      return;
    }
    bfData = result.data;
    const grades = Array.from(new Set(bfData.classes.map((c) => c.gradeLevel)));
    const gradeSelect = document.getElementById("bf-grade");
    gradeSelect.innerHTML = grades.map((g) => `<option value="${escHtml(g)}">${escHtml(g)}</option>`).join("");
    if (grades.indexOf(grade) !== -1) gradeSelect.value = grade;
    bfRenderRooms(room);
    bfRender();
  } catch (err) {
    bfMessage('<span class="text-red-500">เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ</span>');
  }
}

function bfRenderRooms(keep) {
  const grade = document.getElementById("bf-grade").value;
  const list = bfData.classes.filter((c) => c.gradeLevel === grade);
  const select = document.getElementById("bf-room");
  select.innerHTML =
    `<option value="">ทั้งชั้น ${escHtml(grade)} (${list.length} ห้อง)</option>` +
    list.map((c) => `<option value="${escHtml(c.classId)}">${escHtml(c.gradeLevel)}/${escHtml(c.roomNumber)}</option>`).join("");
  if (keep && list.some((c) => c.classId === keep)) select.value = keep;
}

function bfScope() {
  if (!bfData) return [];
  const grade = document.getElementById("bf-grade").value;
  const room = document.getElementById("bf-room").value;
  return bfData.students.filter((s) => (room ? s.classId === room : s.gradeLevel === grade));
}

// ---------- แปลงค่า ----------
// ค่าในระบบ (yyyy-MM-dd) -> วว/ดด/ปปปป พ.ศ.; ค่าที่ผิดรูปแบบแสดงตามเดิม
function bfShow(key, v) {
  if (v === "") return "-";
  const m = key === "admissionDate" && bulkParseDate(v) ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(v) : null;
  return m ? `${m[3]}/${m[2]}/${Number(m[1]) + 543}` : v;
}

// ข้อความในช่อง -> { value } ค่าที่จะบันทึก หรือ { error }
function bfParse(key, text) {
  const t = String(text || "").replace(/\s+/g, " ").trim();
  if (!t || t === "-") return { value: "-" };
  if (key === "admissionDate") {
    // เดือนแบบย่อ เช่น 16 พ.ค. 2569 -> 16/5/2569
    const short = /^(\d{1,2}) ?([ก-๙.]+) ?(\d{4})$/.exec(t);
    const mi = short ? BF_MONTHS.indexOf(short[2].replace(/\./g, "")) : -1;
    const iso = bulkParseDate(mi === -1 ? t : `${short[1]}/${mi + 1}/${short[3]}`);
    const y = iso ? Number(iso.slice(0, 4)) : 0;
    if (!iso || y < 2005 || y > new Date().getFullYear() + 1) return { error: "วันที่ไม่ถูกต้อง ใช้รูปแบบ 16/05/2569" };
    return { value: iso };
  }
  if (/[<>]/.test(t) || /^[=+@]/.test(t)) return { error: "มีอักขระที่ไม่อนุญาต" };
  if (t.length > 120) return { error: "ยาวเกินไป" };
  if (key === "lastGradeLevel") {
    let m = /^(?:ป\.?|ประถม(?:ศึกษา)?(?:ปีที่)?) ?([1-6])$/.exec(t);
    if (m) return { value: "ประถมศึกษาปีที่ " + m[1] };
    m = /^(?:อ\.?|อนุบาล(?:ปีที่)?) ?([1-3])$/.exec(t);
    if (m) return { value: "อนุบาล " + m[1] };
  }
  return { value: t };
}

// ---------- ตาราง ----------
function bfRender() {
  if (!bfData) return;
  const list = bfScope();
  if (!list.length) bfMessage('<span class="text-gray-400">ไม่มีนักเรียนในห้อง/ชั้นนี้</span>');
  else {
    document.getElementById("bf-body").innerHTML = list
      .map(
        (s, r) => `<tr class="border-b border-gray-100">
          <td class="px-2 py-1 sticky left-0 bg-white z-10 whitespace-nowrap"><span class="text-gray-400">${escHtml(s.classLabel)} เลขที่ ${escHtml(s.studentNumber)} · ${escHtml(s.studentId)}</span><br><span class="text-sm text-gray-700">${escHtml(s.fullName)}</span></td>
          ${BF_FIELDS.map((f, c) => {
            const edit = (bfEdits[s.studentId] || {})[f.key];
            return `<td class="px-1 py-1"><input type="text" data-r="${r}" data-c="${c}" data-id="${escHtml(s.studentId)}" data-f="${f.key}" ${f.list ? `list="${f.list}"` : ""} maxlength="120" autocomplete="off"
              aria-label="${f.label} ${escHtml(s.fullName)}" value="${escHtml(edit !== undefined ? edit : bfShow(f.key, s[f.key]))}"
              class="w-full border rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-wprimary/30"></td>`;
          }).join("")}
        </tr>`
      )
      .join("");
    document.querySelectorAll("#bf-body input").forEach(bfPaint);
  }
  bfSummary();
}

const bfStudent = (id) => bfData.students.find((s) => s.studentId === id);

function bfSet(input, text) {
  const id = input.dataset.id;
  const key = input.dataset.f;
  const old = bfStudent(id)[key];
  const p = bfParse(key, text);
  // พิมพ์กลับเป็นค่าเดิม = ไม่นับว่าแก้
  const same = text === bfShow(key, old) || (!p.error && p.value === (old || "-"));
  if (same) {
    if (bfEdits[id]) {
      delete bfEdits[id][key];
      if (!Object.keys(bfEdits[id]).length) delete bfEdits[id];
    }
  } else {
    (bfEdits[id] = bfEdits[id] || {})[key] = text;
  }
  bfPaint(input);
  bfSummary();
}

function bfTidy(input) {
  const p = bfParse(input.dataset.f, input.value);
  if (p.error) return;
  const text = bfShow(input.dataset.f, p.value);
  if (text !== input.value) {
    input.value = text;
    bfSet(input, text);
  }
}

// สีช่อง: เขียว = แก้แล้ว, แดง = ค่าที่พิมพ์ไม่ถูกต้อง, เหลือง = ค่าเดิมในระบบผิดรูปแบบ
function bfPaint(input) {
  const { id, f } = input.dataset;
  const old = bfStudent(id)[f];
  const edit = (bfEdits[id] || {})[f];
  const p = edit === undefined ? null : bfParse(f, edit);
  const state = p ? (p.error ? "bad" : "edit") : f === "admissionDate" && old && old !== "-" && !bulkParseDate(old) ? "broken" : "";
  const cls = { bad: ["border-red-500", "bg-red-50"], edit: ["border-green-500", "bg-green-50"], broken: ["border-amber-400", "bg-amber-100"], "": ["border-gray-200", "bg-white"] };
  Object.keys(cls).forEach((k) => input.classList.remove(...cls[k]));
  input.classList.add(...cls[state]);
  input.title = state === "bad" ? p.error : state === "edit" ? "ค่าเดิม: " + bfShow(f, old) : state === "broken" ? "วันที่ในระบบผิดรูปแบบ กรุณาแก้ไข" : "";
}

// รายการที่จะบันทึก -> { changes, bad: [{ student, field, error }], cleared = ลบค่าเดิม, dashed = ช่องว่างที่เติม "-" }
function bfPlan() {
  const out = { changes: [], bad: [], cleared: 0, dashed: 0, byField: {} };
  const shown = {};
  bfScope().forEach((s) => (shown[s.studentId] = true));
  bfData.students.forEach((s) => {
    const edit = bfEdits[s.studentId];
    if (!edit && !shown[s.studentId]) return;
    const fields = {};
    BF_FIELDS.forEach((f) => {
      if (!edit || edit[f.key] === undefined) {
        if (s[f.key] === "") {
          fields[f.key] = { from: "", to: "-" };
          out.dashed++;
        }
        return;
      }
      const p = bfParse(f.key, edit[f.key]);
      if (p.error) return out.bad.push({ student: s, field: f, error: p.error });
      fields[f.key] = { from: s[f.key], to: p.value };
      out.byField[f.label] = (out.byField[f.label] || 0) + 1;
      if (p.value === "-") out.cleared++;
    });
    if (Object.keys(fields).length) out.changes.push({ studentId: s.studentId, fields: fields });
  });
  return out;
}

function bfSummary() {
  const plan = bfPlan();
  const inScope = bfScope().filter((s) => bfEdits[s.studentId]).length;
  const other = bfEditCount() - inScope;
  document.getElementById("bf-save").disabled = bfSaving || (!plan.changes.length && !plan.bad.length);
  document.getElementById("bf-summary").innerHTML =
    `นักเรียน ${bfScope().length} คน · ` +
    (bfEditCount() ? `<span class="text-wprimary font-medium">แก้ไว้ ${bfEditCount()} คน</span>${other ? ` (อยู่ห้อง/ชั้นอื่น ${other} คน)` : ""}` : "ยังไม่มีการแก้ไข") +
    (plan.dashed ? ` · ช่องว่างที่จะเติม "-" ${plan.dashed} ช่อง` : "") +
    (plan.bad.length ? ` · <span class="text-red-600">ไม่ถูกต้อง ${plan.bad.length} ช่อง</span>` : "");
}

const bfCell = (r, c) => document.querySelector(`#bf-body input[data-r="${r}"][data-c="${c}"]`);

function bfKeydown(e) {
  const t = e.target;
  if (!t.dataset.f || e.isComposing) return;
  // ช่องที่มีรายการให้เลือก ใช้ลูกศรเลือกรายการ จึงใช้เฉพาะ Enter
  const step = e.key === "Enter" ? (e.shiftKey ? -1 : 1) : t.getAttribute("list") ? 0 : e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
  if (!step) return;
  e.preventDefault();
  const next = bfCell(Number(t.dataset.r) + step, t.dataset.c);
  if (next) {
    next.focus();
    next.select();
  } else bfTidy(t);
}

// วางหลายช่องจาก Excel: เริ่มจากช่องที่คลิก ไปทางขวาและลงล่าง
function bfPaste(e) {
  const t = e.target;
  if (!t.dataset.f) return;
  const text = (e.clipboardData || window.clipboardData).getData("text").replace(/\r/g, "").replace(/\n+$/, "");
  if (text.indexOf("\t") === -1 && text.indexOf("\n") === -1) return;
  e.preventDefault();
  let filled = 0;
  let over = 0;
  text.split("\n").forEach((line, i) =>
    line.split("\t").forEach((v, k) => {
      const cell = bfCell(Number(t.dataset.r) + i, Number(t.dataset.c) + k);
      if (!cell) return over++;
      cell.value = v.trim();
      bfSet(cell, cell.value);
      bfTidy(cell);
      filled++;
    })
  );
  Swal.fire({ toast: true, position: "top-end", icon: over ? "warning" : "info", title: `วางแล้ว ${filled} ช่อง${over ? ` (เกินตาราง ${over} ช่อง ไม่ได้วาง)` : ""}`, showConfirmButton: false, timer: 2500 });
}

// ตัวช่วย: ใส่ค่าเดียวกันในช่องที่ยังว่าง/วันที่ผิดรูปแบบ ของห้องหรือชั้นที่แสดงอยู่ (ยังไม่บันทึก แก้รายคนต่อได้)
async function bfFillBlank(key) {
  if (!bfData) return;
  const f = BF_FIELDS.find((x) => x.key === key);
  const targets = Array.from(document.querySelectorAll(`#bf-body input[data-f="${key}"]`)).filter(
    (i) => ["", "-"].indexOf(i.value.trim()) !== -1 || (key === "admissionDate" && bfParse(key, i.value).error)
  );
  if (!targets.length) {
    Swal.fire({ icon: "info", title: `${f.label}ไม่มีช่องว่าง`, confirmButtonColor: "#268244" });
    return;
  }
  const r = await Swal.fire({
    title: `เติม${f.label}`,
    text: `ใส่ค่านี้ในช่องที่ยังไม่มีข้อมูล ${targets.length} คน (ยังไม่บันทึก แก้รายคนต่อได้)`,
    input: "text",
    inputPlaceholder: key === "admissionDate" ? "เช่น 16/05/2569" : key === "lastGradeLevel" ? "เช่น อ.3" : "",
    showCancelButton: true,
    confirmButtonText: "เติม",
    cancelButtonText: "ยกเลิก",
    confirmButtonColor: "#268244",
    inputValidator: (v) => (!String(v).trim() ? "กรุณากรอกข้อมูล" : bfParse(key, v).error || undefined),
  });
  if (!r.isConfirmed) return;
  const text = bfShow(key, bfParse(key, r.value).value);
  targets.forEach((i) => {
    i.value = text;
    bfSet(i, text);
  });
}

// ใส่ "-" ให้ทุกคนที่แสดงอยู่ (แทนค่าเดิมด้วย) ยังไม่บันทึก แก้รายคนต่อได้
function bfDashAll(key) {
  if (!bfData) return;
  document.querySelectorAll(`#bf-body input[data-f="${key}"]`).forEach((i) => {
    i.value = "-";
    bfSet(i, "-");
  });
}

async function bfSave() {
  if (bfSaving || !bfData) return;
  const plan = bfPlan();
  if (plan.bad.length) {
    Swal.fire({
      icon: "warning",
      title: "ยังมีช่องที่ไม่ถูกต้อง",
      html: `<ul class="text-sm text-left list-disc ml-6">${plan.bad
        .slice(0, 8)
        .map((b) => `<li>${escHtml(b.student.classLabel)} ${escHtml(b.student.fullName)}: ${b.field.label} — ${b.error}</li>`)
        .join("")}</ul>${plan.bad.length > 8 ? `<p class="text-sm mt-2">และอีก ${plan.bad.length - 8} ช่อง</p>` : ""}`,
      confirmButtonColor: "#268244",
    });
    return;
  }
  if (!plan.changes.length) return;
  const c = await Swal.fire({
    icon: plan.cleared ? "warning" : "question",
    title: `บันทึกข้อมูลนักเรียน ${plan.changes.length} คน?`,
    html: `<ul class="text-sm text-left list-disc ml-6 space-y-1">${Object.keys(plan.byField)
      .map((k) => `<li>${k} ${plan.byField[k]} คน</li>`)
      .join("")}${plan.dashed ? `<li>เติม "-" ในช่องที่ว่าง ${plan.dashed} ช่อง</li>` : ""}</ul>${plan.cleared ? `<p class="text-sm text-red-600 mt-2">มีการลบค่าเดิม (เปลี่ยนเป็น "-") ${plan.cleared} ช่อง</p>` : ""}`,
    showCancelButton: true,
    confirmButtonText: "บันทึก",
    cancelButtonText: "ยกเลิก",
    confirmButtonColor: plan.cleared ? "#dc2626" : "#268244",
  });
  if (!c.isConfirmed) return;

  bfSaving = true;
  document.getElementById("bf-save").disabled = true;
  try {
    const result = await callApi("updateStudentsBulkFields", { changes: plan.changes });
    bfSaving = false;
    if (result.status === "success") {
      bfEdits = {};
      clearApiCache("getStudents");
      await Swal.fire({ icon: "success", title: "บันทึกสำเร็จ", text: result.message, confirmButtonColor: "#268244" });
      loadStudents();
    } else {
      await Swal.fire({ icon: "error", title: "ไม่สำเร็จ", text: result.message, confirmButtonColor: "#268244" });
    }
    await bfLoad(); // ค่าล่าสุดจากระบบ (กรณีไม่สำเร็จ ค่าที่แก้ค้างไว้ยังอยู่)
  } catch (err) {
    bfSaving = false;
    bfSummary();
    Swal.fire({ icon: "error", title: "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ", text: "ค่าที่แก้ยังอยู่ในหน้านี้ กรุณาลองบันทึกอีกครั้ง", confirmButtonColor: "#268244" });
  }
}
