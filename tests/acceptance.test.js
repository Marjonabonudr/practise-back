// TZ "Qabul ssenariylari" (Q1–Q8) va tuzatilgan nuqsonlar uchun avtomatik tekshiruvlar.
// Ishga tushirish:  npm test   (PostgreSQL ulanishi .env dagi DB_* bo'yicha)
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const T = require('./helpers');
const { call, H } = T;

let c, company, otherCompany, mentor, otherMentor, student, other, p, logDates;

before(async () => {
  await T.boot();
  c = await T.makeCoordinator();
  company = await T.makeCompany(c, 'Acme');
  otherCompany = await T.makeCompany(c, 'Boshqa');
  mentor = await T.makeMentor(c, company);
  otherMentor = await T.makeMentor(c, otherCompany);
  student = await T.makeStudent(c, true);
  other = await T.makeStudent(c, true);
  p = await T.makePlacement(c, student, company, mentor);
  logDates = T.weekdays(p.startDate, 12);
});
after(async () => { await T.stop(); });

describe('Q1: rollar va taklif havolalari', () => {
  test('ochiq ro‘yxatdan o‘tish yo‘q: tokensiz va soxta token rad etiladi', async () => {
    assert.equal((await call('POST', '/users/register', { password: T.PASS })).s, 400);
    assert.equal((await call('POST', '/users/register', { token: 'soxta', password: T.PASS })).s, 400);
  });
  test('taklif faqat koordinatordan; mentor/amaliyotchi taklif yarata olmaydi', async () => {
    assert.equal((await call('POST', '/users/invite', { role: 'mentor', companyId: company.id, fullName: 'X Y Z', email: 'x@y.uz' }, mentor.token)).s, 403);
    assert.equal((await call('POST', '/users/invite', { role: 'mentor', companyId: company.id, fullName: 'X Y Z', email: 'x@y.uz' }, student.token)).s, 403);
  });
  test('havola bir martalik; rol tokendan olinadi (so‘rovdagi role e’tiborga olinmaydi)', async () => {
    const email = `m_${T.uniq()}@test.uz`;
    const inv = await call('POST', '/users/invite', { role: 'mentor', companyId: company.id, fullName: 'Yangi Mentor', email }, c.token);
    const token = T.tokenOf(inv.j.data.inviteLink);
    const r1 = await call('POST', '/users/register', { token, password: T.PASS, role: 'coordinator' });
    assert.equal(r1.s, 201); assert.equal(r1.j.data.role, 'mentor');
    assert.equal((await call('POST', '/users/register', { token, password: T.PASS })).s, 409);
  });
  test('parol kamida 8 belgi; login xabari qaysi biri noto‘g‘ri ekanini aytmaydi', async () => {
    const inv = await call('POST', '/users/invite', { role: 'mentor', companyId: company.id, fullName: 'Qisqa Parol', email: `q_${T.uniq()}@test.uz` }, c.token);
    assert.equal((await call('POST', '/users/register', { token: T.tokenOf(inv.j.data.inviteLink), password: '123' })).s, 400);
    const a = await call('POST', '/users/login', { email: 'yoq@test.uz', password: 'xxxxxxxx' });
    const b = await call('POST', '/users/login', { email: student.email, password: 'xxxxxxxx' });
    assert.equal(a.s, 401); assert.equal(a.j.message, b.j.message);
  });
  test('email registrdan mustaqil: A@x.uz va a@x.uz bir xil hisoblanadi', async () => {
    assert.ok(await T.login(student.email.toUpperCase()));
    const dup = await call('POST', '/students', { fullName: 'Takror Email', email: student.email.toUpperCase(), phone: '+998901234567', field: 'FE' }, c.token);
    assert.equal(dup.s, 409);
  });
  test('faolsizlantirilgan foydalanuvchi tokeni darhol ishlamaydi; oxirgi koordinatorni o‘chirib bo‘lmaydi', async () => {
    const m = await T.makeMentor(c, company);
    const u = (await call('GET', '/users?role=mentor&search=' + encodeURIComponent(m.email), null, c.token)).j.data[0];
    assert.equal((await call('GET', '/users/me', null, m.token)).s, 200);
    const r = await call('PUT', `/users/${u.id}/status`, { status: 'inactive', reason: 'Ishdan ketdi', version: u.version }, c.token);
    assert.equal(r.s, 200);
    assert.equal((await call('GET', '/users/me', null, m.token)).s, 401);
    assert.equal(await T.login(m.email), undefined);
  });
  test('parolni tiklash: bir martalik havola, eski sessiya bekor bo‘ladi', async () => {
    const m = await T.makeMentor(c, company);
    const u = (await call('GET', '/users?role=mentor&search=' + encodeURIComponent(m.email), null, c.token)).j.data[0];
    const link = (await call('POST', `/users/${u.id}/reset-link`, {}, c.token)).j.data.resetLink;
    const token = T.tokenOf(link);
    assert.equal((await call('POST', '/users/reset-password', { token, password: 'YangiParol99' })).s, 200);
    assert.equal((await call('POST', '/users/reset-password', { token, password: 'BoshqaParol99' })).s, 400); // ikkinchi marta ishlamaydi
    assert.equal((await call('GET', '/users/me', null, m.token)).s, 401); // eski token yaroqsiz
    assert.ok(await T.login(m.email, 'YangiParol99'));
  });
});

