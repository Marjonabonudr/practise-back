// Test yordamchilari: serverni ichkarida (ephemeral port) ishga tushirib, haqiqiy HTTP so'rovlari yuboradi
const http = require('http');
const bcrypt = require('bcryptjs');
const { prepare, createApp } = require('../app');
const { User } = require('../models');
const H = require('../utils/helpers');

let server, base;
const boot = async () => {
  await prepare();
  server = http.createServer(createApp());
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}/api`;
};
const stop = async () => { await new Promise((r) => server.close(r)); };

const call = async (method, path, body, token) => {
  const r = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body == null ? undefined : JSON.stringify(body) });
  const buf = Buffer.from(await r.arrayBuffer());
  const text = buf.toString('utf8');
  let j = null; try { j = JSON.parse(text); } catch { /* csv */ }
  return { s: r.status, j, text, bom: buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF, headers: r.headers };
};
const uniq = () => Math.random().toString(36).slice(2, 8);
const PASS = 'Parol12345';
const login = async (email, password = PASS) => (await call('POST', '/users/login', { email, password })).j?.token;

const makeCoordinator = async () => {
  const email = `coord_${uniq()}@test.uz`;
  await User.create({ email, password: await bcrypt.hash(PASS, 10), role: 'coordinator', status: 'active', fullName: 'Test Koordinator' });
  return { email, token: await login(email) };
};
const tokenOf = (link) => new URL(link).searchParams.get('token');

// kompaniya + mentor + o'quvchi + amaliyotchi akkaunti
const makeCompany = async (c, name = 'Kompaniya') => (await call('POST', '/companies', { name: `${name} ${uniq()}`, field: 'IT', address: 'Toshkent', contact: '+998901112233' }, c.token)).j.data;
const makeMentor = async (c, company) => {
  const email = `mentor_${uniq()}@test.uz`;
  const inv = await call('POST', '/users/invite', { role: 'mentor', companyId: company.id, fullName: 'Mentor Test', email }, c.token);
  await call('POST', '/users/register', { token: tokenOf(inv.j.data.inviteLink), password: PASS });
  const token = await login(email);
  return { email, token, id: (await call('GET', '/users/me', null, token)).j.data.id };
};
const makeStudent = async (c, withAccount = false) => {
  const email = `student_${uniq()}@test.uz`;
  const s = (await call('POST', '/students', { fullName: `Talaba ${uniq()}`, email, phone: '+998901234567', field: 'Backend', group: 'N-1' }, c.token)).j.data;
  if (!withAccount) return { ...s, email };
  const inv = await call('POST', '/users/invite', { role: 'intern', studentId: s.id }, c.token);
  await call('POST', '/users/register', { token: tokenOf(inv.j.data.inviteLink), password: PASS });
  return { ...s, email, token: await login(email) };
};
// 8 haftalik, 5 kun/hafta, kuniga 4 soat = 160 soat; 4 hafta oldin boshlangan
const period = () => {
  const start = H.addDays(H.mondayOf(H.todayStr()), -28);
  return { startDate: start, endDate: H.addDays(start, 55) };
};
const makePlacement = async (c, student, company, mentor, extra = {}) => {
  const r = await call('POST', '/placements', { studentId: student.id, companyId: company.id, mentorId: mentor.id, ...period(), workDays: [1, 2, 3, 4, 5], dailyHours: 4, goals: ['Birinchi natija', 'Ikkinchi natija', 'Uchinchi natija'], ...extra }, c.token);
  if (r.s !== 201) throw new Error('placement: ' + JSON.stringify(r.j));
  let p = r.j.data;
  const st = await call('PUT', `/placements/${p.id}/status`, { status: 'ongoing', version: p.version }, c.token);
  return st.j.data;
};
const weekdays = (from, n) => { const out = []; for (let d = from; out.length < n; d = H.addDays(d, 1)) if (H.weekday(d) <= 5) out.push(d); return out; };

module.exports = { boot, stop, call, uniq, PASS, login, makeCoordinator, tokenOf, makeCompany, makeMentor, makeStudent, makePlacement, period, weekdays, H };
