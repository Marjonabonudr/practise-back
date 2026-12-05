const { Op } = require('sequelize');
const { Placement, Student, Company, User, WorkLog, WorkLogCorrection, ActionItem, sequelize } = require('../models');
const S = require('../validation/schemas');
const H = require('../utils/helpers');
const { placementScope, findAccessiblePlacement } = require('../middlewares/access');
const { buildTracking } = require('../utils/tracking');

const include = [
  { model: Student, as: 'student' },
  { model: Company, as: 'company' },
  { model: User, as: 'mentor', attributes: ['id', 'fullName', 'email', 'phone'] },
];
const ACTIVE = ['placed', 'ongoing', 'paused'];
const STATUSES = ['placed', 'ongoing', 'paused', 'terminated', 'completed'];
const CRITERIA = ['discipline', 'workQuality', 'deadlineCompliance', 'learningIndependence', 'teamwork'];
const fresh = async (id, role = 'coordinator') => H.serializePlacement(await Placement.findByPk(id, { include }), role);

// ---------------- YARATISH ----------------
exports.createPlacement = async (req, res) => {
  const v = H.parse(S.placementCreate, req.body, res); if (!v) return;
  if (v.endDate < v.startDate) return H.fail(res, 400, 'Tugash sanasi boshlanishdan oldin bo‘lishi mumkin emas');
  if (H.daysBetween(v.startDate, v.endDate) > 731) return H.fail(res, 400, 'Amaliyot muddati 2 yildan oshmasligi kerak');
  if (!H.isIso(v.startDate) || !H.isIso(v.endDate)) return H.fail(res, 400, 'Sana noto‘g‘ri');
  if (v.excludedDates.some((d) => !H.isIso(d))) return H.fail(res, 400, 'Istisno kunlardan birining sanasi noto‘g‘ri');

  const [student, company, mentor] = await Promise.all([Student.findByPk(v.studentId), Company.findByPk(v.companyId), User.findByPk(v.mentorId)]);
  if (!student || student.status !== 'active') return H.fail(res, 404, 'O‘quvchi topilmadi yoki arxivda');
  if (!company || company.status !== 'active') return H.fail(res, 404, 'Kompaniya topilmadi yoki arxivda');
  if (!mentor || mentor.role !== 'mentor' || mentor.status !== 'active') return H.fail(res, 400, 'Mentor topilmadi yoki faol emas');
  if (mentor.companyId !== company.id) return H.fail(res, 400, 'Mentor tanlangan kompaniyaga biriktirilmagan');

  // TZ: bir vaqtda ikkita faol joylashtirish taqiqlanadi (bazadagi unikal indeks ham himoya qiladi)
  if (await Placement.count({ where: { studentId: student.id, status: ACTIVE } })) {
    return H.fail(res, 409, 'O‘quvchida faol amaliyot mavjud. Avval uni yakunlang yoki to‘xtating.');
  }

  // TZ: jami reja soati jadvaldan hisoblanadi; qo'lda tuzatish uchun sabab majburiy (schema'da)
  const auto = H.computePlannedHours(v);
  if (auto <= 0) return H.fail(res, 400, 'Tanlangan jadval bo‘yicha birorta ish kuni topilmadi');
  const manual = v.plannedHours !== undefined && v.plannedHours !== auto;
  const planned = manual ? v.plannedHours : auto;

  try {
    const p = await sequelize.transaction(async (t) => {
      const created = await Placement.create({
        studentId: v.studentId, companyId: v.companyId, mentorId: v.mentorId,
        startDate: v.startDate, endDate: v.endDate, workDays: v.workDays, dailyHours: v.dailyHours,
        excludedDates: [...v.excludedDates].sort(), format: v.format, goals: v.goals,
        plannedHours: planned, plannedHoursReason: manual ? v.plannedHoursReason : null,
      }, { transaction: t });
      await H.audit(req.user.id, 'PLACEMENT_CREATE', { placementId: created.id, studentId: v.studentId, mentorId: v.mentorId, companyId: v.companyId, plannedHours: planned, autoHours: auto }, manual ? v.plannedHoursReason : 'Amaliyot yaratildi', t);
      return created;
    });
    H.ok(res, await fresh(p.id), 201);
  } catch (e) {
    if (e.name === 'SequelizeUniqueConstraintError') return H.fail(res, 409, 'O‘quvchida faol amaliyot mavjud');
    throw e;
  }
};

