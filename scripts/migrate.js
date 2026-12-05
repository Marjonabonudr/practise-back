// Migratsiyalarni qo'lda ishga tushirish: npm run migrate  (server ishga tushganda ham avtomatik bajariladi)
require('dotenv').config();
const sequelize = require('../config/database');
const migrate = require('../utils/migrate');
migrate.run(sequelize).then(() => { console.log('Migratsiyalar bajarildi'); process.exit(0); }).catch((e) => { console.error(e.message); process.exit(1); });
