const { Op } = require('sequelize');
const { ActionItem, Placement, Student, User } = require('../models');
const S = require('../validation/schemas');
const H = require('../utils/helpers');
const { placementScope, findAccessiblePlacement } = require('../middlewares/access');

const include = [
  { model: Placement, as: 'placement', attributes: ['id', 'studentId'], include: [{ model: Student, as: 'student', attributes: ['id', 'fullName'] }] },
  { model: User, as: 'responsible', attributes: ['id', 'fullName', 'email'] },
];

// Mas'ul faqat shu amaliyotga aloqador kishi bo'lishi mumkin: koordinator, shu amaliyotning mentori yoki amaliyotchisi.
// (Aks holda begona foydalanuvchiga o'quvchining muammosi ko'rinib qolardi — TZ: "Faqat tegishli foydalanuvchilar ko'radi")
const validResponsible = async (placementId, userId) => {
  if (!userId) return true;
  const u = await User.findByPk(userId, { attributes: ['id', 'role', 'status'] });
  if (!u || u.status !== 'active') return false;
  if (u.role === 'coordinator') return true;
  const p = await Placement.findByPk(placementId, { attributes: ['mentorId', 'studentId'], include: [{ model: Student, as: 'student', attributes: ['userId'] }] });
  return !!p && (p.mentorId === u.id || p.student?.userId === u.id);
};

// Faqat tegishli foydalanuvchilar: koordinator hammasini, mentor o'z amaliyotchilariniki, boshqalar o'zi mas'ul bo'lganini
exports.getActionItems = async (req, res) => {
  const where = {};
  if (req.user.role !== 'coordinator') {
    const ids = (await Placement.findAll({ where: await placementScope(req.user), attributes: ['id'] })).map((p) => p.id);
    where[Op.or] = [{ placementId: req.user.role === 'mentor' ? ids : [] }, { responsibleId: req.user.id }];
  }
  if (['open', 'in_progress', 'resolved'].includes(req.query.status)) where.status = req.query.status;
  if (H.isUuid(req.query.placementId)) where.placementId = req.query.placementId;
  const { page, limit, offset } = H.paging(req.query, 50);
  const { count, rows } = await ActionItem.findAndCountAll({ where, include, limit, offset, order: [['createdAt', 'DESC']] });
  H.ok(res, rows, 200, H.meta(count, page, limit));
};

exports.createActionItem = async (req, res) => {
  const v = H.parse(S.actionCreate, req.body, res); if (!v) return;
  const p = await findAccessiblePlacement(req.user, v.placementId);
  if (!p) return H.fail(res, 404, 'Amaliyot topilmadi');
  if (!(await validResponsible(p.id, v.responsibleId))) return H.fail(res, 400, 'Mas‘ul shu amaliyotning mentori, amaliyotchisi yoki koordinator bo‘lishi kerak');
  const item = await ActionItem.create({ ...v, source: 'manual', createdById: req.user.id });
  await H.audit(req.user.id, 'ACTION_ITEM_CREATE', { actionItemId: item.id, placementId: p.id }, 'Muammo kartasi ochildi');
  H.ok(res, item, 201);
};

exports.updateActionItem = async (req, res) => {
  const v = H.parse(S.actionUpdate, req.body, res); if (!v) return;
  const item = await ActionItem.findByPk(req.params.id);
  if (!item) return H.fail(res, 404, 'Muammo kartasi topilmadi');
  const mine = item.responsibleId === req.user.id;
  const p = await findAccessiblePlacement(req.user, item.placementId);
  if (!p && !mine) return H.fail(res, 404, 'Muammo kartasi topilmadi');
  if (H.versionConflict(item, v.version)) return H.fail(res, 409, H.CONFLICT_MSG);
  if (v.status === 'resolved' && !(v.result || item.result)) return H.fail(res, 400, 'Hal qilindi holati uchun natija majburiy');
  // Faqat mas'ul bo'lib, amaliyotga ruxsati bo'lmagan foydalanuvchi mas'ulni o'zgartira olmaydi
  if (req.user.role !== 'coordinator' && !p) delete v.responsibleId;
  if (v.responsibleId !== undefined && !(await validResponsible(item.placementId, v.responsibleId))) return H.fail(res, 400, 'Mas‘ul shu amaliyotning mentori, amaliyotchisi yoki koordinator bo‘lishi kerak');
  const { version, ...fields } = v;
  const before = item.toJSON();
  await item.update({ ...fields, resolvedAt: fields.status === 'resolved' ? new Date() : (fields.status ? null : item.resolvedAt) });
  await H.audit(req.user.id, 'ACTION_ITEM_UPDATE', { actionItemId: item.id, ...H.diff(before, item.toJSON(), ['description', 'responsibleId', 'dueDate', 'status', 'result']) }, fields.result || 'Muammo kartasi yangilandi');
  H.ok(res, item);
};
