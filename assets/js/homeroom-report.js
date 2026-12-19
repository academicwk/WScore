/**
 * W-Score : ออกรายงาน ปถ.06 (สำหรับครูประจำชั้น)
 * แสดงผลการเรียนทุกวิชาของนักเรียนรายบุคคลที่เลือก (ในห้องที่ตนเองเป็นครูประจำชั้น)
 * เทมเพลตเวอร์ชันนี้มีคอลัมน์แยกภาคเรียนที่ 1/ภาคเรียนที่ 2/สรุปผลปลายปีอยู่ในตารางเดียวกันแล้ว
 * รายงานจึงแสดง "สถานะจริง ณ ตอนออกรายงาน" เสมอ (คอลัมน์ไหนยังไม่ส่งผลจะเป็น "-" อัตโนมัติ) ไม่ต้องเลือกรอบการออกรายงานอีกต่อไป
 * ทั้งรายบุคคลและรวมทั้งห้อง (รวมห้อง = ไฟล์ PDF เดียว นักเรียน 1 คน = 1 หน้า) ไม่มีโหมดพรีวิวอีกต่อไป (ตัดออกตามที่ผู้ใช้ต้องการ)
 */

let currentClasses = [];
let currentStudents = [];
let currentClassId = null;
let classDataLoadSeq = 0; // ลำดับการโหลด ใช้ทิ้งผลของคำขอเก่าเมื่อเปลี่ยนห้องไปแล้ว (8 ต.ค. 2569)
let classDataPrefetched = false;

document.addEventListener("DOMContentLoaded", function () {
  const userData = JSON.parse(sessionStorage.getItem("wscore_user") || "null");
  if (!userData) return;

  document.getElementById("classFilter").addEventListener("change", function () {
    currentClassId = this.value;
    loadClassData(userData.userId, currentClassId);
  });
  document.getElementById("studentFilter").addEventListener("change", function () {
    if (!this.value) {
      clearReport();
      return;
    }
    loadStudentReport(userData.userId, currentClassId, this.value);
  });
  document.getElementById("printClassBtn").addEventListener("click", function () {
    generateClassReport(userData.userId, currentClassId);
  });

  loadClassData(userData.userId, null);
});

