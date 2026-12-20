/**
 * W-Score : Global Layout (Header + Sidebar)
 * ใช้ร่วมกันทุกหน้ายกเว้นหน้า Login
 * ต้องโหลดไฟล์นี้หลัง theme.config.js และ menu.config.js เสมอ
 */

(function () {
  const userData = JSON.parse(sessionStorage.getItem("wscore_user") || "null");

  // ยังไม่ได้ Login -> เด้งกลับหน้า Login ทันที
  if (!userData) {
    window.location.href = "login.html";
    return;
  }

  const roles = userData.roles || [];
  let currentRole =
    sessionStorage.getItem("wscore_current_role") ||
    (roles[0] && roles[0].roleType) ||
    "";

  // ผู้ช่วยนายทะเบียนเข้าได้เฉพาะหน้าแรกและหน้าในเมนูที่ตนเห็น (กันพิมพ์ URL เข้าหน้าอื่น หลังบ้านก็ปฏิเสธสิทธิ์ซ้ำอีกชั้น) — 20 ธ.ค. 2569
  if (currentRole === "ASSISTANT_REGISTRAR") {
    const page = window.location.pathname.split("/").pop() || "dashboard.html";
    const allowedPages = ["dashboard.html"].concat(
      MENU_CONFIG.filter((m) => m.roles.includes("ASSISTANT_REGISTRAR")).map((m) => m.href)
    );
    if (allowedPages.indexOf(page) === -1) {
      window.location.replace("dashboard.html");
      return;
    }
  }

  let gradingCountdownTimer = null;

  document.addEventListener("DOMContentLoaded", function () {
    renderHeader();
    renderSidebar();
    bindEvents();
    initGradingCountdown();
  });

  function renderHeader() {
    const roleOptions = roles
      .map(
        (r) =>
          `<option value="${r.roleType}" ${r.roleType === currentRole ? "selected" : ""}>${ROLE_LABELS[r.roleType] || r.roleType}</option>`
      )
      .join("");

    const roleSwitcher =
      roles.length > 1
        ? `<select id="roleSwitcher" class="text-sm border border-gray-300 rounded-lg px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-wprimary/30">
             ${roleOptions}
           </select>`
        : `<span class="text-sm font-medium text-wsecondary bg-wprimary-light px-3 py-1.5 rounded-lg">
             ${ROLE_LABELS[currentRole] || currentRole}
           </span>`;

    document.getElementById("app-header").innerHTML = `
      <header class="fixed top-0 left-0 right-0 h-16 bg-white border-b border-gray-200 z-30 flex items-center justify-between gap-2 px-3 sm:px-4 lg:px-6">
        <div class="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          <button id="sidebarToggle" class="lg:hidden text-wsecondary text-xl shrink-0">
            <i class="fa-solid fa-bars"></i>
          </button>
          <img src="assets/img/logo.png" alt="W-Score" class="h-auto w-20 sm:w-24 xl:w-28 object-contain shrink-0">
          <span class="hidden md:block min-w-0 text-wsecondary font-bold leading-tight text-xs lg:text-sm 2xl:text-lg">
            <span class="block truncate">ระบบบริหารจัดการวัดและประเมินผลการเรียนรู้</span>
            <span class="block truncate">โรงเรียนเทศบาลวัดโขดทิมทาราม</span>
          </span>
        </div>
        <div class="flex items-center gap-2 sm:gap-3 xl:gap-4 shrink-0">
          <div id="gradingCountdown" class="hidden items-center gap-1.5 text-[11px] xl:text-xs font-medium px-2 xl:px-2.5 py-1.5 rounded-lg border border-gray-200 bg-gray-50 text-gray-500 whitespace-nowrap max-w-[140px] sm:max-w-[220px] xl:max-w-none overflow-hidden">
            <i class="fa-solid fa-clock shrink-0"></i>
            <span id="gradingCountdownText" class="truncate">-</span>
          </div>
          ${roleSwitcher}
          <span class="hidden lg:inline text-sm text-gray-600 max-w-[180px] truncate">
            <i class="fa-solid fa-user-circle mr-1"></i>${userData.fullName || userData.username}
          </span>
          <button id="logoutBtn" class="flex items-center gap-1.5 text-sm text-red-500 hover:text-red-600 font-medium px-2 py-1.5">
            <i class="fa-solid fa-right-from-bracket"></i>
            <span class="hidden sm:inline">ออกจากระบบ</span>
          </button>
        </div>
      </header>
    `;
  }

  function renderSidebar() {
    const currentPage = window.location.pathname.split("/").pop() || "dashboard.html";

    // เมนูที่มี homeroomLevels (ของครูประจำชั้น) จะแสดงเฉพาะเมื่อระดับชั้นที่ดูแล (userData.homeroomLevel) ตรงกับที่กำหนด — 5 ต.ค. 2569
    const homeroomLevel = userData.homeroomLevel || "";
    const items = MENU_CONFIG.filter(
      (item) => item.roles.includes(currentRole) && (!item.homeroomLevels || item.homeroomLevels.includes(homeroomLevel))
    );

    // บทบาทผู้อำนวยการสถานศึกษา: ไม่ต้องมีเมนู "หน้าหลัก" มีเมนูเดียวคือ "รายงานสรุปผู้บริหาร" (27 ก.ย. 2569)
    const homeLink =
      currentRole === "DIRECTOR"
        ? ""
        : `
      <a href="dashboard.html" class="flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm font-medium transition ${
        currentPage === "dashboard.html"
          ? "bg-wprimary-light text-wprimary"
          : "text-gray-600 hover:bg-gray-100"
      }">
        <i class="fa-solid fa-house w-5 text-center"></i>
        <span>หน้าหลัก</span>
      </a>`;

    // เมนูที่ไม่มี field "group" (roles อื่นที่มีเมนูน้อยอยู่แล้ว) แสดงแบบเดิม ไม่จัดกลุ่ม
    const linkHtml = (item) => `
      <a href="${item.href}" class="flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm font-medium transition ${
        currentPage === item.href
          ? "bg-wprimary-light text-wprimary"
          : "text-gray-600 hover:bg-gray-100"
      }">
        <i class="fa-solid ${item.icon} w-5 text-center"></i>
        <span>${item.label}</span>
      </a>`;

    const ungroupedItems = items.filter((item) => !item.group);
    const menuLinks = ungroupedItems.map(linkHtml).join("");

    // เมนูที่มี field "group" (เช่น ฝั่งนายทะเบียน) จัดเป็นกลุ่มพับ/กางได้ ลดความรกของเมนูที่มีจำนวนมาก (27 ก.ย. 2569)
    // เรียงลำดับกลุ่มตามลำดับที่กลุ่มปรากฏครั้งแรกใน MENU_CONFIG กลุ่มที่มีหน้าปัจจุบันอยู่จะกางไว้ให้อัตโนมัติ กลุ่มอื่นพับไว้ก่อน
    const groupNames = [];
    items.forEach((item) => {
      if (item.group && groupNames.indexOf(item.group) === -1) groupNames.push(item.group);
    });

    const groupedHtml = groupNames
      .map((groupName, idx) => {
        const groupItems = items.filter((item) => item.group === groupName);
        const isActiveGroup = groupItems.some((item) => item.href === currentPage);
        const groupId = "sidebarGroup" + idx;
        return `
        <div class="pt-1">
          <button type="button" class="sidebar-group-toggle w-full flex items-center justify-between gap-2 px-4 py-2 text-xs font-semibold text-gray-400 uppercase tracking-wide hover:text-gray-600" data-target="${groupId}">
            <span>${groupName}</span>
            <i class="fa-solid fa-chevron-down text-[10px] transition-transform ${isActiveGroup ? "" : "-rotate-90"}"></i>
          </button>
          <div id="${groupId}" class="space-y-1 ${isActiveGroup ? "" : "hidden"}">
            ${groupItems.map(linkHtml).join("")}
          </div>
        </div>`;
      })
      .join("");

    document.getElementById("app-sidebar").innerHTML = `
      <div id="sidebarOverlay" class="fixed inset-0 bg-black/40 z-30 hidden lg:hidden"></div>
      <aside id="sidebarPanel" class="fixed top-16 left-0 bottom-0 w-64 bg-white border-r border-gray-200 z-40 -translate-x-full lg:translate-x-0 transition-transform duration-200 overflow-y-auto">
        <nav class="p-3 space-y-1">
          ${homeLink}
          ${menuLinks}
          ${groupedHtml}
        </nav>
      </aside>
    `;

    // ผูก event เปิด/ปิดกลุ่มเมนู (ต้องผูกใหม่ทุกครั้งเพราะ innerHTML ถูกเขียนทับใหม่ด้านบน)
    document.querySelectorAll(".sidebar-group-toggle").forEach((btn) => {
      btn.addEventListener("click", function () {
        document.getElementById(this.dataset.target).classList.toggle("hidden");
        this.querySelector("i").classList.toggle("-rotate-90");
      });
    });
  }

  function bindEvents() {
    document.getElementById("logoutBtn").addEventListener("click", function () {
      Swal.fire({
        icon: "question",
        title: "ออกจากระบบ?",
        text: "คุณต้องการออกจากระบบใช่หรือไม่",
        showCancelButton: true,
        confirmButtonText: "ออกจากระบบ",
        cancelButtonText: "ยกเลิก",
        confirmButtonColor: "#d33",
      }).then((result) => {
        if (result.isConfirmed) {
          sessionStorage.removeItem("wscore_user");
          sessionStorage.removeItem("wscore_current_role");
          if (typeof clearAllApiCaches === "function") clearAllApiCaches(); // ล้างสำเนาข้อมูลคะแนนที่แคชไว้ในเบราว์เซอร์
          window.location.href = "login.html";
        }
      });
    });

    const roleSwitcher = document.getElementById("roleSwitcher");
    if (roleSwitcher) {
      roleSwitcher.addEventListener("change", function () {
        sessionStorage.setItem("wscore_current_role", this.value);
        // ผู้อำนวยการสถานศึกษาไม่มีเมนู "หน้าหลัก" แล้ว สลับมาบทบาทนี้เมื่อไหร่ให้พาไปหน้า "รายงานสรุปผู้บริหาร" ตรงๆ เลย (27 ก.ย. 2569)
        window.location.href = this.value === "DIRECTOR" ? "reports.html" : "dashboard.html";
      });
    }

    const sidebarToggle = document.getElementById("sidebarToggle");
    const sidebarPanel = document.getElementById("sidebarPanel");
    const sidebarOverlay = document.getElementById("sidebarOverlay");

    function openSidebar() {
      sidebarPanel.classList.remove("-translate-x-full");
      sidebarOverlay.classList.remove("hidden");
    }
    function closeSidebar() {
      sidebarPanel.classList.add("-translate-x-full");
      sidebarOverlay.classList.add("hidden");
    }

    sidebarToggle.addEventListener("click", openSidebar);
    sidebarOverlay.addEventListener("click", closeSidebar);
  }

  // ===== ตัวนับถอยหลังช่วงเวลาบันทึกคะแนน (แสดงด้านซ้ายของตัวเลือกบทบาท ให้ทุกบทบาทเห็นเสมอ) =====

  function initGradingCountdown() {
    fetchGradingPeriodStatus();
    // ดึงสถานะใหม่เป็นระยะ เผื่อนายทะเบียนเปลี่ยนช่วงเวลาระหว่างที่หน้านี้เปิดค้างไว้
    setInterval(fetchGradingPeriodStatus, 5 * 60 * 1000);
  }

  async function fetchGradingPeriodStatus() {
    try {
      const result = await callApiCached("getGradingPeriodStatus");
      if (result && result.status === "success") {
        applyGradingPeriodStatus(result.data);
      }
    } catch (err) {
      // เงียบไว้ ไม่ให้กระทบการใช้งานหลักถ้าดึงสถานะไม่สำเร็จ (เช่น เน็ตหลุดชั่วคราว)
    }
  }

  function applyGradingPeriodStatus(data) {
    if (gradingCountdownTimer) {
      clearInterval(gradingCountdownTimer);
      gradingCountdownTimer = null;
    }

    const el = document.getElementById("gradingCountdown");
    const textEl = document.getElementById("gradingCountdownText");
    if (!el || !textEl) return;

    const periods = data.periods || [];

    // 1) ถูก "บังคับเปิด" แบบไม่จำกัดเวลา (ปุ่มเปิด/ปิด) -> ไม่ต้องนับถอยหลัง โชว์ข้อความเปิดไม่จำกัดเวลาแทน
    const manualOpenPeriod = periods.find((p) => p.manualStatus === "OPEN");
    if (manualOpenPeriod) {
      textEl.textContent = `ภาคเรียนที่ ${manualOpenPeriod.semester} - เปิดไม่จำกัดเวลา`;
      setCountdownStyle(el, "open");
      return;
    }

    // 2) เปิดตามช่วงเวลาที่ตั้งไว้ปกติ (ไม่ได้ถูกบังคับเปิด) -> นับถอยหลัง real-time ถึงระดับวินาที
    const openPeriod = periods
      .filter((p) => p.isConfigured && p.isOpen && p.manualStatus !== "OPEN")
      .sort((a, b) => new Date(a.endDateTime) - new Date(b.endDateTime))[0];

    if (openPeriod) {
      setCountdownStyle(el, "open");
      const endMs = new Date(openPeriod.endDateTime).getTime();

      const tick = () => {
        const diff = endMs - Date.now();
        if (diff <= 0) {
          textEl.textContent = `ปิดบันทึกคะแนนภาคเรียนที่ ${openPeriod.semester} แล้ว`;
          setCountdownStyle(el, "closed");
          clearInterval(gradingCountdownTimer);
          gradingCountdownTimer = null;
          return;
        }
        textEl.textContent = `ภาคเรียนที่ ${openPeriod.semester} - เหลือเวลาอีก ${formatCountdown(diff)}`;
      };

      tick();
      gradingCountdownTimer = setInterval(tick, 1000);
      return;
    }

    // 3) ถูก "บังคับปิด" ทันที หรือหมดเวลาตามช่วงที่ตั้งไว้แล้ว -> โชว์ข้อความปิด
    const closedPeriod = periods.find((p) => p.manualStatus === "CLOSED" || (p.isConfigured && !p.isOpen));
    if (closedPeriod) {
      textEl.textContent = `ปิดบันทึกคะแนนภาคเรียนที่ ${closedPeriod.semester}`;
      setCountdownStyle(el, "closed");
      return;
    }

    // ไม่มีภาคเรียนใดถูกตั้งค่าเวลาไว้เลย -> ไม่ต้องรบกวนสายตา ซ่อนตัวนับถอยหลังไปเลย
    el.classList.remove("flex");
    el.classList.add("hidden");
  }

  function setCountdownStyle(el, state) {
    el.classList.remove("hidden");
    el.classList.add("flex");
    el.classList.remove(
      "border-gray-200", "bg-gray-50", "text-gray-500",
      "border-wprimary/30", "bg-wprimary-light", "text-wprimary",
      "border-red-200", "bg-red-50", "text-red-600"
    );
    // ตัวนับถอยหลังแสดงเป็นสีแดงเสมอ ทั้งตอนกำลังนับถอยหลัง (open) และตอนปิดไปแล้ว (closed)
    el.classList.add("border-red-200", "bg-red-50", "text-red-600");
  }

  function formatCountdown(diffMs) {
    const d = Math.floor(diffMs / 86400000);
    const h = Math.floor((diffMs % 86400000) / 3600000);
    const m = Math.floor((diffMs % 3600000) / 60000);
    const s = Math.floor((diffMs % 60000) / 1000);

    // แสดงครบทุกหน่วยเสมอ (วัน-ชั่วโมง-นาที-วินาที) นับถอยหลังแบบ real-time ถึงระดับวินาที
    return `${d} วัน ${h} ชั่วโมง ${m} นาที ${s} วินาที`;
  }
})();
