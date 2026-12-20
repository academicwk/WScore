/**
 * W-Score : จัดการผู้ใช้งาน (เฉพาะนายทะเบียน) — 20 ธ.ค. 2569
 * ไม่มีการลบผู้ใช้ ใช้ "ระงับบัญชี" แทน
 */

let allUsers = [];
let editingUserId = null; // null = เพิ่มใหม่
const ROLE_ORDER = ["REGISTRAR", "ASSISTANT_REGISTRAR", "DIRECTOR", "HOMEROOM_TEACHER", "SUBJECT_TEACHER"];
const ROLE_COLORS = {
  REGISTRAR: "bg-purple-100 text-purple-700",
  ASSISTANT_REGISTRAR: "bg-indigo-100 text-indigo-700",
  DIRECTOR: "bg-amber-100 text-amber-700",
  HOMEROOM_TEACHER: "bg-sky-100 text-sky-700",
  SUBJECT_TEACHER: "bg-green-100 text-green-700",
};

function esc(v) {
  return String(v === undefined || v === null ? "" : v)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function currentUserId() {
  try {
    return (JSON.parse(sessionStorage.getItem("wscore_user") || "null") || {}).userId || "";
  } catch (e) {
    return "";
  }
}

document.addEventListener("DOMContentLoaded", function () {
  // หน้านี้เฉพาะนายทะเบียน (หลังบ้านปฏิเสธสิทธิ์ซ้ำอีกชั้น)
  const role = sessionStorage.getItem("wscore_current_role") || "";
  const userData = JSON.parse(sessionStorage.getItem("wscore_user") || "null");
  const roles = ((userData && userData.roles) || []).map((r) => r.roleType);
  if (role !== "REGISTRAR" && !(role === "" && roles.indexOf("REGISTRAR") !== -1)) {
    window.location.replace("dashboard.html");
    return;
  }

  const roleFilter = document.getElementById("roleFilter");
  ROLE_ORDER.forEach((r) => {
    roleFilter.insertAdjacentHTML("beforeend", `<option value="${r}">${esc(ROLE_LABELS[r] || r)}</option>`);
  });
  document.getElementById("roleChecks").innerHTML = ROLE_ORDER.map(
    (r) => `<label class="flex items-center gap-2 text-sm border border-gray-200 rounded-lg px-3 py-2 cursor-pointer hover:bg-gray-50">
      <input type="checkbox" class="role-check" value="${r}"> <span>${esc(ROLE_LABELS[r] || r)}</span></label>`
  ).join("");

  document.getElementById("addUserBtn").addEventListener("click", () => openUserModal(null));
  document.getElementById("userForm").addEventListener("submit", handleSubmitUser);
  document.getElementById("genPasswordBtn").addEventListener("click", () => {
    document.getElementById("f-password").value = generatePassword();
  });
  document.getElementById("searchInput").addEventListener("input", renderUsers);
  roleFilter.addEventListener("change", renderUsers);
  document.getElementById("statusFilter").addEventListener("change", renderUsers);
  document.getElementById("roleChecks").addEventListener("change", refreshDefaultRoleOptions);

  loadUsers();
});

function generatePassword() {
  // ตัดตัวที่อ่านสับสน (0/O, 1/l/I)
  const chars = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const arr = new Uint32Array(8);
  crypto.getRandomValues(arr);
  return Array.from(arr, (n) => chars[n % chars.length]).join("");
}

async function loadUsers() {
  const tbody = document.getElementById("userTableBody");
  tbody.innerHTML = `<tr><td colspan="6" class="text-center text-gray-400 py-6">กำลังโหลดข้อมูล...</td></tr>`;
  try {
    const result = await callApi("getUsersManagePage");
    if (result.status !== "success") {
      tbody.innerHTML = `<tr><td colspan="6" class="text-center text-red-500 py-6">${esc(result.message)}</td></tr>`;
      return;
    }
    allUsers = result.data.users || [];
    renderSummary();
    renderUsers();
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center text-red-500 py-6">เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ</td></tr>`;
  }
}

function renderSummary() {
  const active = allUsers.filter((u) => u.status === "Active").length;
  const cards = [
    { label: "ผู้ใช้ทั้งหมด", value: allUsers.length, icon: "fa-users", color: "text-wprimary" },
    { label: "ใช้งานอยู่", value: active, icon: "fa-user-check", color: "text-green-600" },
    { label: "ระงับ", value: allUsers.length - active, icon: "fa-user-lock", color: "text-red-500" },
    {
      label: "นายทะเบียน/ผู้ช่วย",
      value: allUsers.filter((u) => u.roles.some((r) => r.roleType === "REGISTRAR" || r.roleType === "ASSISTANT_REGISTRAR")).length,
      icon: "fa-user-shield",
      color: "text-purple-600",
    },
  ];
  document.getElementById("summaryCards").innerHTML = cards
    .map(
      (c) => `<div class="bg-white rounded-xl shadow px-4 py-3 flex items-center gap-3">
        <i class="fa-solid ${c.icon} ${c.color} text-xl"></i>
        <div><div class="text-xs text-gray-500">${c.label}</div><div class="text-lg font-bold text-wsecondary">${c.value}</div></div></div>`
    )
    .join("");
}

function renderUsers() {
  const q = document.getElementById("searchInput").value.trim().toLowerCase();
  const rf = document.getElementById("roleFilter").value;
  const sf = document.getElementById("statusFilter").value;
  const list = allUsers.filter((u) => {
    if (rf && !u.roles.some((r) => r.roleType === rf)) return false;
    if (sf && u.status !== sf) return false;
    if (q && (u.fullName + " " + u.username + " " + u.position + " " + u.userId).toLowerCase().indexOf(q) === -1) return false;
    return true;
  });
  document.getElementById("countInfo").textContent = `แสดง ${list.length} จาก ${allUsers.length} คน`;
  const me = currentUserId();
  const tbody = document.getElementById("userTableBody");
  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center text-gray-400 py-6">ไม่พบผู้ใช้งาน</td></tr>`;
    return;
  }
  tbody.innerHTML = list
    .map((u) => {
      const roleChips = u.roles
        .slice()
        .sort((a, b) => ROLE_ORDER.indexOf(a.roleType) - ROLE_ORDER.indexOf(b.roleType))
        .map(
          (r) =>
            `<span class="inline-block text-xs px-2 py-0.5 rounded-full mr-1 mb-1 ${ROLE_COLORS[r.roleType] || "bg-gray-100 text-gray-600"}">${esc(ROLE_LABELS[r.roleType] || r.roleType)}${r.isDefault && u.roles.length > 1 ? ' <i class="fa-solid fa-house text-[10px]"></i>' : ""}</span>`
        )
        .join("");
      const badge =
        u.status === "Active"
          ? `<span class="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700">ใช้งานอยู่</span>`
          : `<span class="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-600">ระงับ</span>`;
      const isMe = u.userId === me;
      return `<tr class="border-t border-gray-100 ${u.status === "Active" ? "" : "bg-gray-50 text-gray-400"}">
        <td class="px-4 py-3 whitespace-nowrap">${esc(u.userId)}</td>
        <td class="px-4 py-3"><div class="font-medium text-gray-700">${esc(u.fullName)}${isMe ? ' <span class="text-xs text-wprimary">(คุณ)</span>' : ""}</div><div class="text-xs text-gray-400">${esc(u.position)}</div></td>
        <td class="px-4 py-3 whitespace-nowrap">${esc(u.username)}</td>
        <td class="px-4 py-3">${roleChips || '<span class="text-xs text-red-500">ยังไม่มีบทบาท</span>'}</td>
        <td class="px-4 py-3 text-center">${badge}</td>
        <td class="px-4 py-3 text-right whitespace-nowrap">
          <button class="text-wprimary hover:bg-green-50 rounded-lg px-2 py-1" title="แก้ไข" onclick="openUserModal('${esc(u.userId)}')"><i class="fa-solid fa-pen-to-square"></i></button>
          <button class="text-amber-600 hover:bg-amber-50 rounded-lg px-2 py-1" title="ตั้งรหัสผ่านใหม่" onclick="resetPassword('${esc(u.userId)}')"><i class="fa-solid fa-key"></i></button>
          ${
            isMe
              ? ""
              : `<button class="${u.status === "Active" ? "text-red-500 hover:bg-red-50" : "text-green-600 hover:bg-green-50"} rounded-lg px-2 py-1" title="${u.status === "Active" ? "ระงับบัญชี" : "เปิดใช้งานบัญชี"}" onclick="toggleStatus('${esc(u.userId)}')"><i class="fa-solid ${u.status === "Active" ? "fa-user-lock" : "fa-user-check"}"></i></button>`
          }
        </td></tr>`;
    })
    .join("");
}

