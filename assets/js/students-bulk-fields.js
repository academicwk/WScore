/**
 * W-Score : กำหนดข้อมูลนักเรียนทั้งห้อง/ทั้งชั้นในคราวเดียว (หน้าจัดการข้อมูลนักเรียน) — 28 ธ.ค. 2569
 * 4 ช่อง: วันที่เข้าศึกษา, โรงเรียนเดิม, จังหวัดโรงเรียนเดิม, ชั้นเรียนสุดท้าย
 * ช่องที่ไม่กรอก = ไม่แตะ; แต่ละช่องเลือกได้ว่าเติมเฉพาะคนที่ยังไม่มี หรือเขียนทับทุกคน; เอาติ๊กออก = ไม่แตะคนนั้น
 */
const BF_FIELDS = [
  { key: "admissionDate", label: "วันที่เข้าศึกษา" },
  { key: "previousSchool", label: "โรงเรียนเดิม" },
  { key: "previousSchoolProvince", label: "จังหวัด" },
  { key: "lastGradeLevel", label: "ชั้นเรียนสุดท้าย" },
];
const BF_GRADES = ["อนุบาล 1", "อนุบาล 2", "อนุบาล 3"].concat([1, 2, 3, 4, 5, 6].map((n) => "ประถมศึกษาปีที่ " + n));
const BF_PROVINCES =
  "กรุงเทพมหานคร,กระบี่,กาญจนบุรี,กาฬสินธุ์,กำแพงเพชร,ขอนแก่น,จันทบุรี,ฉะเชิงเทรา,ชลบุรี,ชัยนาท,ชัยภูมิ,ชุมพร,เชียงราย,เชียงใหม่,ตรัง,ตราด,ตาก,นครนายก,นครปฐม,นครพนม,นครราชสีมา,นครศรีธรรมราช,นครสวรรค์,นนทบุรี,นราธิวาส,น่าน,บึงกาฬ,บุรีรัมย์,ปทุมธานี,ประจวบคีรีขันธ์,ปราจีนบุรี,ปัตตานี,พระนครศรีอยุธยา,พะเยา,พังงา,พัทลุง,พิจิตร,พิษณุโลก,เพชรบุรี,เพชรบูรณ์,แพร่,ภูเก็ต,มหาสารคาม,มุกดาหาร,แม่ฮ่องสอน,ยโสธร,ยะลา,ร้อยเอ็ด,ระนอง,ระยอง,ราชบุรี,ลพบุรี,ลำปาง,ลำพูน,เลย,ศรีสะเกษ,สกลนคร,สงขลา,สตูล,สมุทรปราการ,สมุทรสงคราม,สมุทรสาคร,สระแก้ว,สระบุรี,สิงห์บุรี,สุโขทัย,สุพรรณบุรี,สุราษฎร์ธานี,สุรินทร์,หนองคาย,หนองบัวลำภู,อ่างทอง,อำนาจเจริญ,อุดรธานี,อุตรดิตถ์,อุทัยธานี,อุบลราชธานี".split(",");

let bfData = null; // { year, classes, students }
let bfUnchecked = new Set();
let bfSaving = false;

document.addEventListener("DOMContentLoaded", function () {
  document.getElementById("bulkFieldsBtn").addEventListener("click", openBulkFields);
  document.getElementById("bf-provinces").innerHTML = BF_PROVINCES.map((p) => `<option value="${p}"></option>`).join("");
  document.getElementById("bf-lastGradeLevel").innerHTML =
    '<option value="">- ไม่เปลี่ยน -</option>' + BF_GRADES.map((g) => `<option value="${g}">${g}</option>`).join("");
  document.getElementById("bf-grade").addEventListener("change", function () {
    bfRenderRooms();
    bfUnchecked = new Set();
    bfRender();
  });
  document.getElementById("bf-room").addEventListener("change", function () {
    bfUnchecked = new Set();
    bfRender();
  });
  BF_FIELDS.forEach((f) => {
    document.getElementById("bf-" + f.key).addEventListener("input", bfRender);
    document.getElementById("bf-mode-" + f.key).addEventListener("change", bfRender);
  });
  document.getElementById("bf-all").addEventListener("change", function () {
    bfScope().forEach((s) => (this.checked ? bfUnchecked.delete(s.studentId) : bfUnchecked.add(s.studentId)));
    bfRender();
  });
  document.getElementById("bf-body").addEventListener("change", function (e) {
    const id = e.target.dataset.bfId;
    if (id === undefined) return;
    if (e.target.checked) bfUnchecked.delete(id);
    else bfUnchecked.add(id);
    bfRender();
  });
  document.getElementById("bf-save").addEventListener("click", bfSave);
});

async function openBulkFields() {
  document.getElementById("bulkFieldsModal").classList.remove("hidden");
  BF_FIELDS.forEach((f) => {
    document.getElementById("bf-" + f.key).value = "";
    document.getElementById("bf-mode-" + f.key).value = "blank";
  });
  bfUnchecked = new Set();
  await bfLoad();
}

