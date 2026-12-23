/**
 * W-Score : บันทึกคะแนนรายวิชา (สำหรับครูประจำวิชา)
 * หน้ากรอกคะแนนจริง (แยกออกมาจาก grading.js ซึ่งเหลือแค่หน้ากำหนดช่องเก็บคะแนน)
 *
 * สูตรคะแนนหน่วย (เต็ม 10) = เฉลี่ยของ (คะแนนที่ได้ / คะแนนเต็มของช่อง) ของทุกช่องในหน่วย x 10
 * คะแนนรวมภาคเรียน (ฐาน 100) = (ผลรวมคะแนนหน่วยทั้งหมด + คะแนนปลายภาค) / คะแนนเต็มทั้งหมด x 100
 */

let allYears = [];
let myAssignments = [];
let currentComponents = []; // หน่วย + ปลายภาค (จาก getGradeSetup)
let currentStudents = [];
let currentScores = {}; // key: studentId|componentId|subComponentId -> score
let activeComponentId = null; // หน่วย/ปลายภาคที่กำลังแสดงอยู่ (แบบแท็บ)
let isEntryLocked = false; // true เมื่อวิชา/ห้องนี้ "ส่งผลการเรียน" ไปแล้ว หรือหมดเวลาที่นายทะเบียนกำหนด ห้ามแก้ไขคะแนนต่อ
let isEntryStale = false; // true ระหว่างแสดงข้อมูลจากแคช รอข้อมูลล่าสุดจากเซิร์ฟเวอร์ (ล็อกช่องกรอกกันบันทึกทับข้อมูลที่ใหม่กว่า) — 8 ต.ค. 2569
let entryLoadSeq = 0; // ลำดับการโหลด ใช้ทิ้งผลของคำขอเก่าเมื่อผู้ใช้เปลี่ยนตัวเลือกไปแล้ว
let entryStructureSig = ""; // ลายเซ็นโครงสร้างข้อมูล (ช่องคะแนน/รายชื่อ/สถานะล็อก) ใช้ตัดสินว่าต้องวาดตารางใหม่หรือแค่ปรับค่า
let dirtyScoreKeys = new Set(); // ช่องที่ครูแก้ไว้แต่ยังไม่ได้บันทึก (ห้ามถูกเขียนทับตอนอัปเดตเบื้องหลัง)
let lastEntryResult = null; // ผลล่าสุดจากเซิร์ฟเวอร์/แคช (ใช้อัปเดตแคชหลังบันทึกสำเร็จ)
let currentEntryPayload = null;
let isSavingScores = false;
let isPeriodClosed = false; // true เฉพาะกรณีหมดเวลาที่นายทะเบียนกำหนด (แยกจากกรณี "ส่งผลการเรียน" ไปแล้ว เพื่อโชว์ข้อความที่ต่างกัน)

document.addEventListener("DOMContentLoaded", async function () {
  const userData = JSON.parse(sessionStorage.getItem("wscore_user") || "null");
  if (!userData) return;

  await loadPageData(userData.userId);

  document.getElementById("yearFilter").addEventListener("change", () => {
    renderSubjectOptionsForYear();
    clearEntry();
  });
  document.getElementById("subjectFilter").addEventListener("change", () => {
    renderClassOptionsForSubject();
    clearEntry();
  });
  document.getElementById("classFilter").addEventListener("change", loadEntryIfReady);
  document.getElementById("semesterFilter").addEventListener("change", loadEntryIfReady);

  // เปิดจากปุ่มในหน้าหลัก (?subjectId=&classId=&semester=) เลือกให้อัตโนมัติ
  const link = new URLSearchParams(window.location.search);
  if (link.get("subjectId")) {
    document.getElementById("subjectFilter").value = link.get("subjectId");
    renderClassOptionsForSubject();
    document.getElementById("classFilter").value = link.get("classId") || "";
    document.getElementById("semesterFilter").value = link.get("semester") || "";
    loadEntryIfReady();
  }

  prefetchEntryData();
  // รีเฟรชข้อมูลห้องที่เปิดอยู่เบื้องหลังเป็นระยะ (ไม่ทำตอนกำลังบันทึก)
  swrStartAutoRefresh(() => (isSavingScores ? null : loadEntryIfReady(true)));
});

// โหลดล่วงหน้าข้อมูลทุกวิชา x ห้องที่ครูคนนี้สอน (เฉพาะปีที่เลือกและภาคเรียนที่เปิดบันทึกอยู่) ให้เลือกแล้วขึ้นทันที
async function prefetchEntryData() {
  const yearId = document.getElementById("yearFilter").value;
  if (!yearId) return;
  const semesters = await swrOpenSemesters();
  const items = [];
  semesters.forEach((semester) => {
    myAssignments
      .filter((a) => String(a.academicYearId) === String(yearId))
      .forEach((a) => {
        items.push({
          action: "getGradeEntryPageData",
          payload: { subjectId: a.subjectId, academicYearId: yearId, semester: semester, classId: a.classId },
        });
      });
  });
  if (items.length > 0) swrPrefetch(items);
}

