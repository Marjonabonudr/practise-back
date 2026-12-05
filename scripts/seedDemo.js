// DEMO / YUK SINOVI ma'lumotlari. HAQIQIY bazaga yozilmasligi uchun faqat nomida "demo" yoki "test" bo'lgan bazada ishlaydi
// (TZ 7: "Demo ma'lumotlar haqiqiy bazadan ajratiladi"). Majburlash uchun: ALLOW_DEMO_SEED=true
//   DB_NAME=amaliyot_demo node scripts/seedDemo.js [talabalar_soni=1000] [kompaniyalar_soni=100]
require('dotenv').config();
const bcrypt = require('bcryptjs');
const sequelize = require('../config/database');
const migrate = require('../utils/migrate');
const { Company, User, Student, Placement, WorkLog, WeeklyReport } = require('../models');
const H = require('../utils/helpers');

(async () => {
  const dbName = sequelize.config.database || '';
  if (!/demo|test/i.test(dbName) && process.env.ALLOW_DEMO_SEED !== 'true') {
    console.error(`Rad etildi: "${dbName}" bazasi demo/test emas. Demo ma'lumot faqat alohida bazaga yoziladi (nomida "demo" yoki "test").`);
    process.exit(1);
  }
  const nStudents = Number(process.argv[2] || 1000), nCompanies = Number(process.argv[3] || 100);
  await migrate.run(sequelize);
  const pw = await bcrypt.hash('Demo12345', 10);
  const tag = Date.now().toString(36);

  const companies = await Company.bulkCreate(Array.from({ length: nCompanies }, (_, i) => ({ name: `Demo kompaniya ${i + 1} ${tag}`, field: ['IT', 'Dizayn', 'Marketing', 'Moliya'][i % 4], address: 'Toshkent', contact: '+998901000000' })));
  const mentors = await User.bulkCreate(companies.map((c, i) => ({ email: `demo_mentor_${tag}_${i}@demo.uz`, password: pw, role: 'mentor', status: 'active', companyId: c.id, fullName: `Demo Mentor ${i + 1}`, phone: '+998901000001' })));
  const students = await Student.bulkCreate(Array.from({ length: nStudents }, (_, i) => ({ fullName: `Demo Talaba ${i + 1}`, email: `demo_student_${tag}_${i}@demo.uz`, phone: '+998902000000', field: ['Backend', 'Frontend', 'QA', 'UI/UX'][i % 4], group: `G-${(i % 20) + 1}` })));

  const start = H.addDays(H.mondayOf(H.todayStr()), -28), end = H.addDays(start, 55);
  const goals = ['Birinchi natija', 'Ikkinchi natija', 'Uchinchi natija'];
  const plan = (i) => (i < nStudents * 0.7 ? 'ongoing' : i < nStudents * 0.8 ? 'completed' : i < nStudents * 0.9 ? 'placed' : i < nStudents * 0.95 ? 'paused' : 'terminated');
  const placements = await Placement.bulkCreate(students.map((s, i) => {
    const ci = i % nCompanies, st = plan(i);
    return {
      studentId: s.id, companyId: companies[ci].id, mentorId: mentors[ci].id, startDate: start, endDate: end,
      workDays: [1, 2, 3, 4, 5], dailyHours: 4, excludedDates: [], format: ['office', 'remote', 'hybrid'][i % 3], goals,
      plannedHours: 160, approvedHours: st === 'ongoing' ? 40 : st === 'completed' ? 160 : 0, status: st,
      closedAt: ['completed', 'terminated'].includes(st) ? new Date() : null,
      hiringStatus: st === 'completed' ? ['offered', 'accepted', 'started', 'not_offered'][i % 4] : 'not_discussed',
    };
  }));
  const ongoing = placements.filter((p) => p.status === 'ongoing');
  const days = H.scheduledDates({ startDate: start, endDate: end, workDays: [1, 2, 3, 4, 5], excludedDates: [], pausePeriods: [] }, start, H.addDays(start, 11)).slice(0, 10);
  const logs = [], reps = [];
  for (const p of ongoing) {
    for (const d of days) logs.push({ placementId: p.id, date: d, hours: 4, attendance: 'present', task: 'Demo vazifa', status: 'approved', authorId: p.mentorId });
    for (const w of [start, H.addDays(start, 7)]) reps.push({ placementId: p.id, weekStartDate: w, reportText: 'Demo hisobot', skillsLearned: 'Demo', challenges: 'Demo', nextWeekPlan: 'Demo', submittedAt: new Date(), averageScore: 4, evaluatedCount: 5 });
  }
  await WorkLog.bulkCreate(logs, { validate: false });
  await WeeklyReport.bulkCreate(reps, { validate: false });
  console.log(`Demo tayyor: ${companies.length} kompaniya, ${mentors.length} mentor, ${students.length} o'quvchi, ${placements.length} amaliyot, ${logs.length} qayd, ${reps.length} hisobot`);
  process.exit(0);
})().catch((e) => { console.error(e.message); process.exit(1); });