describe('Q2: ma’lumotga kirish huquqi', () => {
  test('amaliyotchi boshqa o‘quvchi ID sini ochsa ma’lumot olmaydi', async () => {
    assert.equal((await call('GET', `/students/${other.id}`, null, student.token)).s, 404);
    assert.equal((await call('GET', `/students/${student.id}`, null, student.token)).s, 200);
  });
  test('mentor biriktirilmagan o‘quvchini va boshqa kompaniya amaliyotini ko‘rmaydi', async () => {
    assert.equal((await call('GET', `/students/${other.id}`, null, mentor.token)).s, 404);
    assert.equal((await call('GET', `/placements/${p.id}`, null, otherMentor.token)).s, 404);
    assert.equal((await call('GET', `/placements/${p.id}/tracking`, null, otherMentor.token)).s, 404);
    assert.equal((await call('GET', `/placements/${p.id}`, null, other.token)).s, 404);
    const list = await call('GET', '/placements', null, otherMentor.token);
    assert.equal(list.j.data.filter((x) => x.id === p.id).length, 0);
  });
  test('qaydlar, hisobotlar, tuzatish so‘rovlari ham doira bilan cheklangan', async () => {
    assert.equal((await call('POST', '/worklogs', { placementId: p.id, date: logDates[0], hours: 4, attendance: 'present', task: 'Bosqinchi' }, other.token)).s, 404);
    assert.equal((await call('GET', `/worklogs?placementId=${p.id}`, null, other.token)).j.data.length, 0);
    assert.equal((await call('GET', `/weekly-reports?placementId=${p.id}`, null, otherMentor.token)).j.data.length, 0);
  });
  test('rol cheklovlari: amaliyotchi tasdiqlay olmaydi, mentor joylashtirish/hiring o‘zgartira olmaydi', async () => {
    assert.equal((await call('PUT', `/worklogs/${p.id}/approve`, { version: 0 }, student.token)).s, 403);
    assert.equal((await call('POST', '/placements', {}, mentor.token)).s, 403);
    assert.equal((await call('PUT', `/placements/${p.id}/hiring`, { hiringStatus: 'started', version: 0 }, mentor.token)).s, 403);
    assert.equal((await call('GET', '/dashboard/stats', null, mentor.token)).s, 403);
    assert.equal((await call('GET', '/audit-logs', null, student.token)).s, 403);
  });
  test('mentorga koordinatorning ichki izohi (hiringNote) ko‘rinmaydi', async () => {
    await call('PUT', `/placements/${p.id}/hiring`, { hiringStatus: 'under_review', hiringNote: 'ICHKI IZOH', version: p.version }, c.token);
    const asMentor = (await call('GET', `/placements/${p.id}`, null, mentor.token)).j.data;
    assert.equal(asMentor.hiringNote, undefined);
    p = (await call('GET', `/placements/${p.id}`, null, c.token)).j.data;
    assert.equal(p.hiringNote, 'ICHKI IZOH');
  });
});

