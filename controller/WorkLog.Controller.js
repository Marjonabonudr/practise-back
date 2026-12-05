const { Op } = require('sequelize');
const { WorkLog, WorkLogCorrection, Placement, Student, sequelize } = require('../models');
const S = require('../validation/schemas');
const H = require('../utils/helpers');
const { placementScope, findAccessiblePlacement } = require('../middlewares/access');

const FIELDS = ['hours', 'attendance', 'task', 'resultUrl', 'comment'];
const pick = (o) => ({ hours: Number(o.hours), attendance: o.attendance, task: o.task || null, resultUrl: o.resultUrl || null, comment: o.comment || null });

// TZ 4: kunlik qayd validatsiyasi (create, update va tuzatish so'rovi uchun umumiy)
const checkRules = (p, d) => {
  const abs = ['absent_reasoned', 'absent_unreasoned', 'weekend'].includes(d.attendance);
  if (abs && Number(d.hours) !== 0) return 'Kelmagan yoki dam olish kunida soat 0 bo‘lishi kerak';
  if (d.attendance === 'absent_reasoned' && !d.comment) return 'Sababli kelmaganlikda izoh majburiy';
  if (d.attendance === 'present') {
    if (!(Number(d.hours) > 0)) return 'Kelgan kunda soat 0 dan katta bo‘lishi kerak';
    if (!d.task) return 'Bajarilgan vazifani kiriting';
    if (!H.isScheduled(p, d.date) && !d.comment) return 'Jadvaldan tashqari ish kuni uchun izoh majburiy (mentor tasdig‘i ham kerak)';
  }
  return null;
};
const onBehalfOk = (v) => v.onBehalfMentorName && v.onBehalfReason;
const WITH_STUDENT = [{ model: Placement, as: 'placement', attributes: ['id', 'mentorId'], include: [{ model: Student, as: 'student', attributes: ['id', 'fullName'] }] }];

exports.createWorkLog = async (req, res) => {
  const v = H.parse(S.workLogCreate, req.body, res); if (!v) return;
  const p = await findAccessiblePlacement(req.user, v.placementId); // intern faqat o'z amaliyotiga
  if (!p) return H.fail(res, 404, 'Amaliyot topilmadi');
  if (p.status !== 'ongoing') return H.fail(res, 400, 'Qayd faqat "Davom etmoqda" holatidagi amaliyotga kiritiladi');
  if (!H.isIso(v.date)) return H.fail(res, 400, 'Sana noto‘g‘ri');
  if (v.date > H.todayStr()) return H.fail(res, 400, 'Kelajak sanaga qayd kiritib bo‘lmaydi');
  if (v.date < p.startDate || v.date > p.endDate) return H.fail(res, 400, 'Sana amaliyot muddati ichida bo‘lishi kerak');
  const rule = checkRules(p, v); if (rule) return H.fail(res, 400, rule);

  const data = {
    placementId: p.id, date: v.date, hours: v.hours, attendance: v.attendance, task: v.task || null,
    resultUrl: v.resultUrl || null, comment: v.comment || null, authorId: req.user.id,
  };
  const coord = req.user.role === 'coordinator';
  if (coord) { // mentorning og'zaki ma'lumoti asosida: mentor nomi va sabab majburiy, "koordinator kiritgan" deb belgilanadi
    if (!onBehalfOk(v)) return H.fail(res, 400, 'Koordinator nomidan kiritishda mentor nomi va sabab majburiy');
    Object.assign(data, {
      status: 'approved', createdByCoordinator: true, decisionOnBehalf: true, onBehalfMentorName: v.onBehalfMentorName, onBehalfReason: v.onBehalfReason,
      approvedById: req.user.id, approvedAt: new Date(),
    });
  } else {
    data.status = v.submit === false ? 'draft' : 'submitted';
  }
  try {
    const log = await sequelize.transaction(async (t) => {
      const l = await WorkLog.create(data, { transaction: t });
      if (coord) {
        await H.recalcApprovedHours(p.id, t);
        await H.audit(req.user.id, 'WORKLOG_ON_BEHALF', { workLogId: l.id, date: l.date, hours: l.hours, mentor: v.onBehalfMentorName }, v.onBehalfReason, t);
      }
      return l;
    });
    H.ok(res, log, 201);
  } catch (e) {
    if (e.name === 'SequelizeUniqueConstraintError') return H.fail(res, 409, 'Ushbu sanaga qayd allaqachon mavjud');
    throw e;
  }
};

