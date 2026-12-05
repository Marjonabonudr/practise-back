// Oddiy, tartib raqamli migratsiya ishga tushirgichi (TZ 7: "baza migratsiyalari" topshiriladi).
// Har bir migratsiya migrations/NNN_nom.js faylida; bajarilganlari schema_migrations jadvalida qayd etiladi.
// Bir vaqtda bir nechta nusxa ishga tushsa, advisory lock navbatga qo'yadi.
const fs = require('fs');
const path = require('path');
const { QueryTypes } = require('sequelize');

const DIR = path.join(__dirname, '..', 'migrations');
const LOCK_ID = 7272001;

const run = async (sequelize, log = console.log) => {
  await sequelize.query('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())');
  await sequelize.query(`SELECT pg_advisory_lock(${LOCK_ID})`);
  try {
    const done = new Set((await sequelize.query('SELECT name FROM schema_migrations', { type: QueryTypes.SELECT })).map((r) => r.name));
    const files = fs.readdirSync(DIR).filter((f) => /^\d+.*\.js$/.test(f)).sort();
    for (const f of files) {
      const name = f.replace(/\.js$/, '');
      if (done.has(name)) continue;
      log(`[migratsiya] bajarilmoqda: ${name}`);
      await require(path.join(DIR, f)).up({ sequelize });
      await sequelize.query('INSERT INTO schema_migrations (name) VALUES (:name)', { replacements: { name } });
    }
  } finally {
    await sequelize.query(`SELECT pg_advisory_unlock(${LOCK_ID})`);
  }
};

module.exports = { run };
