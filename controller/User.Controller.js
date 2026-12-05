const bcrypt = require('bcryptjs');
const { Op, fn, col } = require('sequelize');
const { User, Student, Company, Placement, sequelize } = require('../models');
const { signToken, verifyToken, pwStamp } = require('../config/jwt');
const S = require('../validation/schemas');
const H = require('../utils/helpers');

const ACTIVE = ['placed', 'ongoing', 'paused'];
const frontBase = () => (process.env.FRONTEND_URL || 'http://localhost:5173').split(',')[0].trim().replace(/\/$/, '');

// Koordinator: 72 soatlik bir martalik taklif havolasi (ochiq ro'yxatdan o'tish YO'Q).
// Havola ochilib akkaunt yaratilgach email band bo'ladi => havola qayta ishlamaydi (bir martalik).
exports.createInviteLink = async (req, res) => {
  const v = H.parse(S.invite, req.body, res); if (!v) return;
  let email = v.email;
  const payload = { purpose: 'invite', role: v.role, invitedBy: req.user.id };

  if (v.role === 'mentor') {
    if (!email || !v.companyId || !v.fullName) return H.fail(res, 400, 'Mentor uchun email, F.I.Sh. va kompaniya majburiy');
    const c = await Company.findOne({ where: { id: v.companyId, status: 'active' } });
    if (!c) return H.fail(res, 404, 'Kompaniya topilmadi yoki arxivda');
    Object.assign(payload, { companyId: c.id, fullName: v.fullName, phone: v.phone || null });
  } else {
    if (!v.studentId) return H.fail(res, 400, 'Amaliyotchi uchun studentId majburiy');
    const s = await Student.findByPk(v.studentId);
    if (!s || s.status !== 'active') return H.fail(res, 404, 'O‘quvchi profili topilmadi yoki arxivda');
    if (s.userId) return H.fail(res, 409, 'Bu o‘quvchining akkaunti allaqachon ulangan');
    email = email || s.email;
    if (!email) return H.fail(res, 400, 'Email majburiy');
    Object.assign(payload, { studentId: s.id, fullName: s.fullName, phone: s.phone });
  }
  email = String(email).toLowerCase();
  if (await User.findOne({ where: { email } })) return H.fail(res, 409, 'Bu email bilan akkaunt allaqachon mavjud');

  payload.email = email;
  const token = signToken(payload, '72h');
  await H.audit(req.user.id, 'USER_INVITE', { email, role: v.role }, 'Taklif havolasi yaratildi (72 soat)');
  H.ok(res, { inviteLink: `${frontBase()}/register?token=${token}`, email, role: v.role, expiresIn: '72 soat' });
};

exports.registerUser = async (req, res) => {
  const v = H.parse(S.accept, req.body, res); if (!v) return;
  let inv;
  try { inv = verifyToken(v.token); } catch { return H.fail(res, 400, 'Taklif havolasi yaroqsiz yoki muddati tugagan. Koordinatordan yangi taklif so‘rang.'); }
  if (inv.purpose !== 'invite') return H.fail(res, 400, 'Taklif havolasi yaroqsiz');
  if (await User.findOne({ where: { email: inv.email } })) return H.fail(res, 409, 'Bu havola allaqachon ishlatilgan');

  const hash = await bcrypt.hash(v.password, 10);
  const user = await sequelize.transaction(async (t) => {
    const u = await User.create({
      email: inv.email, password: hash, role: inv.role, status: 'active',
      companyId: inv.companyId || null, fullName: inv.fullName || null, phone: inv.phone || null,
    }, { transaction: t });
    if (inv.role === 'intern' && inv.studentId) {
      // faqat hali ulanmagan profilga ulanadi (rol va biriktirish tokendan olinadi, foydalanuvchi o'zgartira olmaydi)
      const [n] = await Student.update({ userId: u.id }, { where: { id: inv.studentId, userId: null }, transaction: t });
      if (!n) throw Object.assign(new Error('O‘quvchi profili topilmadi yoki allaqachon ulangan'), { status: 409 });
    }
    await H.audit(u.id, 'USER_REGISTERED', { userId: u.id, role: u.role }, 'Taklif havolasi orqali akkaunt faollashtirildi', t);
    return u;
  });
  H.ok(res, { id: user.id, email: user.email, role: user.role }, 201); // parol hashi qaytarilmaydi
};

// Login javobi tekis (flat): { token, role, id, email } — frontend Login sahifasi shuni kutadi
exports.loginUser = async (req, res) => {
  const v = H.parse(S.login, req.body, res); if (!v) return;
  const user = await User.findOne({ where: { email: v.email } });
  const ok = user && user.status === 'active' && (await bcrypt.compare(v.password, user.password));
  if (!ok) return H.fail(res, 401, 'Email yoki parol noto‘g‘ri, yoki akkaunt faol emas'); // qaysi biri ekani aytilmaydi
  res.json({ token: signToken({ id: user.id, role: user.role, ps: pwStamp(user.password) }), role: user.role, id: user.id, email: user.email });
};

// Koordinator parolni tiklash havolasini yaratadi va o'zi ulashadi (email xabarlari keyingi bosqich — TZ 1)
exports.createResetLink = async (req, res) => {
  const u = await User.findByPk(req.params.id);
  if (!u || u.status !== 'active') return H.fail(res, 404, 'Faol foydalanuvchi topilmadi');
  const token = signToken({ purpose: 'reset', id: u.id, ps: pwStamp(u.password) }, '72h');
  await H.audit(req.user.id, 'USER_RESET_LINK', { userId: u.id }, 'Parolni tiklash havolasi yaratildi (72 soat)');
  H.ok(res, { resetLink: `${frontBase()}/reset-password?token=${token}`, email: u.email, expiresIn: '72 soat' });
};