// ---------------- RO'YXAT / BITTA (rol bo'yicha cheklangan) ----------------
exports.getPlacements = async (req, res) => {
  const where = { ...(await placementScope(req.user)) };
  if (STATUSES.includes(req.query.status)) where.status = req.query.status;
  if (H.isUuid(req.query.companyId)) where.companyId = req.query.companyId;
  if (H.isUuid(req.query.studentId)) where.studentId = req.query.studentId;
  const { page, limit, offset } = H.paging(req.query, 25, 50);
  const { count, rows } = await Placement.findAndCountAll({ where, include, limit, offset, order: [['createdAt', 'DESC']], distinct: true });
  H.ok(res, rows.map((p) => H.serializePlacement(p, req.user.role)), 200, H.meta(count, page, limit));
};

exports.getPlacementById = async (req, res) => {
  const p = await findAccessiblePlacement(req.user, req.params.id, { include });
  if (!p) return H.fail(res, 404, 'Amaliyot topilmadi');
  H.ok(res, H.serializePlacement(p, req.user.role));
};

// ---------------- KUZATUV: kunlar ("qayd kutilmoqda") va haftalar (hisobot/baho muddatlari) ----------------
// TZ 4: "Hisobot yo'qligi 'sababsiz kelmadi' degani emas. Bunday holat 'qayd kutilmoqda' sifatida turadi."
exports.getTracking = async (req, res) => {
  const p = await findAccessiblePlacement(req.user, req.params.id);
  if (!p) return H.fail(res, 404, 'Amaliyot topilmadi');
  H.ok(res, await buildTracking(p, { from: req.query.from, to: req.query.to }));
};