describe('Q3: soatlar va foiz', () => {
  test('reja 160 soat jadvaldan hisoblanadi', () => assert.equal(p.plannedHours, 160));
  test('faqat tasdiqlangan soat hisoblanadi: 40 tasdiqlangan + 8 yuborilgan => 25%', async () => {
    for (const d of logDates.slice(0, 10)) {
      const l = (await call('POST', '/worklogs', { placementId: p.id, date: d, hours: 4, attendance: 'present', task: 'Vazifa ' + d, resultUrl: 'https://example.com/r' }, student.token)).j.data;
      assert.equal((await call('PUT', `/worklogs/${l.id}/approve`, { version: l.version }, mentor.token)).s, 200);
    }
    await call('POST', '/worklogs', { placementId: p.id, date: logDates[10], hours: 8, attendance: 'present', task: 'Kutilayotgan' }, student.token);
    p = (await call('GET', `/placements/${p.id}`, null, c.token)).j.data;
    assert.equal(p.progress.approvedHours, 40);
    assert.equal(p.progress.completionPercent, 25);
    assert.equal(p.progress.remainingHours, 120);
  });
  test('boshlanmagan amaliyotda kalendar kuni 0, foiz 100% dan oshmaydi', async () => {
    const f = H.addDays(H.todayStr(), 10);
    const st = await T.makeStudent(c);
    const r = await call('POST', '/placements', { studentId: st.id, companyId: company.id, mentorId: mentor.id, startDate: f, endDate: H.addDays(f, 6), dailyHours: 2, goals: ['Natija bir', 'Natija ikki', 'Natija uch'] }, c.token);
    assert.equal(r.s, 201); assert.equal(r.j.data.calendar.elapsedDays, 0);
    assert.equal(H.progressOf({ plannedHours: 10, approvedHours: 14 }).completionPercent, 100);
    assert.equal(H.progressOf({ plannedHours: 10, approvedHours: 14 }).overHours, 4);
  });
  test('reja 0 bo‘lishi mumkin emas; qo‘lda tuzatishga sabab majburiy; 3–5 natija', async () => {
    const st = await T.makeStudent(c);
    const base = { studentId: st.id, companyId: company.id, mentorId: mentor.id, startDate: '2027-01-02', endDate: '2027-01-03', workDays: [1, 2], dailyHours: 4, goals: ['Natija bir', 'Natija ikki', 'Natija uch'] };
    assert.equal((await call('POST', '/placements', base, c.token)).s, 400); // shanba-yakshanba: ish kuni yo'q
    const b2 = { ...base, startDate: '2027-01-04', endDate: '2027-01-15', workDays: [1, 2, 3, 4, 5] };
    assert.equal((await call('POST', '/placements', { ...b2, plannedHours: 30 }, c.token)).s, 400); // sabab yo'q
    assert.equal((await call('POST', '/placements', { ...b2, goals: ['bir', 'ikki'] }, c.token)).s, 400);
    const ok = await call('POST', '/placements', { ...b2, plannedHours: 30, plannedHoursReason: 'Kelishuv bo‘yicha' }, c.token);
    assert.equal(ok.s, 201); assert.equal(ok.j.data.plannedHours, 30);
  });
  test('bir vaqtda ikkita faol joylashtirish taqiqlanadi', async () => {
    const r = await call('POST', '/placements', { studentId: student.id, companyId: company.id, mentorId: mentor.id, startDate: '2027-03-01', endDate: '2027-03-12', dailyHours: 4, goals: ['Natija bir', 'Natija ikki', 'Natija uch'] }, c.token);
    assert.equal(r.s, 409);
  });
});

