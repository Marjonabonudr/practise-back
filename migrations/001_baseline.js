// 001: boshlang'ich sxema.
//  * Yangi (bo'sh) baza: barcha jadval va indekslar joriy modellardan yaratiladi.
//  * Eski kod (sequelize.sync alter) yaratgan baza: avval yetishmayotgan ustunlar qo'shiladi (ma'lumot saqlanadi), keyin yangi jadvallar yaratiladi.
// Barcha buyruqlar qayta ishga tushirilganda ham xavfsiz (IF NOT EXISTS).
const { QueryTypes } = require('sequelize');

const tableExists = async (sequelize, t) =>
  (await sequelize.query('SELECT to_regclass(:n) AS r', { replacements: { n: `public."${t}"` }, type: QueryTypes.SELECT }))[0].r !== null;

exports.up = async ({ sequelize }) => {
  require('../models'); // barcha modellar ro'yxatdan o'tgan bo'lishi shart (sync ularni yaratadi)
  const q = (sql) => sequelize.query(sql);

  // ---- 1) eski bazani yangilash ----
  if (await tableExists(sequelize, 'Placements')) {
    await q(`ALTER TABLE "Placements" ADD COLUMN IF NOT EXISTS "pausePeriods" JSONB NOT NULL DEFAULT '[]'::jsonb`);
    await q(`ALTER TABLE "Placements" ADD COLUMN IF NOT EXISTS "exemptWeeks" JSONB NOT NULL DEFAULT '[]'::jsonb`);
  }
  if (await tableExists(sequelize, 'WorkLogs')) {
    await q(`ALTER TABLE "WorkLogs" ALTER COLUMN "resultUrl" TYPE TEXT`);
    await q(`ALTER TABLE "WorkLogs" ADD COLUMN IF NOT EXISTS "rejectedById" UUID`);
    await q(`ALTER TABLE "WorkLogs" ADD COLUMN IF NOT EXISTS "rejectedAt" TIMESTAMPTZ`);
    await q(`ALTER TABLE "WorkLogs" ADD COLUMN IF NOT EXISTS "decisionOnBehalf" BOOLEAN DEFAULT false`);
    // eski yozuvlar: koordinator kiritgan/tasdiqlaganlarni belgilash va tasdiqlovchini to'ldirish
    await q(`UPDATE "WorkLogs" SET "decisionOnBehalf" = true WHERE "decisionOnBehalf" IS NOT TRUE AND ("createdByCoordinator" = true OR ("onBehalfMentorName" IS NOT NULL AND status IN ('approved','rejected')))`);
    await q(`UPDATE "WorkLogs" SET "approvedById" = "authorId" WHERE status = 'approved' AND "approvedById" IS NULL AND "createdByCoordinator" = true`);
  }
  for (const t of ['Companies', 'Students', 'Users', 'ActionItems']) {
    if (await tableExists(sequelize, t)) await q(`ALTER TABLE "${t}" ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 0`);
  }
  // emaillar kichik harfga keltiriladi (takror bo'lsa o'tkazib yuboriladi — qo'lda ko'rib chiqiladi)
  for (const t of ['Students', 'Users']) {
    if (await tableExists(sequelize, t)) {
      await q(`DO $$ BEGIN UPDATE "${t}" SET email = lower(email) WHERE email IS NOT NULL AND email <> lower(email);
               EXCEPTION WHEN unique_violation THEN RAISE NOTICE '${t}: email registri takrori — qo''lda tuzating'; END $$`);
    }
  }

  // ---- 2) yangi jadvallar va indekslar ----
  await sequelize.sync();

  // ---- 3) qo'shimcha himoya: o'quvchi emaili takrorlanmasligi ----
  await q(`DO $$ BEGIN
             CREATE UNIQUE INDEX IF NOT EXISTS students_email_unique ON "Students" (email) WHERE email IS NOT NULL;
           EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'Students: takroriy email bor, unikal indeks yaratilmadi — qo''lda tuzating';
           END $$`);
};
