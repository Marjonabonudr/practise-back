// Amaliyot kuzatuvi: kunlar ("qayd kutilmoqda") va haftalar (hisobot/baho muddatlari). Bitta joyda — API va bosh ekran bir xil hisoblaydi.
const { Op } = require('sequelize');
const { WorkLog, WeeklyReport } = require('../models');
const H = require('./helpers');

const buildTracking = async (p, opts = {}) => {
  const today = H.todayStr();
  let to = H.isIso(opts.to) ? opts.to : today;
  if (to > today) to = today;
  if (to > p.endDate) to = p.endDate;
  let from = H.isIso(opts.from) ? opts.from : H.addDays(today, -60);
  if (from < p.startDate) from = p.startDate;
  const valid = from <= to;

  const logs = valid ? await WorkLog.findAll({ where: { placementId: p.id, date: { [Op.between]: [from, to] } } }) : [];
  const byDate = new Map(logs.map((l) => [l.date, l]));
  const scheduled = new Set(valid ? H.scheduledDates(p, from, to) : []);
  const tracking = p.status === 'ongoing';
  const days = [...new Set([...scheduled, ...logs.map((l) => l.date)])].sort().reverse().map((d) => {
    const l = byDate.get(d);
    return {
      date: d, scheduled: scheduled.has(d),
      state: l ? l.status : (tracking ? 'awaiting' : 'inactive'), // awaiting = "qayd kutilmoqda" (sababsiz kelmadi EMAS)
      logId: l?.id || null, version: l?.version ?? null, attendance: l?.attendance || null, hours: l ? l.hours : null,
    };
  });

  const reports = await WeeklyReport.findAll({ where: { placementId: p.id } });
  const byWeek = new Map(reports.map((r) => [r.weekStartDate, r]));
  const now = new Date();
  const weeks = [];
  if (valid) {
    for (let m = H.mondayOf(from); m <= H.mondayOf(to); m = H.addDays(m, 7)) {
      if (m > p.endDate || H.addDays(m, 6) < p.startDate) continue;
      const r = byWeek.get(m);
      const exempt = H.isExemptWeek(p, m) || H.scheduledDates(p, m, H.addDays(m, 6)).length === 0; // bayram/ta'til/to'xtatilgan hafta
      const dl = H.reportDeadline(m), gl = H.gradeDeadline(m);
      weeks.push({
        weekStartDate: m, weekEndDate: H.addDays(m, 6), exempt,
        reportDeadline: dl.toISOString(), gradeDeadline: gl.toISOString(),
        reportId: r?.id || null, submitted: !!r, isLate: !!r?.isLate, graded: !!r?.gradedAt, averageScore: r?.averageScore ?? null,
        overdue: tracking && !exempt && !r && now > dl,
        gradeOverdue: !!r && !r.gradedAt && now > gl,
      });
    }
  }
  weeks.reverse();
  return { today, now: H.nowLocal(), status: p.status, from, to, days, weeks };
};

module.exports = { buildTracking };
