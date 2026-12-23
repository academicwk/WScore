/**
 * W-Score : ตัดสินผลการเรียน (สำหรับครูประจำวิชา)
 * แสดงคะแนนสรุปภาคเรียนที่ 1 และ 2 (ระหว่างภาค 70 + ปลายภาค 30 = 100) ของแต่ละวิชา/ห้องเรียน
 * พร้อมคะแนนปีการศึกษา (เฉลี่ย 2 ภาคเรียน เต็ม 100) และผลการเรียน (0-4)
 * หน้านี้แสดงผลอย่างเดียว ห้ามแก้ไขคะแนน มีเพียงปุ่มส่ง/ดึงผลการเรียนกลับ
 */

let allYears = [];
let myAssignments = [];
let currentResults = [];
let isSubmittedSem1 = false;
let isSubmittedSem2 = false;
let isFinalizeStale = false; // true ระหว่างแสดงข้อมูลจากแคช รอข้อมูลล่าสุด (ปิดปุ่มส่ง/ดึงผลไว้ชั่วครู่) — 8 ต.ค. 2569
let finalizeLoadSeq = 0;
let currentFinalizePayload = null;
let isFinalizeActionRunning = false;

document.addEventListener("DOMContentLoaded", async function () {
  const userData = JSON.parse(sessionStorage.getItem("wscore_user") || "null");
  if (!userData) return;

  await loadPageData(userData.userId);

  document.getElementById("yearFilter").addEventListener("change", () => {
    renderSubjectOptionsForYear();
    clearFinalize();
  });
  document.getElementById("subjectFilter").addEventListener("change", () => {
    renderClassOptionsForSubject();
    clearFinalize();
  });
  document.getElementById("classFilter").addEventListener("change", loadFinalizeIfReady);

  // เปิดจากปุ่มในหน้าหลัก (?subjectId=&classId=) เลือกให้อัตโนมัติ
  const link = new URLSearchParams(window.location.search);
  if (link.get("subjectId")) {
    document.getElementById("subjectFilter").value = link.get("subjectId");
    renderClassOptionsForSubject();
    document.getElementById("classFilter").value = link.get("classId") || "";
    loadFinalizeIfReady();
  }

  prefetchFinalizeData();
  // รีเฟรชข้อมูลห้องที่เปิดอยู่เบื้องหลังเป็นระยะ (ไม่ทำตอนกำลังส่ง/ดึงผลการเรียน)
  swrStartAutoRefresh(() => (isFinalizeActionRunning ? null : loadFinalizeIfReady(true)));
});

