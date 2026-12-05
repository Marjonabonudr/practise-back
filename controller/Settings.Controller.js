const settings = require('../config/settings');
const S = require('../validation/schemas');
const H = require('../utils/helpers');

// Hamma kirgan foydalanuvchi muddatni ko'ra oladi (amaliyotchi ekranida "hisobot muddati" uchun)
exports.getSettings = (req, res) => H.ok(res, settings.get());

exports.updateSettings = async (req, res) => {
  const v = H.parse(S.settings, req.body, res); if (!v) return;
  const old = { ...settings.get() };
  const next = await settings.update(v, req.user.id);
  await H.audit(req.user.id, 'SETTINGS_UPDATE', H.diff(old, next, Object.keys(v)), 'Haftalik hisobot muddati sozlandi');
  H.ok(res, next);
};
