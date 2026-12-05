// TZ 6: eslatma qoidalari (serverda, Asia/Tashkent): dublikatsiz, shart bartaraf bo'lsa yopiladi, to'xtatilgan davr hisoblanmaydi
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const T = require('./helpers');
const { call, H } = T;
const { Notification } = require('../models');
const rules = require('../utils/rules');
const settings = require('../config/settings');

let c, company, mentor;
before(async () => { await T.boot(); c = await T.makeCoordinator(); company = await T.makeCompany(c); mentor = await T.makeMentor(c, company); });
after(async () => { await T.stop(); });

const notes = (placementId, type) => Notification.findAll({ where: { placementId, ...(type ? { type } : {}) } });
const onBehalf = (placementId, date, attendance, hours = 0) => call('POST', '/worklogs', { placementId, date, hours, attendance, task: attendance === 'present' ? 'Ish' : undefined, comment: attendance === 'absent_reasoned' ? 'Kasal' : undefined, onBehalfMentorName: 'Mentor Test', onBehalfReason: 'Og‘zaki ma’lumot' }, c.token);

describe('Hisobot muddati eslatmalari', () => {
  test('muddati o‘tgan hisobot uchun amaliyotchi va koordinatorga eslatma; takrorlanmaydi; topshirilsa yopiladi', async () => {
    const st = await T.makeStudent(c, true);
    const p = await T.makePlacement(c, st, company, mentor);
    await rules.runAll();
    const first = await notes(p.id, 'report_overdue');
    assert.ok(first.length >= 2, 'har bir o‘tgan hafta uchun bir nechta qabul qiluvchi');
    await rules.runAll(); await rules.runAll();
    assert.equal((await notes(p.id, 'report_overdue')).length, first.length, 'takroriy nusxa yaratilmaydi');
    // birinchi haftani topshiramiz => shu hafta eslatmasi yopiladi
    const w = p.startDate;
    assert.equal((await call('POST', '/weekly-reports', { placementId: p.id, weekStartDate: w, reportText: 'Hafta natijalari', skillsLearned: 'Yangi ko‘nikma', challenges: 'Qiyinchilik', nextWeekPlan: 'Keyingi reja' }, st.token)).s, 201);
    await rules.runAll();
    const closed = (await notes(p.id, 'report_overdue')).filter((n) => n.dedupeKey.endsWith(w));
    assert.ok(closed.length > 0 && closed.every((n) => n.resolvedAt), 'topshirilgan hafta eslatmasi yopilgan bo‘lishi kerak');
  });
  test('mentor bahosi dushanba 12:00 gacha; kechiksa mentor va koordinatorga eslatma', async () => {
    const st = await T.makeStudent(c, true);
    const p = await T.makePlacement(c, st, company, mentor);
    await call('POST', '/weekly-reports', { placementId: p.id, weekStartDate: p.startDate, reportText: 'Hafta natijalari', skillsLearned: 'Yangi ko‘nikma', challenges: 'Qiyinchilik', nextWeekPlan: 'Keyingi reja' }, st.token);
    await rules.runAll();
    const g = await notes(p.id, 'grade_overdue');
    assert.ok(g.length >= 2);
    assert.ok(g.some((n) => n.userId === mentor.id));
  });
});