// โหลดล่วงหน้าข้อมูลทุกวิชา x ห้องที่ครูคนนี้สอน (ปีที่เลือก) ให้เลือกแล้วขึ้นทันที
function prefetchFinalizeData() {
  const yearId = document.getElementById("yearFilter").value;
  if (!yearId) return;
  const items = myAssignments
    .filter((a) => String(a.academicYearId) === String(yearId))
    .map((a) => ({
      action: "getFinalizePageData",
      payload: { subjectId: a.subjectId, academicYearId: yearId, classId: a.classId },
    }));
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

function clearFinalize() {
  finalizeLoadSeq++; // ยกเลิกผลของคำขอที่ยังค้างอยู่
  currentFinalizePayload = null;
  isFinalizeStale = false;
  document.getElementById("classFilter").value = "";
  document.getElementById("finalizeContent").innerHTML = `
    <div class="bg-white rounded-xl shadow p-6 text-center text-gray-400 text-sm">
      กรุณาเลือกปีการศึกษา วิชา และห้องเรียน เพื่อดูผลการเรียน
    </div>`;
}

async function loadFinalizeIfReady(background) {
  const isBackground = background === true; // เมื่อเรียกจาก event ของ dropdown ค่าที่ส่งมาเป็น Event ไม่ใช่ true
  const yearId = document.getElementById("yearFilter").value;
  const subjectId = document.getElementById("subjectFilter").value;
  const classId = document.getElementById("classFilter").value;

  if (!yearId || !subjectId || !classId) return;

  const payload = { subjectId, academicYearId: yearId, classId };
  const container = document.getElementById("finalizeContent");

  if (isBackground) {
    if (!currentFinalizePayload || swrKey("x", currentFinalizePayload) !== swrKey("x", payload)) return;
  } else {
    finalizeLoadSeq++;
    currentFinalizePayload = payload;
    isFinalizeStale = false;
    if (!swrRead(swrKey("getFinalizePageData", payload))) {
      container.innerHTML = `
    <div class="bg-white rounded-xl shadow p-6 text-center text-gray-400 text-sm">กำลังโหลดข้อมูล...</div>`;
    }
  }
  const seq = finalizeLoadSeq;

  await callApiSWR("getFinalizePageData", payload, (result, meta) => {
    if (seq !== finalizeLoadSeq) return; // ผู้ใช้เปลี่ยนตัวเลือกไปแล้ว ทิ้งผลของคำขอนี้

    if (meta.fromCache) {
      if (isBackground) return;
      currentResults = result.data.students;
      isSubmittedSem1 = result.data.isSubmittedSem1;
      isSubmittedSem2 = result.data.isSubmittedSem2;
      isFinalizeStale = true;
      renderFinalizeTable();
      return;
    }

    if (meta.failed) {
      if (isBackground) return;
      if (meta.hadCache) {
        Swal.fire({
          icon: "warning",
          title: "ยังอัปเดตข้อมูลล่าสุดไม่ได้",
          text: "กำลังแสดงข้อมูลที่เคยโหลดไว้ (ปุ่มส่ง/ดึงผลการเรียนถูกปิดไว้) กรุณาเลือกห้องเรียนใหม่อีกครั้งเมื่อเชื่อมต่อได้",
          confirmButtonColor: "#268244",
        });
        return;
      }
      container.innerHTML = `
      <div class="bg-white rounded-xl shadow p-6 text-center text-red-500 text-sm">${result.message}</div>`;
      return;
    }

    if (isBackground && !meta.changed) return;
    currentResults = result.data.students;
    isSubmittedSem1 = result.data.isSubmittedSem1;
    isSubmittedSem2 = result.data.isSubmittedSem2;
    isFinalizeStale = false;
    renderFinalizeTable();
  });
}

function gradePointClass(gp) {
  if (gp >= 3.5) return "text-green-600";
  if (gp >= 2) return "text-wprimary";
  if (gp > 0) return "text-amber-600";
  return "text-red-600";
}

function renderFinalizeTable() {
  const container = document.getElementById("finalizeContent");

  if (currentResults.length === 0) {
    container.innerHTML = `
      <div class="bg-white rounded-xl shadow p-6 text-center text-gray-400 text-sm">ไม่พบนักเรียนในห้องเรียนนี้</div>`;
    return;
  }

  const rowsHtml = currentResults
    .map(
      (r, si) => `
    <tr class="${si % 2 === 0 ? "bg-sky-200" : "bg-slate-300"}">
      <td class="px-3 py-2 text-gray-500 text-center whitespace-nowrap border-b-2 border-gray-400">${r.studentNumber}</td>
      <td class="px-3 py-2 text-gray-700 whitespace-nowrap border-l-2 border-b-2 border-gray-400">${r.fullName}${r.isActive === false ? `<span class="ml-2 text-[11px] font-medium px-2 py-0.5 rounded-full bg-gray-200 text-gray-600">${String(r.studentStatus || "ไม่ได้กำลังศึกษา").replace(/[<>&"]/g, "")}</span>` : ""}</td>
      <td class="px-3 py-2 text-center border-l-2 border-b-2 border-gray-400">${Number(r.semester1Raw70)}</td>
      <td class="px-3 py-2 text-center border-l-2 border-b-2 border-gray-400">${r.semester1Exam30.toFixed(2)}</td>
      <td class="px-3 py-2 text-center border-l-2 border-b-2 border-gray-400 font-semibold text-wprimary">${r.semester1Total100.toFixed(2)}</td>
      <td class="px-3 py-2 text-center border-l-2 border-b-2 border-gray-400">${Number(r.semester2Raw70)}</td>
      <td class="px-3 py-2 text-center border-l-2 border-b-2 border-gray-400">${r.semester2Exam30.toFixed(2)}</td>
      <td class="px-3 py-2 text-center border-l-2 border-b-2 border-gray-400 font-semibold text-wprimary">${r.semester2Total100.toFixed(2)}</td>
      <td class="px-3 py-2 text-center border-l-2 border-b-2 border-gray-400 font-semibold text-wprimary">${Number(r.yearScore100)}</td>
      <td class="px-3 py-2 text-center border-l-2 border-b-2 border-gray-400 font-bold ${gradePointClass(r.gradePoint)}">${r.gradePoint.toFixed(1)}</td>
    </tr>`
    )
    .join("");

  const semesterActionHtml = (semester, submitted) => {
    const btn = submitted
      ? `<button onclick="withdrawFinalResults(${semester})" id="finalizeActionBtnSem${semester}" ${isFinalizeStale ? "disabled" : ""}
          class="px-4 py-2 text-sm font-medium text-white bg-red-500 hover:bg-red-600 rounded-lg whitespace-nowrap ${isFinalizeStale ? "opacity-50 cursor-not-allowed" : ""}">
          <i class="fa-solid fa-rotate-left mr-1.5"></i>ดึงผลกลับ
        </button>`
      : `<button onclick="submitFinalResults(${semester})" id="finalizeActionBtnSem${semester}" ${isFinalizeStale ? "disabled" : ""}
          class="px-4 py-2 text-sm font-medium text-white bg-wprimary hover:bg-wprimary-dark rounded-lg whitespace-nowrap ${isFinalizeStale ? "opacity-50 cursor-not-allowed" : ""}">
          <i class="fa-solid fa-paper-plane mr-1.5"></i>ส่งผลการเรียน
        </button>`;

    const statusHtml = submitted
      ? '<span class="text-xs text-green-600 font-medium"><i class="fa-solid fa-circle-check mr-1"></i>ส่งผลการเรียนแล้ว</span>'
      : '<span class="text-xs text-gray-400">ยังไม่ส่งผลการเรียน</span>';

    return `
      <div class="flex items-center justify-between gap-3 bg-gray-50 rounded-lg p-3">
        <div>
          <p class="text-xs font-semibold text-gray-500 mb-1">ภาคเรียนที่ ${semester}</p>
          ${statusHtml}
        </div>
        <span id="finalizeStatusSem${semester}"></span>
        ${btn}
      </div>`;
  };

  const bothSubmitted = isSubmittedSem1 && isSubmittedSem2;
  const yearNoticeHtml = bothSubmitted
    ? ""
    : `<div class="bg-amber-50 border border-amber-200 text-amber-700 text-xs px-4 py-2.5">
        <i class="fa-solid fa-triangle-exclamation mr-1"></i>
        คะแนนปีการศึกษาและผลการเรียน (0-4) ที่แสดงในตารางเป็นค่าคำนวณล่วงหน้าเท่านั้น จะถูกบันทึกเป็นผลอย่างเป็นทางการ (ใช้ออกรายงาน ปถ.05) ก็ต่อเมื่อส่งผลการเรียนครบทั้ง 2 ภาคเรียนแล้ว
      </div>`;

  container.innerHTML = `
    <div class="bg-white rounded-xl shadow overflow-hidden">
      <div class="overflow-x-auto">
        <table class="w-full text-sm border-collapse">
          <thead class="bg-gray-50 text-gray-500 text-xs uppercase">
            <tr>
              <th rowspan="2" class="px-3 py-2 text-center w-16 border-b-2 border-gray-400">เลขที่</th>
              <th rowspan="2" class="px-3 py-2 text-left border-l-2 border-b-2 border-gray-400">ชื่อ-สกุล</th>
              <th colspan="3" class="px-3 py-2 text-center border-l-2 border-b-2 border-gray-400">ภาคเรียนที่ 1</th>
              <th colspan="3" class="px-3 py-2 text-center border-l-2 border-b-2 border-gray-400">ภาคเรียนที่ 2</th>
              <th rowspan="2" class="px-3 py-2 text-center border-l-2 border-b-2 border-gray-400">คะแนนปีการศึกษา<br><span class="text-gray-400 font-normal">(เต็ม 100)</span></th>
              <th rowspan="2" class="px-3 py-2 text-center border-l-2 border-b-2 border-gray-400">ผลการเรียน<br><span class="text-gray-400 font-normal">(0-4)</span></th>
            </tr>
            <tr>
              <th class="px-2 py-2 text-center border-l-2 border-b-2 border-gray-400 font-normal">ระหว่างภาค<br>(70)</th>
              <th class="px-2 py-2 text-center border-l-2 border-b-2 border-gray-400 font-normal">ปลายภาค<br>(30)</th>
              <th class="px-2 py-2 text-center border-l-2 border-b-2 border-gray-400 font-normal">รวม<br>(100)</th>
              <th class="px-2 py-2 text-center border-l-2 border-b-2 border-gray-400 font-normal">ระหว่างภาค<br>(70)</th>
              <th class="px-2 py-2 text-center border-l-2 border-b-2 border-gray-400 font-normal">ปลายภาค<br>(30)</th>
              <th class="px-2 py-2 text-center border-l-2 border-b-2 border-gray-400 font-normal">รวม<br>(100)</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
      ${yearNoticeHtml}
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 border-t border-gray-100">
        ${semesterActionHtml(1, isSubmittedSem1)}
        ${semesterActionHtml(2, isSubmittedSem2)}
      </div>
    </div>`;
}

async function submitFinalResults(semester) {
  const confirmResult = await Swal.fire({
    icon: "question",
    title: `ยืนยันการส่งผลการเรียน ภาคเรียนที่ ${semester}`,
    text: "ระบบจะบันทึกผลการเรียนของนักเรียนทุกคนในห้องนี้ลงฐานข้อมูล ต้องการดำเนินการต่อหรือไม่",
    showCancelButton: true,
    confirmButtonText: "ส่งผลการเรียน",
    cancelButtonText: "ยกเลิก",
    confirmButtonColor: "#268244",
  });

  if (!confirmResult.isConfirmed) return;

  await runFinalizeAction("submitFinalResults", semester, "กำลังส่งผลการเรียน...", "ส่งผลการเรียนสำเร็จ");
}

async function withdrawFinalResults(semester) {
  const confirmResult = await Swal.fire({
    icon: "warning",
    title: `ยืนยันการดึงผลการเรียนกลับ ภาคเรียนที่ ${semester}`,
    text: "ผลการเรียนที่บันทึกไว้ของภาคเรียนนี้จะถูกลบออกจากฐานข้อมูล ต้องการดำเนินการต่อหรือไม่",
    showCancelButton: true,
    confirmButtonText: "ดึงผลการเรียนกลับ",
    cancelButtonText: "ยกเลิก",
    confirmButtonColor: "#d33",
  });

  if (!confirmResult.isConfirmed) return;

  await runFinalizeAction("withdrawFinalResults", semester, "กำลังดึงผลการเรียนกลับ...", "ดึงผลการเรียนกลับสำเร็จ");
}

async function runFinalizeAction(action, semester, loadingText, successText) {
  const yearId = document.getElementById("yearFilter").value;
  const subjectId = document.getElementById("subjectFilter").value;
  const classId = document.getElementById("classFilter").value;
  const userData = JSON.parse(sessionStorage.getItem("wscore_user") || "null");

  if (isFinalizeStale) return; // ยังแสดงข้อมูลจากแคชอยู่ ไม่ให้ส่ง/ดึงผลจนกว่าข้อมูลล่าสุดจะมา
  isFinalizeActionRunning = true;
  const btn = document.getElementById(`finalizeActionBtnSem${semester}`);
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> ${loadingText}`;
  }

  try {
    const result = await callApi(action, {
      subjectId,
      academicYearId: yearId,
      classId,
      semester,
      userId: userData ? userData.userId : "",
    });

    if (result.status === "success") {
      // สถานะส่งผล/คะแนนเปลี่ยนแล้ว ล้างสำเนาที่เกี่ยวข้อง ไม่ให้เห็นสถานะเก่าก่อนข้อมูลล่าสุดมา
      swrClear("getFinalizePageData");
      swrClear("getGradeEntryPageData");
      Swal.fire({ icon: "success", title: successText, confirmButtonColor: "#268244", timer: 1200, showConfirmButton: false });
      await loadFinalizeIfReady();
    } else if (Array.isArray(result.missingStudents) && result.missingStudents.length > 0) {
      // คะแนนยังไม่ครบ (Backend ปฏิเสธการส่งผลการเรียน) -> แสดงรายชื่อนักเรียนที่ยังขาดคะแนนให้ครูเห็นชัดๆ ว่าต้องไปกรอกใคร
      const listHtml = result.missingStudents
        .map((s) => `<li class="py-1 border-b border-gray-100 last:border-0">${s.studentNumber}. ${s.fullName}</li>`)
        .join("");
      Swal.fire({
        icon: "warning",
        title: "คะแนนยังไม่ครบ ส่งผลการเรียนไม่ได้",
        html: `
          <p class="text-sm text-gray-600 mb-2">${result.message}</p>
          <p class="text-xs text-gray-500 mb-1 text-left">รายชื่อนักเรียนที่ยังกรอกคะแนนไม่ครบ:</p>
          <ul class="text-sm text-left max-h-60 overflow-y-auto">${listHtml}</ul>
        `,
        confirmButtonText: "ปิด",
        confirmButtonColor: "#268244",
      });
      renderFinalizeTable();
    } else {
      Swal.fire({ icon: "error", title: "ไม่สำเร็จ", text: result.message, confirmButtonColor: "#268244" });
      renderFinalizeTable();
    }
  } catch (err) {
    Swal.fire({ icon: "error", title: "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ", confirmButtonColor: "#268244" });
    renderFinalizeTable();
  } finally {
    isFinalizeActionRunning = false;
  }
}
