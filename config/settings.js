// Koordinator sozlay oladigan tizim sozlamalari (bazada saqlanadi, xotirada keshlanadi).
// TZ 4: "Standart muddat juma 18:00; koordinator uni sozlaydi."
const { Setting } = require('../models');

const DEFAULTS = {
  reportDeadlineDay: Number(process.env.REPORT_DEADLINE_DAY || 5),   // 1=dushanba ... 7=yakshanba (5 = juma)
  reportDeadlineHour: Number(process.env.REPORT_DEADLINE_HOUR || 18),
  reportDeadlineMinute: Number(process.env.REPORT_DEADLINE_MINUTE || 0),
};
let cache = { ...DEFAULTS };

const load = async () => {
  const rows = await Setting.findAll();
  const next = { ...DEFAULTS };
  for (const r of rows) if (r.key in DEFAULTS) next[r.key] = r.value;
  cache = next;
  return cache;
};
const get = () => cache;
const update = async (patch, userId) => {
  for (const [key, value] of Object.entries(patch)) {
    if (!(key in DEFAULTS)) continue;
    await Setting.upsert({ key, value, updatedById: userId });
  }
  return load();
};

module.exports = { DEFAULTS, load, get, update };