describe('To‘xtatilgan davr va istisno haftalar hisoblanmaydi (TZ 3, 4)', () => {
  test('to‘xtatilgan hafta uchun keyin ham "hisobot kechikdi" eslatmasi chiqmaydi', async () => {
    const st = await T.makeStudent(c);
    const p = await T.makePlacement(c, st, company, mentor);
    // 2- va 3-hafta to'xtatilgan (kasallik) deb qayd etiladi, bugun davom ettiriladi
    const w2 = H.addDays(p.startDate, 7), w3 = H.addDays(p.startDate, 14);
    let r = await call('PUT', `/placements/${p.id}/status`, { status: 'paused', reason: 'Kasallik', pauseFrom: w2, version: p.version }, c.token);
    assert.equal(r.s, 200);
    r = await call('PUT', `/placements/${p.id}/status`, { status: 'ongoing', newEndDate: H.addDays(p.endDate, 14), version: r.j.data.version }, c.token);
    assert.equal(r.s, 200);
    assert.ok(r.j.data.pausePeriods.length === 1 && r.j.data.pausePeriods[0].to);
    await rules.runAll();
    const keys = (await notes(p.id, 'report_overdue')).map((n) => n.dedupeKey);
    // to'xtatilgan davr bugungacha davom etgan: 2-, 3- va 4-haftalar (bugundan oldingi kunlar) hisoblanmaydi
    assert.ok(!keys.some((k) => k.endsWith(w2)), '2-hafta to‘xtatilgan: eslatma bo‘lmasligi kerak');
    assert.ok(!keys.some((k) => k.endsWith(w3)), '3-hafta to‘xtatilgan: eslatma bo‘lmasligi kerak');
    assert.ok(keys.some((k) => k.endsWith(p.startDate)), '1-hafta (to‘xtatishdan oldin) hisoblanadi');
    const tr = (await call('GET', `/placements/${p.id}/tracking`, null, c.token)).j.data;
    assert.equal(tr.days.filter((d) => d.date >= w2 && d.date < H.todayStr() && d.scheduled).length, 0, 'to‘xtatilgan kunlar jadvalga kirmaydi');
  });
  test('koordinator bayram haftasiga istisno bersa eslatma chiqmaydi va yopiladi', async () => {
    const st = await T.makeStudent(c);
    const p = await T.makePlacement(c, st, company, mentor);
    await rules.runAll();
    const w = H.addDays(p.startDate, 21);
    const before = (await notes(p.id, 'report_overdue')).filter((n) => n.dedupeKey.endsWith(w));
    assert.ok(before.length > 0 && before.every((n) => !n.resolvedAt));
    assert.equal((await call('PUT', `/placements/${p.id}/exempt-weeks`, { weeks: [w], version: p.version }, c.token)).s, 400); // sabab majburiy
    assert.equal((await call('PUT', `/placements/${p.id}/exempt-weeks`, { weeks: [H.addDays(w, 1)], reason: 'Bayram', version: p.version }, c.token)).s, 400); // dushanba emas
    assert.equal((await call('PUT', `/placements/${p.id}/exempt-weeks`, { weeks: [w], reason: 'Navro‘z bayrami haftasi', version: p.version }, c.token)).s, 200);
    await rules.runAll();
    const after = (await notes(p.id, 'report_overdue')).filter((n) => n.dedupeKey.endsWith(w));
    assert.ok(after.every((n) => n.resolvedAt), 'istisno hafta eslatmasi yopilishi kerak');
  });
});

describe('Ketma-ket 2 kun sababsiz kelmaslik (tasdiqlangan)', () => {
  test('juftlik ketma-ket rejalashtirilgan kunlarda; kechroq tasdiqlansa ham signal beriladi; tasdiqlangan "Keldi" dan keyin yopiladi', async () => {
    const st = await T.makeStudent(c);
    const p = await T.makePlacement(c, st, company, mentor);
    const days = H.scheduledDates(p, p.startDate, H.addDays(H.todayStr(), -1));
    const [d1, d2, d3] = days.slice(-3); // oxirgi uch rejalashtirilgan kun
    await onBehalf(p.id, d1, 'absent_unreasoned');
    await onBehalf(p.id, d2, 'absent_unreasoned');
    // d3 uchun qayd yo'q ("qayd kutilmoqda"): eski mantiq (faqat oxirgi 2 kun) bu juftlikni ko'rmas edi
    await rules.runAll();
    const a = await notes(p.id, 'absence_alert');
    assert.ok(a.length >= 1 && a.every((n) => !n.resolvedAt), 'signal yaratilishi kerak');
    await rules.runAll();
    assert.equal((await notes(p.id, 'absence_alert')).length, a.length, 'takrorlanmaydi');
    await onBehalf(p.id, d3, 'present', 4);
    await rules.runAll();
    assert.ok((await notes(p.id, 'absence_alert')).every((n) => n.resolvedAt), 'qaytgach signal yopiladi');
  });
  test('ketma-ket EMAS (orada kelgan kun) bo‘lsa signal yo‘q; sababli kelmaslik hisoblanmaydi', async () => {
    const st = await T.makeStudent(c);
    const p = await T.makePlacement(c, st, company, mentor);
    const days = H.scheduledDates(p, p.startDate, H.addDays(H.todayStr(), -1));
    const [d1, d2, d3] = days.slice(-3);
    await onBehalf(p.id, d1, 'absent_unreasoned');
    await onBehalf(p.id, d2, 'absent_reasoned');
    await onBehalf(p.id, d3, 'absent_unreasoned');
    await rules.runAll();
    assert.equal((await notes(p.id, 'absence_alert')).length, 0);
  });
});