function closeBulkFields() {
  if (bfSaving) return;
  document.getElementById("bulkFieldsModal").classList.add("hidden");
}

// โหลดข้อมูลล่าสุดทุกครั้ง (ไม่ใช้แคชในเบราว์เซอร์) เพื่อให้ค่าเดิมที่เห็นตรงกับในระบบ
async function bfLoad() {
  const body = document.getElementById("bf-body");
  const grade = document.getElementById("bf-grade").value;
  const room = document.getElementById("bf-room").value;
  bfData = null;
  document.getElementById("bf-save").disabled = true;
  document.getElementById("bf-summary").textContent = "";
  body.innerHTML = '<tr><td colspan="6" class="text-center text-gray-400 py-6">กำลังโหลดข้อมูล...</td></tr>';
  try {
    const result = await callApi("getStudentBulkFieldsData");
    if (result.status !== "success") {
      body.innerHTML = `<tr><td colspan="6" class="text-center text-red-500 py-6">${escHtml(result.message)}</td></tr>`;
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
    body.innerHTML = '<tr><td colspan="6" class="text-center text-red-500 py-6">เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ</td></tr>';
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

function bfValidDate(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

// ค่าที่กรอก (ปี พ.ศ. ในช่องวันที่แปลงเป็น ค.ศ. ให้)
function bfValues() {
  const out = {};
  BF_FIELDS.forEach((f) => {
    let v = document.getElementById("bf-" + f.key).value.replace(/\s+/g, " ").trim();
    if (f.key === "admissionDate" && bfValidDate(v) && Number(v.slice(0, 4)) > 2400) v = Number(v.slice(0, 4)) - 543 + v.slice(4);
    if (v) out[f.key] = v;
  });
  return out;
}

function bfDateError(values) {
  if (!values.admissionDate) return "";
  const y = Number(values.admissionDate.slice(0, 4));
  return !bfValidDate(values.admissionDate) || y < 2005 || y > new Date().getFullYear() + 1 ? "ปีของวันที่เข้าศึกษาไม่ถูกต้อง" : "";
}

function bfHasValue(key, v) {
  return key === "admissionDate" ? bfValidDate(v) : v !== "";
}

function bfText(key, v) {
  if (key !== "admissionDate" || !bfValidDate(v)) return v;
  const [y, m, d] = v.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("th-TH", { year: "numeric", month: "short", day: "numeric" });
}

// ช่องที่จะเปลี่ยนของนักเรียนคนนี้ -> { key: true = เขียนทับค่าเดิมที่มีอยู่, false = เติมช่องที่ยังไม่มี }
function bfChanges(s, values) {
  const out = {};
  if (bfUnchecked.has(s.studentId)) return out;
  Object.keys(values).forEach((k) => {
    if (s[k] === values[k]) return;
    const has = bfHasValue(k, s[k]);
    if (has && document.getElementById("bf-mode-" + k).value !== "all") return;
    out[k] = has;
  });
  return out;
}

function bfPlan() {
  const values = bfValues();
  const items = [];
  const count = {};
  bfScope().forEach((s) => {
    const ch = bfChanges(s, values);
    const keys = Object.keys(ch);
    if (!keys.length) return;
    const seen = {};
    keys.forEach((k) => {
      seen[k] = s[k];
      count[k] = count[k] || { fill: 0, overwrite: 0 };
      count[k][ch[k] ? "overwrite" : "fill"]++;
    });
    items.push({ studentId: s.studentId, seen: seen });
  });
  return { values, items, count };
}

function bfRender() {
  if (!bfData) return;
  const list = bfScope();
  const values = bfValues();
  const err = bfDateError(values);
  document.getElementById("bf-date-text").innerHTML = err
    ? `<span class="text-red-600">${err}</span>`
    : values.admissionDate
      ? escHtml(bfText("admissionDate", values.admissionDate))
      : "";

  BF_FIELDS.forEach((f) => {
    const n = list.filter((s) => !bfHasValue(f.key, s[f.key])).length;
    document.getElementById("bf-count-" + f.key).textContent = n ? `ยังไม่มี ${n} จาก ${list.length} คน` : `มีครบ ${list.length} คน`;
  });

  document.getElementById("bf-body").innerHTML = list.length
    ? list
        .map((s) => {
          const ch = err ? {} : bfChanges(s, values);
          const off = bfUnchecked.has(s.studentId);
          return `<tr class="border-b border-gray-100 ${off ? "opacity-50" : ""}">
            <td class="px-2 py-1.5 text-center"><input type="checkbox" data-bf-id="${escHtml(s.studentId)}" ${off ? "" : "checked"} aria-label="เลือก ${escHtml(s.fullName)}" class="w-4 h-4 accent-[#268244]"></td>
            <td class="px-2 py-1.5 whitespace-nowrap"><span class="text-gray-400">${escHtml(s.classLabel)} เลขที่ ${escHtml(s.studentNumber)}</span><br>${escHtml(s.fullName)} <span class="text-gray-400">(${escHtml(s.studentId)})</span></td>
            ${BF_FIELDS.map((f) => {
              const old = s[f.key];
              const ok = bfHasValue(f.key, old);
              const oldText = escHtml(bfText(f.key, old));
              if (ch[f.key] === undefined) {
                return `<td class="px-2 py-1.5">${ok ? oldText : old ? `<span class="text-red-600">${oldText} (ผิดรูปแบบ)</span>` : '<span class="text-gray-300">-</span>'}</td>`;
              }
              return `<td class="px-2 py-1.5 bg-green-50"><span class="font-medium text-wprimary">${escHtml(bfText(f.key, values[f.key]))}</span>${old ? `<br><span class="text-gray-400 line-through">${oldText}</span>` : ""}</td>`;
            }).join("")}
          </tr>`;
        })
        .join("")
    : '<tr><td colspan="6" class="text-center text-gray-400 py-6">ไม่มีนักเรียนในห้อง/ชั้นนี้</td></tr>';

  const checked = list.filter((s) => !bfUnchecked.has(s.studentId)).length;
  const all = document.getElementById("bf-all");
  all.checked = list.length > 0 && checked === list.length;
  all.indeterminate = checked > 0 && checked < list.length;

  const plan = bfPlan();
  const over = Object.keys(plan.count).reduce((n, k) => n + plan.count[k].overwrite, 0);
  const save = document.getElementById("bf-save");
  save.disabled = !!err || plan.items.length === 0 || bfSaving;
  document.getElementById("bf-summary").innerHTML = err
    ? ""
    : plan.items.length
      ? `เลือก ${checked}/${list.length} คน · จะแก้ไข <b>${plan.items.length}</b> คน${over ? ` · <span class="text-red-600">เขียนทับค่าเดิม ${over} ช่อง</span>` : ""}`
      : `เลือก ${checked}/${list.length} คน · ${Object.keys(values).length ? "ไม่มีช่องที่ต้องแก้ (คนที่เลือกมีข้อมูลแล้ว)" : "กรอกอย่างน้อย 1 ช่องด้านบน"}`;
}

async function bfSave() {
  const plan = bfPlan();
  if (!plan.items.length || bfSaving) return;
  const room = document.getElementById("bf-room");
  const over = Object.keys(plan.count).some((k) => plan.count[k].overwrite);
  const c = await Swal.fire({
    icon: over ? "warning" : "question",
    title: `แก้ไขข้อมูลนักเรียน ${plan.items.length} คน?`,
    html: `<p class="text-sm mb-2">${escHtml(room.options[room.selectedIndex].text)}</p>
      <ul class="text-sm text-left list-disc ml-6 space-y-1">${BF_FIELDS.filter((f) => plan.count[f.key])
        .map((f) => {
          const n = plan.count[f.key];
          return `<li>${f.label}: <b>${escHtml(bfText(f.key, plan.values[f.key]))}</b><br>${n.fill ? `เติม ${n.fill} คน` : ""}${n.fill && n.overwrite ? " · " : ""}${n.overwrite ? `<span class="text-red-600">เขียนทับค่าเดิม ${n.overwrite} คน</span>` : ""}</li>`;
        })
        .join("")}</ul>`,
    showCancelButton: true,
    confirmButtonText: "บันทึก",
    cancelButtonText: "ยกเลิก",
    confirmButtonColor: over ? "#dc2626" : "#268244",
  });
  if (!c.isConfirmed) return;

  bfSaving = true;
  document.getElementById("bf-save").disabled = true;
  try {
    const result = await callApi("updateStudentsBulkFields", { values: plan.values, items: plan.items });
    if (result.status === "success") {
      clearApiCache("getStudents");
      await Swal.fire({ icon: "success", title: "บันทึกสำเร็จ", text: result.message, confirmButtonColor: "#268244" });
      // คงหน้าต่างไว้เพื่อทำห้อง/ชั้นถัดไป: ล้างค่าที่กรอก แล้วโหลดค่าล่าสุด
      BF_FIELDS.forEach((f) => {
        document.getElementById("bf-" + f.key).value = "";
        document.getElementById("bf-mode-" + f.key).value = "blank";
      });
      bfUnchecked = new Set();
      bfSaving = false;
      loadStudents();
      await bfLoad();
    } else {
      await Swal.fire({ icon: "error", title: "ไม่สำเร็จ", text: result.message, confirmButtonColor: "#268244" });
      await bfLoad(); // โหลดค่าล่าสุด เผื่อมีคนแก้ไปก่อน (ค่าที่กรอกยังอยู่)
    }
  } catch (err) {
    Swal.fire({ icon: "error", title: "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ", text: "กรุณาเปิดหน้าต่างนี้ใหม่เพื่อตรวจว่าบันทึกแล้วหรือไม่ ก่อนลองอีกครั้ง", confirmButtonColor: "#268244" });
  } finally {
    bfSaving = false;
    bfRender();
  }
}
