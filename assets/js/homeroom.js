/**
 * W-Score : สรุปข้อมูลประจำชั้น (สำหรับครูประจำชั้น)
 * แสดงรายชื่อนักเรียนในห้องที่ตนเองเป็นครูประจำชั้น พร้อมเกรดเฉลี่ย (GPAX) และความคืบหน้าการส่งผลการเรียน
 */

let currentClasses = [];
let homeroomLoadSeq = 0; // ลำดับการโหลด ใช้ทิ้งผลของคำขอเก่าเมื่อเปลี่ยนห้องไปแล้ว (8 ต.ค. 2569)
let homeroomSelectedClassId = null;
let homeroomPrefetched = false;

document.addEventListener("DOMContentLoaded", function () {
  const userData = JSON.parse(sessionStorage.getItem("wscore_user") || "null");
  if (!userData) return;

  document.getElementById("classFilter").addEventListener("change", function () {
    loadHomeroomSummary(userData.userId, this.value);
  });

  loadHomeroomSummary(userData.userId, null);
  // รีเฟรชข้อมูลห้องที่เปิดอยู่เบื้องหลังเป็นระยะ (แสดงผลอย่างเดียว ไม่มีช่องกรอก)
  swrStartAutoRefresh(() => loadHomeroomSummary(userData.userId, homeroomSelectedClassId, true));
});