function downloadPdfFromBase64(base64, fileName) {
  const byteChars = atob(base64);
  const byteNumbers = new Array(byteChars.length);
  for (let i = 0; i < byteChars.length; i++) {
    byteNumbers[i] = byteChars.charCodeAt(i);
  }
  const byteArray = new Uint8Array(byteNumbers);
  const blob = new Blob([byteArray], { type: "application/pdf" });

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

async function generateStudentReport(userId, classId, studentId) {
  Swal.fire({
    title: "กำลังสร้างรายงาน...",
    allowOutsideClick: false,
    didOpen: () => Swal.showLoading(),
  });
  try {
    const result = await callApi("generateHomeroomStudentReport", { userId, classId, studentId });
    Swal.close();
    if (result.status === "success") {
      downloadPdfFromBase64(result.data.base64, result.data.fileName);
      Swal.fire({ icon: "success", title: "สร้างรายงานสำเร็จ", confirmButtonColor: "#268244", timer: 1200, showConfirmButton: false });
    } else {
      Swal.fire({ icon: "error", title: "ไม่สำเร็จ", text: result.message, confirmButtonColor: "#268244" });
    }
  } catch (err) {
    Swal.close();
    Swal.fire({ icon: "error", title: "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ", confirmButtonColor: "#268244" });
  }
}

async function generateClassReport(userId, classId) {
  if (!classId) {
    Swal.fire({ icon: "warning", title: "กรุณาเลือกห้องเรียนก่อน", confirmButtonColor: "#268244" });
    return;
  }

  const confirmResult = await Swal.fire({
    icon: "question",
    title: "ออกรายงาน ปถ.06 รวมทั้งห้อง",
    text: "ระบบจะสร้างไฟล์ PDF ไฟล์เดียว โดยนักเรียน 1 คน = 1 หน้า เรียงตามเลขที่ ต้องการดำเนินการต่อหรือไม่",
    showCancelButton: true,
    confirmButtonText: "ออกรายงาน",
    cancelButtonText: "ยกเลิก",
    confirmButtonColor: "#268244",
    // เว็บทดลองเท่านั้น (18 ธ.ค. 2569): ปุ่มทดลองออก PDF แบบเร็ว (แม่แบบสำเร็จรูป) เพื่อเทียบกับแบบเดิม
    showDenyButton: true,
    denyButtonText: "ทดลองแบบเร็ว",
    denyButtonColor: "#2563eb",
  });
  if (!confirmResult.isConfirmed && !confirmResult.isDenied) return;
  const pdfMode = confirmResult.isDenied ? "multi" : "classic";
  const pdfStartedAt = Date.now();

  Swal.fire({
    title: "กำลังสร้างรายงาน (อาจใช้เวลาสักครู่)...",
    allowOutsideClick: false,
    didOpen: () => Swal.showLoading(),
  });
  try {
    const result = await callApi("generateHomeroomClassReport", { userId, classId, pdfMode });
    Swal.close();
    if (result.status === "success") {
      downloadPdfFromBase64(result.data.base64, result.data.fileName);
      Swal.fire({
        icon: "success",
        title: "สร้างรายงานสำเร็จ (" + result.data.studentCount + " คน)",
        text:
          (result.data.pdfEngine === "multi" ? "แบบเร็ว" : "แบบเดิม") +
          " ใช้เวลา " + ((Date.now() - pdfStartedAt) / 1000).toFixed(1) + " วินาที",
        confirmButtonColor: "#268244",
      });
    } else {
      Swal.fire({ icon: "error", title: "ไม่สำเร็จ", text: result.message, confirmButtonColor: "#268244" });
    }
  } catch (err) {
    Swal.close();
    Swal.fire({ icon: "error", title: "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ", confirmButtonColor: "#268244" });
  }
}

async function loadClassData(userId, classId) {
  const studentSelect = document.getElementById("studentFilter");
  const payload = { userId, classId };
  const seq = ++classDataLoadSeq;
  clearReport();

  // มีสำเนาในแคชจะแสดงรายชื่อทันที ไม่ต้องขึ้นข้อความกำลังโหลด
  if (!swrRead(swrKey("getHomeroomSummaryPageData", payload))) {
    studentSelect.innerHTML = `<option value="">- กำลังโหลดข้อมูล... -</option>`;
  }

  const applyClassData = (data) => {
    renderClassFilter(data);
    currentClassId = data.selectedClassId;
    currentStudents = data.students;

    if (currentStudents.length === 0) {
      studentSelect.innerHTML = `<option value="">- ไม่มีนักเรียนในห้องนี้ -</option>`;
      return;
    }

    studentSelect.innerHTML =
      `<option value="">- เลือกนักเรียน -</option>` +
      currentStudents
        .map((s) => `<option value="${s.studentId}">เลขที่ ${s.studentNumber} - ${s.fullName}</option>`)
        .join("");
  };

  await callApiSWR("getHomeroomSummaryPageData", payload, (result, meta) => {
    if (seq !== classDataLoadSeq) return; // เปลี่ยนห้องไปแล้ว ทิ้งผลของคำขอนี้

    if (meta.fromCache) {
      applyClassData(result.data);
      return;
    }

    if (meta.failed) {
      if (meta.hadCache) return; // มีรายชื่อจากแคชแสดงอยู่แล้ว เงียบไว้
      studentSelect.innerHTML = meta.offline
        ? `<option value="">- เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ -</option>`
        : `<option value="">- เกิดข้อผิดพลาด -</option>`;
      return;
    }

    if (result.data.selectedClassId) {
      swrSet("getHomeroomSummaryPageData", { userId, classId: result.data.selectedClassId }, result);
    }
    // รายชื่อเหมือนที่แสดงจากแคชไปแล้ว ไม่ต้องวาดใหม่ (กันตัวเลือกนักเรียนที่ครูเลือกไว้หาย)
    if (!(meta.hadCache && !meta.changed)) applyClassData(result.data);

    if (!classDataPrefetched && Array.isArray(result.data.classOptions) && result.data.classOptions.length > 1) {
      classDataPrefetched = true;
      swrPrefetch(
        result.data.classOptions.map((c) => ({ action: "getHomeroomSummaryPageData", payload: { userId, classId: c.classId } }))
      );
    }
  });
}

function renderClassFilter(data) {
  currentClasses = data.classOptions;
  const wrap = document.getElementById("classFilterWrap");
  const select = document.getElementById("classFilter");

  if (currentClasses.length <= 1) {
    wrap.classList.add("hidden");
    return;
  }

  wrap.classList.remove("hidden");
  select.innerHTML = currentClasses
    .map((c) => `<option value="${c.classId}" ${c.classId === data.selectedClassId ? "selected" : ""}>${c.label}</option>`)
    .join("");
}

function clearReport() {
  document.getElementById("reportContent").innerHTML = `
    <div class="bg-white rounded-xl shadow p-6 text-center text-gray-400 text-sm">
      กรุณาเลือกนักเรียน เพื่อดูผลการเรียนทุกวิชา
    </div>`;
}

async function loadStudentReport(userId, classId, studentId) {
  const content = document.getElementById("reportContent");
  content.innerHTML = `<div class="bg-white rounded-xl shadow p-6 text-center text-gray-400 text-sm">กำลังโหลดข้อมูล...</div>`;

  try {
    const result = await callApi("getHomeroomStudentReportData", { userId, classId, studentId });

    if (result.status !== "success") {
      content.innerHTML = `<div class="bg-white rounded-xl shadow p-6 text-center text-red-500 text-sm">${result.message}</div>`;
      return;
    }

    renderStudentReport(result.data, userId, classId, studentId);
  } catch (err) {
    content.innerHTML = `<div class="bg-white rounded-xl shadow p-6 text-center text-red-500 text-sm">เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ</div>`;
  }
}

// "คิดเป็นร้อยละ" (เฉลี่ยธรรมดา ไม่ถ่วง) — null = ยังส่งผลไม่ครบทุกวิชา — 18 ธ.ค. 2569
function percentText(value) {
  return value === null || value === undefined ? "-" : Number(value).toFixed(2);
}

function scoreText(value) {
  return value === null || value === undefined ? "-" : Number(value).toFixed(2);
}

// คะแนนทั้งปีเป็นจำนวนเต็มเสมอ (ปัดแล้วที่ Server) — 9 ต.ค. 2569
function yearScoreText(value) {
  return value === null || value === undefined ? "-" : String(Math.round(Number(value)));
}

function submitStatusBadge(isSubmitted) {
  return isSubmitted
    ? `<span class="text-[11px] text-green-600 font-medium"><i class="fa-solid fa-circle-check mr-1"></i>ส่งแล้ว</span>`
    : `<span class="text-[11px] text-gray-400"><i class="fa-regular fa-circle mr-1"></i>ยังไม่ส่ง</span>`;
}

function renderStudentReport(data, userId, classId, studentId) {
  // กิจกรรมพัฒนาผู้เรียน: ประเมินรายปีเป็น ผ/มผ โดยนายทะเบียน ไม่มีคะแนน/ภาคเรียน จึงโชว์แค่ช่อง "ผลการเรียน" ช่องอื่นเป็น "-" ล้วน — 26 ก.ย. 2569
  const rowsHtml = data.subjects.length
    ? data.subjects
        .map((s) => {
          const isActivity = s.evaluationType === "ผ่าน-ไม่ผ่าน (ผ/มผ)";
          return `
    <tr class="border-b border-gray-100">
      <td class="px-4 py-3">
        <div class="font-medium text-wsecondary">${s.subjectId} ${s.subjectName}</div>
        ${s.teacherName ? `<div class="text-xs text-gray-400 mt-0.5">${s.teacherName}</div>` : ""}
      </td>
      <td class="px-4 py-3 text-center text-gray-600">${s.credit}</td>
      <td class="px-4 py-3 text-center">
        ${
          isActivity
            ? `<div>-</div>`
            : `<div>${scoreText(s.semester1Total100)}</div><div class="mt-0.5">${submitStatusBadge(s.isSubmittedSem1)}</div>`
        }
      </td>
      <td class="px-4 py-3 text-center">
        ${
          isActivity
            ? `<div>-</div>`
            : `<div>${scoreText(s.semester2Total100)}</div><div class="mt-0.5">${submitStatusBadge(s.isSubmittedSem2)}</div>`
        }
      </td>
      <td class="px-4 py-3 text-center text-gray-600">${isActivity ? "-" : yearScoreText(s.yearScore100)}</td>
      <td class="px-4 py-3 text-center font-medium text-wsecondary">${
        isActivity ? s.activityResult || "-" : s.gradePoint !== null ? s.gradePoint.toFixed(1) : "-"
      }</td>
    </tr>`;
        })
        .join("")
    : `<tr><td colspan="6" class="text-center text-gray-400 py-6">ยังไม่มีรายวิชาที่มอบหมายให้ห้องนี้ในปีการศึกษานี้</td></tr>`;

  document.getElementById("reportContent").innerHTML = `
    <div class="bg-white rounded-xl shadow p-5 mb-4">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div class="text-sm text-gray-600">
          <div><span class="text-gray-400">ปีการศึกษา:</span> <span class="font-medium text-gray-700">${data.academicYearLabel}</span></div>
          <div><span class="text-gray-400">ห้องเรียน:</span> <span class="font-medium text-gray-700">${data.classLabel}</span></div>
          <div><span class="text-gray-400">นักเรียน:</span> <span class="font-medium text-gray-700">เลขที่ ${data.student.studentNumber} - ${data.student.fullName} (${data.student.studentId})</span></div>
        </div>
        <div class="flex items-center gap-3">
          <div class="text-right">
            <p class="text-xs text-gray-400">เกรดเฉลี่ย (GPAX)</p>
            <p class="text-xl font-bold text-wsecondary">${data.gpax !== null ? data.gpax.toFixed(2) : "-"}</p>
          </div>
          <button id="printStudentBtn"
                  class="px-4 py-2.5 text-sm font-medium text-white bg-wprimary hover:bg-wprimary-dark rounded-lg whitespace-nowrap">
            <i class="fa-solid fa-file-pdf mr-1.5"></i>ออกรายงาน (PDF)
          </button>
        </div>
      </div>
    </div>

    <div class="bg-white rounded-xl shadow overflow-hidden">
      <div class="overflow-x-auto">
        <table class="w-full text-sm">
          <thead class="bg-gray-50 text-gray-500 text-xs uppercase">
            <tr>
              <th class="px-4 py-3 text-left">รายวิชา</th>
              <th class="px-4 py-3 text-center">หน่วยกิต</th>
              <th class="px-4 py-3 text-center">ภาคเรียนที่ 1</th>
              <th class="px-4 py-3 text-center">ภาคเรียนที่ 2</th>
              <th class="px-4 py-3 text-center">รวมทั้งปี</th>
              <th class="px-4 py-3 text-center">ผลการเรียน</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
          <tfoot class="bg-gray-50 border-t border-gray-200">
            <tr>
              <td class="px-4 py-3 text-right font-medium text-gray-600" colspan="2">คิดเป็นร้อยละ</td>
              <td class="px-4 py-3 text-center font-bold text-wsecondary">${percentText(data.percent && data.percent.sem1)}</td>
              <td class="px-4 py-3 text-center font-bold text-wsecondary">${percentText(data.percent && data.percent.sem2)}</td>
              <td class="px-4 py-3 text-center font-bold text-wsecondary">${percentText(data.percent && data.percent.year)}</td>
              <td class="px-4 py-3"></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>`;

  document.getElementById("printStudentBtn").addEventListener("click", function () {
    generateStudentReport(userId, classId, studentId);
  });
}
