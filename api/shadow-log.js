// W-Score ทางด่วน (ระยะ 2.3): บันทึกผลเทียบเงา (ตรง/ไม่ตรง) — เฉพาะผู้ที่เข้าสู่ระบบอยู่
module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).end();
  let b = req.body;
  if (typeof b === "string") {
    try { b = JSON.parse(b); } catch (e) { b = {}; }
  }
  b = b || {};
  const url = String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = String(process.env.SUPABASE_SECRET_KEY || "").trim();
  if (!url || !key) return res.status(200).json({ ok: false });
  const h = { apikey: key, "Content-Type": "application/json" };
  try {
    const s = await fetch(url + "/rest/v1/rpc/ws_session", { method: "POST", headers: h, body: JSON.stringify({ p_token: String(b.token || "") }) }).then((r) => r.json());
    if (!s || !s.userId) return res.status(200).json({ ok: false });
    await fetch(url + "/rest/v1/_ShadowLog", {
      method: "POST",
      headers: Object.assign({ Prefer: "return=minimal" }, h),
      body: JSON.stringify([{
        action: String(b.action || "").slice(0, 60),
        user_id: String(s.userId),
        role: String(b.role || "").slice(0, 40),
        equal: b.equal === true,
        ms_fast: Number(b.ms_fast) || null,
        ms_gas: Number(b.ms_gas) || null,
        diff: String(b.diff || "").slice(0, 2000),
      }]),
    });
    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(200).json({ ok: false });
  }
};
