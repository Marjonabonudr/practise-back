// Rolga mos bosh ekran ma'lumotlari (TZ 6): mentor va amaliyotchi kabinetlarining "bosh ekran"i
const { Op } = require('sequelize');
const { Placement, Student, Company, WorkLog, WorkLogCorrection, WeeklyReport, Notification } = require('../models');
const H = require('../utils/helpers');
const { buildTracking } = require('../utils/tracking');

const ACTIVE = ['placed', 'ongoing', 'paused'];
const WITH_STUDENT = [{ model: Placement, as: 'placement', attributes: ['id', 'mentorId', 'endDate'], include: [{ model: Student, as: 'student', attributes: ['id', 'fullName'] }] }];
const unread = (userId) => Notification.count({ where: { userId, isRead: false, resolvedAt: null } });

exports.getHome = async (req, res) => {
  const today = H.todayStr();
  const role = req.user.role;

  if (role === 'mentor') {
    const placements = await Placement.findAll({
      where: { mentorId: req.user.id, status: ACTIVE }, order: [['endDate', 'ASC']],
      include: [{ model: Student, as: 'student' }, { model: Company, as: 'company', attributes: ['id', 'name'] }],
    });
    const ids = placements.map((p) => p.id);
    const corrInclude = [{ model: WorkLog, as: 'workLog', required: true, where: { placementId: ids }, include: WITH_STUDENT }];
    const [pendingLogs, pendingLogsTotal, pendingCorrections, ungradedReports, ungradedTotal, unreadN] = await Promise.all([
      WorkLog.findAll({ where: { placementId: ids, status: 'submitted' }, order: [['date', 'ASC']], limit: 100, include: WITH_STUDENT }),
      WorkLog.count({ where: { placementId: ids, status: 'submitted' } }),
      WorkLogCorrection.findAll({ where: { status: 'pending' }, order: [['createdAt', 'ASC']], limit: 100, include: corrInclude }),
      WeeklyReport.findAll({ where: { placementId: ids, gradedAt: null }, order: [['weekStartDate', 'ASC']], limit: 100, include: WITH_STUDENT }),
      WeeklyReport.count({ where: { placementId: ids, gradedAt: null } }),
      unread(req.user.id),
    ]);
    const list = placements.map((p) => H.serializePlacement(p, role));
    return H.ok(res, {
      role, today, placements: list, pendingLogs, pendingLogsTotal, pendingCorrections, ungradedReports, ungradedTotal,
      endingSoon: list.filter((p) => ['ongoing', 'paused'].includes(p.status) && (p.calendar.daysToEnd <= 7 || p.calendar.overdueDays > 0)), // yakuni yaqin yoki muddati o'tgan
      unreadNotifications: unreadN,
    });
  }

  if (role === 'intern') {
    const student = await Student.findOne({ where: { userId: req.user.id } });
    if (!student) return H.ok(res, { role, today, student: null, placement: null });
    const all = await Placement.findAll({
      where: { studentId: student.id }, order: [['startDate', 'DESC']],
      include: [{ model: Company, as: 'company' }, { model: require('../models').User, as: 'mentor', attributes: ['id', 'fullName', 'email', 'phone'] }],
    });
    const current = all.find((p) => ACTIVE.includes(p.status)) || all[0] || null;
    const unreadN = await unread(req.user.id);
    if (!current) return H.ok(res, { role, today, student, placement: null, history: [], unreadNotifications: unreadN });

    const tr = await buildTracking(current, { from: H.addDays(today, -28), to: today });
    const [rejectedLogs, recentGrades, pendingCorrections, openCorrections] = await Promise.all([
      WorkLog.findAll({ where: { placementId: current.id, status: 'rejected' }, order: [['date', 'DESC']], limit: 20 }),
      WeeklyReport.findAll({ where: { placementId: current.id, gradedAt: { [Op.ne]: null } }, order: [['weekStartDate', 'DESC']], limit: 5 }),
      WorkLogCorrection.count({ where: { status: 'pending' }, include: [{ model: WorkLog, as: 'workLog', required: true, where: { placementId: current.id }, attributes: [] }] }),
      WorkLogCorrection.findAll({ where: { status: 'rejected' }, order: [['decidedAt', 'DESC']], limit: 5, include: [{ model: WorkLog, as: 'workLog', required: true, where: { placementId: current.id }, attributes: ['id', 'date'] }] }),
    ]);
    // Hisobot muddati: eng eski topshirilmagan (istisnosiz) hafta, bo'lmasa joriy hafta
    const due = [...tr.weeks].reverse().find((w) => !w.exempt && !w.submitted) || null;
    return H.ok(res, {
      role, today, student, placement: H.serializePlacement(current, role),
      history: all.map((p) => ({ id: p.id, status: p.status, startDate: p.startDate, endDate: p.endDate, company: p.company?.name })),
      todayEntry: tr.days.find((d) => d.date === today) || { date: today, scheduled: false, state: 'none' },
      awaitingDays: tr.days.filter((d) => d.state === 'awaiting' && d.date < today),
      nextReport: due,
      rejectedLogs, recentGrades, rejectedCorrections: openCorrections, pendingCorrections,
      unreadNotifications: unreadN,
    });
  }

  // koordinator: asosiy raqamlar /api/dashboard/* da; bu yerda faqat eslatmalar soni
  H.ok(res, { role, today, unreadNotifications: await unread(req.user.id) });
};
