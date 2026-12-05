// YAGONA JWT sozlamasi. JWT_SECRET majburiy: bo'lmasa server ishga tushmaydi (app.js da tekshiriladi).
const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const getSecret = () => {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 16) {
    throw new Error('JWT_SECRET .env faylida (yoki hosting sozlamasida) belgilanmagan yoki 16 belgidan qisqa');
  }
  return process.env.JWT_SECRET;
};
const signToken = (payload, expiresIn = '24h') => jwt.sign(payload, getSecret(), { expiresIn });
const verifyToken = (token) => jwt.verify(token, getSecret());
// Parol o'zgarsa eski tokenlar (sessiyalar) va bir martalik havolalar yaroqsiz bo'lishi uchun parol "izi"
const pwStamp = (hash) => crypto.createHash('sha256').update(String(hash)).digest('hex').slice(0, 16);

module.exports = { getSecret, signToken, verifyToken, pwStamp };