async function loadPageData(userId) {
  const result = await callApiCached("getTeacherSubjectsPageData", { userId });
  if (result.status !== "success") return;

  allYears = result.data.academicYears;
  myAssignments = result.data.assignments;

  const yearOptions = allYears.map((y) => `<option value="${y.AcademicYearID}">${y.Year}</option>`).join("");
  document.getElementById("yearFilter").innerHTML = yearOptions;

  const current = allYears.find((y) => y.IsCurrent === true || String(y.IsCurrent).toUpperCase() === "TRUE");
  if (current) document.getElementById("yearFilter").value = current.AcademicYearID;

  renderSubjectOptionsForYear();
}

function renderSubjectOptionsForYear() {
  const yearId = document.getElementById("yearFilter").value;

  const subjectsInYear = [];
  const seen = {};
  myAssignments
    .filter((a) => String(a.academicYearId) === String(yearId))
    .forEach((a) => {
      if (!seen[a.subjectId]) {
        seen[a.subjectId] = true;
        subjectsInYear.push(a);
      }
    });

  const options = subjectsInYear.map((a) => `<option value="${a.subjectId}">${a.subjectId} ${a.subjectName}</option>`).join("");

  document.getElementById("subjectFilter").innerHTML = `<option value="">- เลือกวิชา -</option>` + options;
  renderClassOptionsForSubject();
}

function renderClassOptionsForSubject() {
  const yearId = document.getElementById("yearFilter").value;
  const subjectId = document.getElementById("subjectFilter").value;

  const classesForSubject = myAssignments.filter(
    (a) => String(a.academicYearId) === String(yearId) && String(a.subjectId) === String(subjectId)
  );

  const options = classesForSubject
    .map((a) => `<option value="${a.classId}">${a.className}</option>`)
    .join("");

  document.getElementById("classFilter").innerHTML = `<option value="">- เลือกห้องเรียน -</option>` + options;
}

function clearEntry() {
  entryLoadSeq++; // ยกเลิกผลของคำขอที่ยังค้างอยู่
  currentEntryPayload = null;
  dirtyScoreKeys = new Set();
  isEntryStale = false;
  document.getElementById("classFilter").value = "";
  document.getElementById("semesterFilter").value = "";
  document.getElementById("entryContent").innerHTML = `
    <div class="bg-white rounded-xl shadow p-6 text-center text-gray-400 text-sm">
      กรุณาเลือกปีการศึกษา วิชา ห้องเรียน และภาคเรียน เพื่อกรอกคะแนน
    </div>`;
}

// ลายเซ็นโครงสร้างข้อมูลของหน้า (ไม่รวมคะแนน) ใช้เทียบว่าข้อมูลล่าสุดเปลี่ยนโครงสร้างหรือไม่
function entrySignature(data) {
  return JSON.stringify([data.components, data.students, data.isPeriodOpen, data.isSubmitted]);
}

// ตั้งค่าตัวแปรของหน้าจากข้อมูลที่ได้ (mergeDirty = true คงค่าที่ครูแก้ค้างไว้ ไม่ให้ถูกเขียนทับ)
function setEntryData(data, mergeDirty) {
  currentComponents = data.components;
  currentStudents = data.students;
  isPeriodClosed = data.isPeriodOpen === false;
  isEntryLocked = !!data.isSubmitted || isPeriodClosed;
  entryStructureSig = entrySignature(data);

  const incoming = {};
  (data.scores || []).forEach((sc) => {
    incoming[scoreKey(sc.StudentID, sc.ComponentID, sc.SubComponentID)] = Number(sc.Score);
  });

  if (mergeDirty) {
    dirtyScoreKeys.forEach((k) => {
      if (currentScores[k] === undefined) delete incoming[k];
      else incoming[k] = currentScores[k];
    });
  } else {
    dirtyScoreKeys = new Set();
  }
  currentScores = incoming;

  if (!currentComponents.some((c) => String(c.componentId) === String(activeComponentId))) {
    activeComponentId = currentComponents.length > 0 ? currentComponents[0].componentId : null;
  }
}

// อัปเดตเบื้องหลังตอนครูกำลังทำงานอยู่: ปรับเฉพาะช่องที่เปลี่ยน ไม่วาดตารางใหม่ (ไม่ให้เสียตำแหน่ง/สิ่งที่พิมพ์ค้าง)
function mergeFreshEntryInPlace(data) {
  const incoming = {};
  (data.scores || []).forEach((sc) => {
    incoming[scoreKey(sc.StudentID, sc.ComponentID, sc.SubComponentID)] = Number(sc.Score);
  });

  const changedKeys = [];
  Object.keys(incoming).forEach((k) => {
    if (!dirtyScoreKeys.has(k) && currentScores[k] !== incoming[k]) changedKeys.push(k);
  });
  Object.keys(currentScores).forEach((k) => {
    if (!dirtyScoreKeys.has(k) && incoming[k] === undefined) changedKeys.push(k);
  });
  if (changedKeys.length === 0) return 0;

  const touchedStudents = {};
  changedKeys.forEach((k) => {
    if (incoming[k] === undefined) delete currentScores[k];
    else currentScores[k] = incoming[k];
    touchedStudents[k.split("|")[0]] = true;
  });

  document.querySelectorAll("input.score-input").forEach((input) => {
    const k = scoreKey(input.dataset.studentId, input.dataset.componentId, input.dataset.subComponentId);
    if (changedKeys.indexOf(k) === -1) return;
    const v = currentScores[k];
    input.value = v === undefined ? "" : v;
    const cell = input.closest("td");
    if (cell) {
      cell.classList.remove("bg-yellow-200", "bg-green-200", "bg-red-200");
      cell.classList.add(cellBgClass(v));
    }
  });
  Object.keys(touchedStudents).forEach((sid) => refreshRowComputed(sid));
  return changedKeys.length;
}