// ---------------- HOLAT O'ZGARTIRISH ----------------
const TRANSITIONS = {
  placed: ['ongoing', 'terminated'],
  ongoing: ['paused', 'terminated', 'completed'],
  paused: ['ongoing', 'terminated'],
  completed: ['ongoing'],   // qayta ochish: sabab bilan, faqat koordinator
  terminated: ['ongoing'],
};
exports.updatePlacementStatus = async (req, res) => {
  const v = H.parse(S.placementStatus, req.body, res); if (!v) return;
  const p = await Placement.findByPk(req.params.id);
  if (!p) return H.fail(res, 404, 'Amaliyot topilmadi');
  if (H.versionConflict(p, v.version)) return H.fail(res, 409, H.CONFLICT_MSG);
  if (!TRANSITIONS[p.status].includes(v.status)) return H.fail(res, 400, `"${p.status}" holatidan "${v.status}" holatiga o‘tib bo‘lmaydi`);

  const today = H.todayStr();
  const reopening = ['completed', 'terminated'].includes(p.status);
  if ((['paused', 'terminated'].includes(v.status) || reopening) && !v.reason) {
    return H.fail(res, 400, 'Holatni o‘zgartirish uchun sabab majburiy');
  }
  const closing = ['completed', 'terminated'].includes(v.status);
  const changes = { status: v.status, statusReason: v.reason || null, closedAt: closing ? new Date() : null };
  const pauses = (p.pausePeriods || []).map((x) => ({ ...x }));
  const openPause = pauses.find((x) => !x.to);

  if (reopening) {
    if (await Placement.count({ where: { studentId: p.studentId, status: ACTIVE, id: { [Op.ne]: p.id } } })) return H.fail(res, 409, 'O‘quvchida boshqa faol amaliyot bor: qayta ochib bo‘lmaydi');
    const [c, m] = await Promise.all([Company.findByPk(p.companyId), User.findByPk(p.mentorId)]);
    if (!c || c.status !== 'active' || !m || m.status !== 'active') return H.fail(res, 400, 'Qayta ochish uchun kompaniya va mentor faol bo‘lishi kerak (avval mentorni almashtiring)');
  }
  if (v.status === 'paused') {
    const from = v.pauseFrom || today;
    if (!H.isIso(from) || from > today || from < p.startDate) return H.fail(res, 400, 'To‘xtatish sanasi amaliyot boshlanishidan keyin va bugundan oldin bo‘lishi kerak');
    pauses.push({ from, to: null, reason: v.reason });
    changes.pausePeriods = pauses;
  }
  if (v.status === 'completed') {
    if (!v.conclusion) return H.fail(res, 400, 'Yakuniy xulosa majburiy');
    if (!p.finalAssessment) return H.fail(res, 400, 'Avval mentor yakuniy baholashni kiritishi kerak');
    const pending = await WorkLog.count({ where: { placementId: p.id, status: 'submitted' } });
    if (pending) return H.fail(res, 400, `${pending} ta tasdiq kutilayotgan qayd bor. Avval ularni ko‘rib chiqing`);
    const pendingCorr = await WorkLogCorrection.count({ where: { status: 'pending' }, include: [{ model: WorkLog, as: 'workLog', where: { placementId: p.id }, required: true, attributes: [] }] });
    if (pendingCorr) return H.fail(res, 400, `${pendingCorr} ta ko‘rib chiqilmagan tuzatish so‘rovi bor. Avval ularni hal qiling`);
    if (p.approvedHours < p.plannedHours && !v.reason) return H.fail(res, 400, 'Reja soati to‘liq bajarilmagan: yopish sababi majburiy');
    changes.companyConclusion = v.conclusion;
  }
  if (p.status === 'paused' && v.status === 'ongoing') {
    // Davom ettirishda yangi tugash sanasi va qolgan soatlar kelishiladi (TZ 3)
    if (!v.newEndDate || !H.isIso(v.newEndDate) || v.newEndDate < today || v.newEndDate < p.startDate) return H.fail(res, 400, 'Davom ettirish uchun yangi tugash sanasi (bugundan kam bo‘lmagan) majburiy');
    changes.endDate = v.newEndDate;
    if (v.plannedHours !== undefined) {
      if (!v.reason) return H.fail(res, 400, 'Reja soatini o‘zgartirish sababi majburiy');
      changes.plannedHours = v.plannedHours; changes.plannedHoursReason = v.reason;
    }
    if (openPause) { // to'xtatish davri yopiladi: bugundan oldingi kunlar to'xtatilgan hisoblanadi
      const to = H.addDays(today, -1);
      if (to < openPause.from) pauses.splice(pauses.indexOf(openPause), 1); else openPause.to = to;
      changes.pausePeriods = pauses;
    }
  }
  if (p.status === 'paused' && v.status === 'terminated' && openPause) { openPause.to = today; changes.pausePeriods = pauses; }

  const before = { status: p.status, endDate: p.endDate, plannedHours: p.plannedHours };
  await sequelize.transaction(async (t) => {
    await p.update(changes, { transaction: t });
    await H.audit(req.user.id, 'PLACEMENT_STATUS_CHANGE', { placementId: p.id, old: before, new: { status: p.status, endDate: p.endDate, plannedHours: p.plannedHours } }, v.reason || `Holat: ${v.status}`, t);
  });
  H.ok(res, await fresh(p.id));
};

// ---------------- HAFTALIK HISOBOT ISTISNOSI (bayram / ta'til) ----------------
exports.setExemptWeeks = async (req, res) => {
  const v = H.parse(S.exemptWeeks, req.body, res); if (!v) return;
  const p = await Placement.findByPk(req.params.id);
  if (!p) return H.fail(res, 404, 'Amaliyot topilmadi');
  if (H.versionConflict(p, v.version)) return H.fail(res, 409, H.CONFLICT_MSG);
  for (const w of v.weeks) {
    if (!H.isIso(w) || H.weekday(w) !== 1) return H.fail(res, 400, `${w}: hafta boshi dushanba bo‘lishi kerak`);
    if (w > p.endDate || H.addDays(w, 6) < p.startDate) return H.fail(res, 400, `${w}: hafta amaliyot muddatiga tushmaydi`);
  }
  const old = p.exemptWeeks || [];
  const next = [...v.weeks].sort();
  await sequelize.transaction(async (t) => {
    await p.update({ exemptWeeks: next }, { transaction: t });
    await H.audit(req.user.id, 'PLACEMENT_EXEMPT_WEEKS', { placementId: p.id, old, new: next }, v.reason, t);
  });
  H.ok(res, await fresh(p.id));
};