// Qaytarilgan yoki qoralama qaydni amaliyotchi tuzatadi. Tasdiqlangan qaydni bevosita o'zgartirib bo'lmaydi (tuzatish so'rovi kerak).
exports.updateWorkLog = async (req, res) => {
  const v = H.parse(S.workLogUpdate, req.body, res); if (!v) return;
  const log = await WorkLog.findByPk(req.params.id);
  const p = log && (await findAccessiblePlacement(req.user, log.placementId));
  if (!log || !p) return H.fail(res, 404, 'Qayd topilmadi');
  if (!['draft', 'rejected'].includes(log.status)) return H.fail(res, 403, 'Yuborilgan yoki tasdiqlangan qaydni o‘zgartirib bo‘lmaydi (tasdiqlangan qayd uchun tuzatish so‘rovi oching)');
  if (p.status !== 'ongoing') return H.fail(res, 400, 'Qayd faqat "Davom etmoqda" holatidagi amaliyotda tahrirlanadi');
  if (H.versionConflict(log, v.version)) return H.fail(res, 409, H.CONFLICT_MSG);
  const merged = { ...pick(v), date: log.date };
  const rule = checkRules(p, merged); if (rule) return H.fail(res, 400, rule);
  await log.update({ ...pick(v), status: v.submit === false ? 'draft' : 'submitted', rejectionComment: null, rejectedById: null, rejectedAt: null });
  H.ok(res, log);
};

// Mentor (faqat o'z amaliyotchisi) yoki koordinator (mentor nomi + sabab bilan) tasdiqlaydi / izoh bilan qaytaradi
const decide = (kind) => async (req, res) => {
  const v = H.parse(kind === 'approve' ? S.workLogApprove : S.workLogReject, req.body, res); if (!v) return;
  const log = await WorkLog.findByPk(req.params.id);
  const p = log && (await findAccessiblePlacement(req.user, log.placementId));
  if (!log || !p) return H.fail(res, 404, 'Qayd topilmadi');
  const coord = req.user.role === 'coordinator';
  if (coord && !onBehalfOk(v)) return H.fail(res, 400, 'Koordinator nomidan qaror kiritishda mentor nomi va sabab majburiy');
  if (log.status !== 'submitted') return H.fail(res, 400, 'Faqat "Yuborildi" holatidagi qaydni ko‘rib chiqish mumkin');
  if (H.versionConflict(log, v.version)) return H.fail(res, 409, H.CONFLICT_MSG);

  await sequelize.transaction(async (t) => {
    const by = { decisionOnBehalf: coord, onBehalfMentorName: coord ? v.onBehalfMentorName : null, onBehalfReason: coord ? v.onBehalfReason : null };
    if (kind === 'approve') await log.update({ status: 'approved', approvedById: req.user.id, approvedAt: new Date(), rejectedById: null, rejectedAt: null, rejectionComment: null, ...by }, { transaction: t });
    else await log.update({ status: 'rejected', rejectionComment: v.comment, rejectedById: req.user.id, rejectedAt: new Date(), approvedById: null, approvedAt: null, ...by }, { transaction: t });
    await H.recalcApprovedHours(log.placementId, t); // o'tgan soat = faqat tasdiqlanganlar yig'indisi
    await H.audit(req.user.id, `WORKLOG_${kind.toUpperCase()}${coord ? '_ON_BEHALF' : ''}`, { workLogId: log.id, date: log.date, hours: log.hours, ...(coord ? { mentor: v.onBehalfMentorName } : {}) }, coord ? v.onBehalfReason : (v.comment || 'Mentor qarori'), t);
  });
  H.ok(res, log);
};
exports.approveWorkLog = decide('approve');
exports.rejectWorkLog = decide('reject');

exports.getWorkLogs = async (req, res) => {
  const pWhere = { ...(await placementScope(req.user)) };
  if (H.isUuid(req.query.placementId)) pWhere.id = req.query.placementId;
  const ids = (await Placement.findAll({ where: pWhere, attributes: ['id'] })).map((p) => p.id);
  const where = { placementId: ids };
  if (['draft', 'submitted', 'approved', 'rejected'].includes(req.query.status)) where.status = req.query.status;
  if (req.query.from && !H.isIso(req.query.from)) return H.fail(res, 400, '"from" sanasi YYYY-MM-DD bo‘lishi kerak');
  if (req.query.to && !H.isIso(req.query.to)) return H.fail(res, 400, '"to" sanasi YYYY-MM-DD bo‘lishi kerak');
  if (req.query.from) where.date = { ...(where.date || {}), [Op.gte]: req.query.from };
  if (req.query.to) where.date = { ...(where.date || {}), [Op.lte]: req.query.to };
  const { page, limit, offset } = H.paging(req.query, 50);
  const { count, rows } = await WorkLog.findAndCountAll({
    where, limit, offset, order: [['date', req.query.order === 'asc' ? 'ASC' : 'DESC']], distinct: true,
    include: [...WITH_STUDENT, { model: WorkLogCorrection, as: 'corrections', where: { status: 'pending' }, required: false, attributes: ['id', 'status'] }],
  });
  H.ok(res, rows, 200, H.meta(count, page, limit));
};