async function loadEntryIfReady(background) {
  const isBackground = background === true; // เมื่อเรียกจาก event ของ dropdown ค่าที่ส่งมาเป็น Event ไม่ใช่ true
  const yearId = document.getElementById("yearFilter").value;
  const subjectId = document.getElementById("subjectFilter").value;
  const classId = document.getElementById("classFilter").value;
  const semester = document.getElementById("semesterFilter").value;

  if (!yearId || !subjectId || !classId || !semester) return;

  const payload = { subjectId, academicYearId: yearId, semester, classId };
  const container = document.getElementById("entryContent");

  if (isBackground) {
    // ผู้ใช้เปลี่ยนตัวเลือกไปแล้ว/ยังไม่มีข้อมูลที่แสดงอยู่ ไม่ต้องรีเฟรชเบื้องหลัง
    if (!currentEntryPayload || swrKey("x", currentEntryPayload) !== swrKey("x", payload)) return;
  } else {
    entryLoadSeq++;
    currentEntryPayload = payload;
    dirtyScoreKeys = new Set();
    lastEntryResult = null;
    isEntryStale = false;
    // มีสำเนาในแคชจะแสดงทันที ไม่ต้องขึ้นข้อความกำลังโหลด
    if (!swrRead(swrKey("getGradeEntryPageData", payload))) {
      container.innerHTML = `
    <div class="bg-white rounded-xl shadow p-6 text-center text-gray-400 text-sm">กำลังโหลดข้อมูล...</div>`;
    }
  }
  const seq = entryLoadSeq;

  await callApiSWR("getGradeEntryPageData", payload, (result, meta) => {
    if (seq !== entryLoadSeq) return; // ผู้ใช้เปลี่ยนตัวเลือกไปแล้ว ทิ้งผลของคำขอนี้

    if (meta.fromCache) {
      if (isBackground) return;
      // แสดงสำเนาจากแคชทันที แต่ล็อกช่องกรอกไว้จนกว่าจะได้ข้อมูลล่าสุด
      lastEntryResult = result;
      isEntryStale = true;
      setEntryData(result.data, false);
      renderEntryTable();
      return;
    }

    if (meta.failed) {
      if (isBackground) return; // เงียบไว้ ลองใหม่รอบถัดไป
      if (meta.hadCache) {
        // เชื่อมต่อไม่ได้ แต่มีสำเนาแสดงอยู่: คงสำเนาไว้แบบอ่านอย่างเดียว (ยังล็อกอยู่) และแจ้งให้ทราบ
        Swal.fire({
          icon: "warning",
          title: "ยังอัปเดตข้อมูลล่าสุดไม่ได้",
          text: "กำลังแสดงข้อมูลที่เคยโหลดไว้ (ดูได้อย่างเดียว) กรุณาเลือกห้องเรียนใหม่อีกครั้งเมื่อเชื่อมต่อได้",
          confirmButtonColor: "#268244",
        });
        return;
      }
      container.innerHTML = `
      <div class="bg-white rounded-xl shadow p-6 text-center text-red-500 text-sm">${result.message}</div>`;
      return;
    }

    // ได้ข้อมูลล่าสุดจากเซิร์ฟเวอร์
    lastEntryResult = result;
    if (!isBackground) {
      isEntryStale = false;
      setEntryData(result.data, false);
      activeComponentId = currentComponents.some((c) => String(c.componentId) === String(activeComponentId))
        ? activeComponentId
        : currentComponents.length > 0
        ? currentComponents[0].componentId
        : null;
      renderEntryTable();
      return;
    }

    // รีเฟรชเบื้องหลัง
    if (!meta.changed) return;
    if (entrySignature(result.data) === entryStructureSig) {
      const n = mergeFreshEntryInPlace(result.data);
      if (n > 0) {
        Swal.fire({ toast: true, position: "top-end", icon: "info", title: `อัปเดตคะแนนจากเซิร์ฟเวอร์ ${n} ช่อง`, showConfirmButton: false, timer: 2500 });
      }
    } else {
      // โครงสร้างเปลี่ยน (เช่น ปิดรับคะแนน/ส่งผลการเรียน/เพิ่มช่องคะแนน/ย้ายนักเรียน) วาดตารางใหม่ โดยคงค่าที่ครูพิมพ์ค้างไว้
      setEntryData(result.data, true);
      renderEntryTable();
      Swal.fire({ toast: true, position: "top-end", icon: "info", title: "ข้อมูลถูกอัปเดตแล้ว", showConfirmButton: false, timer: 2500 });
    }
  });
}