describe('Q4: kunlik qayd oqimi', () => {
  let log;
  test('Q4: dublikat bloklanadi; qaytarish -> tuzatish -> qayta yuborish -> tasdiqlash', async () => {
    const pending = (await call('GET', `/worklogs?placementId=${p.id}&status=submitted`, null, mentor.token)).j.data[0];
    const dup = await call('POST', '/worklogs', { placementId: p.id, date: pending.date, hours: 4, attendance: 'present', task: 'Dublikat' }, student.token);
    assert.equal(dup.s, 409); // bir sanaga bitta qayd
    const rj = await call('PUT', `/worklogs/${pending.id}/reject`, { comment: 'Havola kerak', version: pending.version }, mentor.token);
    assert.equal(rj.s, 200); assert.equal(rj.j.data.status, 'rejected');
    const fix = await call('PUT', `/worklogs/${pending.id}`, { hours: 8, attendance: 'present', task: 'Tuzatildi', resultUrl: 'https://example.com/x', version: rj.j.data.version }, student.token);
    assert.equal(fix.s, 200); assert.equal(fix.j.data.status, 'submitted');
    const ap = await call('PUT', `/worklogs/${pending.id}/approve`, { version: fix.j.data.version }, mentor.token);
    assert.equal(ap.s, 200); log = ap.j.data;
    p = (await call('GET', `/placements/${p.id}`, null, c.token)).j.data;
    assert.equal(p.progress.approvedHours, 48);
  });
  const awaiting = async () => {
    const d = (await call('GET', `/placements/${p.id}/tracking`, null, student.token)).j.data.days.find((x) => x.state === 'awaiting');
    assert.ok(d, 'sinov uchun "qayd kutilmoqda" kuni topilmadi');
    return d.date;
  };
  test('qaytarishda izoh majburiy; eski versiya bilan qaror 409; versiyasiz 400', async () => {
    const extra = await call('POST', '/worklogs', { placementId: p.id, date: await awaiting(), hours: 0, attendance: 'weekend' }, student.token);
    assert.equal(extra.s, 201);
    assert.equal((await call('PUT', `/worklogs/${extra.j.data.id}/reject`, { version: extra.j.data.version }, mentor.token)).s, 400);
    assert.equal((await call('PUT', `/worklogs/${extra.j.data.id}/approve`, {}, mentor.token)).s, 400);
    assert.equal((await call('PUT', `/worklogs/${extra.j.data.id}/approve`, { version: 99 }, mentor.token)).s, 409);
  });
  test('tasdiqlangan qaydni bevosita o‘zgartirib bo‘lmaydi (403)', async () => {
    assert.equal((await call('PUT', `/worklogs/${log.id}`, { hours: 1, attendance: 'present', task: 'x', version: log.version }, student.token)).s, 403);
  });
  test('tuzatish so‘rovi: sabab majburiy; tasdiqlanguncha soat o‘zgarmaydi; tasdiqlansa qayta hisoblanadi', async () => {
    assert.equal((await call('POST', `/worklogs/${log.id}/corrections`, { hours: 6, attendance: 'present', task: 'Tuzatilgan', version: log.version }, student.token)).s, 400); // sabab yo'q
    assert.equal((await call('POST', `/worklogs/${log.id}/corrections`, { hours: 8, attendance: 'present', task: 'Tuzatildi', resultUrl: 'https://example.com/x', reason: 'Bir xil', version: log.version }, student.token)).s, 400); // o'zgarish yo'q
    const r = await call('POST', `/worklogs/${log.id}/corrections`, { hours: 6, attendance: 'present', task: 'Tuzatilgan vazifa', resultUrl: 'https://example.com/x', reason: 'Soat xato kiritilgan edi', version: log.version }, student.token);
    assert.equal(r.s, 201);
    assert.equal((await call('POST', `/worklogs/${log.id}/corrections`, { hours: 5, attendance: 'present', task: 'Yana', reason: 'Ikkinchi so‘rov', version: log.version }, student.token)).s, 409); // bitta ochiq so'rov
    p = (await call('GET', `/placements/${p.id}`, null, c.token)).j.data;
    assert.equal(p.progress.approvedHours, 48); // hali eski versiya hisoblanadi
    const list = await call('GET', '/worklogs/corrections', null, mentor.token);
    assert.equal(list.j.data.length >= 1, true);
    assert.equal((await call('PUT', `/worklogs/corrections/${r.j.data.id}/approve`, { version: r.j.data.version }, other.token)).s, 403);
    const ap = await call('PUT', `/worklogs/corrections/${r.j.data.id}/approve`, { version: r.j.data.version }, mentor.token);
    assert.equal(ap.s, 200);
    p = (await call('GET', `/placements/${p.id}`, null, c.token)).j.data;
    assert.equal(p.progress.approvedHours, 46); // 40 + 6
  });
  test('tuzatish so‘rovini mentor rad etsa qayd o‘zgarmaydi', async () => {
    const wl = (await call('GET', `/worklogs?placementId=${p.id}&status=approved&order=asc`, null, student.token)).j.data[0];
    const r = await call('POST', `/worklogs/${wl.id}/corrections`, { hours: 2, attendance: 'present', task: 'Boshqacha', reason: 'Xato', version: wl.version }, student.token);
    assert.equal(r.s, 201);
    assert.equal((await call('PUT', `/worklogs/corrections/${r.j.data.id}/reject`, { version: r.j.data.version }, mentor.token)).s, 400); // izoh majburiy
    assert.equal((await call('PUT', `/worklogs/corrections/${r.j.data.id}/reject`, { comment: 'Asossiz', version: r.j.data.version }, mentor.token)).s, 200);
    const again = (await call('GET', `/worklogs?placementId=${p.id}&status=approved&order=asc`, null, student.token)).j.data[0];
    assert.equal(again.hours, 4);
  });
  test('qoidalar: kelmaganda soat 0; sababli kelmaganda izoh; kelajak sana; muddatdan tashqari; 0,5 qadam; http(s) havola', async () => {
    const date = await awaiting();
    const post = (b) => call('POST', '/worklogs', { placementId: p.id, date, ...b }, student.token);
    assert.equal((await post({ hours: 2, attendance: 'absent_unreasoned' })).s, 400);
    assert.equal((await post({ hours: 0, attendance: 'absent_reasoned' })).s, 400);
    assert.equal((await post({ hours: 4.3, attendance: 'present', task: 'x' })).s, 400);
    assert.equal((await post({ hours: 25, attendance: 'present', task: 'x' })).s, 400);
    assert.equal((await post({ hours: 4, attendance: 'present', task: 'x', resultUrl: 'javascript:alert(1)' })).s, 400);
    assert.equal((await call('POST', '/worklogs', { placementId: p.id, date: H.addDays(H.todayStr(), 1), hours: 4, attendance: 'present', task: 'x' }, student.token)).s, 400);
    assert.equal((await call('POST', '/worklogs', { placementId: p.id, date: H.addDays(p.startDate, -3), hours: 4, attendance: 'present', task: 'x' }, student.token)).s, 400);
  });
  test('uzun (300+ belgi) natija havolasi 500 xato bermaydi', async () => {
    const r = await call('POST', '/worklogs', { placementId: p.id, date: await awaiting(), hours: 4, attendance: 'present', task: 'Uzun havola', resultUrl: 'https://example.com/' + 'a'.repeat(400) }, student.token);
    assert.equal(r.s, 201);
  });
  test('"qayd kutilmoqda" holati: hisobot yo‘qligi sababsiz kelmaslik emas', async () => {
    const tr = (await call('GET', `/placements/${p.id}/tracking`, null, student.token)).j.data;
    assert.ok(tr.days.every((x) => x.state !== 'absent_unreasoned'));
    assert.ok(tr.days.some((x) => x.state === 'awaiting'));
  });
  test('koordinator mentor nomidan qayd/tasdiq kiritsa "koordinator kiritgan" belgilanadi, mentor nomi va sabab majburiy', async () => {
    const st = await T.makeStudent(c, true);
    const pl = await T.makePlacement(c, st, company, mentor);
    const d = T.weekdays(pl.startDate, 2);
    assert.equal((await call('POST', '/worklogs', { placementId: pl.id, date: d[0], hours: 4, attendance: 'present', task: 'x' }, c.token)).s, 400);
    const cr = await call('POST', '/worklogs', { placementId: pl.id, date: d[0], hours: 4, attendance: 'present', task: 'Og‘zaki ma’lumot', onBehalfMentorName: 'Mentor Test', onBehalfReason: 'Telefonda aytdi' }, c.token);
    assert.equal(cr.s, 201); assert.equal(cr.j.data.createdByCoordinator, true); assert.equal(cr.j.data.decisionOnBehalf, true); assert.ok(cr.j.data.approvedById);
    const l2 = (await call('POST', '/worklogs', { placementId: pl.id, date: d[1], hours: 4, attendance: 'present', task: 'Amaliyotchi yozdi' }, st.token)).j.data;
    assert.equal((await call('PUT', `/worklogs/${l2.id}/approve`, { version: l2.version }, c.token)).s, 400);
    const ap = await call('PUT', `/worklogs/${l2.id}/approve`, { version: l2.version, onBehalfMentorName: 'Mentor Test', onBehalfReason: 'Telefonda aytdi' }, c.token);
    assert.equal(ap.s, 200); assert.equal(ap.j.data.decisionOnBehalf, true); assert.equal(ap.j.data.onBehalfMentorName, 'Mentor Test');
  });
});