// ---------------- TUZATISH SO'ROVLARI (tasdiqlangan qayd uchun) ----------------
exports.requestCorrection = async (req, res) => {
  const v = H.parse(S.correctionRequest, req.body, res); if (!v) return;
  const log = await WorkLog.findByPk(req.params.id);
  const p = log && (await findAccessiblePlacement(req.user, log.placementId));
  if (!log || !p) return H.fail(res, 404, 'Qayd topilmadi');
  if (log.status !== 'approved') return H.fail(res, 400, 'Tuzatish so‘rovi faqat tasdiqlangan qayd uchun ochiladi (qoralama/qaytarilgan qaydni to‘g‘ridan-to‘g‘ri tuzating)');
  if (p.status !== 'ongoing') return H.fail(res, 400, 'Tuzatish so‘rovi faqat "Davom etmoqda" holatidagi amaliyotda ochiladi');
  if (H.versionConflict(log, v.version)) return H.fail(res, 409, H.CONFLICT_MSG);
  const proposed = pick(v);
  const previous = pick(log);
  const rule = checkRules(p, { ...proposed, date: log.date }); if (rule) return H.fail(res, 400, rule);
  if (FIELDS.every((k) => proposed[k] === previous[k])) return H.fail(res, 400, 'Hech narsa o‘zgartirilmagan');
  if (await WorkLogCorrection.count({ where: { workLogId: log.id, status: 'pending' } })) return H.fail(res, 409, 'Bu qayd uchun tuzatish so‘rovi allaqachon ochilgan');
  try {
    const c = await sequelize.transaction(async (t) => {
      const created = await WorkLogCorrection.create({ workLogId: log.id, requestedById: req.user.id, reason: v.reason, proposed, previous }, { transaction: t });
      await H.audit(req.user.id, 'WORKLOG_CORRECTION_REQUEST', { workLogId: log.id, correctionId: created.id, old: previous, new: proposed }, v.reason, t);
      return created;
    });
    H.ok(res, c, 201);
  } catch (e) {
    if (e.name === 'SequelizeUniqueConstraintError') return H.fail(res, 409, 'Bu qayd uchun tuzatish so‘rovi allaqachon ochilgan');
    throw e;
  }
};

exports.getCorrections = async (req, res) => {
  const pWhere = { ...(await placementScope(req.user)) };
  if (H.isUuid(req.query.placementId)) pWhere.id = req.query.placementId;
  const ids = (await Placement.findAll({ where: pWhere, attributes: ['id'] })).map((p) => p.id);
  const where = {};
  where.status = ['pending', 'approved', 'rejected'].includes(req.query.status) ? req.query.status : 'pending';
  const { page, limit, offset } = H.paging(req.query, 50);
  const { count, rows } = await WorkLogCorrection.findAndCountAll({
    where, limit, offset, order: [['createdAt', 'DESC']], distinct: true,
    include: [{ model: WorkLog, as: 'workLog', required: true, where: { placementId: ids }, include: WITH_STUDENT }],
  });
  H.ok(res, rows, 200, H.meta(count, page, limit));
};

const decideCorrection = (kind) => async (req, res) => {
  const v = H.parse(kind === 'approve' ? S.correctionApprove : S.correctionReject, req.body, res); if (!v) return;
  const corr = await WorkLogCorrection.findByPk(req.params.cid, { include: [{ model: WorkLog, as: 'workLog' }] });
  const p = corr && (await findAccessiblePlacement(req.user, corr.workLog.placementId));
  if (!corr || !p) return H.fail(res, 404, 'Tuzatish so‘rovi topilmadi');
  const coord = req.user.role === 'coordinator';
  if (coord && !onBehalfOk(v)) return H.fail(res, 400, 'Koordinator nomidan qaror kiritishda mentor nomi va sabab majburiy');
  if (corr.status !== 'pending') return H.fail(res, 400, 'Bu so‘rov allaqachon ko‘rib chiqilgan');
  if (H.versionConflict(corr, v.version)) return H.fail(res, 409, H.CONFLICT_MSG);
  const by = { decisionOnBehalf: coord, onBehalfMentorName: coord ? v.onBehalfMentorName : null, onBehalfReason: coord ? v.onBehalfReason : null };
  await sequelize.transaction(async (t) => {
    if (kind === 'approve') {
      // Yangi versiya qayta tasdiqlanadi: qayd yangilanadi va soatlar qayta hisoblanadi
      await corr.workLog.update({ ...corr.proposed, status: 'approved', approvedById: req.user.id, approvedAt: new Date(), rejectionComment: null, ...by }, { transaction: t });
      await corr.update({ status: 'approved', decidedById: req.user.id, decidedAt: new Date(), decisionComment: v.comment || null, ...by }, { transaction: t });
      await H.recalcApprovedHours(corr.workLog.placementId, t);
    } else {
      await corr.update({ status: 'rejected', decidedById: req.user.id, decidedAt: new Date(), decisionComment: v.comment, ...by }, { transaction: t });
    }
    await H.audit(req.user.id, `WORKLOG_CORRECTION_${kind.toUpperCase()}${coord ? '_ON_BEHALF' : ''}`, { workLogId: corr.workLogId, correctionId: corr.id, old: corr.previous, new: corr.proposed, ...(coord ? { mentor: v.onBehalfMentorName } : {}) }, coord ? v.onBehalfReason : (v.comment || 'Mentor qarori'), t);
  });
  H.ok(res, corr);
};
exports.approveCorrection = decideCorrection('approve');
exports.rejectCorrection = decideCorrection('reject');
