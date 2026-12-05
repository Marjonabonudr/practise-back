const { Sequelize } = require('sequelize');
const dotenv = require('dotenv');
dotenv.config();

// Ulanishlar havzasi: bir vaqtda ko'p foydalanuvchi (TZ: 50) uchun standart 5 dan oshiriladi. DB_POOL_MAX bilan sozlanadi.
const pool = { max: Number(process.env.DB_POOL_MAX || 15), min: 0, acquire: 30000, idle: 10000 };

let sequelize;

// Render serveridagi DATABASE_URL maxfiy havolasini o'qish (Agar bor bo'lsa)
if (process.env.DATABASE_URL) {
  sequelize = new Sequelize(process.env.DATABASE_URL, {
    dialect: 'postgres',
    protocol: 'postgres',
    dialectOptions: {
      // Render PostgreSQL uchun SSL shart. Sertifikatni qat'iy tekshirish uchun DB_SSL_STRICT=true (o'z CA kerak bo'lishi mumkin)
      ssl: { require: true, rejectUnauthorized: process.env.DB_SSL_STRICT === 'true' },
    },
    pool,
    logging: false,
  });
} else {
  // Lokal kompyuterda ishlash uchun
  sequelize = new Sequelize(
    process.env.DB_NAME || 'amaliyot-back',
    process.env.DB_USER || 'postgres',
    process.env.DB_PASSWORD || 'password',
    { host: process.env.DB_HOST || '127.0.0.1', dialect: 'postgres', pool, logging: false }
  );
}

module.exports = sequelize;