function checkedRoles() {
  return Array.from(document.querySelectorAll(".role-check:checked")).map((c) => c.value);
}

function refreshDefaultRoleOptions(preferred) {
  const sel = document.getElementById("f-defaultRole");
  const roles = checkedRoles();
  const keep = typeof preferred === "string" ? preferred : sel.value;
  sel.innerHTML = roles.map((r) => `<option value="${r}">${esc(ROLE_LABELS[r] || r)}</option>`).join("");
  if (roles.indexOf(keep) !== -1) sel.value = keep;
}

function openUserModal(userId) {
  editingUserId = userId;
  const u = userId ? allUsers.find((x) => x.userId === userId) : null;
  document.getElementById("userModalTitle").innerHTML = u
    ? `<i class="fa-solid fa-user-pen text-wprimary mr-2"></i>แก้ไขผู้ใช้งาน ${esc(u.userId)}`
    : `<i class="fa-solid fa-user-plus text-wprimary mr-2"></i>เพิ่มผู้ใช้งานใหม่`;
  document.getElementById("f-fullName").value = u ? u.fullName : "";
  document.getElementById("f-position").value = u ? u.position : "";
  document.getElementById("f-username").value = u ? u.username : "";
  document.getElementById("f-password").value = u ? "" : generatePassword();
  document.getElementById("passwordRow").classList.toggle("hidden", !!u);
  document.getElementById("f-status").value = u ? u.status : "Active";
  const mine = u ? u.roles.map((r) => r.roleType) : [];
  document.querySelectorAll(".role-check").forEach((c) => (c.checked = mine.indexOf(c.value) !== -1));
  const def = u ? (u.roles.find((r) => r.isDefault) || {}).roleType || "" : "";
  refreshDefaultRoleOptions(def);
  document.getElementById("userModal").classList.remove("hidden");
}

