const cron = require('node-cron');
const rules = require('./rules');

const TZ = 'Asia/Tashkent';
const log = (name) => (e) => console.error(`[cron] ${name}:`, e.message);

const initCronJobs = () => {
  // TZ 6: eslatmalar serverda HAR KUNI 09:00 da (Asia/Tashkent)
  cron.schedule('0 9 * * *', () => rules.runAll().catch(log('kunlik')), { timezone: TZ });
  // TZ 6: "...va tegishli muddat o'tganda". Hisobot muddati (standart juma 18:00) koordinator tomonidan sozlanadi,
  // mentor bahosi muddati (dushanba 12:00) qat'iy => har soatning 1-daqiqasida muddati o'tganlar tekshiriladi.
  // Takroriy nusxa yaratilmaydi (dedupeKey + bazadagi unikal indeks), shuning uchun xavfsiz.
  cron.schedule('1 * * * *', () => rules.runDeadlines().catch(log('muddat')), { timezone: TZ });
  console.log('[cron] qoidalar jadvali ishga tushdi (har kuni 09:00 va har soatda muddatlar)');

  // Hosting (masalan, Render bepul tarifi) server "uxlab" 09:00 ni o'tkazib yuborishi mumkin:
  // ishga tushgach bir marta tekshiramiz. Dublikat yaratilmaydi, shuning uchun xavfsiz.
  if (process.env.RULES_ON_START !== 'false') {
    setTimeout(() => rules.runAll().catch(log('start')), 20000);
  }
};

module.exports = initCronJobs;
