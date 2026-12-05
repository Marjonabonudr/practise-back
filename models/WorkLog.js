module.exports = (sequelize, DataTypes) => {
  const WorkLog = sequelize.define('WorkLog', {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    placementId: { type: DataTypes.UUID, allowNull: false },
    date: { type: DataTypes.DATEONLY, allowNull: false },
    hours: { type: DataTypes.FLOAT, allowNull: false },
    attendance: { type: DataTypes.ENUM('present', 'absent_reasoned', 'absent_unreasoned', 'weekend'), allowNull: false },
    task: { type: DataTypes.TEXT, allowNull: true },
    resultUrl: { type: DataTypes.TEXT, allowNull: true }, // avval STRING(255) edi: uzun havola 500 xato berardi
    comment: { type: DataTypes.TEXT, allowNull: true },
    status: { type: DataTypes.ENUM('draft', 'submitted', 'approved', 'rejected'), defaultValue: 'draft' },
    rejectionComment: { type: DataTypes.TEXT, allowNull: true },
    authorId: { type: DataTypes.UUID, allowNull: true },
    approvedById: { type: DataTypes.UUID, allowNull: true },
    approvedAt: { type: DataTypes.DATE, allowNull: true },
    rejectedById: { type: DataTypes.UUID, allowNull: true },
    rejectedAt: { type: DataTypes.DATE, allowNull: true },
    // true => tasdiq/qaytarish mentor nomidan KOORDINATOR tomonidan kiritilgan (TZ 2: "koordinator kiritgan")
    decisionOnBehalf: { type: DataTypes.BOOLEAN, defaultValue: false },
    // TZ: koordinator mentorning og'zaki ma'lumoti asosida kiritsa, "koordinator kiritgan" + mentor nomi + sabab
    createdByCoordinator: { type: DataTypes.BOOLEAN, defaultValue: false },
    onBehalfMentorName: { type: DataTypes.STRING, allowNull: true },
    onBehalfReason: { type: DataTypes.TEXT, allowNull: true },
  }, {
    version: true,
    indexes: [{ unique: true, fields: ['placementId', 'date'] }, { fields: ['placementId', 'status'] }], // bir sanaga bitta qayd
  });
  WorkLog.associate = (models) => {
    WorkLog.belongsTo(models.Placement, { foreignKey: 'placementId', as: 'placement' });
    WorkLog.hasMany(models.WorkLogCorrection, { foreignKey: 'workLogId', as: 'corrections', onDelete: 'RESTRICT' });
  };
  return WorkLog;
};