function closeUserModal() {
  document.getElementById("userModal").classList.add("hidden");
}

async function handleSubmitUser(e) {
  e.preventDefault();
  const roles = checkedRoles();
  if (roles.length === 0) {
    Swal.fire({ icon: "warning", title: "กรุณาเลือกบทบาทอย่างน้อย 1 บทบาท", confirmButtonColor: "#268244" });
    return;
  }
  const payload = {
    username: document.getElementById("f-username").value.trim(),
    fullName: document.getElementById("f-fullName").value.trim(),
    position: document.getElementById("f-position").value.trim(),
    status: document.getElementById("f-status").value,
    roles: roles,
    defaultRole: document.getElementById("f-defaultRole").value,
  };
  let action = "addUserManaged";
  if (editingUserId) {
    action = "updateUserManaged";
    payload.targetUserId = editingUserId;
  } else {
    payload.password = document.getElementById("f-password").value.trim();
  }
  await submitUserAction(action, payload, !editingUserId ? payload.password : "");
}

async function submitUserAction(action, payload, passwordToShow) {
  try {
    let result = await callApi(action, payload);
    if (result.status === "confirm_required") {
      const c = await Swal.fire({
        icon: "warning",
        title: "ยืนยันการแก้ไข",
        text: result.message,
        showCancelButton: true,
        confirmButtonText: "ดำเนินการต่อ",
        cancelButtonText: "ยกเลิก",
        confirmButtonColor: "#268244",
      });
      if (!c.isConfirmed) return;
      result = await callApi(action, Object.assign({}, payload, { force: true }));
    }
    if (result.status === "success") {
      closeUserModal();
      if (passwordToShow) {
        await Swal.fire({
          icon: "success",
          title: "เพิ่มผู้ใช้งานสำเร็จ",
          html: `<div class="text-sm text-gray-600">ชื่อผู้ใช้: <b>${esc(payload.username)}</b><br>รหัสผ่านเริ่มต้น: <b>${esc(passwordToShow)}</b><br><span class="text-xs text-gray-400">กรุณาแจ้งผู้ใช้ — ระบบจะไม่แสดงรหัสนี้อีก</span></div>`,
          confirmButtonColor: "#268244",
        });
      } else {
        Swal.fire({ icon: "success", title: "บันทึกสำเร็จ", confirmButtonColor: "#268244", timer: 1200, showConfirmButton: false });
      }
      loadUsers();
    } else {
      Swal.fire({ icon: "error", title: "ไม่สำเร็จ", text: result.message, confirmButtonColor: "#268244" });
    }
  } catch (err) {
    Swal.fire({ icon: "error", title: "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ", confirmButtonColor: "#268244" });
  }
}

