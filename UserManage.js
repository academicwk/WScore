/**
 * ===== จัดการผู้ใช้งาน (สำหรับนายทะเบียน) — 20 ธ.ค. 2569 =====
 * action: getUsersManagePage (อ่านอย่างเดียว), addUserManaged, updateUserManaged, setUserPassword
 * ไม่มีการลบผู้ใช้ — ใช้ "ระงับบัญชี" (Status = Inactive) แทน เพื่อไม่ให้ข้อมูลการสอน/คะแนนที่อ้างอิงผู้ใช้เสียหาย
 * กติกาความปลอดภัย:
 *  - ไม่ส่ง Password และ ProfileImageURL (รูปขนาดใหญ่) ออกไปที่หน้าเว็บ
 *  - แก้เฉพาะคอลัมน์ที่เกี่ยวข้อง (ไม่แตะรูปโปรไฟล์/คอลัมน์อื่น)
 *  - ห้ามระงับบัญชี/ถอดบทบาทนายทะเบียนของตัวเอง และต้องเหลือนายทะเบียนที่ใช้งานได้อย่างน้อย 1 คนเสมอ
 *  - ระงับบัญชีหรือเปลี่ยนรหัสผ่าน -> ล้างเซสชันเดิมของผู้ใช้นั้นทันที
 */
const UM_ROLE_TYPES = ["SUBJECT_TEACHER", "HOMEROOM_TEACHER", "REGISTRAR", "ASSISTANT_REGISTRAR", "DIRECTOR"];
const UM_ROLE_LABELS = {
  SUBJECT_TEACHER: "ครูประจำวิชา",
  HOMEROOM_TEACHER: "ครูประจำชั้น",
  REGISTRAR: "นายทะเบียน",
  ASSISTANT_REGISTRAR: "ผู้ช่วยนายทะเบียน",
  DIRECTOR: "ผู้อำนวยการ",
};

function um_str(v) {
  return v === undefined || v === null ? "" : String(v).trim();
}

function um_date(v) {
  if (v instanceof Date) return Utilities.formatDate(v, "Asia/Bangkok", "yyyy-MM-dd");
  return um_str(v);
}

function um_today() {
  return Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd");
}

function um_isTrue(v) {
  return v === true || String(v).toUpperCase() === "TRUE";
}

function um_headerIndex(sheet) {
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const idx = {};
  headers.forEach((h, i) => (idx[String(h).trim()] = i));
  return { headers: headers, idx: idx };
}

/** นับงานที่ผูกกับผู้ใช้ (ใช้เตือนก่อนถอดบทบาทครู) */
function um_usageOf(userId) {
  const uid = String(userId);
  const assignments = getCachedSheetData("TeachingAssignments", 120).filter((a) => String(a.TeacherUserID) === uid).length;
  const homeroom = getCachedSheetData("Classes", 60).filter(
    (c) => String(c.HomeroomTeacherUserID) === uid || String(c.HomeroomTeacherUserID2) === uid
  ).length;
  return { assignments: assignments, homeroomClasses: homeroom };
}

function handleGetUsersManagePage() {
  const users = getSheetData("Users");
  const roles = getSheetData("UserRoles");
  const rolesByUser = {};
  roles.forEach((r) => {
    const k = String(r.UserID).trim();
    (rolesByUser[k] = rolesByUser[k] || []).push({ roleType: r.RoleType, isDefault: um_isTrue(r.IsDefaultLanding) });
  });
  const assignCount = {};
  getCachedSheetData("TeachingAssignments", 120).forEach((a) => {
    const k = String(a.TeacherUserID);
    assignCount[k] = (assignCount[k] || 0) + 1;
  });
  const homeroomCount = {};
  getCachedSheetData("Classes", 60).forEach((c) => {
    [c.HomeroomTeacherUserID, c.HomeroomTeacherUserID2].forEach((id) => {
      if (id) homeroomCount[String(id)] = (homeroomCount[String(id)] || 0) + 1;
    });
  });

  const data = users.map((u) => {
    const uid = String(u.UserID).trim();
    return {
      userId: uid,
      username: um_str(u.Username),
      fullName: um_str(u.FullName),
      position: um_str(u.Position),
      status: um_str(u.Status) === "Active" ? "Active" : "Inactive",
      createdDate: um_date(u.CreatedDate),
      updatedDate: um_date(u.UpdatedDate),
      hasPhoto: !!um_str(u.ProfileImageURL),
      roles: rolesByUser[uid] || [],
      assignmentCount: assignCount[uid] || 0,
      homeroomClassCount: homeroomCount[uid] || 0,
    };
  });
  return { status: "success", data: { users: data } };
}