function scoreKey(studentId, componentId, subComponentId) {
  return `${studentId}|${componentId}|${subComponentId || ""}`;
}

// รายการ "ช่อง" ทั้งหมดที่ต้องกรอกคะแนน เรียงตามลำดับ (ใช้ทั้งตอน render และตอน paste)
// ไม่ระบุ componentId = เอาทุกช่องทุกหน่วย (ใช้ตอนบันทึก/ตอนคำนวณคะแนนรวม)
// ระบุ componentId = เอาเฉพาะช่องของหน่วย/แท็บที่กำลังเปิดอยู่ (ใช้ตอนแสดงตาราง)
function getInputColumns(componentId) {
  const cols = [];
  currentComponents.forEach((comp) => {
    if (componentId && comp.componentId !== componentId) return;

    if (comp.componentType === "ปลายภาค") {
      cols.push({ componentId: comp.componentId, subComponentId: "", maxScore: comp.maxScore, label: comp.componentName, isFinal: true });
    } else {
      comp.subComponents.forEach((sc) => {
        cols.push({
          componentId: comp.componentId,
          subComponentId: sc.subComponentId,
          maxScore: sc.maxScore,
          label: sc.subComponentName,
          unitComponentId: comp.componentId,
        });
      });
    }
  });
  return cols;
}

// คำนวณคะแนนหน่วย (เต็ม 10) จากค่าเฉลี่ยของช่องย่อยในหน่วยนั้น สำหรับนักเรียน 1 คน
function computeUnitScore(comp, studentId) {
  if (!comp.subComponents || comp.subComponents.length === 0) return 0;

  const ratios = comp.subComponents.map((sc) => {
    const raw = currentScores[scoreKey(studentId, comp.componentId, sc.subComponentId)];
    const score = Number(raw) || 0;
    const max = Number(sc.maxScore) || 1;
    return score / max;
  });

  const avgRatio = ratios.reduce((a, b) => a + b, 0) / ratios.length;
  return avgRatio * Number(comp.maxScore || 10);
}

// คะแนนดิบรวมของหน่วย (ผลรวมคะแนนดิบจากทุกช่องในหน่วยนั้น) แสดงเป็น "ได้/เต็ม"
function formatUnitRaw(comp, studentId) {
  let raw = 0;
  let max = 0;
  comp.subComponents.forEach((sc) => {
    raw += Number(currentScores[scoreKey(studentId, comp.componentId, sc.subComponentId)]) || 0;
    max += Number(sc.maxScore) || 0;
  });
  return `${raw}/${max}`;
}

// ผลรวมคะแนนเต็มของทุกหน่วย (ไม่รวมปลายภาค)
function unitsMaxScore() {
  return currentComponents.reduce(
    (sum, comp) => (comp.componentType === "ปลายภาค" ? sum : sum + Number(comp.maxScore || 0)),
    0
  );
}

// คะแนนจริงทุกหน่วย = ผลรวมคะแนนหน่วย (ที่คิดเฉลี่ยแล้ว) ของทุกหน่วย (ไม่รวมปลายภาค) - ใช้แสดงในแท็บปลายภาค
function computeAllUnitsScore(studentId) {
  let sum = 0;
  currentComponents.forEach((comp) => {
    if (comp.componentType !== "ปลายภาค") sum += computeUnitScore(comp, studentId);
  });
  return sum;
}

// แปลง (scale) คะแนนจริงของหน่วยทั้งหมดให้เป็นฐาน 70 เสมอ ไม่ว่าคะแนนเต็มรวมของหน่วยจะตั้งไว้เท่าไหร่ก็ตาม
// (เช่น ตั้ง 4 หน่วยเต็มหน่วยละ 10 รวมเป็น 40 -> ยังคงถูกแปลงสัดส่วนให้เต็ม 70 เสมอ)
function computeScaledUnitsScore70(studentId) {
  const max = unitsMaxScore();
  if (max === 0) return 0;
  return (computeAllUnitsScore(studentId) / max) * 70;
}

// หา component ประเภท "ปลายภาค" ที่กำลังเปิดอยู่ (ใช้เอาคะแนนเต็มจริงมาคำนวณสัดส่วน)
function getFinalExamComponent() {
  return currentComponents.find((c) => c.componentType === "ปลายภาค");
}

// แปลงคะแนนสอบปลายภาคจริงให้เป็นฐาน 30 เสมอ ไม่ว่าคะแนนเต็มปลายภาคจะตั้งไว้เท่าไหร่ก็ตาม
function computeScaledExamScore30(studentId) {
  const examComp = getFinalExamComponent();
  if (!examComp) return 0;
  const raw = Number(currentScores[scoreKey(studentId, examComp.componentId, "")]) || 0;
  const max = Number(examComp.maxScore) || 0;
  if (max === 0) return 0;
  return (raw / max) * 30;
}