exports.resetPassword = async (req, res) => {
  const v = H.parse(S.resetPassword, req.body, res); if (!v) return;
  let t;
  try { t = verifyToken(v.token); } catch { return H.fail(res, 400, 'Havola yaroqsiz yoki muddati tugagan'); }
  if (t.purpose !== 'reset') return H.fail(res, 400, 'Havola yaroqsiz');
  const u = await User.findByPk(t.id);
  if (!u || u.status !== 'active' || t.ps !== pwStamp(u.password)) return H.fail(res, 400, 'Havola allaqachon ishlatilgan yoki yaroqsiz');
  await u.update({ password: await bcrypt.hash(v.password, 10) });
  await H.audit(u.id, 'USER_PASSWORD_RESET', { userId: u.id }, 'Parol tiklash havolasi orqali almashtirildi');
  H.ok(res, { id: u.id });
};

exports.me = async (req, res) => {
  const user = await User.findByPk(req.user.id, {
    attributes: { exclude: ['password'] },
    include: [{ model: Student, as: 'studentProfile' }, { model: Company, as: 'company' }],
  });
  // today/now: Asia/Tashkent bo'yicha server vaqti (brauzer vaqti emas) — TZ 1
  H.ok(res, { ...user.toJSON(), today: H.todayStr(), now: H.nowLocal() });
};

exports.listUsers = async (req, res) => {
  const where = {};
  if (['coordinator', 'intern', 'mentor'].includes(req.query.role)) where.role = req.query.role;
  if (['active', 'inactive'].includes(req.query.status)) where.status = req.query.status;
  if (H.isUuid(req.query.companyId)) where.companyId = req.query.companyId;
  if (req.query.search) where[Op.or] = [
    { fullName: { [Op.iLike]: `%${H.escapeLike(req.query.search)}%` } },
    { email: { [Op.iLike]: `%${H.escapeLike(req.query.search)}%` } },
  ];
  const { page, limit, offset } = H.paging(req.query, 50);
  const { count, rows } = await User.findAndCountAll({
    where, attributes: { exclude: ['password'] }, limit, offset, order: [['createdAt', 'DESC']],
    include: [{ model: Company, as: 'company', attributes: ['id', 'name'] }],
  });
  // Mentor: faol biriktirishlar soni (TZ 3)
  const counts = {};
  const mentorIds = rows.filter((r) => r.role === 'mentor').map((r) => r.id);
  if (mentorIds.length) {
    const g = await Placement.findAll({ where: { mentorId: mentorIds, status: ACTIVE }, attributes: ['mentorId', [fn('COUNT', col('id')), 'n']], group: ['mentorId'], raw: true });
    for (const x of g) counts[x.mentorId] = Number(x.n);
  }
  H.ok(res, rows.map((r) => ({ ...r.toJSON(), ...(r.role === 'mentor' ? { activePlacements: counts[r.id] || 0 } : {}) })), 200, H.meta(count, page, limit));
};

exports.updateProfile = async (req, res) => {
  const v = H.parse(S.userProfile, req.body, res); if (!v) return;
  const u = await User.findByPk(req.params.id);
  if (!u) return H.fail(res, 404, 'Foydalanuvchi topilmadi');
  if (H.versionConflict(u, v.version)) return H.fail(res, 409, H.CONFLICT_MSG);
  const before = { fullName: u.fullName, phone: u.phone };
  await u.update({ fullName: v.fullName ?? u.fullName, phone: v.phone === undefined ? u.phone : (v.phone || null) });
  await H.audit(req.user.id, 'USER_PROFILE_UPDATE', { userId: u.id, ...H.diff(before, { fullName: u.fullName, phone: u.phone }, ['fullName', 'phone']) }, 'Profil yangilandi');
  H.ok(res, { id: u.id, fullName: u.fullName, phone: u.phone, version: u.version });
};

// Faolsizlantirish: kirish huquqi darhol bekor bo'ladi (auth.js har so'rovda tekshiradi); yozuvlar muallifi saqlanadi
exports.setUserStatus = async (req, res) => {
  const v = H.parse(S.userStatus, req.body, res); if (!v) return;
  if (req.params.id === req.user.id) return H.fail(res, 400, 'O‘zingizni faolsizlantira olmaysiz');
  const u = await User.findByPk(req.params.id);
  if (!u) return H.fail(res, 404, 'Foydalanuvchi topilmadi');
  if (H.versionConflict(u, v.version)) return H.fail(res, 409, H.CONFLICT_MSG);
  if (u.role === 'coordinator' && v.status === 'inactive') {
    const others = await User.count({ where: { role: 'coordinator', status: 'active', id: { [Op.ne]: u.id } } });
    if (!others) return H.fail(res, 409, 'Oxirgi faol koordinatorni faolsizlantirib bo‘lmaydi');
  }
  const old = u.status;
  await u.update({ status: v.status });
  await H.audit(req.user.id, 'USER_STATUS_CHANGE', { userId: u.id, role: u.role, old, new: v.status }, v.reason);
  const activePlacements = u.role === 'mentor' ? await Placement.count({ where: { mentorId: u.id, status: ACTIVE } }) : 0;
  H.ok(res, { id: u.id, status: u.status, version: u.version, activePlacements });
};