describe('Muddat va past baho', () => {
  test('tugashiga 7 kun qolganda va muddat o‘tganda eslatma; muddat uzaytirilsa yopiladi', async () => {
    const st = await T.makeStudent(c);
    const start = H.addDays(H.mondayOf(H.todayStr()), -14);
    const p = await T.makePlacement(c, st, company, mentor, { startDate: start, endDate: H.addDays(H.todayStr(), 5) });
    await rules.runAll();
    const soon = await notes(p.id, 'deadline_warning');
    assert.ok(soon.length >= 2 && soon.every((n) => !n.resolvedAt));
    const r = await call('GET', `/placements/${p.id}`, null, c.token);
    assert.equal(r.j.data.calendar.daysToEnd, 5);
    // muddatni uzaytirish: to'xtatib, davom ettirish
    let x = await call('PUT', `/placements/${p.id}/status`, { status: 'paused', reason: 'Kelishuv', version: r.j.data.version }, c.token);
    x = await call('PUT', `/placements/${p.id}/status`, { status: 'ongoing', newEndDate: H.addDays(H.todayStr(), 30), version: x.j.data.version }, c.token);
    assert.equal(x.s, 200);
    await rules.runAll();
    assert.ok((await notes(p.id, 'deadline_warning')).every((n) => n.resolvedAt), 'shart bartaraf bo‘ldi => yopiladi');
  });
  test('sana tugashi avtomatik "Yakunlandi" qilmaydi: muddati o‘tgan faol amaliyot qoladi, kechikish kunlari ko‘rinadi', async () => {
    const st = await T.makeStudent(c);
    const start = H.addDays(H.mondayOf(H.todayStr()), -14);
    const p = await T.makePlacement(c, st, company, mentor, { startDate: start, endDate: H.addDays(H.todayStr(), -3) });
    await rules.runAll();
    const j = (await call('GET', `/placements/${p.id}`, null, c.token)).j.data;
    assert.equal(j.status, 'ongoing'); assert.equal(j.calendar.overdueDays, 3);
    assert.ok((await notes(p.id, 'placement_overdue')).length >= 2);
  });
});

describe('Sozlanadigan hisobot muddati (TZ 4)', () => {
  test('koordinator muddatni o‘zgartiradi; amaliyotchi ham ko‘radi; noto‘g‘ri qiymat rad etiladi', async () => {
    const student = await T.makeStudent(c, true);
    const was = (await call('GET', '/settings', null, student.token)).j.data;
    assert.equal(was.reportDeadlineDay, 5); assert.equal(was.reportDeadlineHour, 18);
    assert.equal((await call('PUT', '/settings', { reportDeadlineDay: 5 }, student.token)).s, 403);
    assert.equal((await call('PUT', '/settings', { reportDeadlineDay: 9 }, c.token)).s, 400);
    assert.equal((await call('PUT', '/settings', {}, c.token)).s, 400);
    const r = await call('PUT', '/settings', { reportDeadlineDay: 4, reportDeadlineHour: 15 }, c.token);
    assert.equal(r.s, 200);
    const w = '2026-11-02'; // dushanba
    assert.equal(H.reportDeadline(w).toISOString(), '2026-11-05T10:00:00.000Z'); // payshanba 15:00 Toshkent = 10:00 UTC
    await call('PUT', '/settings', { reportDeadlineDay: 5, reportDeadlineHour: 18, reportDeadlineMinute: 0 }, c.token); // qaytarish
    assert.equal(H.reportDeadline(w).toISOString(), '2026-11-06T13:00:00.000Z'); // juma 18:00 Toshkent
    assert.equal(H.gradeDeadline(w).toISOString(), '2026-11-09T07:00:00.000Z'); // keyingi dushanba 12:00 Toshkent
  });
});
