// TZ 4: "Tasdiqlangan qaydni bevosita o'zgartira olmaydi; tuzatish so'rovi ochiladi va yangi versiya qayta tasdiqlanadi."
// Tasdiqlangan qayd (va uning soati) mentor yangi versiyani tasdiqlamaguncha o'zgarmaydi.
module.exports = (sequelize, DataTypes) => {
  const WorkLogCorrection = sequelize.define('WorkLogCorrection', {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    workLogId: { type: DataTypes.UUID, allowNull: false },
    requestedById: { type: DataTypes.UUID, allowNull: false },
    reason: { type: DataTypes.TEXT, allowNull: false },
    proposed: { type: DataTypes.JSONB, allowNull: false },   // yangi versiya: hours, attendance, task, resultUrl, comment
    previous: { type: DataTypes.JSONB, allowNull: false },   // tasdiqlangan eski versiya (tarix uchun)
    status: { type: DataTypes.ENUM('pending', 'approved', 'rejected'), defaultValue: 'pending' },
    decidedById: { type: DataTypes.UUID, allowNull: true },
    decidedAt: { type: DataTypes.DATE, allowNull: true },
    decisionComment: { type: DataTypes.TEXT, allowNull: true },
    decisionOnBehalf: { type: DataTypes.BOOLEAN, defaultValue: false },
    onBehalfMentorName: { type: DataTypes.STRING, allowNull: true },
    onBehalfReason: { type: DataTypes.TEXT, allowNull: true },
  }, {
    version: true,
    indexes: [
      { unique: true, name: 'worklog_corrections_one_pending', fields: ['workLogId'], where: { status: 'pending' } }, // bitta qaydga bitta ochiq so'rov
      { fields: ['status'] },
    ],
  });
  WorkLogCorrection.associate = (models) => {
    WorkLogCorrection.belongsTo(models.WorkLog, { foreignKey: 'workLogId', as: 'workLog' });
  };
  return WorkLogCorrection;
};