// ---------------- ISHGA OLISH (TZ 5-bo'lim) ----------------
const RANK = { not_discussed: 0, under_review: 1, offered: 2, not_offered: 2, accepted: 3, rejected: 3, canceled: 3, started: 4 };
exports.updateHiring = async (req, res) => {
  const v = H.parse(S.placementHiring, req.body, res); if (!v) return;
  const p = await Placement.findByPk(req.params.id);
  if (!p) return H.fail(res, 404, 'Amaliyot topilmadi');
  if (H.versionConflict(p, v.version)) return H.fail(res, 409, H.CONFLICT_MSG);
  const today = H.todayStr();

  if (RANK[v.hiringStatus] < RANK[p.hiringStatus] && !v.reason) return H.fail(res, 400, 'Orqaga o‘zgartirish uchun sabab majburiy');
  const ch = { hiringStatus: v.hiringStatus, hiringNote: v.hiringNote ?? p.hiringNote };
  const offerDate = v.offerDate || p.offerDate, acceptDate = v.acceptDate || p.acceptDate;
  for (const [label, d] of [['Taklif sanasi', v.offerDate], ['Qabul sanasi', v.acceptDate], ['Ish boshlash sanasi', v.workStartDate]]) {
    if (d && !H.isIso(d)) return H.fail(res, 400, `${label} noto‘g‘ri`);
  }
  if (v.offerDate && v.offerDate > today) return H.fail(res, 400, 'Taklif sanasi kelajakda bo‘lishi mumkin emas');
  if (v.acceptDate && v.acceptDate > today) return H.fail(res, 400, 'Qabul sanasi kelajakda bo‘lishi mumkin emas');
  if (offerDate && acceptDate && acceptDate < offerDate) return H.fail(res, 400, 'Qabul sanasi taklif sanasidan oldin bo‘lishi mumkin emas');

  if (v.hiringStatus === 'offered') {
    const position = v.hiringPosition || p.hiringPosition;
    if (!position || !offerDate) return H.fail(res, 400, 'Taklif uchun lavozim va taklif sanasi majburiy');
    Object.assign(ch, { hiringPosition: position, offerDate, hiringCompany: v.hiringCompany || p.hiringCompany || (await Company.findByPk(p.companyId)).name });
  }
  if (v.hiringStatus === 'accepted') {
    if (!acceptDate) return H.fail(res, 400, 'Qabul sanasi majburiy');
    ch.acceptDate = acceptDate;
  }
  if (v.hiringStatus === 'started') {
    const d = v.workStartDate || p.workStartDate;
    if (!d) return H.fail(res, 400, 'Ish boshlagan haqiqiy sana majburiy');
    if (d > today) return H.fail(res, 400, 'Kelajak sanani "Ish boshlagan" deb kiritib bo‘lmaydi');
    if (acceptDate && d < acceptDate) return H.fail(res, 400, 'Ish boshlash sanasi qabul sanasidan oldin bo‘lishi mumkin emas');
    // Faqat koordinator tasdiqlagach statistikaga kiradi (tasdiqlovchi shaxs va vaqt qayd etiladi)
    Object.assign(ch, { workStartDate: d, hiringConfirmedById: req.user.id, hiringConfirmedAt: new Date() });
  } else {
    Object.assign(ch, { hiringConfirmedById: null, hiringConfirmedAt: null });
  }
  const keys = ['hiringStatus', 'hiringPosition', 'hiringCompany', 'offerDate', 'acceptDate', 'workStartDate', 'hiringNote'];
  const before = p.toJSON();
  await sequelize.transaction(async (t) => {
    await p.update(ch, { transaction: t });
    await H.audit(req.user.id, 'PLACEMENT_HIRING_CHANGE', { placementId: p.id, ...H.diff(before, p.toJSON(), keys) }, v.reason || 'Ishga olish holati yangilandi', t);
  });
  H.ok(res, await fresh(p.id));
};

