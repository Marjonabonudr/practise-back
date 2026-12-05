const express = require('express');
const dotenv = require('dotenv');
const cors = require('cors');
const helmet = require('helmet');

dotenv.config();

const sequelize = require('./config/database');
const settings = require('./config/settings');
const { getSecret } = require('./config/jwt');
const migrate = require('./utils/migrate');
const setupSwagger = require('./swagger/swagger');
const initCronJobs = require('./utils/cronScheduler');
const errorHandler = require('./middlewares/errorHandle');

const createApp = () => {
  const app = express();

  // Hosting (Render va h.k.) proxy ortida ishlaydi: haqiqiy mijoz IP si va HTTPS ni to'g'ri aniqlash (kirish limiti uchun shart)
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: false })); // API faqat JSON qaytaradi
  app.use(express.json({ limit: '200kb' }));

  // CORS: faqat frontend manzili(lar)iga ruxsat (FRONTEND_URL vergul bilan bir nechta bo'lishi mumkin). Sozlanmagan bo'lsa — ochiq (faqat ishlab chiqish uchun).
  const origins = (process.env.FRONTEND_URL || '').split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);
  app.use(cors({ origin: origins.length ? origins : true, methods: ['GET', 'POST', 'PUT', 'DELETE'], allowedHeaders: ['Content-Type', 'Authorization'] }));

  app.get('/api/health', (req, res) => res.json({ ok: true, time: new Date().toISOString() }));

  app.use('/api', require('./routes/User.Route.js'));
  app.use('/api', require('./routes/ActionItem.Route.js'));
  app.use('/api', require('./routes/AuditLog.Route.js'));
  app.use('/api', require('./routes/Company.Route.js'));
  app.use('/api', require('./routes/Placement.Route.js'));
  app.use('/api', require('./routes/Student.Route.js'));
  app.use('/api', require('./routes/WorkLog.Route.js'));
  app.use('/api', require('./routes/WeeklyReport.Route.js'));
  app.use('/api', require('./routes/Notification.Route.js'));
  app.use('/api', require('./routes/Settings.Route.js'));
  app.use('/api', require('./routes/Home.Route.js'));
  app.use('/api/dashboard', require('./routes/Dashboard.Route.js'));

  if (process.env.ENABLE_DOCS !== 'false') setupSwagger(app);

  app.use((req, res) => res.status(404).json({ message: 'Manzil topilmadi' }));
  app.use(errorHandler); // xatoliklarni boshqarish
  return app;
};

// Bazani tayyorlash (migratsiyalar) va sozlamalarni yuklash
const prepare = async () => {
  getSecret(); // JWT_SECRET yo'q bo'lsa darhol to'xtaydi
  await sequelize.authenticate();
  await migrate.run(sequelize);
  await settings.load();
};

const start = async () => {
  await prepare();
  const app = createApp();
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
    initCronJobs();
  });
};

if (require.main === module) {
  start().catch((err) => { console.error('Ishga tushirishda xato:', err.message); process.exit(1); });
}

module.exports = { createApp, prepare, start };