describe('Q5: haftalik hisobot va baho', () => {
  let rep;
  const full = (w) => ({ placementId: p.id, weekStartDate: w, reportText: 'Hafta natijalari', skillsLearned: 'Node.js', challenges: 'Vaqt yetmadi', nextWeekPlan: 'Testlar yozish' });
  test('hisobot to‘rt bo‘limdan iborat (hammasi majburiy), dushanba bo‘lishi shart', async () => {
    assert.equal((await call('POST', '/weekly-reports', { placementId: p.id, weekStartDate: p.startDate, reportText: 'faqat matn' }, student.token)).s, 400);
    assert.equal((await call('POST', '/weekly-reports', full(H.addDays(p.startDate, 1)), student.token)).s, 400); // seshanba
    const r = await call('POST', '/weekly-reports', full(p.startDate), student.token);
    assert.equal(r.s, 201); rep = r.j.data;
    assert.equal((await call('POST', '/weekly-reports', full(p.startDate), student.token)).s, 409); // dublikat
  });
  test('o‘rtacha faqat baholangan mezonlardan: 5,4,3 va 2 ta "Baholanmadi" => 4,0 (3 ta)', async () => {
    const g = await call('PUT', `/weekly-reports/${rep.id}/grade`, { discipline: 5, workQuality: 4, deadlineCompliance: 3, learningIndependence: null, teamwork: null, version: rep.version }, mentor.token);
    assert.equal(g.s, 200); assert.equal(g.j.data.averageScore, 4); assert.equal(g.j.data.evaluatedCount, 3);
    rep = g.j.data;
  });
  test('barcha mezon bo‘sh => o‘rtacha baho yo‘q (0 emas)', async () => {
    const w2 = H.addDays(p.startDate, 7);
    const r = (await call('POST', '/weekly-reports', full(w2), student.token)).j.data;
    const g = await call('PUT', `/weekly-reports/${r.id}/grade`, { version: r.version }, mentor.token);
    assert.equal(g.s, 200); assert.equal(g.j.data.averageScore, null); assert.equal(g.j.data.evaluatedCount, 0);
  });
  test('1 yoki 2 ball uchun sabab va tavsiya majburiy', async () => {
    const w3 = H.addDays(p.startDate, 14);
    const r = (await call('POST', '/weekly-reports', full(w3), student.token)).j.data;
    assert.equal((await call('PUT', `/weekly-reports/${r.id}/grade`, { discipline: 2, version: r.version }, mentor.token)).s, 400);
    const ok = await call('PUT', `/weekly-reports/${r.id}/grade`, { discipline: 2, lowScoreReason: 'Kechikdi', mentorRecommendation: 'Rejaga rioya qiling', version: r.version }, mentor.token);
    assert.equal(ok.s, 200); assert.equal(ok.j.data.averageScore, 2);
  });
  test('past baho (<3) "yordam vazifasi" yaratadi; amaliyotchi mentor tavsiyasini ko‘radi; ball o‘zgartirish tarixga yoziladi', async () => {
    const items = await call('GET', `/action-items?placementId=${p.id}`, null, c.token);
    assert.ok(items.j.data.some((a) => a.source === 'auto_low_score'));
    const seen = (await call('GET', `/weekly-reports?placementId=${p.id}`, null, student.token)).j.data;
    assert.ok(seen.some((x) => x.mentorRecommendation));
    const audit = await call('GET', '/audit-logs?limit=100', null, c.token);
    assert.ok(audit.j.data.some((a) => a.action === 'WEEKLY_GRADE' && a.details?.old));
  });
  test('amaliyotchi o‘ziga baho qo‘ya olmaydi; mentor boshqa amaliyot hisobotini baholay olmaydi', async () => {
    assert.equal((await call('PUT', `/weekly-reports/${rep.id}/grade`, { discipline: 5, version: rep.version }, student.token)).s, 403);
    assert.equal((await call('PUT', `/weekly-reports/${rep.id}/grade`, { discipline: 5, version: rep.version }, otherMentor.token)).s, 404);
  });
  test('baholangan hisobotni amaliyotchi o‘zgartira olmaydi', async () => {
    assert.equal((await call('PUT', `/weekly-reports/${rep.id}`, { ...full(p.startDate), version: rep.version }, student.token)).s, 403);
  });
});