/** ตรวจข้อมูลที่ส่งมา คืน { error } หรือ { value } */
function um_validateInput(body, isNew) {
  const username = um_str(body.username);
  const fullName = um_str(body.fullName);
  const position = um_str(body.position);
  const status = um_str(body.status) || "Active";

  if (username.length < 3 || username.length > 50 || /\s/.test(username)) {
    return { error: "ชื่อผู้ใช้ต้องยาว 3-50 ตัวอักษร และห้ามมีช่องว่าง" };
  }
  if (!fullName) return { error: "กรุณากรอกชื่อ-นามสกุล" };
  if (fullName.length > 150 || position.length > 150) return { error: "ชื่อหรือตำแหน่งยาวเกินไป" };
  if (status !== "Active" && status !== "Inactive") return { error: "สถานะไม่ถูกต้อง" };

  const rolesIn = Array.isArray(body.roles) ? body.roles : [];
  const roles = [];
  for (let i = 0; i < rolesIn.length; i++) {
    const r = um_str(rolesIn[i]);
    if (UM_ROLE_TYPES.indexOf(r) === -1) return { error: "บทบาทไม่ถูกต้อง: " + r };
    if (roles.indexOf(r) === -1) roles.push(r);
  }
  if (roles.length === 0) return { error: "กรุณาเลือกบทบาทอย่างน้อย 1 บทบาท" };
  let defaultRole = um_str(body.defaultRole);
  if (roles.indexOf(defaultRole) === -1) defaultRole = roles[0];

  const value = { username: username, fullName: fullName, position: position, status: status, roles: roles, defaultRole: defaultRole };
  if (isNew) {
    const pw = um_str(body.password);
    if (pw.length < 6 || pw.length > 50) return { error: "รหัสผ่านต้องยาว 6-50 ตัวอักษร" };
    value.password = pw;
  }
  return { value: value };
}

function um_nextUserId(users) {
  let max = 0;
  users.forEach((u) => {
    const m = String(u.UserID).trim().match(/^WC(\d+)$/);
    if (m) max = Math.max(max, Number(m[1]));
  });
  return "WC" + String(max + 1).padStart(3, "0");
}

function um_nextRoleNumber(rolesData) {
  let max = 0;
  rolesData.forEach((r) => {
    const m = String(r.RoleID).trim().match(/^R(\d+)$/);
    if (m) max = Math.max(max, Number(m[1]));
  });
  return max;
}

/** ลบเซสชันทั้งหมดของผู้ใช้ (ทั้งแคชและชีต) ทำให้ต้องเข้าสู่ระบบใหม่ทันที */
function um_revokeSessions(userId) {
  const sheet = SS.getSheetByName("Sessions");
  if (!sheet || sheet.getLastRow() < 2) return 0;
  const values = sheet.getDataRange().getValues();
  const h = values[0].map((x) => String(x).trim());
  const tokenCol = h.indexOf("SessionToken");
  const userCol = h.indexOf("UserID");
  if (tokenCol === -1 || userCol === -1) return 0;
  const cache = CacheService.getScriptCache();
  const rows = [];
  for (let i = 1; i < values.length; i++) {
    if (String(values[i][userCol]).trim() === String(userId).trim()) {
      cache.remove("session_" + values[i][tokenCol]);
      rows.push(i + 1);
    }
  }
  if (rows.length > 0) deleteSheetRowsDescending(sheet, rows);
  return rows.length;
}

