const rateLimit = require('express-rate-limit');

// TZ 7: kirish urinishlariga limit. Faqat MUVAFFAQIYATSIZ urinishlar sanaladi (muvaffaqiyatli kirish limitni yemaydi).
// Hosting proxy ortida ishlaganda app.set('trust proxy', 1) kerak (app.js da) — aks holda hamma foydalanuvchi bitta IP bo'lib ko'rinadi.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Haddan tashqari ko‘p urinish bo‘ldi, 15 daqiqadan so‘ng qayta urining.' },
});

// Taklif/parol tiklash havolalarini taxmin qilishga urinishlarga qarshi (muvaffaqiyatsizlari sanaladi)
const tokenLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Haddan tashqari ko‘p urinish bo‘ldi, 15 daqiqadan so‘ng qayta urining.' },
});

module.exports = { loginLimiter, tokenLimiter };
