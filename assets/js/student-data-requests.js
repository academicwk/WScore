/**
 * W-Score : คำขอแก้ข้อมูลนักเรียน (นายทะเบียน) — 28 ธ.ค. 2569
 * อนุมัติ = เซิร์ฟเวอร์แก้ช่องนั้นในข้อมูลนักเรียนทันที
 */
(function () {
  const TABS = ["รออนุมัติ", "อนุมัติ", "ไม่อนุมัติ"];
  const MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
  let requests = [];
  let tab = TABS[0];
  let selected = new Set();

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s === undefined || s === null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  function show(field, v) {
    const m = field === "birthDate" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(v) : null;
    if (m) return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${Number(m[1]) + 543}`;
    if (field === "citizenId" && /^\d{13}$/.test(v)) return v.replace(/^(\d)(\d{4})(\d{5})(\d{2})(\d)$/, "$1-$2-$3-$4-$5");
    return v || "(ว่าง)";
  }
  function when(t) {
    const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}:\d{2})/.exec(t);
    return m ? `${Number(m[3])}/${Number(m[2])}/${Number(m[1]) + 543} ${m[4]} น.` : t;
  }
  const rows = () => {
    const list = requests.filter((r) => r.status === tab);
    return tab === TABS[0] ? list : list.sort((a, b) => b.reviewedAt.localeCompare(a.reviewedAt));
  };

  function render() {
    const list = rows();
    const pending = tab === TABS[0];
    $("tabs").innerHTML = TABS.map((t) => `<button type="button" data-tab="${t}" aria-pressed="${t === tab}" class="px-3 py-1.5 text-sm rounded-lg border ${t === tab ? "bg-wsecondary border-wsecondary text-white" : "bg-white border-gray-300 text-gray-600 hover:bg-gray-50"}">${t} <b>${requests.filter((r) => r.status === t).length}</b></button>`).join("");
    $("bulkBar").classList.toggle("hidden", !pending || !list.length);
    $("bulkBar").classList.toggle("flex", pending && list.length > 0);
    $("list").innerHTML = list.length
      ? list
          .map((r) => {
            const before = pending ? r.currentValue : r.oldValue;
            const changed = pending && r.currentValue !== r.oldValue ? `<p class="text-xs text-red-600 mt-1">ข้อมูลในระบบเปลี่ยนหลังส่งคำขอ (ตอนขอ: ${esc(show(r.field, r.oldValue))})</p>` : "";
            const foot = pending ? "" : ` | ${esc(r.status)}โดย ${esc(r.reviewedBy)} ${esc(when(r.reviewedAt))}${r.note ? " เหตุผล: " + esc(r.note) : ""}`;
            return `<label class="flex items-start gap-3 px-4 py-3 ${pending ? "cursor-pointer hover:bg-gray-50" : ""}">
              ${pending ? `<input type="checkbox" class="pick mt-1 w-4 h-4 accent-green-700 shrink-0" value="${esc(r.requestId)}" ${selected.has(r.requestId) ? "checked" : ""}>` : ""}
              <div class="min-w-0 flex-1">
                <p class="text-sm font-medium text-wsecondary">${esc(r.fullName)} <span class="text-xs font-normal text-gray-500">${esc(r.classLabel)} | ${esc(r.studentId)}</span></p>
                <p class="text-sm mt-1 break-words"><span class="text-gray-500">${esc(r.label)}:</span> <span class="line-through text-gray-400">${esc(show(r.field, before))}</span> <i class="fa-solid fa-arrow-right text-xs text-gray-400 mx-1"></i> <b class="text-green-700">${esc(show(r.field, r.newValue))}</b></p>
                ${changed}
                <p class="text-xs text-gray-400 mt-1">ขอโดย ${esc(r.requestedBy)} ${esc(when(r.requestedAt))}${foot}</p>
              </div>
            </label>`;
          })
          .join("")
      : `<p class="p-6 text-center text-sm text-gray-500">${pending ? "ไม่มีคำขอที่รออนุมัติ" : "ยังไม่มีรายการ"}</p>`;
    updateBar();
  }
  function updateBar() {
    const n = selected.size;
    $("approveBtn").innerHTML = `<i class="fa-solid fa-check mr-1"></i>อนุมัติ${n ? " " + n + " รายการ" : ""}`;
    $("rejectBtn").innerHTML = `<i class="fa-solid fa-xmark mr-1"></i>ไม่อนุมัติ${n ? " " + n + " รายการ" : ""}`;
    $("approveBtn").disabled = $("rejectBtn").disabled = !n;
    $("checkAll").checked = n > 0 && n === rows().length;
  }

  async function load() {
    $("list").innerHTML = '<p class="p-6 text-center text-sm text-gray-500"><i class="fa-solid fa-circle-notch fa-spin text-wprimary mr-1"></i>กำลังโหลดข้อมูล...</p>';
    try {
      const r = await callApi("getStudentDataRequests", {});
      if (r.status !== "success") {
        $("list").innerHTML = `<p class="p-6 text-center text-sm text-red-600">${esc(r.message)}</p>`;
        return;
      }
      requests = r.data.requests;
      selected = new Set();
      render();
    } catch (err) {
      $("list").innerHTML = '<p class="p-6 text-center text-sm text-red-600">เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ กรุณาโหลดหน้าใหม่</p>';
    }
  }

  async function review(decision) {
    const items = requests.filter((r) => selected.has(r.requestId)).map((r) => ({ requestId: r.requestId, seen: r.currentValue }));
    if (!items.length) return;
    const approve = decision === "approve";
    const ask = await Swal.fire({
      icon: "question",
      title: `${approve ? "อนุมัติ" : "ไม่อนุมัติ"} ${items.length} รายการ`,
      text: approve ? "ระบบจะแก้ข้อมูลนักเรียนในฐานข้อมูลทันที" : "ระบุเหตุผลให้ครูประจำชั้นทราบ",
      input: approve ? undefined : "text",
      inputValidator: approve ? undefined : (v) => (v.trim() ? undefined : "กรุณาระบุเหตุผล"),
      showCancelButton: true,
      confirmButtonText: approve ? "อนุมัติ" : "ไม่อนุมัติ",
      cancelButtonText: "ยกเลิก",
      confirmButtonColor: approve ? "#268244" : "#d33",
    });
    if (!ask.isConfirmed) return;
    try {
      const r = await callApi("reviewStudentDataRequests", { decision, items, note: approve ? "" : ask.value });
      if (typeof clearAllApiCaches === "function") clearAllApiCaches(); // หน้าอื่นต้องเห็นข้อมูลนักเรียนใหม่ทันที
      const ok = r.status === "success";
      await Swal.fire({ icon: ok ? "success" : "error", title: ok ? "เรียบร้อย" : "ไม่สำเร็จ", text: r.message, confirmButtonColor: "#268244" });
      load();
    } catch (err) {
      await Swal.fire({ icon: "error", title: "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ", text: "จะโหลดรายการใหม่เพื่อตรวจว่าบันทึกแล้วหรือไม่", confirmButtonColor: "#268244" });
      load();
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    $("tabs").addEventListener("click", (e) => {
      const b = e.target.closest("[data-tab]");
      if (!b) return;
      tab = b.dataset.tab;
      selected = new Set();
      render();
    });
    $("list").addEventListener("change", (e) => {
      if (!e.target.classList.contains("pick")) return;
      if (e.target.checked) selected.add(e.target.value);
      else selected.delete(e.target.value);
      updateBar();
    });
    $("checkAll").addEventListener("change", (e) => {
      selected = new Set(e.target.checked ? rows().map((r) => r.requestId) : []);
      render();
    });
    $("approveBtn").addEventListener("click", () => review("approve"));
    $("rejectBtn").addEventListener("click", () => review("reject"));
    load();
  });
})();