function um_clearUserCaches(userId) {
  const cache = CacheService.getScriptCache();
  cache.remove("roles_" + userId);
  cache.remove("dashboard_SUBJECT_TEACHER_" + userId);
  cache.remove("classesPageData");
  invalidateSheetCache("Users");
  invalidateSheetCache("UserRoles");
}

/** จำนวนนายทะเบียนที่ใช้งานได้ หลังสมมติให้ userId มีสถานะ/บทบาทตามที่กำหนด */
function um_countActiveRegistrars(users, rolesData, overrideUserId, overrideActive, overrideRoles) {
  const registrars = {};
  rolesData.forEach((r) => {
    if (String(r.RoleType).trim() === "REGISTRAR") registrars[String(r.UserID).trim()] = true;
  });
  if (overrideUserId) {
    if (overrideRoles.indexOf("REGISTRAR") !== -1) registrars[overrideUserId] = true;
    else delete registrars[overrideUserId];
  }
  return users.filter((u) => {
    const id = String(u.UserID).trim();
    if (!registrars[id]) return false;
    const active = overrideUserId && id === overrideUserId ? overrideActive : um_str(u.Status) === "Active";
    return active;
  }).length;
}

function handleAddUserManaged(body) {
  const v = um_validateInput(body, true);
  if (v.error) return { status: "error", message: v.error };
  const d = v.value;

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  }
  try {
    const users = getSheetData("Users");
    if (users.some((u) => um_str(u.Username) === d.username)) {
      return { status: "error", message: "มีชื่อผู้ใช้นี้ในระบบแล้ว" };
    }
    const userId = um_nextUserId(users);

    const uSheet = SS.getSheetByName("Users");
    const uh = um_headerIndex(uSheet);
    ["UserID", "Username", "Password", "FullName", "Position", "ProfileImageURL", "Status", "CreatedDate", "UpdatedDate"].forEach((c) => {
      if (uh.idx[c] === undefined) throw new Error("ไม่พบคอลัมน์ " + c + " ในชีต Users");
    });
    const row = new Array(uh.headers.length).fill("");
    const today = um_today();
    row[uh.idx.UserID] = userId;
    row[uh.idx.Username] = d.username;
    row[uh.idx.Password] = d.password;
    row[uh.idx.FullName] = d.fullName;
    row[uh.idx.Position] = d.position;
    row[uh.idx.Status] = d.status;
    row[uh.idx.CreatedDate] = today;
    row[uh.idx.UpdatedDate] = today;
    const newRow = uSheet.getLastRow() + 1;
    // ชื่อผู้ใช้/รหัสผ่านเป็นข้อความเสมอ (กันเลขบัตร/รหัสที่ขึ้นต้นด้วย 0 ถูกแปลงเป็นตัวเลข)
    uSheet.getRange(newRow, uh.idx.Username + 1).setNumberFormat("@");
    uSheet.getRange(newRow, uh.idx.Password + 1).setNumberFormat("@");
    uSheet.getRange(newRow, 1, 1, uh.headers.length).setValues([row]);

    const rSheet = SS.getSheetByName("UserRoles");
    const rh = um_headerIndex(rSheet);
    let n = um_nextRoleNumber(getSheetData("UserRoles"));
    const roleRows = d.roles.map((rt) => {
      n += 1;
      const r = new Array(rh.headers.length).fill("");
      r[rh.idx.RoleID] = "R" + String(n).padStart(4, "0");
      r[rh.idx.UserID] = userId;
      r[rh.idx.RoleType] = rt;
      r[rh.idx.IsDefaultLanding] = rt === d.defaultRole;
      return r;
    });
    rSheet.getRange(rSheet.getLastRow() + 1, 1, roleRows.length, rh.headers.length).setValues(roleRows);

    um_clearUserCaches(userId);
    Logger.log("[users] เพิ่มผู้ใช้ " + userId + " โดย " + body.userId);
    return { status: "success", message: "เพิ่มผู้ใช้งานเรียบร้อยแล้ว", data: { userId: userId } };
  } finally {
    lock.releaseLock();
  }
}