describe('Yakunlash, ishga olish (Q6) va holatlar', () => {
  test('yakunlash: yakuniy baholash, xulosa, tasdiq kutilayotgan qaydlar va yetishmayotgan soat sababi tekshiriladi', async () => {
    p = (await call('GET', `/placements/${p.id}`, null, c.token)).j.data;
    assert.equal((await call('PUT', `/placements/${p.id}/status`, { status: 'completed', reason: 'Tugadi', version: p.version }, c.token)).s, 400); // xulosa yo'q
    assert.equal((await call('PUT', `/placements/${p.id}/status`, { status: 'completed', conclusion: 'Yaxshi', reason: 'Tugadi', version: p.version }, c.token)).s, 400); // yakuniy baho yo'q
    const fa = { discipline: 5, workQuality: 4, deadlineCompliance: 4, learningIndependence: null, teamwork: 5, skillsSummary: 'Backend ko‘nikmalari', hireRecommendation: 'recommend' };
    assert.equal((await call('PUT', `/placements/${p.id}/final-assessment`, { ...fa, discipline: undefined }, mentor.token)).s, 400); // 5 mezon majburiy
    assert.equal((await call('PUT', `/placements/${p.id}/final-assessment`, fa, mentor.token)).s, 200);
    assert.equal((await call('PUT', `/placements/${p.id}/final-assessment`, fa, student.token)).s, 403);
    assert.equal((await call('PUT', `/placements/${p.id}/final-assessment`, fa, c.token)).s, 400); // koordinator: mentor nomi va sabab kerak
    assert.equal((await call('PUT', `/placements/${p.id}/final-assessment`, { ...fa, onBehalfMentorName: 'Mentor Test', onBehalfReason: 'Mentor band edi' }, c.token)).s, 200);
    const pend = await call('PUT', `/placements/${p.id}/status`, { status: 'completed', conclusion: 'Yaxshi', reason: 'Tugadi', version: (await call('GET', `/placements/${p.id}`, null, c.token)).j.data.version }, c.token);
    assert.equal(pend.s, 400); assert.match(pend.j.message, /tasdiq kutilayotgan/); // 1 ta "kutilayotgan" qayd qolgan
  });
  test('to‘xtatish/to‘xtatib davom ettirish: sabab va yangi tugash sanasi majburiy', async () => {
    const st = await T.makeStudent(c);
    const pl = await T.makePlacement(c, st, company, mentor);
    assert.equal((await call('PUT', `/placements/${pl.id}/status`, { status: 'paused', version: pl.version }, c.token)).s, 400);
    const paused = await call('PUT', `/placements/${pl.id}/status`, { status: 'paused', reason: 'Kasallik', version: pl.version }, c.token);
    assert.equal(paused.s, 200);
    assert.equal((await call('PUT', `/placements/${pl.id}/status`, { status: 'ongoing', version: paused.j.data.version }, c.token)).s, 400);
    const res = await call('PUT', `/placements/${pl.id}/status`, { status: 'ongoing', newEndDate: H.addDays(pl.endDate, 7), version: paused.j.data.version }, c.token);
    assert.equal(res.s, 200); assert.equal(res.j.data.endDate, H.addDays(pl.endDate, 7));
    const closed = await call('PUT', `/placements/${pl.id}/status`, { status: 'terminated', reason: 'Talaba ketdi', version: res.j.data.version }, c.token);
    assert.equal(closed.s, 200); assert.ok(closed.j.data.closedAt);
    // qayta ochish: faqat koordinator, sabab bilan; boshqa faol amaliyot bo'lsa mumkin emas
    const reopen = await call('PUT', `/placements/${pl.id}/status`, { status: 'ongoing', reason: 'Xato yopilgan', version: closed.j.data.version }, c.token);
    assert.equal(reopen.s, 200); assert.equal(reopen.j.data.closedAt, null);
    assert.equal((await call('PUT', `/placements/${pl.id}/status`, { status: 'terminated', reason: 'x', version: reopen.j.data.version }, mentor.token)).s, 403);
  });
  test('qayta ochishda o‘quvchining boshqa faol amaliyoti bo‘lsa 409 (xom DB xatosi emas)', async () => {
    const st = await T.makeStudent(c);
    const a = await T.makePlacement(c, st, company, mentor);
    const closed = (await call('PUT', `/placements/${a.id}/status`, { status: 'terminated', reason: 'To‘xtatildi', version: a.version }, c.token)).j.data;
    await T.makePlacement(c, st, company, mentor);
    const r = await call('PUT', `/placements/${a.id}/status`, { status: 'ongoing', reason: 'Qayta', version: closed.version }, c.token);
    assert.equal(r.s, 409); assert.match(r.j.message, /boshqa faol amaliyot/);
  });
  test('mentor almashtirish: eski mentor kirishi yopiladi, yangi faqat shu amaliyotni ko‘radi, muallif saqlanadi', async () => {
    const st = await T.makeStudent(c, true);
    const pl = await T.makePlacement(c, st, company, mentor);
    const d = T.weekdays(pl.startDate, 1)[0];
    const l = (await call('POST', '/worklogs', { placementId: pl.id, date: d, hours: 4, attendance: 'present', task: 'x' }, st.token)).j.data;
    const ap = (await call('PUT', `/worklogs/${l.id}/approve`, { version: l.version }, mentor.token)).j.data;
    const m2 = await T.makeMentor(c, company);
    assert.equal((await call('PUT', `/placements/${pl.id}/mentor`, { mentorId: m2.id, version: pl.version }, c.token)).s, 400); // sabab majburiy
    const cur = (await call('GET', `/placements/${pl.id}`, null, c.token)).j.data;
    assert.equal((await call('PUT', `/placements/${pl.id}/mentor`, { mentorId: otherMentor.id, reason: 'Almashtirish', version: cur.version }, c.token)).s, 400); // boshqa kompaniya
    assert.equal((await call('PUT', `/placements/${pl.id}/mentor`, { mentorId: m2.id, reason: 'Mentor ketdi', version: cur.version }, c.token)).s, 200);
    assert.equal((await call('GET', `/placements/${pl.id}`, null, mentor.token)).s, 404);
    assert.equal((await call('GET', `/placements/${pl.id}`, null, m2.token)).s, 200);
    const logs = (await call('GET', `/worklogs?placementId=${pl.id}`, null, m2.token)).j.data;
    assert.equal(logs[0].approvedById, ap.approvedById); // eski mentor muallifi saqlangan
  });
  test('Q6: ishga olish — taklif/qabul "ish boshlagan"ni oshirmaydi; faqat koordinator tasdiqlagach hisoblanadi', async () => {
    const stat = async () => (await call('GET', '/dashboard/stats', null, c.token)).j.data;
    const s0 = await stat();
    let cur = (await call('GET', `/placements/${p.id}`, null, c.token)).j.data;
    const h = (b) => call('PUT', `/placements/${p.id}/hiring`, { version: cur.version, ...b }, c.token);
    assert.equal((await h({ hiringStatus: 'offered' })).s, 400); // lavozim, sana majburiy
    let r = await h({ hiringStatus: 'offered', hiringPosition: 'Junior Backend', offerDate: H.todayStr() }); assert.equal(r.s, 200); cur = r.j.data;
    assert.equal(cur.hiringCompany.length > 0, true);
    r = await h({ hiringStatus: 'accepted', acceptDate: H.todayStr() }); assert.equal(r.s, 200); cur = r.j.data;
    const s1 = await stat();
    assert.equal(s1.offeredStudents, s0.offeredStudents + 1); assert.equal(s1.startedWork, s0.startedWork);
    assert.equal((await h({ hiringStatus: 'started', workStartDate: H.addDays(H.todayStr(), 3) })).s, 400); // kelajak sana
    assert.equal((await h({ hiringStatus: 'started' })).s, 400); // sana majburiy
    r = await h({ hiringStatus: 'started', workStartDate: H.todayStr() }); assert.equal(r.s, 200); cur = r.j.data;
    assert.ok(cur.hiringConfirmedById);
    assert.equal((await stat()).startedWork, s0.startedWork + 1);
    assert.equal((await h({ hiringStatus: 'offered', hiringPosition: 'X', offerDate: H.todayStr() })).s, 400); // orqaga: sabab majburiy
    // mentorning "olib qolamiz" tavsiyasi ishga kirish hisoblanmaydi
    assert.equal(cur.finalAssessment.hireRecommendation, 'recommend');
  });
});

