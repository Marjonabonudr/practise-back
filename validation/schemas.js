// Barcha kiruvchi ma'lumotlar shu sxemalardan o'tadi (TZ 7: "kiruvchi matnlarni tekshirish").
// stripUnknown ishlatiladi: role, status, userId kabi kutilmagan maydonlar jim olib tashlanadi.
const Joi = require('joi');

const uuid = Joi.string().uuid();
const isoDate = Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).messages({ 'string.pattern.base': 'Sana YYYY-MM-DD formatida bo‘lishi kerak' });
const text = (max = 1000) => Joi.string().trim().max(max);
const optText = (max = 1000) => text(max).allow('', null);
const reqText = (max = 1000, min = 1) => text(max).min(min).required();
const httpUrl = Joi.string().trim().uri({ scheme: ['http', 'https'] }).max(2000).messages({ 'string.uriCustomScheme': 'Havola faqat http yoki https bo‘lishi kerak', 'string.uri': 'Havola noto‘g‘ri' });
// Optimistik versiya: yozuvni tahrirlash/qaror qabul qilishda MAJBURIY (TZ 7: oxirgi yozuv jim yo'qolmasin)
const version = Joi.number().integer().min(0).required().messages({ 'any.required': 'Yozuv versiyasi (version) yuborilmadi — sahifani yangilang' });
const score = Joi.number().integer().min(1).max(5).allow(null); // null = "Baholanmadi"
const requiredScore = score.required().messages({ 'any.required': 'Har bir mezon uchun 1–5 ball yoki null ("Baholanmadi") yuboring' });
const phone = Joi.string().trim().pattern(/^\+?[0-9]{9,15}$/).messages({ 'string.pattern.base': 'Telefon raqami noto‘g‘ri (masalan +998901234567)' });
const email = Joi.string().trim().lowercase().email(); // emaillar doim kichik harfda saqlanadi (A@x.uz == a@x.uz)
const password = Joi.string().min(8).max(100);

// ---------- Auth / foydalanuvchilar ----------
const login = Joi.object({ email: email.required(), password: Joi.string().required() });
const invite = Joi.object({
  email,
  role: Joi.string().valid('intern', 'mentor').required(),
  companyId: uuid.allow(null),
  studentId: uuid.allow(null),
  fullName: text(150), phone: phone.allow('', null),
});
const accept = Joi.object({ token: Joi.string().required(), password: password.required() });
const resetPassword = Joi.object({ token: Joi.string().required(), password: password.required() });
const userStatus = Joi.object({ status: Joi.string().valid('active', 'inactive').required(), reason: reqText(500, 3), version });
const userProfile = Joi.object({ fullName: text(150).min(3), phone: phone.allow('', null), version });

// ---------- Kompaniya / o'quvchi ----------
const company = Joi.object({
  name: text(150).min(2).required(), field: text(150).required(), address: text(250).required(), contact: text(150).required(),
  status: Joi.string().valid('active', 'archive'),
});
const companyUpdate = company.fork(['name', 'field', 'address', 'contact'], (s) => s.optional()).keys({ version });

const student = Joi.object({
  fullName: text(150).min(3).required(), email: email.required(), phone: phone.required(),
  field: text(150).required(), group: optText(50),
});
const studentUpdate = student.fork(['fullName', 'email', 'phone', 'field'], (s) => s.optional()).keys({ status: Joi.string().valid('active', 'archive'), version });

// ---------- Joylashtirish ----------
const placementCreate = Joi.object({
  studentId: uuid.required(), companyId: uuid.required(), mentorId: uuid.required(),
  startDate: isoDate.required(), endDate: isoDate.required(),
  workDays: Joi.array().items(Joi.number().integer().min(1).max(7)).min(1).unique().default([1, 2, 3, 4, 5]),
  dailyHours: Joi.number().min(0.5).max(12).multiple(0.5).required(),
  excludedDates: Joi.array().items(isoDate).unique().default([]),
  format: Joi.string().valid('office', 'remote', 'hybrid').default('office'),
  goals: Joi.array().items(text(300).min(3)).min(3).max(5).required(), // TZ: 3–5 ta tekshiriladigan natija
  plannedHours: Joi.number().positive().max(5000).multiple(0.5),
  plannedHoursReason: text(500).min(3).when('plannedHours', { is: Joi.exist(), then: Joi.required() }),
});
const placementStatus = Joi.object({
  status: Joi.string().valid('ongoing', 'paused', 'terminated', 'completed').required(),
  reason: optText(500), conclusion: optText(2000), newEndDate: isoDate, plannedHours: Joi.number().positive().max(5000).multiple(0.5),
  pauseFrom: isoDate, version,
});
const placementHiring = Joi.object({
  hiringStatus: Joi.string().valid('not_discussed', 'under_review', 'offered', 'accepted', 'started', 'not_offered', 'rejected', 'canceled').required(),
  hiringPosition: optText(150), hiringCompany: optText(150), offerDate: isoDate.allow(null), acceptDate: isoDate.allow(null),
  workStartDate: isoDate.allow(null), hiringNote: optText(1000), reason: optText(500), version,
});
const mentorChange = Joi.object({ mentorId: uuid.required(), reason: reqText(500, 3), version });
const exemptWeeks = Joi.object({ weeks: Joi.array().items(isoDate).unique().max(120).required(), reason: reqText(500, 3), version });