function handleUpdateUserManaged(body) {
  const userId = um_str(body.targetUserId);
  if (!userId) return { status: "error", message: "ไม่พบผู้ใช้ที่ต้องการแก้ไข" };
  const v = um_validateInput(body, false);
  if (v.error) return { status: "error", message: v.error };
  const d = v.value;
  const force = !!body.force;

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  }
  try {
    const users = getSheetData("Users");
    const target = users.find((u) => String(u.UserID).trim() === userId);
    if (!target) return { status: "error", message: "ไม่พบผู้ใช้คนนี้ในระบบ" };
    if (users.some((u) => String(u.UserID).trim() !== userId && um_str(u.Username) === d.username)) {
      return { status: "error", message: "มีชื่อผู้ใช้นี้ในระบบแล้ว" };
    }

    const rolesData = getSheetData("UserRoles");
    const oldRoles = rolesData.filter((r) => String(r.UserID).trim() === userId).map((r) => String(r.RoleType).trim());
    const isSelf = String(body.userId) === userId;
    const willBeActive = d.status === "Active";

    if (isSelf && !willBeActive) {
      return { status: "error", message: "ไม่สามารถระงับบัญชีของตัวเองได้" };
    }
    if (isSelf && oldRoles.indexOf("REGISTRAR") !== -1 && d.roles.indexOf("REGISTRAR") === -1) {
      return { status: "error", message: "ไม่สามารถถอดบทบาทนายทะเบียนของตัวเองได้" };
    }
    if (um_countActiveRegistrars(users, rolesData, userId, willBeActive, d.roles) < 1) {
      return { status: "error", message: "ต้องมีนายทะเบียนที่ใช้งานได้อย่างน้อย 1 คนในระบบ" };
    }

    // เตือนก่อนถอดบทบาทครูที่ยังมีงานผูกอยู่
    if (!force) {
      const usage = um_usageOf(userId);
      const warns = [];
      if (oldRoles.indexOf("SUBJECT_TEACHER") !== -1 && d.roles.indexOf("SUBJECT_TEACHER") === -1 && usage.assignments > 0) {
        warns.push("ถูกมอบหมายสอน " + usage.assignments + " รายการ");
      }
      if (oldRoles.indexOf("HOMEROOM_TEACHER") !== -1 && d.roles.indexOf("HOMEROOM_TEACHER") === -1 && usage.homeroomClasses > 0) {
        warns.push("เป็นครูประจำชั้น " + usage.homeroomClasses + " ห้อง");
      }
      if (warns.length > 0) {
        return {
          status: "confirm_required",
          message: "ผู้ใช้คนนี้" + warns.join(" และ ") + " การถอดบทบาทจะไม่ลบข้อมูลดังกล่าว แต่ผู้ใช้จะเข้าใช้งานส่วนนั้นไม่ได้ ต้องการดำเนินการต่อหรือไม่",
        };
      }
    }

    // --- แก้ชีต Users เฉพาะคอลัมน์ที่เกี่ยวข้อง ---
    const uSheet = SS.getSheetByName("Users");
    const rowIndex = findRowIndexByColumnValue("Users", "UserID", userId);
    if (rowIndex === -1) return { status: "error", message: "ไม่พบผู้ใช้คนนี้ในระบบ" };
    const uh = um_headerIndex(uSheet);
    const usernameCell = uSheet.getRange(rowIndex, uh.idx.Username + 1);
    usernameCell.setNumberFormat("@");
    usernameCell.setValue(d.username);
    uSheet.getRange(rowIndex, uh.idx.FullName + 1).setValue(d.fullName);
    uSheet.getRange(rowIndex, uh.idx.Position + 1).setValue(d.position);
    uSheet.getRange(rowIndex, uh.idx.Status + 1).setValue(d.status);
    uSheet.getRange(rowIndex, uh.idx.UpdatedDate + 1).setValue(um_today());

    // --- แก้บทบาท: ลบเฉพาะที่ถูกถอด เพิ่มเฉพาะที่เพิ่มใหม่ ปรับ IsDefaultLanding ที่เหลือ ---
    const rSheet = SS.getSheetByName("UserRoles");
    const rh = um_headerIndex(rSheet);
    const rValues = rSheet.getDataRange().getValues();
    const toDelete = [];
    const kept = {};
    for (let i = 1; i < rValues.length; i++) {
      if (String(rValues[i][rh.idx.UserID]).trim() !== userId) continue;
      const rt = String(rValues[i][rh.idx.RoleType]).trim();
      if (d.roles.indexOf(rt) === -1 || kept[rt]) {
        toDelete.push(i + 1);
      } else {
        kept[rt] = true;
        const wantDefault = rt === d.defaultRole;
        if (um_isTrue(rValues[i][rh.idx.IsDefaultLanding]) !== wantDefault) {
          rSheet.getRange(i + 1, rh.idx.IsDefaultLanding + 1).setValue(wantDefault);
        }
      }
    }
    if (toDelete.length > 0) deleteSheetRowsDescending(rSheet, toDelete);
    let n = um_nextRoleNumber(rolesData);
    const addRows = d.roles
      .filter((rt) => !kept[rt])
      .map((rt) => {
        n += 1;
        const r = new Array(rh.headers.length).fill("");
        r[rh.idx.RoleID] = "R" + String(n).padStart(4, "0");
        r[rh.idx.UserID] = userId;
        r[rh.idx.RoleType] = rt;
        r[rh.idx.IsDefaultLanding] = rt === d.defaultRole;
        return r;
      });
    if (addRows.length > 0) {
      rSheet.getRange(rSheet.getLastRow() + 1, 1, addRows.length, rh.headers.length).setValues(addRows);
    }

    let revoked = 0;
    const wasActive = um_str(target.Status) === "Active";
    if (wasActive && !willBeActive) revoked = um_revokeSessions(userId);

    um_clearUserCaches(userId);
    Logger.log("[users] แก้ผู้ใช้ " + userId + " โดย " + body.userId + (revoked ? " (ล้างเซสชัน " + revoked + ")" : ""));
    return { status: "success", message: "บันทึกข้อมูลผู้ใช้งานเรียบร้อยแล้ว" };
  } finally {
    lock.releaseLock();
  }
}