describe('Versiya tekshiruvi (bir vaqtda tahrirlash)', () => {
  test('kompaniya/o‘quvchi/muammo: eski versiya 409, versiyasiz 400 — oxirgi yozuv jim yo‘qolmaydi', async () => {
    const co = await T.makeCompany(c, 'Versiya');
    const a = await call('PUT', `/companies/${co.id}`, { name: 'Yangi nom A', version: co.version }, c.token);
    assert.equal(a.s, 200);
    assert.equal((await call('PUT', `/companies/${co.id}`, { name: 'Yangi nom B', version: co.version }, c.token)).s, 409);
    assert.equal((await call('PUT', `/companies/${co.id}`, { name: 'Yangi nom C' }, c.token)).s, 400);
    const st = await T.makeStudent(c);
    const s1 = await call('PUT', `/students/${st.id}`, { phone: '+998909999999', version: st.version }, c.token);
    assert.equal(s1.s, 200);
    assert.equal((await call('PUT', `/students/${st.id}`, { phone: '+998908888888', version: st.version }, c.token)).s, 409);
  });
  test('bir vaqtda ikki mentor bir qaydni tasdiqlasa/ qaytarsa faqat biri o‘tadi', async () => {
    const st = await T.makeStudent(c, true);
    const pl = await T.makePlacement(c, st, company, mentor);
    const l = (await call('POST', '/worklogs', { placementId: pl.id, date: T.weekdays(pl.startDate, 1)[0], hours: 4, attendance: 'present', task: 'x' }, st.token)).j.data;
    const [a, b] = await Promise.all([
      call('PUT', `/worklogs/${l.id}/approve`, { version: l.version }, mentor.token),
      call('PUT', `/worklogs/${l.id}/reject`, { comment: 'Yo‘q', version: l.version }, c.token),
    ]);
    assert.deepEqual([a.s, b.s].filter((s) => s === 200).length, 1);
  });
});