// คะแนนสรุปภาคเรียน (เต็ม 100 เสมอ) = คะแนนระหว่างภาคที่แปลงเป็นฐาน 70 + คะแนนปลายภาคที่แปลงเป็นฐาน 30
// (สอดคล้องกับสูตรฝั่ง Server ใน computeSemesterScores() ของ Code.gs)
function computeRowTotal(studentId) {
  // รวม = ระหว่างภาค (ปัดเป็นจำนวนเต็ม) + ปลายภาค (ปัด 2 ตำแหน่ง) ตรงกับ Server (computeSemesterScores) — 9 ต.ค. 2569
  return (scoreInt(computeScaledUnitsScore70(studentId)) * 100 + scoreCents(computeScaledExamScore30(studentId))) / 100;
}

// ปัดเป็นจำนวนเต็ม (ปัดขึ้นเมื่อ .5 พอดี) ต้องเหมือน toScoreInt() ใน Code.gs
function scoreInt(x) {
  return Math.round(Number(x) + 1e-6);
}

// ปัดเป็นสตางค์ (ปัดขึ้นเมื่อ .5 พอดี) ต้องเหมือน toScoreCents() ใน Code.gs
function scoreCents(x) {
  return Math.round(Number(x) * 100 + 1e-6);
}

// แสดงคะแนน 2 ตำแหน่งด้วยกฎปัดเดียวกับ Server (แทน toFixed ที่ปัดตามค่าไบนารี่)
function fmtScore2(x) {
  return (scoreCents(x) / 100).toFixed(2);
}

// สีพื้นหลังของช่องกรอกคะแนน: ยังไม่กรอก = เหลืองอ่อน, กรอกแล้วต่ำกว่า 6 = แดงอ่อน, กรอกแล้ว 6 ขึ้นไป = เขียวอ่อน
function cellBgClass(val) {
  if (val === undefined || val === null || val === "" || isNaN(Number(val))) return "bg-yellow-200";
  return Number(val) < 6 ? "bg-red-200" : "bg-green-200";
}

function renderTabs() {
  return currentComponents
    .map((comp) => {
      const isActive = String(comp.componentId) === String(activeComponentId);
      return `
    <button onclick="switchTab('${comp.componentId}')"
            class="px-4 py-2 text-sm font-medium border-b-2 whitespace-nowrap ${
              isActive ? "border-wprimary text-wprimary" : "border-transparent text-gray-500 hover:text-wsecondary"
            }">
      ${comp.componentName}
    </button>`;
    })
    .join("");
}

function switchTab(componentId) {
  activeComponentId = componentId;
  renderEntryTable();
}

