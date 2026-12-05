// Oddiy yuk sinovi (qo'shimcha kutubxonasiz): asosiy sahifalar so'rovlari kechikishini o'lchaydi.
// TZ 7: sinov hajmi 1000 o'quvchi/100 kompaniya; maqsad — 95% asosiy sahifa 2 soniyadan tez.
//   BASE=http://localhost:3000/api EMAIL=koordinator@... PASSWORD=... node scripts/loadTest.js [parallel=20] [takror=15]
const BASE = process.env.BASE || 'http://localhost:3000/api';
const par = Number(process.argv[2] || 20), rounds = Number(process.argv[3] || 15);
const j = async (m, p, b, t) => { const r = await fetch(BASE + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: `Bearer ${t}` } : {}) }, body: b ? JSON.stringify(b) : undefined }); await r.arrayBuffer(); return r; };
(async () => {
  const lr = await fetch(BASE + '/users/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: process.env.EMAIL, password: process.env.PASSWORD }) });
  const token = (await lr.json()).token; if (!token) { console.error('Login muvaffaqiyatsiz'); process.exit(1); }
  const targets = ['/dashboard/stats', '/dashboard/table?limit=50', '/dashboard/table?limit=25&status=ongoing', '/students?limit=50', '/companies?limit=100', '/dashboard/export', '/placements?limit=50', '/notifications', '/action-items?limit=50'];
  const all = [];
  for (const path of targets) {
    const ts = [];
    for (let r = 0; r < rounds; r++) {
      await Promise.all(Array.from({ length: par }, async () => { const t0 = performance.now(); const res = await j('GET', path, null, token); ts.push({ ms: performance.now() - t0, ok: res.status === 200 }); }));
    }
    ts.sort((a, b) => a.ms - b.ms);
    const p = (q) => ts[Math.min(ts.length - 1, Math.floor(ts.length * q))].ms;
    all.push(...ts);
    console.log(`${path.padEnd(42)} n=${ts.length} xato=${ts.filter((x) => !x.ok).length} p50=${p(0.5).toFixed(0)}ms p95=${p(0.95).toFixed(0)}ms max=${ts[ts.length - 1].ms.toFixed(0)}ms`);
  }
  all.sort((a, b) => a.ms - b.ms);
  const under = all.filter((x) => x.ms < 2000).length / all.length;
  console.log(`\nUMUMIY: ${all.length} so'rov, 2 soniyadan tez: ${(under * 100).toFixed(1)}% (maqsad ≥95%)`);
})();