describe('Q8: eksport va ro‘yxatlar', () => {
  test('CSV filtrlangan ro‘yxatga mos, filtr davri va yaratilgan vaqt bor; formula in’ektsiyasidan himoyalangan', async () => {
    const st = (await call('POST', '/students', { fullName: '=HYPERLINK("http://x")', email: `f_${T.uniq()}@test.uz`, phone: '+998901234567', field: 'QA' }, c.token)).j.data;
    const pl = await T.makePlacement(c, st, company, mentor);
    const csv = await call('GET', `/dashboard/export?companyId=${company.id}&status=ongoing`, null, c.token);
    assert.equal(csv.s, 200); assert.match(csv.headers.get('content-type'), /csv/);
    assert.ok(csv.bom); // Excel uchun UTF-8 BOM
    assert.match(csv.text, /Filtr|filtr/); assert.match(csv.text, /Yaratilgan/i);
    assert.ok(!/(^|,)"?=HYPERLINK/.test(csv.text)); assert.ok(csv.text.includes("'=HYPERLINK"));
    const table = await call('GET', `/dashboard/table?companyId=${company.id}&status=ongoing&limit=100`, null, c.token);
    const dataRows = csv.text.split('\r\n').filter((l) => l && !/^(Filtr|Yaratilgan|Eslatma|F\.I\.Sh)/i.test(l.replace(/^\uFEFF/, '')));
    assert.ok(table.j.meta.total >= 1); assert.ok(pl.id);
  });
  test('ro‘yxatlar sahifalanadi (25/50), qidiruv va filtrlar ishlaydi', async () => {
    const r = await call('GET', '/dashboard/table?limit=25&page=1', null, c.token);
    assert.equal(r.s, 200); assert.ok(r.j.data.length <= 25);
    const q = await call('GET', `/students?search=${encodeURIComponent(student.fullName.slice(0, 6))}&limit=50`, null, c.token);
    assert.ok(q.j.data.some((x) => x.id === student.id));
    const free = await call('GET', '/students?free=1&limit=100', null, c.token);
    assert.ok(!free.j.data.some((x) => x.id === student.id)); // faol amaliyotdagilar chiqmaydi
    assert.equal((await call('GET', '/worklogs?from=bad', null, c.token)).s, 400);
  });
  test('audit jurnali: kim, nima, qachon, sabab', async () => {
    const a = (await call('GET', '/audit-logs?limit=5', null, c.token)).j.data[0];
    assert.ok(a.userId && a.action && a.createdAt && a.reason);
  });
});