function renderEntryTable() {
  const container = document.getElementById("entryContent");

  if (currentStudents.length === 0) {
    container.innerHTML = `
      <div class="bg-white rounded-xl shadow p-6 text-center text-gray-400 text-sm">ไม่พบนักเรียนในห้องเรียนนี้</div>`;
    return;
  }

  const allCols = getInputColumns();

  if (allCols.length === 0) {
    container.innerHTML = `
      <div class="bg-white rounded-xl shadow p-6 text-center text-gray-400 text-sm">
        ยังไม่ได้กำหนดช่องเก็บคะแนนสำหรับวิชา/ภาคเรียนนี้ กรุณาไปที่หน้า "กำหนดช่องเก็บคะแนน" ก่อน
      </div>`;
    return;
  }

  const cols = getInputColumns(activeComponentId);

  const activeComp = currentComponents.find((c) => String(c.componentId) === String(activeComponentId));
  const isFinalTab = !!activeComp && activeComp.componentType === "ปลายภาค";
  const showUnitSummaryCols = !!activeComp && !isFinalTab;
  const semesterValue = document.getElementById("semesterFilter").value || "";

  const inputColsHeadHtml = cols
    .map(
      (c) =>
        `<th class="px-2 py-2 text-center whitespace-nowrap font-medium border-l-2 border-b-2 border-gray-400">${c.label}<br><span class="text-gray-400 font-normal">(เต็ม ${c.maxScore})</span></th>`
    )
    .join("");

  const headHtml = isFinalTab
    ? `<th class="px-2 py-2 text-center whitespace-nowrap font-medium border-l-2 border-b-2 border-gray-400">คะแนนจริงทุกหน่วย<br><span class="text-gray-400 font-normal">(เต็ม ${unitsMaxScore()})</span></th>` +
      `<th class="px-3 py-2 text-center border-l-2 border-b-2 border-gray-400">คะแนนระหว่างภาคเรียนที่ ${semesterValue}<br><span class="text-gray-400 font-normal">(เต็ม 70)</span></th>` +
      inputColsHeadHtml +
      `<th class="px-3 py-2 text-center border-l-2 border-b-2 border-gray-400">คะแนนสรุปภาคเรียนที่ ${semesterValue}<br><span class="text-gray-400 font-normal">(เต็ม 100)</span></th>`
    : inputColsHeadHtml +
      (showUnitSummaryCols
        ? `<th class="px-2 py-2 text-center whitespace-nowrap font-medium border-l-2 border-b-2 border-gray-400">คะแนนดิบรวม</th>
         <th class="px-2 py-2 text-center whitespace-nowrap font-medium border-l-2 border-b-2 border-gray-400">คะแนนจริงหน่วย<br><span class="text-gray-400 font-normal">(เต็ม ${activeComp.maxScore})</span></th>`
        : "");

  const bodyHtml = currentStudents
    .map((st, si) => {
      const cellsHtml = cols
        .map((c, ci) => {
          const val = currentScores[scoreKey(st.studentId, c.componentId, c.subComponentId)];
          return `
        <td class="px-1 py-1 text-center border-l-2 border-b-2 border-gray-400 ${cellBgClass(val)}">
          <input type="number" min="0" max="${c.maxScore}" step="any"
                 data-si="${si}" data-ci="${ci}"
                 data-student-id="${st.studentId}" data-component-id="${c.componentId}" data-sub-component-id="${c.subComponentId}"
                 value="${val === undefined ? "" : val}"
                 oninput="onScoreInput(this)" ${isEntryLocked || isEntryStale || st.isActive === false ? "disabled" : ""}
                 class="score-input w-16 text-center border border-gray-300 rounded-lg px-1 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-wprimary/30 ${
                   isEntryLocked || isEntryStale || st.isActive === false ? "opacity-60 cursor-not-allowed" : ""
                 }">
        </td>`;
        })
        .join("");

      const unitSummaryHtml = showUnitSummaryCols
        ? `
      <td class="px-3 py-2 text-center border-l-2 border-b-2 border-gray-400 font-medium text-gray-600" data-raw-for="${st.studentId}">
        ${formatUnitRaw(activeComp, st.studentId)}
      </td>
      <td class="px-3 py-2 text-center border-l-2 border-b-2 border-gray-400 font-semibold text-wprimary" data-unit-for="${st.studentId}">
        ${fmtScore2(computeUnitScore(activeComp, st.studentId))}
      </td>`
        : "";

      const allUnitsScoreHtml = isFinalTab
        ? `
      <td class="px-3 py-2 text-center border-l-2 border-b-2 border-gray-400 font-medium text-gray-600" data-allunitsscore-for="${st.studentId}">
        ${fmtScore2(computeAllUnitsScore(st.studentId))}
      </td>
      <td class="px-3 py-2 text-center border-l-2 border-b-2 border-gray-400 font-medium text-gray-600" data-scaledunits70-for="${st.studentId}">
        ${scoreInt(computeScaledUnitsScore70(st.studentId))}
      </td>`
        : "";

      const totalHtml = isFinalTab
        ? `
      <td class="px-3 py-2 text-center font-semibold text-wprimary row-total border-l-2 border-b-2 border-gray-400" data-total-for="${st.studentId}">
        ${fmtScore2(computeRowTotal(st.studentId))}
      </td>`
        : "";

      return `
    <tr class="${si % 2 === 0 ? "bg-sky-200" : "bg-slate-300"}" data-row-student="${st.studentId}">
      <td class="px-3 py-2 text-gray-500 text-center whitespace-nowrap border-b-2 border-gray-400">${st.studentNumber}</td>
      <td class="px-3 py-2 text-gray-700 whitespace-nowrap border-l-2 border-b-2 border-gray-400">${st.fullName}${st.isActive === false ? `<span class="ml-2 text-[11px] font-medium px-2 py-0.5 rounded-full bg-gray-200 text-gray-600">${String(st.studentStatus || "ไม่ได้กำลังศึกษา").replace(/[<>&"]/g, "")}</span>` : ""}</td>
      ${allUnitsScoreHtml}
      ${cellsHtml}
      ${unitSummaryHtml}
      ${totalHtml}
    </tr>`;
    })
    .join("");

  const staleNoticeHtml = isEntryStale
    ? `<div class="bg-sky-50 border border-sky-200 text-sky-700 text-xs px-4 py-2.5">
        <i class="fa-solid fa-circle-notch fa-spin mr-1"></i>
        กำลังอัปเดตข้อมูลล่าสุดจากเซิร์ฟเวอร์ ช่องกรอกจะเปิดให้ใช้งานภายในไม่กี่วินาที
      </div>`
    : "";
  const lockNoticeHtml = isPeriodClosed
    ? `<div class="bg-red-50 border border-red-200 text-red-600 text-xs px-4 py-2.5">
        <i class="fa-solid fa-lock mr-1"></i>
        หมดเวลาที่นายทะเบียนกำหนดให้บันทึกคะแนนของภาคเรียนนี้แล้ว จึงดูข้อมูลได้อย่างเดียว ไม่สามารถบันทึก/แก้ไขคะแนนต่อได้
      </div>`
    : isEntryLocked
    ? `<div class="bg-amber-50 border border-amber-200 text-amber-700 text-xs px-4 py-2.5">
        <i class="fa-solid fa-lock mr-1"></i>
        วิชา/ห้องนี้ "ส่งผลการเรียน" ไปแล้ว จึงล็อกไม่ให้แก้ไขคะแนน หากต้องการแก้ไข กรุณา "ถอนผลการเรียน" ในเมนูตัดสินผลการเรียนก่อน
      </div>`
    : "";

  const footerHtml = isEntryLocked || isEntryStale
    ? `<div class="flex items-center justify-end gap-3 p-4 border-t border-gray-100">
        <button disabled
                class="px-5 py-2.5 text-sm font-medium text-gray-400 bg-gray-200 rounded-lg cursor-not-allowed">
          <i class="fa-solid fa-lock mr-1.5"></i>บันทึกคะแนนทั้งหมด
        </button>
      </div>`
    : `<div class="flex items-center justify-end gap-3 p-4 border-t border-gray-100">
        <span id="saveStatus" class="text-xs text-gray-500"></span>
        <button onclick="saveAllScores()" id="saveScoresBtn"
                class="px-5 py-2.5 text-sm font-medium text-white bg-wprimary hover:bg-wprimary-dark rounded-lg">
          <i class="fa-solid fa-floppy-disk mr-1.5"></i>บันทึกคะแนนทั้งหมด
        </button>
      </div>`;

  container.innerHTML = `
    <div class="bg-white rounded-xl shadow overflow-hidden">
      ${staleNoticeHtml}${lockNoticeHtml}
      <div class="flex overflow-x-auto border-b border-gray-100">
        ${renderTabs()}
      </div>
      <div class="overflow-x-auto">
        <table id="scoreTable" class="w-full text-sm border-collapse">
          <thead class="bg-gray-50 text-gray-500 text-xs uppercase">
            <tr>
              <th class="px-3 py-2 text-center w-16 border-b-2 border-gray-400">เลขที่</th>
              <th class="px-3 py-2 text-left border-l-2 border-b-2 border-gray-400">ชื่อ-สกุล</th>
              ${headHtml}
            </tr>
          </thead>
          <tbody>${bodyHtml}</tbody>
        </table>
      </div>
      ${footerHtml}
    </div>`;

  document.getElementById("scoreTable").addEventListener("paste", handleGridPaste);
}

function onScoreInput(input) {
  const studentId = input.dataset.studentId;
  const componentId = input.dataset.componentId;
  const subComponentId = input.dataset.subComponentId;

  // ไม่อนุญาตให้กรอกคะแนนเกินคะแนนเต็มของช่องนั้น (และไม่ต่ำกว่า 0)
  const maxScore = Number(input.max);
  if (input.value !== "" && !isNaN(Number(input.value))) {
    let num = Number(input.value);
    if (maxScore && num > maxScore) num = maxScore;
    if (num < 0) num = 0;
    if (num !== Number(input.value)) input.value = num;
  }

  const key = scoreKey(studentId, componentId, subComponentId);
  const val = input.value === "" ? undefined : Number(input.value);

  if (val === undefined) {
    delete currentScores[key];
  } else {
    currentScores[key] = val;
  }
  dirtyScoreKeys.add(key); // ช่องที่แก้ไว้แต่ยังไม่ได้บันทึก (กันถูกเขียนทับตอนอัปเดตเบื้องหลัง)

  // อัปเดตสีพื้นหลังของช่องนี้ตามคะแนนที่กรอก
  const cell = input.closest("td");
  if (cell) {
    cell.classList.remove("bg-yellow-200", "bg-green-200", "bg-red-200");
    cell.classList.add(cellBgClass(val));
  }

  refreshRowComputed(studentId);
}

// อัปเดตตัวเลขที่คำนวณของแถวนักเรียน 1 คน ตามชนิดแท็บที่กำลังเปิดอยู่ (ใช้ทั้งตอนพิมพ์และตอนอัปเดตเบื้องหลัง)
function refreshRowComputed(studentId) {
  const activeComp = currentComponents.find((c) => String(c.componentId) === String(activeComponentId));

  if (activeComp && activeComp.componentType !== "ปลายภาค") {
    // แท็บหน่วย: อัปเดตคะแนนดิบรวม + คะแนนจริงหน่วย
    const rawCell = document.querySelector(`[data-raw-for="${studentId}"]`);
    if (rawCell) rawCell.textContent = formatUnitRaw(activeComp, studentId);

    const unitCell = document.querySelector(`[data-unit-for="${studentId}"]`);
    if (unitCell) unitCell.textContent = fmtScore2(computeUnitScore(activeComp, studentId));
  }

  if (activeComp && activeComp.componentType === "ปลายภาค") {
    // แท็บปลายภาค: อัปเดตคะแนนจริงทุกหน่วย + คะแนนระหว่างภาค (70) + คะแนนสรุปภาคเรียน (100)
    const allUnitsScoreCell = document.querySelector(`[data-allunitsscore-for="${studentId}"]`);
    if (allUnitsScoreCell) allUnitsScoreCell.textContent = fmtScore2(computeAllUnitsScore(studentId));

    const scaledUnitsCell = document.querySelector(`[data-scaledunits70-for="${studentId}"]`);
    if (scaledUnitsCell) scaledUnitsCell.textContent = scoreInt(computeScaledUnitsScore70(studentId));

    const totalCell = document.querySelector(`[data-total-for="${studentId}"]`);
    if (totalCell) totalCell.textContent = fmtScore2(computeRowTotal(studentId));
  }
}

function handleGridPaste(e) {
  const target = e.target;
  if (!target.classList || !target.classList.contains("score-input")) return;

  const text = (e.clipboardData || window.clipboardData).getData("text");
  if (!text) return;

  e.preventDefault();

  const rows = text.replace(/\r/g, "").split("\n").filter((r) => r.length > 0);
  const startSi = Number(target.dataset.si);
  const startCi = Number(target.dataset.ci);

  rows.forEach((rowText, rOffset) => {
    const cells = rowText.split("\t");
    cells.forEach((cellText, cOffset) => {
      const si = startSi + rOffset;
      const ci = startCi + cOffset;
      const cellInput = document.querySelector(`input[data-si="${si}"][data-ci="${ci}"]`);
      if (cellInput && !cellInput.disabled) {
        cellInput.value = cellText.trim();
        onScoreInput(cellInput);
      }
    });
  });
}

async function saveAllScores() {
  const yearId = document.getElementById("yearFilter").value;
  const subjectId = document.getElementById("subjectFilter").value;
  const classId = document.getElementById("classFilter").value;
  const semester = document.getElementById("semesterFilter").value;

  const cols = getInputColumns();
  const scores = [];

  currentStudents.forEach((st) => {
    if (st.isActive === false) return; // ไม่ได้ "กำลังศึกษา" ถูกล็อก ไม่ส่งไปบันทึก (ฝั่ง Server ปฏิเสธอยู่แล้ว)
    cols.forEach((c) => {
      const val = currentScores[scoreKey(st.studentId, c.componentId, c.subComponentId)];
      if (val !== undefined && val !== null && val !== "") {
        scores.push({
          studentId: st.studentId,
          componentId: c.componentId,
          subComponentId: c.subComponentId,
          score: val,
        });
      }
    });
  });

  const btn = document.getElementById("saveScoresBtn");
  const statusEl = document.getElementById("saveStatus");

  if (!btn || isEntryStale) return; // ยังแสดงข้อมูลจากแคชอยู่ (ล็อกไว้) ไม่ให้บันทึกทับข้อมูลที่อาจใหม่กว่า
  isSavingScores = true;
  btn.disabled = true;
  btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> กำลังบันทึก...';
  if (statusEl) {
    statusEl.className = "text-xs text-gray-500";
    statusEl.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin mr-1"></i>กำลังบันทึก...';
  }

  try {
    const result = await callApi("saveStudentScores", {
      classId,
      subjectId,
      academicYearId: yearId,
      semester,
      scores,
    });

    if (result.status === "success") {
      // บันทึกสำเร็จ: ไม่มีช่องค้างแก้ไขอีก และอัปเดตสำเนาในแคชให้ตรงกับที่เพิ่งบันทึก (เลือกห้องนี้ใหม่จะขึ้นคะแนนล่าสุดทันที)
      dirtyScoreKeys = new Set();
      if (lastEntryResult && lastEntryResult.data && currentEntryPayload) {
        const savedRecords = Object.keys(currentScores).map((k) => {
          const parts = k.split("|");
          return { StudentID: parts[0], ComponentID: parts[1], SubComponentID: parts[2] || "", Score: currentScores[k] };
        });
        const updated = Object.assign({}, lastEntryResult, { data: Object.assign({}, lastEntryResult.data, { scores: savedRecords }) });
        lastEntryResult = updated;
        swrSet("getGradeEntryPageData", currentEntryPayload, updated);
      }
      swrClear("getFinalizePageData"); // ผลสรุปภาคเรียนที่คำนวณจากคะแนนเปลี่ยนไปแล้ว ให้หน้าส่งผลการเรียนดึงใหม่
      const timeStr = new Date().toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
      if (statusEl) {
        statusEl.className = "text-xs text-green-600";
        statusEl.innerHTML = `<i class="fa-solid fa-circle-check mr-1"></i>บันทึกสำเร็จเมื่อ ${timeStr} น.`;
      }
      Swal.fire({ icon: "success", title: "บันทึกคะแนนสำเร็จ", confirmButtonColor: "#268244", timer: 1200, showConfirmButton: false });
    } else {
      if (statusEl) {
        statusEl.className = "text-xs text-red-600";
        statusEl.innerHTML = `<i class="fa-solid fa-circle-xmark mr-1"></i>บันทึกไม่สำเร็จ`;
      }
      Swal.fire({ icon: "error", title: "ไม่สำเร็จ", text: result.message, confirmButtonColor: "#268244" });
    }
  } catch (err) {
    if (statusEl) {
      statusEl.className = "text-xs text-red-600";
      statusEl.innerHTML = '<i class="fa-solid fa-circle-xmark mr-1"></i>เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ';
    }
    Swal.fire({ icon: "error", title: "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ", confirmButtonColor: "#268244" });
  } finally {
    isSavingScores = false;
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-floppy-disk mr-1.5"></i>บันทึกคะแนนทั้งหมด';
  }
}
