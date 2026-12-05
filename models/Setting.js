// Tizim sozlamalari (kalit -> qiymat). Hozircha: haftalik hisobot muddati (TZ 4: "koordinator uni sozlaydi")
module.exports = (sequelize, DataTypes) =>
  sequelize.define('Setting', {
    key: { type: DataTypes.STRING, primaryKey: true },
    value: { type: DataTypes.JSONB, allowNull: false },
    updatedById: { type: DataTypes.UUID, allowNull: true },
  });