async function toggleStatus(userId) {
  const u = allUsers.find((x) => x.userId === userId);
  if (!u) return;
  const suspend = u.status === "Active";
  const c = await Swal.fire({
    icon: "question",
    title: suspend ? "ระงับบัญชีนี้?" : "เปิดใช้งานบัญชีนี้?",
    text: suspend
      ? `${u.fullName} จะเข้าสู่ระบบไม่ได้ และถูกออกจากระบบทันที (ข้อมูลการสอน/คะแนนยังอยู่ครบ เปิดใช้งานกลับได้)`
      : `${u.fullName} จะเข้าสู่ระบบได้อีกครั้ง`,
    showCancelButton: true,
    confirmButtonText: suspend ? "ระงับบัญชี" : "เปิดใช้งาน",
    cancelButtonText: "ยกเลิก",
    confirmButtonColor: suspend ? "#dc2626" : "#268244",
  });
  if (!c.isConfirmed) return;
  await submitUserAction("updateUserManaged", {
    targetUserId: u.userId,
    username: u.username,
    fullName: u.fullName,
    position: u.position,
    status: suspend ? "Inactive" : "Active",
    roles: u.roles.map((r) => r.roleType),
    defaultRole: (u.roles.find((r) => r.isDefault) || u.roles[0] || {}).roleType || "",
  }, "");
}

async function resetPassword(userId) {
  const u = allUsers.find((x) => x.userId === userId);
  if (!u) return;
  const suggested = generatePassword();
  const r = await Swal.fire({
    title: "ตั้งรหัสผ่านใหม่",
    html: `<div class="text-sm text-gray-600 mb-2">${esc(u.fullName)}</div>`,
    input: "text",
    inputValue: suggested,
    inputLabel: "รหัสผ่านใหม่ (อย่างน้อย 6 ตัวอักษร)",
    showCancelButton: true,
    confirmButtonText: "บันทึก",
    cancelButtonText: "ยกเลิก",
    confirmButtonColor: "#268244",
    inputValidator: (v) => (!v || v.trim().length < 6 ? "รหัสผ่านต้องยาวอย่างน้อย 6 ตัวอักษร" : null),
  });
  if (!r.isConfirmed) return;
  const pw = r.value.trim();
  try {
    const result = await callApi("setUserPassword", { targetUserId: userId, newPassword: pw });
    if (result.status === "success") {
      await Swal.fire({
        icon: "success",
        title: "ตั้งรหัสผ่านใหม่แล้ว",
        html: `<div class="text-sm text-gray-600">ชื่อผู้ใช้: <b>${esc(u.username)}</b><br>รหัสผ่านใหม่: <b>${esc(pw)}</b><br><span class="text-xs text-gray-400">กรุณาแจ้งผู้ใช้ — ระบบจะไม่แสดงรหัสนี้อีก</span></div>`,
        confirmButtonColor: "#268244",
      });
    } else {
      Swal.fire({ icon: "error", title: "ไม่สำเร็จ", text: result.message, confirmButtonColor: "#268244" });
    }
  } catch (err) {
    Swal.fire({ icon: "error", title: "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ", confirmButtonColor: "#268244" });
  }
}