async function loadHomeroomSummary(userId, classId, background) {
  const isBackground = background === true;
  const content = document.getElementById("homeroomContent");
  const payload = { userId, classId };
  if (!isBackground) homeroomLoadSeq++;
  const seq = homeroomLoadSeq;

  // มีสำเนาในแคชจะแสดงทันที ไม่ต้องขึ้นข้อความกำลังโหลด
  if (!isBackground && !swrRead(swrKey("getHomeroomSummaryPageData", payload))) {
    content.innerHTML = `<div class="bg-white rounded-xl shadow p-6 text-center text-gray-400 text-sm">กำลังโหลดข้อมูล...</div>`;
  }

  await callApiSWR("getHomeroomSummaryPageData", payload, (result, meta) => {
    if (seq !== homeroomLoadSeq) return; // เปลี่ยนห้องไปแล้ว ทิ้งผลของคำขอนี้

    if (meta.fromCache) {
      if (isBackground) return;
      homeroomSelectedClassId = result.data.selectedClassId;
      renderHomeroomSummary(result.data);
      return;
    }

    if (meta.failed) {
      if (isBackground || meta.hadCache) return; // มีข้อมูลเดิมแสดงอยู่แล้ว เงียบไว้
      const msg = meta.offline ? "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ" : result.message;
      content.innerHTML = `<div class="bg-white rounded-xl shadow p-6 text-center text-red-500 text-sm">${msg}</div>`;
      return;
    }

    homeroomSelectedClassId = result.data.selectedClassId;
    // เก็บสำเนาซ้ำภายใต้รหัสห้องจริงด้วย (กรณีเปิดหน้าโดยไม่ระบุห้อง) ให้เลือกห้องนี้จาก dropdown แล้วขึ้นทันที
    if (result.data.selectedClassId) {
      swrSet("getHomeroomSummaryPageData", { userId, classId: result.data.selectedClassId }, result);
    }
    if (!(meta.hadCache && !meta.changed)) renderHomeroomSummary(result.data);

    // โหลดล่วงหน้าห้องอื่นที่ครูคนนี้เป็นครูประจำชั้น
    if (!homeroomPrefetched && Array.isArray(result.data.classOptions) && result.data.classOptions.length > 1) {
      homeroomPrefetched = true;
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

// "คิดเป็นร้อยละ" (เฉลี่ยธรรมดา ไม่ถ่วง) — null = ยังส่งผลไม่ครบทุกวิชา — 18 ธ.ค. 2569
function percentText(value) {
  return value === null || value === undefined ? "-" : Number(value).toFixed(2);
}

function gpaxBadgeClass(gpax) {
  if (gpax === null) return "bg-gray-100 text-gray-500";
  if (gpax >= 3) return "bg-wprimary-light text-wprimary";
  if (gpax >= 2) return "bg-amber-50 text-amber-600";
  return "bg-rose-50 text-rose-600";
}

function progressBadge(completed, total) {
  if (total === 0) {
    return `<span class="text-xs text-gray-400">ยังไม่มีรายวิชา</span>`;
  }
  if (completed === total) {
    return `<span class="text-xs font-medium px-2.5 py-1 rounded-full bg-wprimary-light text-wprimary"><i class="fa-solid fa-circle-check mr-1"></i>ครบทุกวิชา (${completed}/${total})</span>`;
  }
  if (completed === 0) {
    return `<span class="text-xs font-medium px-2.5 py-1 rounded-full bg-gray-100 text-gray-500">ยังไม่มีผลการเรียน (0/${total})</span>`;
  }
  return `<span class="text-xs font-medium px-2.5 py-1 rounded-full bg-amber-50 text-amber-600">รอผลการเรียน (${completed}/${total})</span>`;
}

function renderHomeroomSummary(data) {
  renderClassFilter(data);

  const content = document.getElementById("homeroomContent");

  if (data.classOptions.length === 0) {
    content.innerHTML = `
      <div class="bg-white rounded-xl shadow p-6 text-center text-gray-400 text-sm">
        <i class="fa-solid fa-circle-info mr-1"></i>คุณยังไม่ได้รับมอบหมายให้เป็นครูประจำชั้นห้องใดในปีการศึกษาปัจจุบัน
      </div>`;
    return;
  }

  const cardsHtml = data.cards
    .map(
      (c) => `
    <div class="bg-white rounded-xl shadow p-5 flex items-center gap-4">
      <div class="w-12 h-12 rounded-lg bg-wprimary-light text-wprimary flex items-center justify-center text-xl">
        <i class="fa-solid ${c.icon}"></i>
      </div>
      <div>
        <p class="text-xs text-gray-500">${c.label}</p>
        <p class="text-lg font-bold text-wsecondary">${c.value}</p>
      </div>
    </div>`
    )
    .join("");

  const rowsHtml = data.students.length
    ? data.students
        .map(
          (s) => `
    <tr class="border-b border-gray-100">
      <td class="px-4 py-3 text-center text-gray-600">${s.studentNumber}</td>
      <td class="px-4 py-3 font-medium text-wsecondary">${s.studentId}</td>
      <td class="px-4 py-3 text-gray-700">${s.fullName}${s.isActive === false ? `<span class="ml-2 text-[11px] font-medium px-2 py-0.5 rounded-full bg-gray-200 text-gray-600">${String(s.studentStatus || "ไม่ได้กำลังศึกษา").replace(/[<>&"]/g, "")}</span>` : ""}</td>
      <td class="px-4 py-3 text-center">
        <span class="text-xs font-medium px-2.5 py-1 rounded-full ${gpaxBadgeClass(s.gpax)}">${s.gpax !== null ? s.gpax.toFixed(2) : "-"}</span>
      </td>
      <td class="px-4 py-3 text-center text-gray-700">${percentText(s.percent && s.percent.sem1)}</td>
      <td class="px-4 py-3 text-center text-gray-700">${percentText(s.percent && s.percent.sem2)}</td>
      <td class="px-4 py-3 text-center text-gray-700">${percentText(s.percent && s.percent.year)}</td>
      <td class="px-4 py-3 text-center">${progressBadge(s.completedSubjects, s.totalSubjects)}</td>
    </tr>`
        )
        .join("")
    : `<tr><td colspan="8" class="text-center text-gray-400 py-6">ยังไม่มีนักเรียนในห้องนี้</td></tr>`;

  // แถวท้ายตาราง: ค่าเฉลี่ยทั้งห้อง (เฉพาะนักเรียนที่กำลังศึกษา) — 18 ธ.ค. 2569
  const avg = data.classAverage || { gpax: null, percent: {} };
  const avgPct = avg.percent || {};
  const footHtml = data.students.length
    ? `<tfoot class="bg-gray-50 border-t border-gray-200">
        <tr>
          <td class="px-4 py-3 text-right font-medium text-gray-600" colspan="3">เฉลี่ยทั้งห้อง</td>
          <td class="px-4 py-3 text-center font-bold text-wsecondary">${avg.gpax !== null && avg.gpax !== undefined ? Number(avg.gpax).toFixed(2) : "-"}</td>
          <td class="px-4 py-3 text-center font-bold text-wsecondary">${percentText(avgPct.sem1)}</td>
          <td class="px-4 py-3 text-center font-bold text-wsecondary">${percentText(avgPct.sem2)}</td>
          <td class="px-4 py-3 text-center font-bold text-wsecondary">${percentText(avgPct.year)}</td>
          <td class="px-4 py-3"></td>
        </tr>
      </tfoot>`
    : "";

  content.innerHTML = `
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
      ${cardsHtml}
    </div>

    <div class="bg-white rounded-xl shadow overflow-hidden">
      <div class="flex items-center justify-between gap-3 p-4 border-b border-gray-100">
        <h2 class="text-sm font-bold text-wsecondary">รายชื่อนักเรียนห้อง ${data.classLabel}</h2>
      </div>
      <div class="overflow-x-auto">
        <table class="w-full text-sm">
          <thead class="bg-gray-50 text-gray-500 text-xs uppercase">
            <tr>
              <th class="px-4 py-3 text-center w-16">เลขที่</th>
              <th class="px-4 py-3 text-left">รหัสนักเรียน</th>
              <th class="px-4 py-3 text-left">ชื่อ-นามสกุล</th>
              <th class="px-4 py-3 text-center">GPAX</th>
              <th class="px-4 py-3 text-center whitespace-nowrap">ร้อยละ ภาค 1</th>
              <th class="px-4 py-3 text-center whitespace-nowrap">ร้อยละ ภาค 2</th>
              <th class="px-4 py-3 text-center whitespace-nowrap">ร้อยละ ปลายปี</th>
              <th class="px-4 py-3 text-center">สถานะผลการเรียน</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
          ${footHtml}
        </table>
      </div>
    </div>`;
}