function handleSetUserPassword(body) {
  const userId = um_str(body.targetUserId);
  const pw = um_str(body.newPassword);
  if (!userId) return { status: "error", message: "ไม่พบผู้ใช้ที่ต้องการเปลี่ยนรหัสผ่าน" };
  if (pw.length < 6 || pw.length > 50) return { status: "error", message: "รหัสผ่านต้องยาว 6-50 ตัวอักษร" };

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    return { status: "error", message: "ขณะนี้มีผู้ใช้งานบันทึกข้อมูลพร้อมกันจำนวนมาก กรุณาลองใหม่อีกครั้ง" };
  }
  try {
    const rowIndex = findRowIndexByColumnValue("Users", "UserID", userId);
    if (rowIndex === -1) return { status: "error", message: "ไม่พบผู้ใช้คนนี้ในระบบ" };
    const uSheet = SS.getSheetByName("Users");
    const uh = um_headerIndex(uSheet);
    const pwCell = uSheet.getRange(rowIndex, uh.idx.Password + 1);
    pwCell.setNumberFormat("@");
    pwCell.setValue(pw);
    uSheet.getRange(rowIndex, uh.idx.UpdatedDate + 1).setValue(um_today());

    // ล้างเซสชันเดิม (ยกเว้นกรณีเปลี่ยนรหัสของตัวเอง เพื่อไม่ให้หลุดจากหน้าจอที่กำลังใช้)
    let revoked = 0;
    if (String(body.userId) !== userId) revoked = um_revokeSessions(userId);

    invalidateSheetCache("Users");
    Logger.log("[users] เปลี่ยนรหัสผ่านผู้ใช้ " + userId + " โดย " + body.userId + (revoked ? " (ล้างเซสชัน " + revoked + ")" : ""));
    return { status: "success", message: "ตั้งรหัสผ่านใหม่เรียบร้อยแล้ว" };
  } finally {
    lock.releaseLock();
  }
}
