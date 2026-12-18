// W-Score ระยะ 2.1 — ทดสอบการเชื่อมต่อและวัดความเร็ว Vercel -> Supabase (18 ธ.ค. 2569)
// คืนเฉพาะ "เวลา" และ "จำนวนแถว" ไม่คืนข้อมูลนักเรียน/ครูใดๆ
module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const url = String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = String(process.env.SUPABASE_SECRET_KEY || "").trim();
  if (!url || !key) {
    return res.status(500).json({ ok: false, error: "ยังไม่ได้ตั้ง Environment Variables: SUPABASE_URL / SUPABASE_SECRET_KEY" });
  }
  const headers = { apikey: key, "Content-Type": "application/json" };
  const timed = async (label, fn) => {
    const t = Date.now();
    try {
      const out = await fn();
      return { label, ms: Date.now() - t, ...out };
    } catch (e) {
      return { label, ms: Date.now() - t, error: String(e && e.message || e) };
    }
  };
  const results = [];
  // 1) เรียกฟังก์ชันเล็ก (ครั้งแรก = รวมเวลาเปิดการเชื่อมต่อ)
  results.push(await timed("ping#1 (cold)", async () => {
    const r = await fetch(url + "/rest/v1/rpc/ws_checksum", { method: "POST", headers, body: JSON.stringify({ p_table: "GradingPeriods", p_filter_col: null, p_filter_vals: null }) });
    const j = await r.json();
    return { status: r.status, rows: Array.isArray(j) && j[0] ? Number(j[0].n) : null };
  }));
  results.push(await timed("ping#2 (warm)", async () => {
    const r = await fetch(url + "/rest/v1/rpc/ws_checksum", { method: "POST", headers, body: JSON.stringify({ p_table: "GradingPeriods", p_filter_col: null, p_filter_vals: null }) });
    await r.text();
    return { status: r.status };
  }));
  // 2) คำขอขนาดจริง: คะแนนของห้องหนึ่ง (นับแถว ไม่ส่งข้อมูลกลับ)
  results.push(await timed("scores of 1 class", async () => {
    const r = await fetch(url + "/rest/v1/StudentScores?select=ScoreID,StudentID,ComponentID,SubComponentID,Score&ClassID=eq.C-P6-1-2569", { headers });
    const j = await r.json();
    return { status: r.status, rows: Array.isArray(j) ? j.length : null };
  }));
  res.status(200).json({ ok: results.every((x) => !x.error && x.status === 200), region: process.env.VERCEL_REGION || null, results });
};