const onBehalf = { onBehalfMentorName: text(150), onBehalfReason: text(500) };
const finalAssessment = Joi.object({
  discipline: requiredScore, workQuality: requiredScore, deadlineCompliance: requiredScore, learningIndependence: requiredScore, teamwork: requiredScore,
  skillsSummary: reqText(2000, 3), hireRecommendation: Joi.string().valid('recommend', 'not_recommend', 'undecided').required(),
  ...onBehalf,
});

// ---------- Kunlik qaydlar ----------
const attendance = Joi.string().valid('present', 'absent_reasoned', 'absent_unreasoned', 'weekend');
const workLogCreate = Joi.object({
  placementId: uuid.required(), date: isoDate.required(),
  hours: Joi.number().min(0).max(24).multiple(0.5).required(),
  attendance: attendance.required(),
  task: optText(2000), resultUrl: httpUrl.allow('', null), comment: optText(1000),
  submit: Joi.boolean().default(true), ...onBehalf,
});
const workLogUpdate = workLogCreate.fork(['placementId', 'date'], (s) => s.optional()).keys({ version });
const workLogApprove = Joi.object({ version, ...onBehalf });
const workLogReject = Joi.object({ comment: reqText(1000, 3), version, ...onBehalf });
const correctionRequest = Joi.object({
  hours: Joi.number().min(0).max(24).multiple(0.5).required(),
  attendance: attendance.required(),
  task: optText(2000), resultUrl: httpUrl.allow('', null), comment: optText(1000),
  reason: reqText(1000, 3), version,
});
const correctionApprove = Joi.object({ version, ...onBehalf });
const correctionReject = Joi.object({ comment: reqText(1000, 3), version, ...onBehalf });

// ---------- Haftalik hisobot va baho ----------
const weeklyCreate = Joi.object({
  placementId: uuid.required(), weekStartDate: isoDate.required(),
  reportText: reqText(4000, 3),    // hafta natijalari
  skillsLearned: reqText(3000, 3), // o'rgangan ko'nikmalar
  challenges: reqText(3000, 3),    // qiyinchiliklar
  nextWeekPlan: reqText(3000, 3),  // keyingi hafta rejasi
});
const weeklyUpdate = weeklyCreate.fork(['placementId', 'weekStartDate'], (s) => s.optional()).keys({ version });
const weeklyGrade = Joi.object({
  discipline: score, workQuality: score, deadlineCompliance: score, learningIndependence: score, teamwork: score,
  mentorRecommendation: optText(2000), lowScoreReason: optText(2000), version, ...onBehalf,
});

// ---------- Muammo kartasi ----------
const actionCreate = Joi.object({
  placementId: uuid.required(), description: reqText(2000, 3), responsibleId: uuid.allow(null), dueDate: isoDate.allow(null),
});
const actionUpdate = Joi.object({
  description: text(2000).min(3), responsibleId: uuid.allow(null), dueDate: isoDate.allow(null),
  status: Joi.string().valid('open', 'in_progress', 'resolved'), result: optText(2000), version,
});

// ---------- Sozlamalar ----------
const settings = Joi.object({
  reportDeadlineDay: Joi.number().integer().min(1).max(7),
  reportDeadlineHour: Joi.number().integer().min(0).max(23),
  reportDeadlineMinute: Joi.number().integer().min(0).max(59),
}).min(1);

module.exports = {
  login, invite, accept, resetPassword, userStatus, userProfile, company, companyUpdate, student, studentUpdate,
  placementCreate, placementStatus, placementHiring, mentorChange, exemptWeeks, finalAssessment,
  workLogCreate, workLogUpdate, workLogApprove, workLogReject, correctionRequest, correctionApprove, correctionReject,
  weeklyCreate, weeklyUpdate, weeklyGrade, actionCreate, actionUpdate, settings,
};
