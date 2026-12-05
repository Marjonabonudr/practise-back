const { Op, literal } = require('sequelize');
const { Student, User, Placement, Company } = require('../models');
const S = require('../validation/schemas');
const H = require('../utils/helpers');

const ACTIVE = ['placed', 'ongoing', 'paused'];
const NO_ACTIVE_PLACEMENT = literal(`"Student"."id" NOT IN (SELECT "studentId" FROM "Placements" WHERE status IN ('placed','ongoing','paused'))`);

exports.createStudent = async (req, res) => {
  const v = H.parse(S.student, req.body, res); if (!v) return; // userId qabul qilinmaydi (stripUnknown)
  if ((await Student.findOne({ where: { email: v.email } })) || (await User.findOne({ where: { email: v.email } }))) {
    return H.fail(res, 409, 'Bu email bilan o‘quvchi yoki akkaunt allaqachon mavjud');
  }
  const s = await Student.create(v);
  await H.audit(req.user.id, 'STUDENT_CREATE', { studentId: s.id }, 'O‘quvchi profili yaratildi');
  H.ok(res, s, 201);
};

// ?search= (ism, email, telefon, guruh) &status=active|archive|all &free=1 (faol amaliyoti yo'qlar) &page= &limit=
exports.getStudents = async (req, res) => {
  const and = [];
  if (req.query.status !== 'all') and.push({ status: req.query.status === 'archive' ? 'archive' : 'active' });
  if (req.query.free === '1') and.push(NO_ACTIVE_PLACEMENT);
  if (req.query.search) {
    const q = `%${H.escapeLike(req.query.search)}%`;
    and.push({ [Op.or]: [{ fullName: { [Op.iLike]: q } }, { email: { [Op.iLike]: q } }, { phone: { [Op.iLike]: q } }, { group: { [Op.iLike]: q } }, { field: { [Op.iLike]: q } }] });
  }
  const { page, limit, offset } = H.paging(req.query, 50);
  const { count, rows } = await Student.findAndCountAll({
    where: { [Op.and]: and }, limit, offset, order: [['fullName', 'ASC']],
    include: [{ model: User, as: 'user', attributes: ['id', 'status'], required: false }],
  });
  const busy = new Set((await Placement.findAll({
    where: { studentId: rows.map((r) => r.id), status: ACTIVE }, attributes: ['studentId'],
  })).map((p) => p.studentId));
  H.ok(res, rows.map((s) => {
    const j = s.toJSON();
    // akkaunt holati (TZ 3): none = hali taklif qabul qilinmagan
    return { ...j, user: undefined, hasAccount: !!s.userId, accountStatus: s.user ? s.user.status : 'none', hasActivePlacement: busy.has(s.id) };
  }), 200, H.meta(count, page, limit));
};

// Q2: o'quvchi faqat o'zini, mentor faqat o'ziga biriktirilgan o'quvchini ko'radi (ruxsat yo'q = mavjud emas, 404)
exports.getStudentById = async (req, res) => {
  const s = await Student.findByPk(req.params.id, { include: [{ model: User, as: 'user', attributes: ['id', 'email', 'status'] }] });
  if (!s) return H.fail(res, 404, 'O‘quvchi topilmadi');
  const pWhere = { studentId: s.id };
  if (req.user.role === 'intern' && s.userId !== req.user.id) return H.fail(res, 404, 'O‘quvchi topilmadi');
  if (req.user.role === 'mentor') {
    pWhere.mentorId = req.user.id; // mentor faqat o'zining joylashtirishlari doirasidagi tarixni ko'radi
    if (!(await Placement.count({ where: pWhere }))) return H.fail(res, 404, 'O‘quvchi topilmadi');
  }
  const placements = await Placement.findAll({
    where: pWhere, order: [['startDate', 'DESC']],
    include: [{ model: Company, as: 'company', attributes: ['id', 'name'] }, { model: User, as: 'mentor', attributes: ['id', 'fullName', 'email'] }],
  });
  H.ok(res, { ...s.toJSON(), placements: placements.map((p) => H.serializePlacement(p, req.user.role)) });
};

exports.updateStudent = async (req, res) => {
  const v = H.parse(S.studentUpdate, req.body, res); if (!v) return;
  const s = await Student.findByPk(req.params.id);
  if (!s) return H.fail(res, 404, 'O‘quvchi topilmadi');
  if (H.versionConflict(s, v.version)) return H.fail(res, 409, H.CONFLICT_MSG);
  if (v.email && v.email !== s.email) {
    if (s.userId) return H.fail(res, 409, 'Akkaunt ulangan o‘quvchining emailini o‘zgartirib bo‘lmaydi');
    if ((await Student.findOne({ where: { email: v.email } })) || (await User.findOne({ where: { email: v.email } }))) return H.fail(res, 409, 'Bu email band');
  }
  if (v.status === 'archive' && (await Placement.count({ where: { studentId: s.id, status: ACTIVE } }))) {
    return H.fail(res, 409, 'O‘quvchida faol amaliyot bor, avval uni yakunlang');
  }
  const { version, ...fields } = v;
  const before = s.toJSON();
  await s.update(fields);
  await H.audit(req.user.id, 'STUDENT_UPDATE', { studentId: s.id, ...H.diff(before, s.toJSON(), Object.keys(fields)) }, 'Profil yangilandi');
  H.ok(res, s);
};

exports.deleteStudent = async (req, res) => { // arxivlash (tarix saqlanadi)
  const s = await Student.findByPk(req.params.id);
  if (!s) return H.fail(res, 404, 'O‘quvchi topilmadi');
  if (await Placement.count({ where: { studentId: s.id, status: ACTIVE } })) return H.fail(res, 409, 'O‘quvchida faol amaliyot bor');
  await s.update({ status: 'archive' });
  await H.audit(req.user.id, 'STUDENT_ARCHIVE', { studentId: s.id }, 'O‘quvchi arxivlandi');
  H.ok(res, s);
};