// ---------------- MENTOR ALMASHTIRISH ----------------
exports.changeMentor = async (req, res) => {
  const v = H.parse(S.mentorChange, req.body, res); if (!v) return;
  const p = await Placement.findByPk(req.params.id);
  if (!p) return H.fail(res, 404, 'Amaliyot topilmadi');
  if (H.versionConflict(p, v.version)) return H.fail(res, 409, H.CONFLICT_MSG);
  if (!ACTIVE.includes(p.status)) return H.fail(res, 400, 'Faqat faol amaliyotning mentorini almashtirish mumkin');
  const m = await User.findByPk(v.mentorId);
  if (!m || m.role !== 'mentor' || m.status !== 'active' || m.companyId !== p.companyId) return H.fail(res, 400, 'Yangi mentor shu kompaniyaning faol mentori bo‘lishi kerak');
  if (m.id === p.mentorId) return H.fail(res, 400, 'Bu mentor allaqachon biriktirilgan');
  const old = p.mentorId;
  await sequelize.transaction(async (t) => {
    // Eski mentorning kirishi avtomatik yopiladi (ko'rish doirasi mentorId bo'yicha), yozuv mualliflari (approvedById, gradedById) saqlanadi.
    // Yangi mentor faqat shu joylashtirish doirasidagi tarixni ko'radi (boshqa joylashtirishlarni emas).
    await p.update({ mentorId: m.id }, { transaction: t });
    // Avtomatik "yordam vazifasi" mas'uli ham yangi mentorga o'tadi
    await ActionItem.update({ responsibleId: m.id }, { where: { placementId: p.id, source: 'auto_low_score', status: { [Op.ne]: 'resolved' }, responsibleId: old }, transaction: t });
    await H.audit(req.user.id, 'PLACEMENT_MENTOR_CHANGE', { placementId: p.id, oldMentorId: old, newMentorId: m.id }, v.reason, t);
  });
  H.ok(res, await fresh(p.id));
};

// ---------------- YAKUNIY BAHOLASH (mentor yoki koordinator — mentor nomidan) ----------------
exports.setFinalAssessment = async (req, res) => {
  const v = H.parse(S.finalAssessment, req.body, res); if (!v) return;
  const p = await findAccessiblePlacement(req.user, req.params.id); // mentor faqat o'ziga biriktirilganini
  if (!p) return H.fail(res, 404, 'Amaliyot topilmadi');
  if (!['ongoing', 'paused'].includes(p.status)) return H.fail(res, 400, 'Yakuniy baholash faqat faol amaliyot uchun kiritiladi');
  const coord = req.user.role === 'coordinator';
  if (coord && !(v.onBehalfMentorName && v.onBehalfReason)) return H.fail(res, 400, 'Koordinator nomidan kiritishda mentor nomi va sabab majburiy');
  // Yakuniy baho haftalik ballardan avtomatik chiqarilmaydi — mentor o'zi kiritadi (TZ 5)
  const scores = Object.fromEntries(CRITERIA.map((k) => [k, v[k]]));
  const fa = {
    scores, skillsSummary: v.skillsSummary, hireRecommendation: v.hireRecommendation, authorId: req.user.id, at: new Date().toISOString(),
    ...(coord ? { enteredByCoordinator: true, onBehalfMentorName: v.onBehalfMentorName, onBehalfReason: v.onBehalfReason } : {}),
  };
  const old = p.finalAssessment;
  await sequelize.transaction(async (t) => {
    await p.update({ finalAssessment: fa }, { transaction: t });
    await H.audit(req.user.id, coord ? 'PLACEMENT_FINAL_ASSESSMENT_ON_BEHALF' : 'PLACEMENT_FINAL_ASSESSMENT', { placementId: p.id, old: old || null, new: fa }, coord ? v.onBehalfReason : (old ? 'Yakuniy baho yangilandi' : 'Mentor yakuniy baholashni kiritdi'), t);
  });
  H.ok(res, H.serializePlacement(p, req.user.role));
};
